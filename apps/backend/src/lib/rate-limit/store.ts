import { Redis } from "ioredis";

/**
 * M7 D142 (T108): where the counters live. Medusa's own Redis (`REDIS_URL`, on Railway's private
 * network, never reachable from the internet); in memory, per process, only when `REDIS_URL` is
 * unset, as in development and the backend's integration tests.
 *
 * One call per counter: the count after this request and the time left in its window. In Redis it is
 * one script, so the `INCR` and the window's `PEXPIRE` cannot be split by a crash or a second caller.
 * **When Redis cannot be reached the store answers `undefined`** and the limiter lets the request
 * through (a Redis outage must not stop sign-ins), with one warning a minute.
 */

export type Hit = { count: number; ttlMs: number };

export interface CounterStore {
  /** Adds one to `key` (a new window of `windowMs` when it has none); `undefined`: not counted. */
  hit(key: string, windowMs: number): Promise<Hit | undefined>;
}

export type Warn = (message: string) => void;

/** How long a fresh process's first hits wait for Redis's first connection (the command timeout). */
export const FIRST_CONNECT_WAIT_MS = 1_000;

/** How often the "Redis cannot be reached" warning may be logged. */
export const WARN_EVERY_MS = 60_000;

/** A warning at most once per `WARN_EVERY_MS`. */
export function throttledWarn(warn: Warn, now: () => number = Date.now): Warn {
  let last = -Infinity;
  return (message) => {
    const at = now();
    if (at - last < WARN_EVERY_MS) return;
    last = at;
    warn(message);
  };
}

/** Hard cap on live windows kept by `MemoryStore` before least-recently-used keys are evicted. */
export const MEMORY_STORE_MAX_ENTRIES = 10_000;

/** The in-memory store: a bounded LRU map of windows. Per process, so per Medusa instance. */
export class MemoryStore implements CounterStore {
  readonly #windows = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxEntries: number = MEMORY_STORE_MAX_ENTRIES,
  ) {}

  get size(): number {
    return this.#windows.size;
  }

  async hit(key: string, windowMs: number): Promise<Hit> {
    const at = this.now();
    const current = this.#windows.get(key);
    if (current !== undefined && current.resetAt > at) {
      current.count += 1;
      // Keep active entries at the MRU end so idle keys are evicted first under cap pressure.
      this.#windows.delete(key);
      this.#windows.set(key, current);
      return { count: current.count, ttlMs: current.resetAt - at };
    }
    this.#windows.delete(key);
    if (this.#windows.size >= this.maxEntries) {
      for (const [name, window] of this.#windows) {
        if (window.resetAt <= at) this.#windows.delete(name);
      }
      for (const name of this.#windows.keys()) {
        if (this.#windows.size < this.maxEntries) break;
        this.#windows.delete(name);
      }
    }
    if (this.maxEntries > 0) {
      this.#windows.set(key, { count: 1, resetAt: at + windowMs });
    }
    return { count: 1, ttlMs: windowMs };
  }
}

/**
 * One `INCR`; the first hit of a window sets its `PEXPIRE`; a key that lost its expiry somehow gets
 * one again, so a counter can never outlive its window for good. Answers the count and `PTTL`.
 */
export const HIT_SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { count, ttl }
`;

type HitClient = Redis & {
  shopblokRateLimitHit(key: string, windowMs: number): Promise<[number, number]>;
};

/**
 * The Redis store. Its own connection to `REDIS_URL` (Medusa's modules keep theirs), with no offline
 * queue and one try per command: while Redis is down a hit fails at once instead of waiting, and
 * the connection keeps retrying in the background.
 */
export class RedisStore implements CounterStore {
  readonly #client: HitClient;
  readonly #warn: Warn;
  /**
   * Settles when the first connection is up or has failed. Until then a hit waits for it (at most
   * `FIRST_CONNECT_WAIT_MS`), so a fresh process neither drops to fallback nor logs a false outage
   * (the review of PR 153). After it, a connection that is not ready is an outage.
   */
  readonly #firstConnection: Promise<void>;
  #settled = false;

  constructor(url: string, warn: Warn) {
    this.#warn = throttledWarn(warn);
    this.#client = new Redis(url, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
      commandTimeout: 1_000,
      retryStrategy: (times) => Math.min(times * 200, 5_000),
      // The limiter never needs `CLIENT SETNAME`/`INFO` before its first command.
      enableReadyCheck: false,
    }) as HitClient;
    this.#client.defineCommand("shopblokRateLimitHit", { numberOfKeys: 1, lua: HIT_SCRIPT });
    // Without a listener ioredis prints every failed reconnection; the hits below say it once a minute.
    this.#client.on("error", (error: Error) => this.#unreachable(error));
    this.#firstConnection = new Promise<void>((resolve) => {
      const settle = () => {
        this.#settled = true;
        resolve();
      };
      this.#client.once("ready", settle);
      this.#client.once("error", settle);
      this.#client.once("end", settle);
    });
  }

  #usable(): boolean {
    return this.#client.status === "ready";
  }

  /** On a fresh process: waits for the first connection, at most `FIRST_CONNECT_WAIT_MS`. */
  async #firstConnect(): Promise<void> {
    if (this.#settled || this.#usable()) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      this.#firstConnection,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, FIRST_CONNECT_WAIT_MS);
      }),
    ]);
    clearTimeout(timer);
  }

  #unreachable(error: unknown): undefined {
    const reason = error instanceof Error ? error.message : String(error);
    this.#warn(
      `rate-limit: Redis cannot be reached (${reason}); falling back to in-memory limits (fail-closed rules return 503)`,
    );
    return undefined;
  }

  async hit(key: string, windowMs: number): Promise<Hit | undefined> {
    await this.#firstConnect();
    if (!this.#usable()) {
      // Still on its first try after the wait: not counted, but no outage yet (no warning).
      if (!this.#settled) return undefined;
      return this.#unreachable(new Error(`connection ${this.#client.status}`));
    }
    try {
      const [count, ttl] = await this.#client.shopblokRateLimitHit(key, windowMs);
      return { count: Number(count), ttlMs: Number(ttl) };
    } catch (error) {
      return this.#unreachable(error);
    }
  }

  /** For the tests: closes the connection. */
  async close(): Promise<void> {
    this.#client.disconnect();
  }
}

/** The store for `REDIS_URL`: Redis when it is set (trimmed), memory when it is not. */
export function storeFor(redisUrl: string | undefined, warn: Warn): CounterStore {
  const url = (redisUrl ?? "").trim();
  return url === "" ? new MemoryStore() : new RedisStore(url, warn);
}
