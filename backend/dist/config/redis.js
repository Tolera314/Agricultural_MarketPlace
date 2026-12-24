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
const MAX_MEMORY_ENTRIES = 5000;
const REDIS_HTTP_TIMEOUT_MS = 1500;
const FAILURE_COOLDOWN_MS = 30_000;
class HybridCacheService {
    memoryStore = new Map();
    lastRemoteFailureAt = 0;
    get upstashUrl() {
        const u = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
        return u || null;
    }
    get upstashToken() {
        const t = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
        return t || null;
    }
    isUpstashConfigured() {
        return Boolean(this.upstashUrl && this.upstashToken);
    }
    isRemoteInCooldown() {
        if (this.lastRemoteFailureAt === 0)
            return false;
        return Date.now() - this.lastRemoteFailureAt < FAILURE_COOLDOWN_MS;
    }
    evictExpiredIfNeeded() {
        const now = Date.now();
        for (const [k, entry] of this.memoryStore.entries()) {
            if (entry.expiresAt !== null && entry.expiresAt <= now) {
                this.memoryStore.delete(k);
            }
        }
        if (this.memoryStore.size >= MAX_MEMORY_ENTRIES) {
            const oldestKey = this.memoryStore.keys().next().value;
            if (oldestKey)
                this.memoryStore.delete(oldestKey);
        }
    }
    setMemory(key, value, ttlSeconds) {
        this.evictExpiredIfNeeded();
        const expiresAt = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
        this.memoryStore.set(key, { value, expiresAt });
    }
    getMemory(key) {
        const entry = this.memoryStore.get(key);
        if (!entry)
            return null;
        if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
            this.memoryStore.delete(key);
            return null;
        }
        return entry.value;
    }
    async executeUpstashCommand(command) {
        if (!this.isUpstashConfigured() || this.isRemoteInCooldown()) {
            return null;
        }
        try {
            const res = await fetch(this.upstashUrl, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${this.upstashToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(command),
                signal: AbortSignal.timeout(REDIS_HTTP_TIMEOUT_MS),
            });
            if (!res.ok) {
                this.lastRemoteFailureAt = Date.now();
                return null;
            }
            const json = (await res.json());
            if (json.error) {
                this.lastRemoteFailureAt = Date.now();
                return null;
            }
            this.lastRemoteFailureAt = 0;
            return (json.result ?? null);
        }
        catch {
            // Network unreachable (offline tests or transient blip): fall back silently to local memory cache
            this.lastRemoteFailureAt = Date.now();
            return null;
        }
    }
    async get(key) {
        if (this.isUpstashConfigured() && !this.isRemoteInCooldown()) {
            const remoteRaw = await this.executeUpstashCommand(['GET', key]);
            if (remoteRaw !== null) {
                try {
                    return JSON.parse(remoteRaw);
                }
                catch {
                    return remoteRaw;
                }
            }
        }
        const memRaw = this.getMemory(key);
        if (memRaw === null)
            return null;
        try {
            return JSON.parse(memRaw);
        }
        catch {
            return memRaw;
        }
    }
    async set(key, value, ttlSeconds) {
        const serialized = typeof value === 'string' ? value : JSON.stringify(value);
        // Always mirror in local memory for ultra-fast intra-process throttle reads & offline fallback
        this.setMemory(key, serialized, ttlSeconds);
        if (this.isUpstashConfigured() && !this.isRemoteInCooldown()) {
            const cmd = ttlSeconds && ttlSeconds > 0
                ? ['SET', key, serialized, 'EX', Math.ceil(ttlSeconds)]
                : ['SET', key, serialized];
            await this.executeUpstashCommand(cmd);
        }
    }
    async del(key) {
        this.memoryStore.delete(key);
        if (this.isUpstashConfigured() && !this.isRemoteInCooldown()) {
            await this.executeUpstashCommand(['DEL', key]);
        }
    }
    async ping() {
        if (this.isUpstashConfigured()) {
            const result = await this.executeUpstashCommand(['PING']);
            if (result === 'PONG') {
                return { available: true, provider: 'upstash_rest' };
            }
        }
        return { available: false, provider: 'memory_fallback' };
    }
    /**
     * Fixed-window distributed counter increment via Upstash Redis REST API.
     * Returns null when Redis is unconfigured or temporarily unavailable so the caller
     * can fail over gracefully to its local in-memory window.
     */
    async incrementWindowCounter(key, windowMs) {
        if (!this.isUpstashConfigured() || this.isRemoteInCooldown()) {
            return null;
        }
        const redisKey = `rl:${key}`;
        const safeWindowMs = Math.max(1000, Math.floor(windowMs));
        const count = await this.executeUpstashCommand(['INCR', redisKey]);
        if (typeof count !== 'number' || !Number.isFinite(count)) {
            return null;
        }
        let ttlMs = -1;
        if (count === 1) {
            await this.executeUpstashCommand(['PEXPIRE', redisKey, safeWindowMs]);
            ttlMs = safeWindowMs;
        }
        else {
            const existingTtl = await this.executeUpstashCommand(['PTTL', redisKey]);
            if (typeof existingTtl === 'number' && existingTtl > 0) {
                ttlMs = existingTtl;
            }
            else {
                await this.executeUpstashCommand(['PEXPIRE', redisKey, safeWindowMs]);
                ttlMs = safeWindowMs;
            }
        }
        return {
            count,
            resetAt: Date.now() + ttlMs,
            provider: 'upstash_rest',
        };
    }
    clearMemoryCacheForTests() {
        this.memoryStore.clear();
        this.lastRemoteFailureAt = 0;
    }
}
export const cacheService = new HybridCacheService();
export default cacheService;
//# sourceMappingURL=redis.js.map