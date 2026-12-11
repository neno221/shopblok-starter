import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import {
  createPayloadJobsTick,
  MAINTENANCE_PAYLOAD_QUEUE,
  MAINTENANCE_TICK_TIMEOUT_MS,
} from "../lib/payload-jobs";

/** One tick for the process's life, isolated from scheduled publishing's failure log. */
const tick = createPayloadJobsTick({
  queue: MAINTENANCE_PAYLOAD_QUEUE,
  timeoutMs: MAINTENANCE_TICK_TIMEOUT_MS,
  label: "payload-maintenance-tick",
});

/**
 * Every 5 minutes (M9 T138, ARCH-04): runs Payload's isolated `"maintenance"` queue
 * (`GET /api/payload-jobs/run?queue=maintenance`, e.g. batched `consent-retention`) separately from
 * the 1-minute `"default"` scheduled-publishing tick (`payload-jobs-tick.ts`) so slow cleanup jobs
 * never delay scheduled publishes.
 */
export default async function payloadMaintenanceTick(container: MedusaContainer) {
  await tick(process.env, container.resolve(ContainerRegistrationKeys.LOGGER));
}

export const config = {
  name: "payload-maintenance-tick",
  schedule: "*/5 * * * *",
};
