import type { Request, Response, NextFunction } from 'express';

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

/**
 * In-memory sliding-window rate limiter for sensitive endpoints.
 * Automatically cleans up expired tracking records.
 */
class MemoryRateLimiter {
  private records = new Map<string, RateLimitRecord>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly message: string;
  private readonly maxKeys: number;

  constructor(options: { maxRequests: number; windowMs: number; message: string; maxKeys?: number }) {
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

  public middleware(keyExtractor?: (req: Request) => string) {
    return (req: Request, res: Response, next: NextFunction) => {
      const ip = req.ip || req.socket.remoteAddress || 'unknown-ip';
      const key = keyExtractor ? `${ip}:${keyExtractor(req)}` : ip;
      const now = Date.now();

      let record = this.records.get(key);

      if (!record || now > record.resetAt) {
        if (!record && this.records.size >= this.maxKeys) {
          this.cleanup();
          if (this.records.size >= this.maxKeys) {
            const oldestKey = this.records.keys().next().value;
            if (oldestKey) this.records.delete(oldestKey);
          }
        }
        record = {
          count: 1,
          resetAt: now + this.windowMs,
        };
        this.records.set(key, record);
      } else {
        record.count += 1;
      }

      const remaining = Math.max(0, this.maxRequests - record.count);
      const retryAfterSeconds = Math.ceil((record.resetAt - now) / 1000);

      res.setHeader('X-RateLimit-Limit', this.maxRequests);
      res.setHeader('X-RateLimit-Remaining', remaining);
      res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetAt / 1000));

      if (record.count > this.maxRequests) {
        res.setHeader('Retry-After', retryAfterSeconds);
        return res.status(429).json({
          success: false,
          error: {
            message: this.message,
            retryAfterSeconds,
          },
        });
      }

      next();
    };
  }
}

// 1. General Auth Rate Limiter: max 20 requests per 15 minutes per IP (login/register/oauth brute-force protection)
export const authRateLimiter = new MemoryRateLimiter({
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
  message: 'Too many authentication attempts. Please try again in 15 minutes.',
}).middleware();

// 1b. Session Refresh Rate Limiter: generous per-IP allowance so page loads/multi-tab refreshes never block logins
export const refreshRateLimiter = new MemoryRateLimiter({
  maxRequests: 120,
  windowMs: 15 * 60 * 1000,
  message: 'Too many session refresh requests. Please pause briefly and try again.',
}).middleware();

// 2. Sensitive Password Recovery Limiter: max 5 requests per 15 minutes per identifier/IP
export const passwordRecoveryLimiter = new MemoryRateLimiter({
  maxRequests: 5,
  windowMs: 15 * 60 * 1000,
  message: 'Too many password reset requests. Please check your existing code or wait 15 minutes.',
}).middleware((req) => String(req.body?.identifier || '').trim().toLowerCase());

// 3. OTP Verification Limiter: max 6 verification attempts per 15 minutes
export const otpVerificationLimiter = new MemoryRateLimiter({
  maxRequests: 6,
  windowMs: 15 * 60 * 1000,
  message: 'Too many verification code attempts. Please wait 15 minutes before trying again.',
}).middleware((req) => String(req.body?.identifier || '').trim().toLowerCase());

// 4. Financial & Payment Action Rate Limiter: max 40 requests per 15 minutes per IP
export const paymentRateLimiter = new MemoryRateLimiter({
  maxRequests: 40,
  windowMs: 15 * 60 * 1000,
  message: 'Too many financial or payment requests. Please wait briefly before retrying.',
}).middleware((req) => req.path);

// 5. General API Write/Admin Governance Rate Limiter: max 250 requests per 5 minutes per IP
export const apiRateLimiter = new MemoryRateLimiter({
  maxRequests: 250,
  windowMs: 5 * 60 * 1000,
  message: 'Request rate limit exceeded. Please slow down briefly.',
}).middleware();

// 6. Farmer Activity Post Publishing Limiter: max 15 posts per 15 minutes per user/IP
export const postRateLimiter = new MemoryRateLimiter({
  maxRequests: 15,
  windowMs: 15 * 60 * 1000,
  message: 'You are publishing posts too quickly. Please wait a few minutes before posting again.',
}).middleware((req) => req.auth?.sub || 'anon');

// 7. Social Engagement (Likes & Comments) Limiter: max 60 actions per 5 minutes per user
export const socialInteractionRateLimiter = new MemoryRateLimiter({
  maxRequests: 60,
  windowMs: 5 * 60 * 1000,
  message: 'Too many likes or comments in a short period. Please slow down briefly.',
}).middleware((req) => `${req.auth?.sub || 'anon'}:${req.path}`);

// 8. Verified Rating Submission/Update Limiter: max 20 actions per 15 minutes per user
export const ratingRateLimiter = new MemoryRateLimiter({
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
  message: 'Too many rating submissions. Please wait briefly before retrying.',
}).middleware((req) => req.auth?.sub || 'anon');

// 9. Safety & Content Report Submission Limiter: max 10 reports per 15 minutes per user
export const reportRateLimiter = new MemoryRateLimiter({
  maxRequests: 10,
  windowMs: 15 * 60 * 1000,
  message: 'You have submitted several reports recently. Our moderation team is reviewing them.',
}).middleware((req) => req.auth?.sub || 'anon');

// 10. AI Assistant Messaging & Streaming Limiter: max 30 prompts per 5 minutes per user/IP
export const aiChatRateLimiter = new MemoryRateLimiter({
  maxRequests: 30,
  windowMs: 5 * 60 * 1000,
  message: 'You are sending assistant messages too quickly. Please wait a minute before asking another question.',
}).middleware((req) => req.auth?.sub || 'guest');

// 11. Admin AI Knowledge Ingestion Limiter: max 6 sync operations per 15 minutes
export const aiKnowledgeIngestRateLimiter = new MemoryRateLimiter({
  maxRequests: 6,
  windowMs: 15 * 60 * 1000,
  message: 'Too many knowledge base synchronization runs in a short period. Please wait a few minutes.',
}).middleware((req) => req.auth?.sub || 'admin');
