import { Modules } from "@medusajs/framework/utils";

import {
  acquireMarketsLock,
  MARKETS_LOCK_KEY,
  releaseMarketsLock,
  restore,
  withMarketsLock,
  write,
} from "../store";
import type { CountryRow, LanguageRow, SettingsRow, Snapshot } from "../types";
import MarketsModuleService, {
  MARKETS_ADVISORY_LOCK_KEY,
  MARKETS_ADVISORY_LOCK_NS,
} from "../../modules/markets/service";

/**
 * Unit tests for `LOG-14`:
 * - `saveMarkets` and `restoreMarkets` acquire `pg_advisory_xact_lock` inside one transaction.
 * - `saveMarkets` captures the pre-write `Snapshot` (including `createdId` only when creating a
 *   settings row).
 * - `restoreMarkets` restores changed rows and deletes ONLY `createdId` when `before.settings.row`
 *   is `null`, never clobbering pre-existing settings rows.
 * - `withMarketsLock` delegates to `Modules.LOCKING` (`shopblok:markets`) when available and
 *   serializes concurrent work cleanly when unregistered.
 */

type StoredRow<T> = T & { id: string; created_at: Date };

function makeInMemoryService() {
  const countries: StoredRow<CountryRow>[] = [];
  const languages: StoredRow<LanguageRow>[] = [];
  const settings: StoredRow<SettingsRow>[] = [];
  const executedSql: { query: string; params?: unknown[] }[] = [];
  let seq = 1;

  const transactionManager = {
    execute: jest.fn(async (query: string, params?: unknown[]) => {
      executedSql.push({ query, params });
      return [];
    }),
  };

  // Construct an instance without booting MikroORM, wiring the CRUD methods used by
  // `saveMarkets_` and `restoreMarkets_` directly against the in-memory tables.
  const service = Object.create(MarketsModuleService.prototype) as MarketsModuleService & {
    saveMarkets_: (rows: unknown, ctx?: unknown) => Promise<Snapshot>;
    restoreMarkets_: (before: Snapshot, ctx?: unknown) => Promise<void>;
  };

  const ctx = { transactionManager };
  const listAll = <T>(rows: StoredRow<T>[], filter: Record<string, unknown> = {}) =>
    rows.filter((row) =>
      Object.entries(filter).every(([k, v]) => (row as Record<string, unknown>)[k] === v),
    );

  Object.assign(service, {
    listMarketCountries: jest.fn(async (filter: Record<string, unknown> = {}) =>
      listAll(countries, filter).map((r) => ({ ...r, languages: [...r.languages] })),
    ),
    createMarketCountries: jest.fn(async (row: CountryRow) => {
      const created = {
        ...row,
        languages: [...row.languages],
        id: `mc_${seq++}`,
        created_at: new Date(),
      };
      countries.push(created);
      return created;
    }),
    updateMarketCountries: jest.fn(async (row: CountryRow & { id: string }) => {
      const existing = countries.find((c) => c.id === row.id)!;
      Object.assign(existing, row, { languages: [...row.languages] });
      return existing;
    }),
    deleteMarketCountries: jest.fn(async (filter: { code: string }) => {
      const idx = countries.findIndex((c) => c.code === filter.code);
      if (idx >= 0) countries.splice(idx, 1);
    }),

    listMarketLanguages: jest.fn(async (filter: Record<string, unknown> = {}) =>
      listAll(languages, filter).map((r) => ({ ...r })),
    ),
    createMarketLanguages: jest.fn(async (row: LanguageRow) => {
      const created = { ...row, id: `ml_${seq++}`, created_at: new Date() };
      languages.push(created);
      return created;
    }),
    updateMarketLanguages: jest.fn(async (row: LanguageRow & { id: string }) => {
      const existing = languages.find((l) => l.id === row.id)!;
      Object.assign(existing, row);
      return existing;
    }),
    deleteMarketLanguages: jest.fn(async (filter: { code: string }) => {
      const idx = languages.findIndex((l) => l.code === filter.code);
      if (idx >= 0) languages.splice(idx, 1);
    }),

    listMarketSettings: jest.fn(async () => settings.map((r) => ({ ...r }))),
    createMarketSettings: jest.fn(async (row: SettingsRow) => {
      const created = { ...row, id: `ms_${seq++}`, created_at: new Date() };
      settings.push(created);
      return created;
    }),
    updateMarketSettings: jest.fn(async (row: SettingsRow & { id: string }) => {
      const existing = settings.find((s) => s.id === row.id)!;
      Object.assign(existing, row);
      return existing;
    }),
    deleteMarketSettings: jest.fn(async (ids: string[]) => {
      for (const id of ids) {
        const idx = settings.findIndex((s) => s.id === id);
        if (idx >= 0) settings.splice(idx, 1);
      }
    }),

    // Bypass Medusa's @InjectManager/@InjectTransactionManager decorators in pure unit tests,
    // invoking the protected transactional methods directly with our mock transactionManager.
    saveMarkets: jest.fn(async (rows: unknown) => service.saveMarkets_(rows, ctx)),
    restoreMarkets: jest.fn(async (before: Snapshot) => service.restoreMarkets_(before, ctx)),
  });

  return { service, countries, languages, settings, executedSql, transactionManager };
}

