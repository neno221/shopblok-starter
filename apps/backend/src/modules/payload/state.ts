import { Redis } from "ioredis";

import type { BulkSyncStatus, SyncRun } from "./service";

/**
 * Shared state for the Medusa → Payload sync (`LOG-18`, `ARCH-06`): stores the last completed
 * reconcile/bulk run and any in-flight bulk sync status in Redis so server and worker processes
 * (`MEDUSA_WORKER_MODE=server` / `worker`) agree on Settings → Payload. Falls back cleanly to
 * process-local memory when `REDIS_URL` is unset (dev/tests) or when Redis is temporarily
 * unreachable.
 */

export const LAST_RUN_REDIS_KEY = "shopblok:payload-sync:last-run";
export const STATUS_REDIS_KEY = "shopblok:payload-sync:status";

/** How long a `queued` or `running` bulk status lives before a crashed worker's entry expires. */
export const STATUS_TTL_MS = 15 * 60 * 1_000;
/** How long `lastRun` stays in Redis. */
const LAST_RUN_TTL_SECONDS = 30 * 24 * 60 * 60;
const FIRST_CONNECT_WAIT_MS = 1_000;
const WARN_EVERY_MS = 60_000;

export const IDLE_STATUS: BulkSyncStatus = {
  state: "idle",
  runId: null,
  startedAt: null,
};

export interface SyncStateStore {
  getLastRun(): Promise<SyncRun | null>;
  setLastRun(run: SyncRun): Promise<void>;
  getStatus(): Promise<BulkSyncStatus>;
  setStatus(status: BulkSyncStatus, ttlMs?: number): Promise<void>;
  clearStatus(runId?: string): Promise<void>;
  close(): Promise<void>;
}

type Warn = (message: string) => void;

function throttledWarn(warn: Warn, now: () => number = Date.now): Warn {
  let last = -Infinity;
  return (message) => {
    const at = now();
    if (at - last < WARN_EVERY_MS) return;
    last = at;
    warn(message);
  };
}

function isSyncRun(value: unknown): value is SyncRun {
  if (value === null || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    (candidate.kind === "reconcile" || candidate.kind === "bulk") &&
    typeof candidate.startedAt === "string" &&
    typeof candidate.finishedAt === "string" &&
    candidate.collections !== null &&
    typeof candidate.collections === "object" &&
    Array.isArray(candidate.errors)
  );
}

function isBulkSyncStatus(value: unknown): value is BulkSyncStatus {
  if (value === null || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    (candidate.state === "idle" || candidate.state === "queued" || candidate.state === "running") &&
    (candidate.runId === null || typeof candidate.runId === "string") &&
    (candidate.startedAt === null || typeof candidate.startedAt === "string")
  );
}

/** Process-local fallback store: used in dev/tests without `REDIS_URL`, and on Redis outages. */
export class MemorySyncStateStore implements SyncStateStore {
  #lastRun: SyncRun | null = null;
  #status: { value: BulkSyncStatus; expiresAt: number } | null = null;

  constructor(private readonly now: () => number = Date.now) {}

  async getLastRun(): Promise<SyncRun | null> {
    return this.#lastRun;
  }

  async setLastRun(run: SyncRun): Promise<void> {
    this.#lastRun = run;
  }

