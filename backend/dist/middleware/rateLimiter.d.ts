import type { Request, Response, NextFunction } from 'express';
/**
 * Distributed-capable fixed-window rate limiter for sensitive endpoints.
 * Uses Upstash Redis atomic INCR + PEXPIRE when configured and gracefully falls back
 * to a bounded per-process memory store when Redis is unavailable.
 */
export declare class HybridRateLimiter {
    private records;
    private readonly namespace;
    private readonly maxRequests;
    private readonly windowMs;
    private readonly message;
    private readonly maxKeys;
    constructor(options: {
        namespace: string;
        maxRequests: number;
        windowMs: number;
        message: string;
        maxKeys?: number;
    });
    private cleanup;
    private incrementInMemory;
    consume(key: string): Promise<{
        count: number;
        resetAt: number;
        remaining: number;
        retryAfterSeconds: number;
        exceeded: boolean;
        backend: 'upstash_rest' | 'memory';
    }>;
    resetMemoryStoreForTests(): void;
    middleware(keyExtractor?: (req: Request) => string): (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
}
export declare const authRateLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const refreshRateLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const passwordRecoveryLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const otpVerificationLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const paymentRateLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const apiRateLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const postRateLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const socialInteractionRateLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const ratingRateLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const reportRateLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const aiGuestBurstRateLimiter: HybridRateLimiter;
export declare const aiGuestDailyRateLimiter: HybridRateLimiter;
export declare const aiGlobalGuestHourlyRateLimiter: HybridRateLimiter;
export declare function tryAcquireGuestAiSlot(): boolean;
export declare function releaseGuestAiSlot(): void;
export declare const aiChatRateLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
export declare const aiKnowledgeIngestRateLimiter: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
//# sourceMappingURL=rateLimiter.d.ts.map