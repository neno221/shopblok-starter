import type { Context } from "@medusajs/framework/types";
import {
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaService,
} from "@medusajs/framework/utils";

import { buildMarketMap } from "../../lib/map";
import type { CountryRow, LanguageRow, MarketMap, SettingsRow, Snapshot } from "../../lib/types";
import MarketCountry from "./models/market-country";
import MarketLanguage from "./models/market-language";
import MarketSettings from "./models/market-settings";

/** The rows of one save. */
type MarketsWrite = {
  countries?: CountryRow[];
  languages?: LanguageRow[];
  settings?: SettingsRow;
};

type AdvisoryLockManager = {
  execute?: (query: string, params?: unknown[]) => Promise<unknown>;
};

/** Fixed two-int key for `pg_advisory_xact_lock` serializing all markets writes/restores (`LOG-14`). */
export const MARKETS_ADVISORY_LOCK_NS = 0x5342_4d4b; // "SBMK"
export const MARKETS_ADVISORY_LOCK_KEY = 1;

async function acquireMarketsAdvisoryLock(sharedContext: Context): Promise<void> {
  const manager = sharedContext.transactionManager as AdvisoryLockManager | undefined;
  if (typeof manager?.execute === "function") {
    await manager.execute("SELECT pg_advisory_xact_lock(?, ?)", [
      MARKETS_ADVISORY_LOCK_NS,
      MARKETS_ADVISORY_LOCK_KEY,
    ]);
  }
}

function toCountryRow(row: {
  code: string;
  enabled: boolean;
  languages?: string[] | null;
  domain?: string | null;
  time_zone?: string | null;
  rank?: number | null;
}): CountryRow {
  return {
    code: row.code,
    enabled: row.enabled,
    languages: [...(row.languages ?? [])],
    domain: row.domain ?? null,
    time_zone: row.time_zone ?? null,
    rank: row.rank ?? null,
  };
}

function toLanguageRow(row: {
  code: string;
  medusa_locale: string;
  html_lang?: string | null;
  rank?: number | null;
}): LanguageRow {
  return {
    code: row.code,
    medusa_locale: row.medusa_locale,
    html_lang: row.html_lang ?? null,
    rank: row.rank ?? null,
  };
}

/**
 * The `markets` module (D90). It holds only what Medusa has no field for: per country whether it
 * is open, its languages, domain and time zone; per language its Medusa locale and `<html lang>`;
 * and the shop-wide primary country and fallback market. The regions and the store's locales stay
 * Medusa's, and a module can't read another module's tables, so the service takes the countries
 * of the regions as an argument (`getMap`) and the workflows read them with Query.
 */
