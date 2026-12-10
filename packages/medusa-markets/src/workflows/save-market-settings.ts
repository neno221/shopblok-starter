import { emitEventStep } from "@medusajs/medusa/core-flows";
import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk";

import type { SettingsSaveInput } from "../lib/types";
import { MARKETS_UPDATED_EVENT } from "./save-market-country";
import { acquireMarketsLockStep, releaseMarketsLockStep } from "./steps/markets-lock";
import { setDefaultRegionStep } from "./steps/set-default-region";
import { saveMarketSettingsStep } from "./steps/write-markets";

/**
 * Saves the shop-wide market settings (D91, M9 LOG-14 & M3): the primary country, the fallback
 * market and the language rows (the store locale each language uses, and its `<html lang>`).
 * Holds `MARKETS_LOCK_KEY` continuously from planning through `saveMarketSettingsStep`,
 * `setDefaultRegionStep`, `emitEventStep`, and any compensation so concurrent saves can never
 * desync `store.default_region_id` from `market_settings.primary_country`.
 */
export const saveMarketSettingsWorkflow = createWorkflow(
  "save-market-settings",
  function (input: SettingsSaveInput) {
    const lock = acquireMarketsLockStep();
    const lockedInput = transform({ input, lock }, ({ input }) => input);
    const saved = saveMarketSettingsStep(lockedInput);
    const region = transform({ saved }, ({ saved }) => ({
      regionId: saved.defaultRegionId,
      primaryCountry: saved.rows.settings?.primary_country ?? null,
    }));
    const regionUpdated = setDefaultRegionStep(region);
    const written = transform({ saved }, ({ saved }) => saved.rows);
    const event = transform({ written, regionUpdated }, ({ written }) => ({
      scope: "settings",
      languages: (written.languages ?? []).map((row) => row.code),
    }));
    const emitted = emitEventStep({ eventName: MARKETS_UPDATED_EVENT, data: event });
    const releaseInput = transform({ lock, emitted }, ({ lock }) => ({ ownerId: lock.ownerId }));
    const released = releaseMarketsLockStep(releaseInput);
    return new WorkflowResponse(transform({ written, released }, ({ written }) => written));
  },
);
