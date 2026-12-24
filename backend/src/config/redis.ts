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

interface MemoryCacheEntry {
  value: string;
  expiresAt: number | null;
}

const MAX_MEMORY_ENTRIES = 5000;
const REDIS_HTTP_TIMEOUT_MS = 1500;
const FAILURE_COOLDOWN_MS = 30_000;

class HybridCacheService {
  private memoryStore = new Map<string, MemoryCacheEntry>();
  private lastRemoteFailureAt = 0;

  private get upstashUrl(): string | null {
    const u = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
    return u || null;
  }

  private get upstashToken(): string | null {
    const t = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
    return t || null;
  }

  public isUpstashConfigured(): boolean {
    return Boolean(this.upstashUrl && this.upstashToken);
  }

  private isRemoteInCooldown(): boolean {
    if (this.lastRemoteFailureAt === 0) return false;
    return Date.now() - this.lastRemoteFailureAt < FAILURE_COOLDOWN_MS;
  }

  private evictExpiredIfNeeded(): void {
    const now = Date.now();
    for (const [k, entry] of this.memoryStore.entries()) {
      if (entry.expiresAt !== null && entry.expiresAt <= now) {
        this.memoryStore.delete(k);
      }
    }
    if (this.memoryStore.size >= MAX_MEMORY_ENTRIES) {
      const oldestKey = this.memoryStore.keys().next().value;
      if (oldestKey) this.memoryStore.delete(oldestKey);
    }
  }

  private setMemory(key: string, value: string, ttlSeconds?: number): void {
    this.evictExpiredIfNeeded();
    const expiresAt = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
    this.memoryStore.set(key, { value, expiresAt });
  }

  private getMemory(key: string): string | null {
    const entry = this.memoryStore.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.memoryStore.delete(key);
      return null;
    }
    return entry.value;
  }

  private async executeUpstashCommand<T = unknown>(command: Array<string | number>): Promise<T | null> {
    if (!this.isUpstashConfigured() || this.isRemoteInCooldown()) {
      return null;
    }

    try {
      const res = await fetch(this.upstashUrl!, {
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

      const json = (await res.json()) as { result?: T; error?: string };
      if (json.error) {
        this.lastRemoteFailureAt = Date.now();
        return null;
      }

      this.lastRemoteFailureAt = 0;
      return (json.result ?? null) as T | null;
    } catch {
      // Network unreachable (offline tests or transient blip): fall back silently to local memory cache
      this.lastRemoteFailureAt = Date.now();
      return null;
    }
  }

  public async get<T = unknown>(key: string): Promise<T | null> {
    if (this.isUpstashConfigured() && !this.isRemoteInCooldown()) {
      const remoteRaw = await this.executeUpstashCommand<string | null>(['GET', key]);
      if (remoteRaw !== null) {
        try {
          return JSON.parse(remoteRaw) as T;
        } catch {
          return remoteRaw as unknown as T;
        }
      }
    }

    const memRaw = this.getMemory(key);
    if (memRaw === null) return null;
    try {
      return JSON.parse(memRaw) as T;
    } catch {
      return memRaw as unknown as T;
    }
  }

  public async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    // Always mirror in local memory for ultra-fast intra-process throttle reads & offline fallback
    this.setMemory(key, serialized, ttlSeconds);

    if (this.isUpstashConfigured() && !this.isRemoteInCooldown()) {
      const cmd: Array<string | number> =
        ttlSeconds && ttlSeconds > 0
          ? ['SET', key, serialized, 'EX', Math.ceil(ttlSeconds)]
          : ['SET', key, serialized];
      await this.executeUpstashCommand(cmd);
    }
  }

  public async del(key: string): Promise<void> {
    this.memoryStore.delete(key);
    if (this.isUpstashConfigured() && !this.isRemoteInCooldown()) {
      await this.executeUpstashCommand(['DEL', key]);
    }
  }

  public async ping(): Promise<{ available: boolean; provider: 'upstash_rest' | 'memory_fallback' }> {
    if (this.isUpstashConfigured()) {
      const result = await this.executeUpstashCommand<string>(['PING']);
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
  public async incrementWindowCounter(
    key: string,
    windowMs: number
  ): Promise<{ count: number; resetAt: number; provider: 'upstash_rest' } | null> {
    if (!this.isUpstashConfigured() || this.isRemoteInCooldown()) {
      return null;
    }

    const redisKey = `rl:${key}`;
    const safeWindowMs = Math.max(1000, Math.floor(windowMs));
    const count = await this.executeUpstashCommand<number>(['INCR', redisKey]);
    if (typeof count !== 'number' || !Number.isFinite(count)) {
      return null;
    }

    let ttlMs = -1;
    if (count === 1) {
      await this.executeUpstashCommand(['PEXPIRE', redisKey, safeWindowMs]);
      ttlMs = safeWindowMs;
    } else {
      const existingTtl = await this.executeUpstashCommand<number>(['PTTL', redisKey]);
      if (typeof existingTtl === 'number' && existingTtl > 0) {
        ttlMs = existingTtl;
      } else {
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

  public clearMemoryCacheForTests(): void {
    this.memoryStore.clear();
    this.lastRemoteFailureAt = 0;
  }
}

export const cacheService = new HybridCacheService();
export default cacheService;
