import { describe, expect, it, vi } from "vitest";
import {
  CONSENT_RETENTION_BATCH_SIZE,
  CONSENT_RETENTION_QUEUE,
  consentRetentionTask,
  deleteExpiredConsentRecords,
  retentionCutoff,
} from "./consent-retention";

describe("consent-retention job (M7 D145, M9 T138 / ARCH-04)", () => {
  it("runs on the isolated maintenance queue with a 500-record batch size", () => {
    expect(CONSENT_RETENTION_QUEUE).toBe("maintenance");
    expect(CONSENT_RETENTION_BATCH_SIZE).toBe(500);
    expect(consentRetentionTask.schedule).toEqual([
      expect.objectContaining({ queue: "maintenance" }),
    ]);
    expect(consentRetentionTask.outputSchema).toEqual([
      { name: "deleted", type: "number", required: true },
    ]);
  });

  it("computes the cutoff 13 months before now", () => {
    const now = new Date("2026-12-04T03:00:00.000Z");
    const cutoff = retentionCutoff(now);
    expect(cutoff.toISOString()).toBe("2025-11-04T03:00:00.000Z");
  });

  it("deletes expired records in bounded batches and reports hasMore when extra rows remain", async () => {
    const now = new Date("2026-12-04T03:00:00.000Z");
    const find = vi.fn().mockResolvedValue({
      docs: [{ id: 10 }, { id: 11 }, { id: 12 }],
    });
    const del = vi.fn().mockResolvedValue({ docs: [{ id: 10 }, { id: 11 }] });
    const payload = { find, delete: del };

    const result = await deleteExpiredConsentRecords(payload as never, now, 2);

    expect(result).toEqual({ deleted: 2, hasMore: true });
    expect(find).toHaveBeenCalledWith({
      collection: "consent-records",
      where: { createdAt: { less_than: retentionCutoff(now).toISOString() } },
      limit: 3,
      pagination: false,
      depth: 0,
      sort: "createdAt",
      select: { createdAt: true },
      overrideAccess: true,
    });
    expect(del).toHaveBeenCalledWith({
      collection: "consent-records",
      where: { id: { in: [10, 11] } },
      overrideAccess: true,
      depth: 0,
    });
  });

  it("returns hasMore: false and skips delete when no expired rows exist", async () => {
    const find = vi.fn().mockResolvedValue({ docs: [] });
    const del = vi.fn();
    const result = await deleteExpiredConsentRecords(
      { find, delete: del } as never,
      new Date("2026-12-04T03:00:00.000Z"),
      500,
    );
    expect(result).toEqual({ deleted: 0, hasMore: false });
    expect(del).not.toHaveBeenCalled();
  });

  it("re-queues onto maintenance in handler only when hasMore is true", async () => {
    const queue = vi.fn().mockResolvedValue(undefined);
    const info = vi.fn();
    const handler = consentRetentionTask.handler as (args: {
      req: { payload: unknown };
    }) => Promise<{ output: { deleted: number } }>;

    // 501 rows -> deletes 500 and re-queues next maintenance batch.
    const docsOver = Array.from({ length: CONSENT_RETENTION_BATCH_SIZE + 1 }, (_, i) => ({
      id: i + 1,
    }));
    const overPayload = {
      find: vi.fn().mockResolvedValue({ docs: docsOver }),
      delete: vi.fn().mockResolvedValue({ docs: docsOver.slice(0, CONSENT_RETENTION_BATCH_SIZE) }),
      jobs: { queue },
      logger: { info },
    };
    const overReq = { payload: overPayload };
    await expect(handler({ req: overReq })).resolves.toEqual({
      output: { deleted: CONSENT_RETENTION_BATCH_SIZE },
    });
    expect(queue).toHaveBeenCalledTimes(1);
    expect(queue).toHaveBeenCalledWith({
      task: "consent-retention",
      queue: CONSENT_RETENTION_QUEUE,
      input: {},
      req: overReq,
    });

    // 2 rows -> deletes 2 and does NOT re-queue.
    queue.mockClear();
    const underPayload = {
      find: vi.fn().mockResolvedValue({ docs: [{ id: 1 }, { id: 2 }] }),
      delete: vi.fn().mockResolvedValue({ docs: [{ id: 1 }, { id: 2 }] }),
      jobs: { queue },
      logger: { info },
    };
    await expect(handler({ req: { payload: underPayload } })).resolves.toEqual({
      output: { deleted: 2 },
    });
    expect(queue).not.toHaveBeenCalled();
  });
});
