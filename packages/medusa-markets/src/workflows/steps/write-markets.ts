import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";

import { planCountrySave, planSettingsSave } from "../../lib/checks";
import { MarketsRefused } from "../../lib/refusal";
import { loadState, marketsService } from "../../lib/state";
import { restore, withMarketsLock, write } from "../../lib/store";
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
 * Atomically validates, snapshots, and writes one country's market settings under
 * `Modules.LOCKING` + `pg_advisory_xact_lock` (`LOG-14`), eliminating TOCTOU races between
 * planning and persistence. Its compensation restores the pre-write snapshot atomically.
 */
export const saveMarketCountryStep = createStep(
  "save-market-country",
  async (input: CountrySaveInput, { container }) => {
    const { rows, before } = await withMarketsLock(container, async () => {
      const state = await loadState(container);
      const plan = planCountrySave(state, input);
      if (plan.problems.length > 0) throw new MarketsRefused(plan.problems);
      const planned: MarketsWrite = {
        countries: [plan.country],
        languages: plan.newLanguages,
      };
      const snapshotBefore = await write(marketsService(container), planned);
      return { rows: planned, before: snapshotBefore };
    });
    return new StepResponse(rows, before);
  },
  async (before: Snapshot | undefined, { container }) => {
    if (!before) return;
    await withMarketsLock(container, () => restore(marketsService(container), before));
  },
);

/**
 * Atomically validates, snapshots, and writes the shop-wide market settings under
 * `Modules.LOCKING` + `pg_advisory_xact_lock` (`LOG-14`). Its compensation restores the pre-write
 * snapshot atomically (deleting only a newly created settings row).
 */
export const saveMarketSettingsStep = createStep(
  "save-market-settings",
  async (input: SettingsSaveInput, { container }) => {
    const { rows, defaultRegionId, before } = await withMarketsLock(container, async () => {
      const state = await loadState(container);
      const plan = planSettingsSave(state, input);
      if (plan.problems.length > 0) throw new MarketsRefused(plan.problems);
      const planned: MarketsWrite = {
        settings: plan.settings,
        languages: plan.languages,
      };
      const snapshotBefore = await write(marketsService(container), planned);
      return { rows: planned, defaultRegionId: plan.defaultRegionId, before: snapshotBefore };
    });
    return new StepResponse({ rows, defaultRegionId }, before);
  },
  async (before: Snapshot | undefined, { container }) => {
    if (!before) return;
    await withMarketsLock(container, () => restore(marketsService(container), before));
  },
);
