import type { Payload, TaskConfig } from "payload";
import { CONSENT_RECORD_MONTHS } from "../collections/consent-records";

/** Isolated queue for maintenance jobs so retention never blocks scheduled publishing (M9 T138, ARCH-04). */
export const CONSENT_RETENTION_QUEUE = "maintenance";

/** Maximum expired consent records deleted per job invocation so each run stays bounded. */
export const CONSENT_RETENTION_BATCH_SIZE = 500;

/** The moment before which a consent record is deleted: 13 months before `now` (D145). */
export function retentionCutoff(now: Date): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - CONSENT_RECORD_MONTHS);
  return cutoff;
}

export type ConsentRetentionResult = {
  deleted: number;
  hasMore: boolean;
};

/**
 * Deletes up to `batchSize` consent records older than 13 months (oldest first) and reports
 * whether more expired records remain so the caller can re-queue another bounded pass (ARCH-04).
 */
export async function deleteExpiredConsentRecords(
  payload: Payload,
  now = new Date(),
  batchSize = CONSENT_RETENTION_BATCH_SIZE,
): Promise<ConsentRetentionResult> {
  const limit =
    Number.isFinite(batchSize) && batchSize >= 1
      ? Math.floor(batchSize)
      : CONSENT_RETENTION_BATCH_SIZE;
  const { docs } = await payload.find({
    collection: "consent-records",
    where: { createdAt: { less_than: retentionCutoff(now).toISOString() } },
    select: { createdAt: true },
    sort: "createdAt",
    limit: limit + 1,
    pagination: false,
    overrideAccess: true,
    depth: 0,
  });
  if (docs.length === 0) return { deleted: 0, hasMore: false };
  const hasMore = docs.length > limit;
  const ids = docs.slice(0, limit).map((doc) => doc.id);
  const { docs: deletedDocs } = await payload.delete({
    collection: "consent-records",
    where: { id: { in: ids } },
    overrideAccess: true,
    depth: 0,
  });
  return { deleted: deletedDocs.length, hasMore: hasMore && deletedDocs.length > 0 };
}

/**
 * M7 D145 (T109), M9 T138 (ARCH-04): the consent records' retention, a task on Payload's
 * `"maintenance"` queue so large cleanups never starve scheduled publishing on `"default"`.
 * Scheduled once a day (03:17 UTC); Medusa's worker runs one maintenance job per 5-minute tick
 * (`GET /api/payload-jobs/run?queue=maintenance&limit=1`). Each invocation deletes at most 500
 * rows and re-queues itself on `"maintenance"` while expired rows remain (unless another pending
 * runnable `consent-retention` job is already queued on `"maintenance"`).
 */
export const consentRetentionTask: TaskConfig<"consent-retention"> = {
  slug: "consent-retention",
  label: "Delete consent records older than 13 months",
  schedule: [{ cron: "17 3 * * *", queue: CONSENT_RETENTION_QUEUE }],
  outputSchema: [{ name: "deleted", type: "number", required: true }],
  handler: async ({ req }) => {
    const { deleted, hasMore } = await deleteExpiredConsentRecords(req.payload);
    if (hasMore) {
      let alreadyQueued = false;
      if (typeof req.payload.count === "function") {
        const { totalDocs } = await req.payload.count({
          collection: "payload-jobs",
          where: {
            and: [
              { taskSlug: { equals: "consent-retention" } },
              { queue: { equals: CONSENT_RETENTION_QUEUE } },
              { processing: { equals: false } },
              { hasError: { not_equals: true } },
              { completedAt: { exists: false } },
              {
                or: [
                  { waitUntil: { exists: false } },
                  { waitUntil: { less_than_equal: new Date().toISOString() } },
                ],
              },
            ],
          },
          overrideAccess: true,
          req,
        });
        alreadyQueued = totalDocs > 0;
      }
      if (!alreadyQueued) {
        await req.payload.jobs.queue({
          task: "consent-retention",
          queue: CONSENT_RETENTION_QUEUE,
          input: {},
          req,
        });
      }
    }
    return { output: { deleted } };
  },
};