  async getStatus(): Promise<BulkSyncStatus> {
    if (this.#status === null) return { ...IDLE_STATUS };
    if (this.#status.expiresAt <= this.now()) {
      this.#status = null;
      return { ...IDLE_STATUS };
    }
    return { ...this.#status.value };
  }

  async setStatus(status: BulkSyncStatus, ttlMs: number = STATUS_TTL_MS): Promise<void> {
    if (status.state === "idle") {
      this.#status = null;
      return;
    }
    const px = Math.max(1, Math.floor(ttlMs));
    this.#status = { value: { ...status }, expiresAt: this.now() + px };
  }

  async clearStatus(runId?: string): Promise<void> {
    if (runId !== undefined && this.#status?.value.runId !== runId) return;
    this.#status = null;
  }

  async close(): Promise<void> {
    // Nothing to close.
  }
}

/** Atomically deletes `STATUS_REDIS_KEY` only when absent/corrupt or its `runId` matches `ARGV[1]`. */
const CLEAR_STATUS_IF_RUN_SCRIPT = `
local raw = redis.call("GET", KEYS[1])
if not raw then
  return 0
end
local ok, parsed = pcall(cjson.decode, raw)
if (not ok) or type(parsed) ~= "table" or parsed.runId == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

/**
 * Redis-backed store with in-memory fallback on connection outages. Uses its own non-blocking
 * ioredis connection (`enableOfflineQueue: false`) so a Redis hiccup never stalls sync writes or
 * Settings → Payload reads.
 */
export class RedisSyncStateStore implements SyncStateStore {
  readonly #client: Redis;
  readonly #fallback = new MemorySyncStateStore();
  readonly #warn: Warn;
  readonly #firstConnection: Promise<void>;
  #settled = false;

  constructor(url: string, warn: Warn) {
    this.#warn = throttledWarn(warn);
    this.#client = new Redis(url, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
      commandTimeout: 2_000,
      retryStrategy: (times) => Math.min(times * 200, 5_000),
      enableReadyCheck: false,
    });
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

  async #ready(): Promise<boolean> {
    if (!this.#settled && !this.#usable()) {
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        this.#firstConnection,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, FIRST_CONNECT_WAIT_MS);
        }),
      ]);
      clearTimeout(timer);
    }
    if (this.#usable()) return true;
    if (this.#settled) {
      this.#unreachable(new Error(`connection ${this.#client.status}`));
    }
    return false;
  }

  #unreachable(error: unknown): void {
    const reason = error instanceof Error ? error.message : String(error);
    this.#warn(
      `payload-sync: Redis state store unreachable (${reason}); using process-local state`,
    );
  }

  async getLastRun(): Promise<SyncRun | null> {
    if (await this.#ready()) {
      try {
        const raw = await this.#client.get(LAST_RUN_REDIS_KEY);
        if (raw === null) return this.#fallback.getLastRun();
        const parsed: unknown = JSON.parse(raw);
        if (isSyncRun(parsed)) {
          await this.#fallback.setLastRun(parsed);
          return parsed;
        }
      } catch (error) {
        this.#unreachable(error);
      }
    }
    return this.#fallback.getLastRun();
  }

  async setLastRun(run: SyncRun): Promise<void> {
    await this.#fallback.setLastRun(run);
    if (await this.#ready()) {
      try {
        await this.#client.set(LAST_RUN_REDIS_KEY, JSON.stringify(run), "EX", LAST_RUN_TTL_SECONDS);
      } catch (error) {
        this.#unreachable(error);
      }
    }
  }

  async getStatus(): Promise<BulkSyncStatus> {
    if (await this.#ready()) {
      try {
        const raw = await this.#client.get(STATUS_REDIS_KEY);
        if (raw === null) {
          await this.#fallback.clearStatus();
          return { ...IDLE_STATUS };
        }
        const parsed: unknown = JSON.parse(raw);
        if (isBulkSyncStatus(parsed)) return parsed;
        return { ...IDLE_STATUS };
      } catch (error) {
        this.#unreachable(error);
      }
    }
    return this.#fallback.getStatus();
  }

  async setStatus(status: BulkSyncStatus, ttlMs: number = STATUS_TTL_MS): Promise<void> {
    const px = Math.max(1, Math.floor(ttlMs));
    await this.#fallback.setStatus(status, px);
    if (await this.#ready()) {
      try {
        if (status.state === "idle") {
          await this.#client.del(STATUS_REDIS_KEY);
        } else {
          await this.#client.set(STATUS_REDIS_KEY, JSON.stringify(status), "PX", px);
        }
      } catch (error) {
        this.#unreachable(error);
      }
    }
  }

  async clearStatus(runId?: string): Promise<void> {
    await this.#fallback.clearStatus(runId);
    if (await this.#ready()) {
      try {
        if (runId === undefined) {
          await this.#client.del(STATUS_REDIS_KEY);
          return;
        }
        await this.#client.eval(CLEAR_STATUS_IF_RUN_SCRIPT, 1, STATUS_REDIS_KEY, runId);
      } catch (error) {
        this.#unreachable(error);
      }
    }
  }

  async close(): Promise<void> {
    this.#client.disconnect();
  }
}

export function createSyncStateStore(redisUrl: string | undefined, warn: Warn): SyncStateStore {
  const trimmed = (redisUrl ?? "").trim();
  return trimmed === "" ? new MemorySyncStateStore() : new RedisSyncStateStore(trimmed, warn);
}
