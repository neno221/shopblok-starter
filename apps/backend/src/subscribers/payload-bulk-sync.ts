import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import { message, PAYLOAD_BULK_SYNC_EVENT, payloadModule, reconcile } from "../lib/payload-sync";

/**
 * Worker-side handler for `POST /admin/payload/sync` (`ARCH-06`): runs full catalog reconciliation
 * asynchronously off the HTTP request path (on `medusa-worker` in split mode, or in-process in
 * `shared` mode) and clears the active run status once done. Never throws so a bulk failure is
 * recorded cleanly in `lastRun` instead of looping on event-bus retries.
 */
export default async function payloadBulkSync({
  event: { data },
  container,
}: SubscriberArgs<{ runId?: string; startedAt?: string }>) {
  const payload = payloadModule(container);
  if (payload === undefined) return;
  const runId = typeof data?.runId === "string" && data.runId !== "" ? data.runId : undefined;
  try {
    await reconcile(container, { kind: "bulk", force: true, runId });
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`payload-sync: bulk sync failed unexpectedly: ${message(error)}`);
  } finally {
    await payload.clearSyncStatus(runId).catch(() => undefined);
  }
}

export const config: SubscriberConfig = {
  event: PAYLOAD_BULK_SYNC_EVENT,
};
