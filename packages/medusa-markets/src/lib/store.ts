import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

import type { ILockingModule, MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";

import type MarketsModuleService from "../modules/markets/service";
import type { CountryRow, LanguageRow, SettingsRow, Snapshot } from "./types";

/**
 * Serialized, transactional writes to the module's rows, and their atomic undo (`LOG-14`, `M3`).
 * `acquireMarketsLock` / `releaseMarketsLock` hold `MARKETS_LOCK_KEY` across an entire workflow
 * (`saveMarketCountryWorkflow` / `saveMarketSettingsWorkflow`, including `setDefaultRegionStep`
 * and compensations) via `Modules.LOCKING` (with an owner-tracked in-process mutex fallback when
 * `Modules.LOCKING` is unregistered); `write` delegates to `service.saveMarkets` (one transaction
 * guarded by `pg_advisory_xact_lock`, returning the pre-write `Snapshot` with `createdId`);
 * `restore` delegates to `service.restoreMarkets` (one transaction guarded by
 * `pg_advisory_xact_lock`, deleting only the newly created `settingsId`).
 */

export const MARKETS_LOCK_KEY = "shopblok:markets";
export const MARKETS_LOCK_TTL_SECONDS = 30;
export const MARKETS_LOCK_TIMEOUT_MS = 15_000;
const MARKETS_LOCK_RETRY_MS = 50;

type LockResolver = Pick<MedusaContainer, "resolve"> & {
  hasRegistration?: (key: string) => boolean;
};

let localOwner: string | null = null;
const localWaiters: Array<() => void> = [];

function resolveLocking(container: LockResolver): ILockingModule | undefined {
  if (
    typeof container.hasRegistration === "function" &&
    !container.hasRegistration(Modules.LOCKING)
  ) {
    return undefined;
  }
  const locking = container.resolve(Modules.LOCKING, { allowUnregistered: true }) as
    Partial<ILockingModule> | undefined;
  if (typeof locking?.acquire === "function" && typeof locking?.release === "function") {
    return locking as ILockingModule;
  }
  return typeof locking?.execute === "function" ? (locking as ILockingModule) : undefined;
}

async function acquireLocalLock(ownerId: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (localOwner !== null) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        `Timed out acquiring local markets lock (${MARKETS_LOCK_KEY})`,
      );
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const wake = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        const index = localWaiters.indexOf(wake);
        if (index >= 0) localWaiters.splice(index, 1);
        wake();
      }, remaining);
      localWaiters.push(wake);
    });
  }
  localOwner = ownerId;
}

function releaseLocalLock(ownerId: string): boolean {
  if (localOwner !== ownerId) return false;
  localOwner = null;
  localWaiters.shift()?.();
  return true;
}

/**
 * Acquires the workflow-spanning markets lock under `ownerId` (`M3`), polling `Modules.LOCKING`
 * until `timeoutMs` elapses (or waiting on the owner-tracked in-process mutex when unregistered).
 */
export async function acquireMarketsLock(
  container: LockResolver,
  ownerId: string,
  options?: { timeoutMs?: number; ttlSeconds?: number; retryMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? MARKETS_LOCK_TIMEOUT_MS;
  const ttlSeconds = options?.ttlSeconds ?? MARKETS_LOCK_TTL_SECONDS;
  const retryMs = options?.retryMs ?? MARKETS_LOCK_RETRY_MS;
  const locking = resolveLocking(container);
  if (locking && typeof locking.acquire === "function") {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      try {
        await locking.acquire(MARKETS_LOCK_KEY, { expire: ttlSeconds, ownerId });
        return;
      } catch (error) {
        if (Date.now() >= deadline) throw error;
      }
      await delay(retryMs);
    }
  }
  await acquireLocalLock(ownerId, timeoutMs);
}

/** Releases the workflow-spanning markets lock held by `ownerId` (`M3`). */
export async function releaseMarketsLock(
  container: LockResolver,
  ownerId: string,
): Promise<boolean> {
  const locking = resolveLocking(container);
  if (locking && typeof locking.release === "function") {
    return locking.release(MARKETS_LOCK_KEY, { ownerId });
  }
  return releaseLocalLock(ownerId);
}

/**
 * Runs `run` while holding `MARKETS_LOCK_KEY` (uses `Modules.LOCKING` when registered, or the
 * owner-tracked in-process mutex when unregistered).
 */
export async function withMarketsLock<T>(
  container: LockResolver,
  run: () => Promise<T>,
): Promise<T> {
  const locking = resolveLocking(container);
  if (locking && typeof locking.execute === "function" && typeof locking.acquire !== "function") {
    return locking.execute(MARKETS_LOCK_KEY, run, {
      timeout: Math.ceil(MARKETS_LOCK_TIMEOUT_MS / 1_000),
      expire: MARKETS_LOCK_TTL_SECONDS,
    });
  }
  const ownerId = randomUUID();
  await acquireMarketsLock(container, ownerId);
  try {
    return await run();
  } finally {
    await releaseMarketsLock(container, ownerId);
  }
}

/**
 * Snapshots and writes the rows of one save in one `pg_advisory_xact_lock`-guarded transaction
 * (`service.saveMarkets`), returning the pre-write `Snapshot` for compensation.
 */
export async function write(
  service: MarketsModuleService,
  rows: { countries?: CountryRow[]; languages?: LanguageRow[]; settings?: SettingsRow },
): Promise<Snapshot> {
  return service.saveMarkets(rows);
}

/**
 * Restores a pre-write `Snapshot` in one `pg_advisory_xact_lock`-guarded transaction
 * (`service.restoreMarkets`), deleting only `before.settings.createdId` when no settings row
 * existed previously.
 */
export async function restore(service: MarketsModuleService, before: Snapshot): Promise<void> {
  await service.restoreMarkets(before);
}