class MarketsModuleService extends MedusaService({
  MarketCountry,
  MarketLanguage,
  MarketSettings,
}) {
  /** Every country row, by code (the map orders them by `rank`, see `buildMarketMap`). */
  async readCountries(): Promise<CountryRow[]> {
    const rows = await this.listMarketCountries({}, { order: { code: "ASC" } });
    return rows.map(toCountryRow);
  }

  async readLanguages(): Promise<LanguageRow[]> {
    const rows = await this.listMarketLanguages({}, { order: { code: "ASC" } });
    return rows.map(toLanguageRow);
  }

  /** The single settings row; both fields are `null` while there is none. */
  async readSettings(): Promise<SettingsRow> {
    const [row] = await this.listMarketSettings({}, { take: 1, order: { created_at: "ASC" } });
    return {
      primary_country: row?.primary_country ?? null,
      fallback_market: row?.fallback_market ?? null,
    };
  }

  /**
   * Snapshots touched rows and writes the rows of one save in one database transaction guarded by
   * `pg_advisory_xact_lock` (`LOG-14`): the languages first (so a country never names a language
   * that has no row yet), then the countries, then the settings. Returns the pre-write `Snapshot`
   * (including `createdId` when a new settings row was created) so compensation can restore
   * atomically without clobbering pre-existing rows.
   */
  @InjectManager()
  async saveMarkets(
    rows: MarketsWrite,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<Snapshot> {
    return this.saveMarkets_(rows, sharedContext);
  }

  @InjectTransactionManager()
  protected async saveMarkets_(
    rows: MarketsWrite,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<Snapshot> {
    await acquireMarketsAdvisoryLock(sharedContext);

    const beforeCountries: Record<string, CountryRow | null> = {};
    const beforeLanguages: Record<string, LanguageRow | null> = {};
    let beforeSettings: Snapshot["settings"] = null;

    for (const row of rows.languages ?? []) {
      const [existing] = await this.listMarketLanguages(
        { code: row.code },
        { take: 1 },
        sharedContext,
      );
      if (!(row.code in beforeLanguages)) {
        beforeLanguages[row.code] = existing ? toLanguageRow(existing) : null;
      }
      if (existing) await this.updateMarketLanguages({ id: existing.id, ...row }, sharedContext);
      else await this.createMarketLanguages(row, sharedContext);
    }

    // One after the other, not in a batch. The map orders the countries by `rank`, then code, not
    // by when they were written (`buildMarketMap`).
    for (const row of rows.countries ?? []) {
      const [existing] = await this.listMarketCountries(
        { code: row.code },
        { take: 1 },
        sharedContext,
      );
      if (!(row.code in beforeCountries)) {
        beforeCountries[row.code] = existing ? toCountryRow(existing) : null;
      }
      if (existing) await this.updateMarketCountries({ id: existing.id, ...row }, sharedContext);
      else await this.createMarketCountries(row, sharedContext);
    }

    if (rows.settings) {
      const [existing] = await this.listMarketSettings(
        {},
        { take: 1, order: { created_at: "ASC" } },
        sharedContext,
      );
      if (existing) {
        beforeSettings = {
          row: {
            primary_country: existing.primary_country ?? null,
            fallback_market: existing.fallback_market ?? null,
          },
          createdId: null,
        };
        await this.updateMarketSettings({ id: existing.id, ...rows.settings }, sharedContext);
      } else {
        const created = await this.createMarketSettings(rows.settings, sharedContext);
        const createdId = Array.isArray(created)
          ? (created[0]?.id ?? null)
          : ((created as { id?: string } | undefined)?.id ?? null);
        beforeSettings = { row: null, createdId };
      }
    }

    return {
      countries: beforeCountries,
      languages: beforeLanguages,
      settings: beforeSettings,
    };
  }

  /**
   * Restores a pre-write `Snapshot` in one database transaction guarded by `pg_advisory_xact_lock`
   * (`LOG-14`). When `before.settings.row === null`, deletes ONLY `before.settings.createdId` so
   * pre-existing or concurrently created settings rows are never clobbered.
   */
  @InjectManager()
  async restoreMarkets(
    before: Snapshot,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    await this.restoreMarkets_(before, sharedContext);
  }

  @InjectTransactionManager()
  protected async restoreMarkets_(
    before: Snapshot,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    await acquireMarketsAdvisoryLock(sharedContext);

    for (const [code, row] of Object.entries(before.countries)) {
      if (row) {
        const [existing] = await this.listMarketCountries({ code }, { take: 1 }, sharedContext);
        if (existing) await this.updateMarketCountries({ id: existing.id, ...row }, sharedContext);
        else await this.createMarketCountries(row, sharedContext);
      } else {
        await this.deleteMarketCountries({ code }, sharedContext);
      }
    }

    for (const [code, row] of Object.entries(before.languages)) {
      if (row) {
        const [existing] = await this.listMarketLanguages({ code }, { take: 1 }, sharedContext);
        if (existing) await this.updateMarketLanguages({ id: existing.id, ...row }, sharedContext);
        else await this.createMarketLanguages(row, sharedContext);
      } else {
        await this.deleteMarketLanguages({ code }, sharedContext);
      }
    }

    if (before.settings) {
      if (before.settings.row) {
        const [existing] = await this.listMarketSettings(
          {},
          { take: 1, order: { created_at: "ASC" } },
          sharedContext,
        );
        if (existing) {
          await this.updateMarketSettings(
            { id: existing.id, ...before.settings.row },
            sharedContext,
          );
        } else {
          await this.createMarketSettings(before.settings.row, sharedContext);
        }
      } else if (before.settings.createdId) {
        await this.deleteMarketSettings([before.settings.createdId], sharedContext);
      }
    }
  }

  /** Whether the module holds any row yet: the seed fills it only while it holds none. */
  async isEmpty(): Promise<boolean> {
    const [countries, languages, settings] = await Promise.all([
      this.listMarketCountries({}, { take: 1 }),
      this.listMarketLanguages({}, { take: 1 }),
      this.listMarketSettings({}, { take: 1 }),
    ]);
    return countries.length + languages.length + settings.length === 0;
  }

  /**
   * The market map the storefront reads (`MarketMap`, `@shopblok/fixtures`): every country that
   * is in a region (`regionCountryCodes`, from Medusa's regions), with or without a row here (a
   * country without one is listed closed, D90). See `buildMarketMap` for the order and what is
   * left out.
   */
  async getMap(regionCountryCodes: Iterable<string>): Promise<MarketMap> {
    const [countries, languages, settings] = await Promise.all([
      this.readCountries(),
      this.readLanguages(),
      this.readSettings(),
    ]);
    return buildMarketMap({ countries, languages, settings, regionCountryCodes });
  }
}

export default MarketsModuleService;
