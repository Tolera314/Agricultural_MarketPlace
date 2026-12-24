/**
 * Hybrid Redis Cache Client with Graceful In-Memory Fallback
 *
 * Supports:
 * 1. Upstash Redis REST API (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
 * 2. Bounded in-memory TTL cache fallback when Redis is absent or temporarily unreachable
 *    (e.g. local offline test runs or sandboxed execution environments).
 *
 * Note: Horizontal Socket.IO pub/sub uses REDIS_URL via @socket.io/redis-adapter in socket.ts
 * when TCP Redis is configured.
 */
declare class HybridCacheService {
    private memoryStore;
    private lastRemoteFailureAt;
    private get upstashUrl();
    private get upstashToken();
    isUpstashConfigured(): boolean;
    private isRemoteInCooldown;
    private evictExpiredIfNeeded;
    private setMemory;
    private getMemory;
    private executeUpstashCommand;
    get<T = unknown>(key: string): Promise<T | null>;
    set(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
    del(key: string): Promise<void>;
    ping(): Promise<{
        available: boolean;
        provider: 'upstash_rest' | 'memory_fallback';
    }>;
    /**
     * Fixed-window distributed counter increment via Upstash Redis REST API.
     * Returns null when Redis is unconfigured or temporarily unavailable so the caller
     * can fail over gracefully to its local in-memory window.
     */
    incrementWindowCounter(key: string, windowMs: number): Promise<{
        count: number;
        resetAt: number;
        provider: 'upstash_rest';
    } | null>;
    clearMemoryCacheForTests(): void;
}
export declare const cacheService: HybridCacheService;
export default cacheService;
//# sourceMappingURL=redis.d.ts.map