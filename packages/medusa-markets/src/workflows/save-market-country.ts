import { emitEventStep } from "@medusajs/medusa/core-flows";
import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk";

import type { CountrySaveInput } from "../lib/types";
import { acquireMarketsLockStep, releaseMarketsLockStep } from "./steps/markets-lock";
import { saveMarketCountryStep } from "./steps/write-markets";

/** Emitted after every save; the backend's revalidation subscriber listens (D94, T75). */
export const MARKETS_UPDATED_EVENT = "shopblok.markets.updated";

/**
 * Saves one country's market settings (D91, M9 LOG-14 & M3): whether it is open, its languages
 * (the default first), time zone and domain. Holds `MARKETS_LOCK_KEY` continuously across
 * planning, persistence, `shopblok.markets.updated`, and any compensation.
 */
export const saveMarketCountryWorkflow = createWorkflow(
  "save-market-country",
  function (input: CountrySaveInput) {
    const lock = acquireMarketsLockStep();
    const lockedInput = transform({ input, lock }, ({ input }) => input);
    const written = saveMarketCountryStep(lockedInput);
    const event = transform({ written }, ({ written }) => ({
      scope: "country",
      codes: (written.countries ?? []).map((row) => row.code),
    }));
    const emitted = emitEventStep({ eventName: MARKETS_UPDATED_EVENT, data: event });
    const releaseInput = transform({ lock, emitted }, ({ lock }) => ({ ownerId: lock.ownerId }));
    const released = releaseMarketsLockStep(releaseInput);
    return new WorkflowResponse(transform({ written, released }, ({ written }) => written));
  },
);
