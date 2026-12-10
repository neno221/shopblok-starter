import { emitEventStep } from "@medusajs/medusa/core-flows";
import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk";

import type { SettingsSaveInput } from "../lib/types";
import { MARKETS_UPDATED_EVENT } from "./save-market-country";
import { setDefaultRegionStep } from "./steps/set-default-region";
import { saveMarketSettingsStep } from "./steps/write-markets";

/**
 * Saves the shop-wide market settings (D91, M9 LOG-14): the primary country, the fallback market
 * and the language rows (the store locale each language uses, and its `<html lang>`). Planning,
 * snapshotting, and persistence run atomically under `Modules.LOCKING` + `pg_advisory_xact_lock`,
 * then the store's `default_region_id` is updated and `shopblok.markets.updated` is emitted.
 */
export const saveMarketSettingsWorkflow = createWorkflow(
  "save-market-settings",
  function (input: SettingsSaveInput) {
    const saved = saveMarketSettingsStep(input);
    const region = transform({ saved }, ({ saved }) => ({ regionId: saved.defaultRegionId }));
    setDefaultRegionStep(region);
    const written = transform({ saved }, ({ saved }) => saved.rows);
    const event = transform({ written }, ({ written }) => ({
      scope: "settings",
      languages: (written.languages ?? []).map((row) => row.code),
    }));
    emitEventStep({ eventName: MARKETS_UPDATED_EVENT, data: event });
    return new WorkflowResponse(written);
  },
);
