import type { ILockingModule, MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

import type MarketsModuleService from "../modules/markets/service";
import type { CountryRow, LanguageRow, SettingsRow, Snapshot } from "./types";

/**
 * Serialized, transactional writes to the module's rows, and their atomic undo (`LOG-14`).
 * `withMarketsLock` serializes plan + snapshot + write (and compensation) across processes via
 * `Modules.LOCKING`; `write` delegates to `service.saveMarkets` (one transaction guarded by
 * `pg_advisory_xact_lock`, returning the pre-write `Snapshot` with `createdId`); `restore`
 * delegates to `service.restoreMarkets` (one transaction guarded by `pg_advisory_xact_lock`,
 * deleting only the newly created `settingsId`).
 */

export const MARKETS_LOCK_KEY = "shopblok:markets";

type LockResolver = Pick<MedusaContainer, "resolve"> & {
  hasRegistration?: (key: string) => boolean;
};

let localQueue: Promise<void> = Promise.resolve();

function resolveLocking(container: LockResolver): ILockingModule | undefined {
  if (
    typeof container.hasRegistration === "function" &&
    !container.hasRegistration(Modules.LOCKING)
  ) {
    return undefined;
  }
  const locking = container.resolve(Modules.LOCKING, { allowUnregistered: true }) as
    Partial<ILockingModule> | undefined;
  return typeof locking?.execute === "function" ? (locking as ILockingModule) : undefined;
}

/**
 * Serializes all market planning, snapshotting, writes, and compensations under `Modules.LOCKING`
 * (falling back to an in-process queue when `Modules.LOCKING` is unregistered in unit tests).
 */
export async function withMarketsLock<T>(
  container: LockResolver,
  run: () => Promise<T>,
): Promise<T> {
  const locking = resolveLocking(container);
  if (locking !== undefined) {
    return locking.execute(MARKETS_LOCK_KEY, run, { timeout: 15, expire: 30 });
  }
  const previous = localQueue;
  let release!: () => void;
  localQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await run();
  } finally {
    release();
  }
}

export async function snapshot(
  service: MarketsModuleService,
  touched: { countries: string[]; languages: string[]; settings: boolean },
): Promise<Snapshot> {
  const [countries, languages, settings] = await Promise.all([
    service.readCountries(),
    service.readLanguages(),
    service.listMarketSettings({}, { take: 1, order: { created_at: "ASC" } }),
  ]);
  return {
    countries: Object.fromEntries(
      touched.countries.map((code) => [code, countries.find((row) => row.code === code) ?? null]),
    ),
    languages: Object.fromEntries(
      touched.languages.map((code) => [code, languages.find((row) => row.code === code) ?? null]),
    ),
    settings: touched.settings
      ? {
          row: settings[0]
            ? {
                primary_country: settings[0].primary_country ?? null,
                fallback_market: settings[0].fallback_market ?? null,
              }
            : null,
          createdId: null,
        }
      : null,
  };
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
