import type { Request, Response, NextFunction } from 'express';
import cacheService from '../config/redis.js';
import type { AuthPayload } from './requireAuth.js';

type AuthedRequest = Request & { auth?: AuthPayload };

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

let loggedProductionFallbackWarning = false;

/**
 * Distributed-capable fixed-window rate limiter for sensitive endpoints.
 * Uses Upstash Redis atomic INCR + PEXPIRE when configured and gracefully falls back
 * to a bounded per-process memory store when Redis is unavailable.
 */
export class HybridRateLimiter {
  private records = new Map<string, RateLimitRecord>();
  private readonly namespace: string;
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly message: string;
  private readonly maxKeys: number;

  constructor(options: {
    namespace: string;
    maxRequests: number;
    windowMs: number;
    message: string;
    maxKeys?: number;
  }) {
    this.namespace = options.namespace;
    this.maxRequests = options.maxRequests;
    this.windowMs = options.windowMs;
    this.message = options.message;
    this.maxKeys = options.maxKeys || 10000;

    // Periodically clean up expired entries every 5 minutes
    setInterval(() => this.cleanup(), 5 * 60 * 1000).unref();
  }

  private cleanup() {
    const now = Date.now();
    for (const [key, record] of this.records.entries()) {
      if (now > record.resetAt) {
        this.records.delete(key);
      }
    }
  }

  private incrementInMemory(namespacedKey: string, now: number): { count: number; resetAt: number } {
    let record = this.records.get(namespacedKey);
    if (!record || now > record.resetAt) {
      if (!record && this.records.size >= this.maxKeys) {
        this.cleanup();
        if (this.records.size >= this.maxKeys) {
          const oldestKey = this.records.keys().next().value;
          if (oldestKey) this.records.delete(oldestKey);
        }
      }
      record = { count: 1, resetAt: now + this.windowMs };
      this.records.set(namespacedKey, record);
    } else {
      record.count += 1;
    }
    return { count: record.count, resetAt: record.resetAt };
  }

  public async consume(key: string): Promise<{
    count: number;
    resetAt: number;
    remaining: number;
    retryAfterSeconds: number;
    exceeded: boolean;
    backend: 'upstash_rest' | 'memory';
  }> {
    const now = Date.now();
    const namespacedKey = `${this.namespace}:${key}`;

    const distributed = await cacheService.incrementWindowCounter(namespacedKey, this.windowMs);
    let count: number;
    let resetAt: number;
    let backend: 'upstash_rest' | 'memory' = 'memory';

    if (distributed) {
      count = distributed.count;
      resetAt = distributed.resetAt;
      backend = 'upstash_rest';
    } else {
      if (process.env.NODE_ENV === 'production' && !loggedProductionFallbackWarning) {
        loggedProductionFallbackWarning = true;
        console.warn(
          '⚠️  [RateLimiter] Upstash Redis unavailable/unconfigured in production; using single-instance in-memory counters.'
        );
      }
      const local = this.incrementInMemory(namespacedKey, now);
      count = local.count;
      resetAt = local.resetAt;
    }

    const remaining = Math.max(0, this.maxRequests - count);
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));

    return {
      count,
      resetAt,
      remaining,
      retryAfterSeconds,
      exceeded: count > this.maxRequests,
      backend,
    };
  }

  public resetMemoryStoreForTests(): void {
    this.records.clear();
  }

  public middleware(keyExtractor?: (req: Request) => string) {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const ip = req.ip || req.socket.remoteAddress || 'unknown-ip';
        const suffix = keyExtractor ? keyExtractor(req) : '';
        const key = suffix ? `${ip}:${suffix}` : ip;

        const outcome = await this.consume(key);

        res.setHeader('X-RateLimit-Limit', this.maxRequests);
        res.setHeader('X-RateLimit-Remaining', outcome.remaining);
        res.setHeader('X-RateLimit-Reset', Math.ceil(outcome.resetAt / 1000));

        if (outcome.exceeded) {
          res.setHeader('Retry-After', outcome.retryAfterSeconds);
          return res.status(429).json({
            success: false,
            error: {
              message: this.message,
              retryAfterSeconds: outcome.retryAfterSeconds,
            },
          });
        }

        return next();
      } catch (err) {
        // Never allow rate-limiter backend failures to crash legitimate API requests
        console.warn('[RateLimiter Middleware Fallback]:', (err as any)?.message || err);
        return next();
      }
    };
  }
}