describe("medusa-markets store & transactional restoreMarkets (LOG-14)", () => {
  it("acquires pg_advisory_xact_lock on saveMarkets and restoreMarkets and returns pre-write snapshot", async () => {
    const { service, countries, languages, settings, executedSql } = makeInMemoryService();

    const firstSnapshot = await write(service, {
      languages: [{ code: "en", medusa_locale: "en-US", html_lang: null, rank: 0 }],
      countries: [
        {
          code: "us",
          enabled: true,
          languages: ["en"],
          domain: "shop.example.com",
          time_zone: "America/New_York",
          rank: 0,
        },
      ],
      settings: { primary_country: "us", fallback_market: "en-us" },
    });

    expect(executedSql[0]).toEqual({
      query: "SELECT pg_advisory_xact_lock(?, ?)",
      params: [MARKETS_ADVISORY_LOCK_NS, MARKETS_ADVISORY_LOCK_KEY],
    });
    expect(firstSnapshot).toEqual({
      countries: { us: null },
      languages: { en: null },
      settings: { row: null, createdId: settings[0]!.id },
    });
    expect(countries).toHaveLength(1);
    expect(languages).toHaveLength(1);
    expect(settings).toHaveLength(1);

    // Restoring removes only what that save created.
    await restore(service, firstSnapshot);
    expect(executedSql).toHaveLength(2);
    expect(countries).toHaveLength(0);
    expect(languages).toHaveLength(0);
    expect(settings).toHaveLength(0);
  });

  it("never deletes pre-existing settings rows when restoring a snapshot with row: null (LOG-14)", async () => {
    const { service, settings } = makeInMemoryService();
    // Simulate a pre-existing settings row plus one created by a failed save.
    settings.push({
      id: "ms_existing",
      primary_country: "cy",
      fallback_market: "en-us",
      created_at: new Date("2026-01-01T00:00:00Z"),
    });
    settings.push({
      id: "ms_created_by_failed_save",
      primary_country: "de",
      fallback_market: "de-de",
      created_at: new Date("2026-01-02T00:00:00Z"),
    });

    await restore(service, {
      countries: {},
      languages: {},
      settings: { row: null, createdId: "ms_created_by_failed_save" },
    });

    // Only `ms_created_by_failed_save` is deleted; `ms_existing` survives untouched!
    expect(settings.map((s) => s.id)).toEqual(["ms_existing"]);

    // And a snapshot with `row: null, createdId: null` deletes nothing at all.
    await restore(service, {
      countries: {},
      languages: {},
      settings: { row: null, createdId: null },
    });
    expect(settings.map((s) => s.id)).toEqual(["ms_existing"]);
  });

  it("restores prior values for updated countries, languages, and settings in one locked pass", async () => {
    const { service, countries, languages, settings } = makeInMemoryService();
    await write(service, {
      languages: [{ code: "de", medusa_locale: "de-DE", html_lang: null, rank: 1 }],
      countries: [
        {
          code: "de",
          enabled: true,
          languages: ["de"],
          domain: null,
          time_zone: "Europe/Berlin",
          rank: 1,
        },
      ],
      settings: { primary_country: "de", fallback_market: "de-de" },
    });

    const beforeUpdate = await write(service, {
      languages: [{ code: "de", medusa_locale: "de-DE", html_lang: "de-CH", rank: 1 }],
      countries: [
        {
          code: "de",
          enabled: true,
          languages: ["de"],
          domain: "shop.example.de",
          time_zone: "Europe/Zurich",
          rank: 1,
        },
      ],
      settings: { primary_country: "de", fallback_market: "en-us" },
    });
    expect(beforeUpdate.settings).toEqual({
      row: { primary_country: "de", fallback_market: "de-de" },
      createdId: null,
    });

    await restore(service, beforeUpdate);
    expect(countries[0]).toMatchObject({ domain: null, time_zone: "Europe/Berlin" });
    expect(languages[0]).toMatchObject({ html_lang: null });
    expect(settings[0]).toMatchObject({ primary_country: "de", fallback_market: "de-de" });
  });

  it("serializes via Modules.LOCKING when registered and via in-process mutex when unregistered", async () => {
    const execute = jest.fn(async (_key: string, fn: () => Promise<string>) => fn());
    const withLocking = {
      hasRegistration: (key: string) => key === Modules.LOCKING,
      resolve: (key: string) => (key === Modules.LOCKING ? { execute } : undefined),
    };
    const result = await withMarketsLock(withLocking as never, async () => "ok");
    expect(result).toBe("ok");
    expect(execute).toHaveBeenCalledWith(MARKETS_LOCK_KEY, expect.any(Function), {
      timeout: 15,
      expire: 30,
    });

    // Without Modules.LOCKING, concurrent critical sections still never overlap.
    const withoutLocking = {
      hasRegistration: () => false,
      resolve: () => undefined,
    };
    const events: string[] = [];
    await Promise.all([
      withMarketsLock(withoutLocking as never, async () => {
        events.push("start-1");
        await new Promise((resolve) => setTimeout(resolve, 20));
        events.push("end-1");
      }),
      withMarketsLock(withoutLocking as never, async () => {
        events.push("start-2");
        events.push("end-2");
      }),
    ]);
    expect(events).toEqual(["start-1", "end-1", "start-2", "end-2"]);
  });

  it("acquires/retries and releases workflow-spanning lock with ownerId via Modules.LOCKING and local fallback (M3)", async () => {
    let attempts = 0;
    const acquire = jest.fn(async () => {
      attempts++;
      if (attempts === 1) throw new Error("lock busy");
    });
    const release = jest.fn(async () => true);
    const withLocking = {
      hasRegistration: (key: string) => key === Modules.LOCKING,
      resolve: (key: string) => (key === Modules.LOCKING ? { acquire, release } : undefined),
    };

    await acquireMarketsLock(withLocking as never, "owner_1", {
      timeoutMs: 1_000,
      ttlSeconds: 30,
      retryMs: 5,
    });
    expect(acquire).toHaveBeenCalledTimes(2);
    expect(acquire).toHaveBeenLastCalledWith(MARKETS_LOCK_KEY, {
      expire: 30,
      ownerId: "owner_1",
    });
    expect(await releaseMarketsLock(withLocking as never, "owner_1")).toBe(true);
    expect(release).toHaveBeenCalledWith(MARKETS_LOCK_KEY, { ownerId: "owner_1" });

    // Local fallback enforces ownerId so a foreign caller cannot prematurely release.
    const withoutLocking = {
      hasRegistration: () => false,
      resolve: () => undefined,
    };
    await acquireMarketsLock(withoutLocking as never, "local_a");
    expect(await releaseMarketsLock(withoutLocking as never, "wrong_owner")).toBe(false);
    expect(await releaseMarketsLock(withoutLocking as never, "local_a")).toBe(true);
  });

  it("times out cleanly when Modules.LOCKING or local fallback stays busy and always releases on callback error (GAP-05)", async () => {
    const busyLocking = {
      hasRegistration: (key: string) => key === Modules.LOCKING,
      resolve: (key: string) =>
        key === Modules.LOCKING
          ? {
              acquire: jest.fn(async () => {
                throw new Error("still busy");
              }),
              release: jest.fn(async () => true),
            }
          : undefined,
    };

    await expect(
      acquireMarketsLock(busyLocking as never, "owner_timeout", {
        timeoutMs: 15,
        ttlSeconds: 5,
        retryMs: 5,
      }),
    ).rejects.toThrow("still busy");

    // Local fallback: second caller times out with CONFLICT while first holds it, then succeeds
    // once first releases.
    const withoutLocking = {
      hasRegistration: () => false,
      resolve: () => undefined,
    };
    await acquireMarketsLock(withoutLocking as never, "holder_1");
    try {
      await expect(
        acquireMarketsLock(withoutLocking as never, "waiter_2", { timeoutMs: 15 }),
      ).rejects.toMatchObject({ type: "conflict" });
    } finally {
      expect(await releaseMarketsLock(withoutLocking as never, "holder_1")).toBe(true);
    }

    // `withMarketsLock` releases the lock even when the critical section throws.
    await expect(
      withMarketsLock(withoutLocking as never, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect(await withMarketsLock(withoutLocking as never, async () => "recovered")).toBe(
      "recovered",
    );

    // Same release-on-throw guarantee for Modules.LOCKING `acquire`/`release`.
    const release = jest.fn(async () => true);
    const acquire = jest.fn(async () => undefined);
    const withAcquireRelease = {
      hasRegistration: (key: string) => key === Modules.LOCKING,
      resolve: (key: string) => (key === Modules.LOCKING ? { acquire, release } : undefined),
    };
    await expect(
      withMarketsLock(withAcquireRelease as never, async () => {
        throw new Error("module-boom");
      }),
    ).rejects.toThrow("module-boom");
    expect(acquire).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
  });
});
