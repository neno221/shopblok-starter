import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";

import { invalidateMarketsCache } from "../../lib/cache";
import { planCountrySave, planSettingsSave } from "../../lib/checks";
import { MarketsRefused } from "../../lib/refusal";
import { loadState, marketsService } from "../../lib/state";
import { restore, write } from "../../lib/store";
import type {
  CountryRow,
  CountrySaveInput,
  LanguageRow,
  SettingsRow,
  SettingsSaveInput,
  Snapshot,
} from "../../lib/types";

export type MarketsWrite = {
  countries?: CountryRow[];
  languages?: LanguageRow[];
  settings?: SettingsRow;
};

/**
 * Atomically validates, snapshots, and writes one country's market settings while the workflow
 * holds `MARKETS_LOCK_KEY` (`LOG-14`, `M3`), with `pg_advisory_xact_lock` inside
 * `saveMarkets`/`restoreMarkets`. Its compensation restores the pre-write snapshot while the
 * workflow lock is still held. Both paths synchronously invalidate the `GET /store/markets` cache
 * (M9 T138, MF-1) so immediate reads never observe pre-write state before async events fire.
 */
export const saveMarketCountryStep = createStep(
  "save-market-country",
  async (input: CountrySaveInput, { container }) => {
    const state = await loadState(container);
    const plan = planCountrySave(state, input);
    if (plan.problems.length > 0) throw new MarketsRefused(plan.problems);
    const rows: MarketsWrite = {
      countries: [plan.country],
      languages: plan.newLanguages,
    };
    const before = await write(marketsService(container), rows);
    await invalidateMarketsCache(container);
    return new StepResponse(rows, before);
  },
  async (before: Snapshot | undefined, { container }) => {
    if (!before) return;
    await restore(marketsService(container), before);
    await invalidateMarketsCache(container);
  },
);

/**
 * Atomically validates, snapshots, and writes the shop-wide market settings while the workflow
 * holds `MARKETS_LOCK_KEY` (`LOG-14`, `M3`), with `pg_advisory_xact_lock` inside
 * `saveMarkets`/`restoreMarkets`. Its compensation restores the pre-write snapshot (deleting only
 * a newly created settings row) while the workflow lock is still held. Both paths synchronously
 * invalidate the `GET /store/markets` cache (M9 T138, MF-1).
 */
export const saveMarketSettingsStep = createStep(
  "save-market-settings",
  async (input: SettingsSaveInput, { container }) => {
    const state = await loadState(container);
    const plan = planSettingsSave(state, input);
    if (plan.problems.length > 0) throw new MarketsRefused(plan.problems);
    const rows: MarketsWrite = {
      settings: plan.settings,
      languages: plan.languages,
    };
    const before = await write(marketsService(container), rows);
    await invalidateMarketsCache(container);
    return new StepResponse({ rows, defaultRegionId: plan.defaultRegionId }, before);
  },
  async (before: Snapshot | undefined, { container }) => {
    if (!before) return;
    await restore(marketsService(container), before);
    await invalidateMarketsCache(container);
  },
);