// 1. General Auth Rate Limiter: max 20 requests per 15 minutes per IP (login/register/oauth brute-force protection)
export const authRateLimiter = new HybridRateLimiter({
  namespace: 'auth',
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
  message: 'Too many authentication attempts. Please try again in 15 minutes.',
}).middleware();

// 1b. Session Refresh Rate Limiter: generous per-IP allowance so page loads/multi-tab refreshes never block logins
export const refreshRateLimiter = new HybridRateLimiter({
  namespace: 'refresh',
  maxRequests: 120,
  windowMs: 15 * 60 * 1000,
  message: 'Too many session refresh requests. Please pause briefly and try again.',
}).middleware();

// 2. Sensitive Password Recovery Limiter: max 5 requests per 15 minutes per identifier/IP
export const passwordRecoveryLimiter = new HybridRateLimiter({
  namespace: 'password-recovery',
  maxRequests: 5,
  windowMs: 15 * 60 * 1000,
  message: 'Too many password reset requests. Please check your existing code or wait 15 minutes.',
}).middleware((req) => String(req.body?.identifier || '').trim().toLowerCase());

// 3. OTP Verification Limiter: max 6 verification attempts per 15 minutes
export const otpVerificationLimiter = new HybridRateLimiter({
  namespace: 'otp-verify',
  maxRequests: 6,
  windowMs: 15 * 60 * 1000,
  message: 'Too many verification code attempts. Please wait 15 minutes before trying again.',
}).middleware((req) => String(req.body?.identifier || '').trim().toLowerCase());

// 4. Financial & Payment Action Rate Limiter: max 40 requests per 15 minutes per IP
export const paymentRateLimiter = new HybridRateLimiter({
  namespace: 'payment',
  maxRequests: 40,
  windowMs: 15 * 60 * 1000,
  message: 'Too many financial or payment requests. Please wait briefly before retrying.',
}).middleware((req) => req.path);

// 5. General API Write/Admin Governance Rate Limiter: max 250 requests per 5 minutes per IP
export const apiRateLimiter = new HybridRateLimiter({
  namespace: 'api',
  maxRequests: 250,
  windowMs: 5 * 60 * 1000,
  message: 'Request rate limit exceeded. Please slow down briefly.',
}).middleware();

// 6. Farmer Activity Post Publishing Limiter: max 15 posts per 15 minutes per user/IP
export const postRateLimiter = new HybridRateLimiter({
  namespace: 'post',
  maxRequests: 15,
  windowMs: 15 * 60 * 1000,
  message: 'You are publishing posts too quickly. Please wait a few minutes before posting again.',
}).middleware((req) => (req as AuthedRequest).auth?.sub || 'anon');

// 7. Social Engagement (Likes & Comments) Limiter: max 60 actions per 5 minutes per user
export const socialInteractionRateLimiter = new HybridRateLimiter({
  namespace: 'social',
  maxRequests: 60,
  windowMs: 5 * 60 * 1000,
  message: 'Too many likes or comments in a short period. Please slow down briefly.',
}).middleware((req) => `${(req as AuthedRequest).auth?.sub || 'anon'}:${req.path}`);

// 8. Verified Rating Submission/Update Limiter: max 20 actions per 15 minutes per user
export const ratingRateLimiter = new HybridRateLimiter({
  namespace: 'rating',
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
  message: 'Too many rating submissions. Please wait briefly before retrying.',
}).middleware((req) => (req as AuthedRequest).auth?.sub || 'anon');

// 9. Safety & Content Report Submission Limiter: max 10 reports per 15 minutes per user
export const reportRateLimiter = new HybridRateLimiter({
  namespace: 'report',
  maxRequests: 10,
  windowMs: 15 * 60 * 1000,
  message: 'You have submitted several reports recently. Our moderation team is reviewing them.',
}).middleware((req) => (req as AuthedRequest).auth?.sub || 'anon');

// 10. AI Assistant Messaging & Streaming Limiter:
//     - Authenticated users: max 30 prompts per 5 minutes per user
//     - Unauthenticated guests: tight burst (6/10m), daily IP budget (20/24h), global circuit breaker (300/h)
const aiAuthenticatedUserLimiter = new HybridRateLimiter({
  namespace: 'ai-chat',
  maxRequests: 30,
  windowMs: 5 * 60 * 1000,
  message: 'You are sending assistant messages too quickly. Please wait a minute before asking another question.',
});

