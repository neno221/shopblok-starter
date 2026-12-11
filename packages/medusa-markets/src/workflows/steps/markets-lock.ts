import { randomUUID } from "node:crypto";

import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";

import { acquireMarketsLock, releaseMarketsLock } from "../../lib/store";

type LockHold = { ownerId: string };

/**
 * Acquires the workflow-spanning markets lock (`MARKETS_LOCK_KEY`) with a unique `ownerId` so
 * planning, persistence, `setDefaultRegionStep`, event emission, and any compensations execute
 * serially without releasing the lock between steps (`M3`). Its compensation releases the lock
 * on failure once all downstream steps have finished compensating.
 */
export const acquireMarketsLockStep = createStep(
  "acquire-markets-lock",
  async (_input: undefined, { container }) => {
    const ownerId = randomUUID();
    await acquireMarketsLock(container, ownerId);
    return new StepResponse<LockHold, LockHold>({ ownerId }, { ownerId });
  },
  async (hold: LockHold | undefined, { container }) => {
    if (!hold?.ownerId) return;
    try {
      await releaseMarketsLock(container, hold.ownerId);
    } catch (error) {
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER, {
        allowUnregistered: true,
      }) as { warn?: (message: string) => void } | undefined;
      logger?.warn?.(
        `medusa-markets: could not release lock during compensation: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  },
);

/**
 * Releases the workflow-spanning markets lock at the end of a successful save (`M3`).
 * Swallows transient release errors (the lock expires via TTL) so a post-commit release hiccup
 * cannot trigger a spurious rollback of already-committed rows.
 */
export const releaseMarketsLockStep = createStep(
  "release-markets-lock",
  async (input: LockHold, { container }) => {
    let released = false;
    try {
      released = await releaseMarketsLock(container, input.ownerId);
    } catch (error) {
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER, {
        allowUnregistered: true,
      }) as { warn?: (message: string) => void } | undefined;
      logger?.warn?.(
        `medusa-markets: could not release lock after commit: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    return new StepResponse({ released });
  },
);
