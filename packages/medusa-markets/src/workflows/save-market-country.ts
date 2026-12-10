import { emitEventStep } from "@medusajs/medusa/core-flows";
import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk";

import type { CountrySaveInput } from "../lib/types";
import { saveMarketCountryStep } from "./steps/write-markets";

/** Emitted after every save; the backend's revalidation subscriber listens (D94, T75). */
export const MARKETS_UPDATED_EVENT = "shopblok.markets.updated";

/**
 * Saves one country's market settings (D91, M9 LOG-14): whether it is open, its languages (the
 * default first), time zone and domain. Planning, snapshotting, and persistence run atomically
 * under `Modules.LOCKING` + `pg_advisory_xact_lock`, with transactional compensation, followed by
 * `shopblok.markets.updated`.
 */
export const saveMarketCountryWorkflow = createWorkflow(
  "save-market-country",
  function (input: CountrySaveInput) {
    const written = saveMarketCountryStep(input);
    const event = transform({ written }, ({ written }) => ({
      scope: "country",
      codes: (written.countries ?? []).map((row) => row.code),
    }));
    emitEventStep({ eventName: MARKETS_UPDATED_EVENT, data: event });
    return new WorkflowResponse(written);
  },
);