export const aiGuestBurstRateLimiter = new HybridRateLimiter({
  namespace: 'ai-guest-burst',
  maxRequests: 6,
  windowMs: 10 * 60 * 1000,
  message: 'Guest assistant limit reached. Sign in for higher AI assistant limits or try again in a few minutes.',
});

export const aiGuestDailyRateLimiter = new HybridRateLimiter({
  namespace: 'ai-guest-daily',
  maxRequests: 20,
  windowMs: 24 * 60 * 60 * 1000,
  message: 'Daily guest AI assistant allowance reached. Please sign in to continue chatting.',
});

export const aiGlobalGuestHourlyRateLimiter = new HybridRateLimiter({
  namespace: 'ai-guest-global',
  maxRequests: Number(process.env.AI_GUEST_GLOBAL_HOURLY_CAP || 300),
  windowMs: 60 * 60 * 1000,
  message: 'Guest AI assistant capacity is temporarily busy. Please sign in or try again shortly.',
});

const MAX_CONCURRENT_GUEST_AI_REQUESTS = Math.max(
  1,
  Number(process.env.MAX_CONCURRENT_GUEST_AI_REQUESTS || 10)
);
let activeGuestAiRequests = 0;

export function tryAcquireGuestAiSlot(): boolean {
  if (activeGuestAiRequests >= MAX_CONCURRENT_GUEST_AI_REQUESTS) {
    return false;
  }
  activeGuestAiRequests += 1;
  return true;
}

export function releaseGuestAiSlot(): void {
  activeGuestAiRequests = Math.max(0, activeGuestAiRequests - 1);
}

export const aiChatRateLimiter = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ip = req.ip || req.socket.remoteAddress || 'unknown-ip';
    const userId = (req as AuthedRequest).auth?.sub;

    if (!userId) {
      const [burst, daily, globalCap] = await Promise.all([
        aiGuestBurstRateLimiter.consume(ip),
        aiGuestDailyRateLimiter.consume(ip),
        aiGlobalGuestHourlyRateLimiter.consume('global'),
      ]);

      const blocked = [burst, daily, globalCap].find((o) => o.exceeded);
      const primary = blocked || burst;
      res.setHeader('X-RateLimit-Limit', blocked === daily ? 20 : 6);
      res.setHeader('X-RateLimit-Remaining', primary.remaining);
      res.setHeader('X-RateLimit-Reset', Math.ceil(primary.resetAt / 1000));

      if (blocked) {
        const message =
          blocked === globalCap
            ? 'Guest AI assistant capacity is temporarily busy. Please sign in or try again shortly.'
            : blocked === daily
              ? 'Daily guest AI assistant allowance reached. Please sign in to continue chatting.'
              : 'Guest assistant limit reached. Sign in for higher AI assistant limits or try again in a few minutes.';
        res.setHeader('Retry-After', blocked.retryAfterSeconds);
        return res.status(429).json({
          success: false,
          error: {
            message,
            retryAfterSeconds: blocked.retryAfterSeconds,
          },
        });
      }

      return next();
    }

    const outcome = await aiAuthenticatedUserLimiter.consume(`${ip}:${userId}`);
    res.setHeader('X-RateLimit-Limit', 30);
    res.setHeader('X-RateLimit-Remaining', outcome.remaining);
    res.setHeader('X-RateLimit-Reset', Math.ceil(outcome.resetAt / 1000));

    if (outcome.exceeded) {
      res.setHeader('Retry-After', outcome.retryAfterSeconds);
      return res.status(429).json({
        success: false,
        error: {
          message: 'You are sending assistant messages too quickly. Please wait a minute before asking another question.',
          retryAfterSeconds: outcome.retryAfterSeconds,
        },
      });
    }

    return next();
  } catch (err) {
    console.warn('[RateLimiter Middleware Fallback]:', (err as any)?.message || err);
    return next();
  }
};

// 11. Admin AI Knowledge Ingestion Limiter: max 6 sync operations per 15 minutes
export const aiKnowledgeIngestRateLimiter = new HybridRateLimiter({
  namespace: 'ai-ingest',
  maxRequests: 6,
  windowMs: 15 * 60 * 1000,
  message: 'Too many knowledge base synchronization runs in a short period. Please wait a few minutes.',
}).middleware((req) => (req as AuthedRequest).auth?.sub || 'admin');
