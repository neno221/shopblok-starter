import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";

import { PAYLOAD_MODULE } from "../../modules/payload";
import type { BulkSyncStatus, Listed } from "../../modules/payload/service";
import {
  PAYLOAD_BULK_SYNC_EVENT,
  RECONCILE_PAGE_SIZE,
  enqueueBulkSync,
  reconcile,
} from "../payload-sync";

// The reconcile's streaming diff (M9 ARCH-06, LOG-06): Medusa's records 200 at a time by id
// (keyset), matched against bounded Payload batches, followed by a keyset-streamed Payload delete
// sweep verified against live Medusa rows so a record created mid-run is never marked deleted.

const markDeleted = jest.fn(async (_input: unknown) => ({
  result: { found: true, skipped: false },
}));
const writeDocument = jest.fn(async (_input: unknown) => ({
  result: { id: 1, created: false, skipped: false, missing: [] as string[] },
}));

jest.mock("../../workflows/sync-to-payload", () => ({
  syncPayloadDocumentWorkflow: () => ({
    run: ({ input }: { input: unknown }) => writeDocument(input),
  }),
  markPayloadDeletedWorkflow: () => ({
    run: ({ input }: { input: unknown }) => markDeleted(input),
  }),
}));

const UPDATED_AT = "2026-10-28T12:00:00.000Z";

const product = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: id,
  handle: id,
  thumbnail: null,
  updated_at: UPDATED_AT,
  deleted_at: null,
  ...extra,
});

const listed = (id: string, payloadId: number, extra: Partial<Listed> = {}): Listed => ({
  id: payloadId,
  medusaId: id,
  title: id,
  handle: id,
  thumbnail: null,
  medusaUpdatedAt: UPDATED_AT,
  deletedInMedusa: false,
  parent: null,
  ...extra,
});

function fakeService(getStored: (collection: string) => Listed[]) {
  let status: BulkSyncStatus = { state: "idle", runId: null, startedAt: null };
  return {
    findDocumentsByMedusaIds: jest.fn(async (collection: string, medusaIds: readonly string[]) => {
      const want = new Set(medusaIds);
      return new Map(
        getStored(collection)
          .filter((doc) => want.has(doc.medusaId))
          .map((doc) => [doc.medusaId, doc]),
      );
    }),
    findMedusaIdsByPayloadIds: jest.fn(
      async (collection: string, ids: readonly (number | string)[]) => {
        const want = new Set(ids.map(String));
        return new Map(
          getStored(collection)
            .filter((doc) => want.has(String(doc.id)))
            .map((doc) => [String(doc.id), doc.medusaId]),
        );
      },
    ),
    listDocumentPages: jest.fn(async function* (collection: string) {
      const rows = getStored(collection);
      if (rows.length > 0) yield [...rows];
    }),
    recordRun: jest.fn(async () => undefined),
    syncStatus: jest.fn(async () => ({ ...status })),
    setSyncStatus: jest.fn(async (next: BulkSyncStatus) => {
      status = { ...next };
    }),
    clearSyncStatus: jest.fn(async (runId?: string) => {
      if (runId === undefined || status.runId === runId) {
        status = { state: "idle", runId: null, startedAt: null };
      }
    }),
  };
}

/**
 * Medusa and Payload hold `prod_a`. The moment Medusa's product read has been answered, an admin
 * creates `prod_b` and the subscriber writes it to Payload: Pass 1's read lacks it, while Pass 2's
 * Payload stream sees it, and the live verification against Medusa confirms `prod_b` exists.
 */
function race() {
  const medusa = [product("prod_a")];
  const payload: Listed[] = [listed("prod_a", 1)];
  const graph = jest.fn(async (input: Record<string, unknown>) => {
    if (input["entity"] !== "product") return { data: [] };
    const filterIds = (input["filters"] as { id?: string[] } | undefined)?.id;
    if (Array.isArray(filterIds)) {
      return { data: medusa.filter((row) => filterIds.includes(row.id)) };
    }
    const data = [...medusa];
    medusa.push(product("prod_b"));
    payload.push(listed("prod_b", 2));
    return { data };
  });
  const service = fakeService((collection) => (collection === "products" ? payload : []));
  const container = {
    hasRegistration: (key: string) => key === PAYLOAD_MODULE,
    resolve: (key: string) =>
      key === PAYLOAD_MODULE
        ? service
        : key === ContainerRegistrationKeys.QUERY
          ? { graph }
          : { info: jest.fn(), warn: jest.fn() },
  };
  return { container };
}

describe("reconcile", () => {
  beforeEach(() => {
    markDeleted.mockClear();
    writeDocument.mockReset();
    writeDocument.mockImplementation(async () => ({
      result: { id: 1, created: false, skipped: false, missing: [] as string[] },
    }));
  });

  it("does not mark a record created during the run as deleted", async () => {
    const { container } = race();
    const run = await reconcile(container as never, { kind: "reconcile" });
    expect(markDeleted).not.toHaveBeenCalled();
    expect(run?.collections.products).toMatchObject({
      deleted: 0,
      unchanged: 1,
      failed: 0,
      relinkFailed: 0,
    });
  });

  it("reads Medusa in pages of 200 ordered by id, each after the last id of the one before", async () => {
    const ids = Array.from({ length: 450 }, (_, i) => `prod_${String(i).padStart(4, "0")}`);
    const graph = jest.fn(async (input: Record<string, unknown>) => {
      if (input["entity"] !== "product") return { data: [] };
      const after = (input["filters"] as { id?: { $gt: string } } | undefined)?.id?.$gt;
      const { take } = input["pagination"] as { take: number };
      return {
        data: ids
          .filter((id) => after === undefined || id > after)
          .slice(0, take)
          .map((id) => product(id)),
      };
    });
    const run = await reconcile(containerOf(graph, []) as never, { kind: "reconcile" });

    const productReads = graph.mock.calls
      .map(([input]) => input)
      .filter((input) => input["entity"] === "product");
    expect(productReads).toHaveLength(3);
    expect(productReads.map((input) => input["pagination"])).toEqual(
      Array(3).fill({ take: RECONCILE_PAGE_SIZE, order: { id: "ASC" } }),
    );
    expect(productReads.map((input) => input["filters"])).toEqual([
      undefined,
      { id: { $gt: "prod_0199" } },
      { id: { $gt: "prod_0399" } },
    ]);
    expect(run?.collections.products).toMatchObject({
      created: 450,
      failed: 0,
      relinkFailed: 0,
      deleted: 0,
    });
    expect(writeDocument).toHaveBeenCalledTimes(450);
  });

  it("heals synced-field drift (title/handle/thumbnail) even with identical medusaUpdatedAt (LOG-06)", async () => {
    const graph = jest.fn(async (input: Record<string, unknown>) => {
      if (input["entity"] !== "product") return { data: [] };
      return {
        data: [product("prod_a", { title: "Fresh Title", thumbnail: "https://cdn.test/a.jpg" })],
      };
    });
    const stored = [listed("prod_a", 1, { title: "Stale Title", thumbnail: null })];
    const run = await reconcile(containerOf(graph, stored) as never, { kind: "reconcile" });
    expect(run?.collections.products).toMatchObject({ updated: 1, unchanged: 0, failed: 0 });
    expect(writeDocument).toHaveBeenCalledTimes(1);
  });

  it("marks nothing deleted when a page cannot be read", async () => {
    const graph = jest.fn(async (input: Record<string, unknown>) => {
      if (input["entity"] !== "product") return { data: [] };
      if (input["filters"] !== undefined) throw new Error("connection reset");
      return {
        data: Array.from({ length: RECONCILE_PAGE_SIZE }, (_, i) => product(`prod_${i}`)),
      };
    });
    const stored = [listed("prod_zzz", 1)];
    const run = await reconcile(containerOf(graph, stored) as never, { kind: "reconcile" });
    expect(markDeleted).not.toHaveBeenCalled();
    expect(run?.collections.products.failed).toBe(1);
    expect(run?.errors).toContain("products: connection reset");
  });

  it("writes a category again after the last page when its parent came on a later page", async () => {
    const category = (id: string, parent: string | null) => ({
      id,
      handle: id,
      name: id,
      rank: 0,
      parent_category_id: parent,
      updated_at: UPDATED_AT,
      deleted_at: null,
    });
    // The child sorts before its parent, and the page boundary falls between them.
    const records = [
      ...Array.from({ length: RECONCILE_PAGE_SIZE - 1 }, (_, i) =>
        category(`pcat_a${String(i).padStart(3, "0")}`, null),
      ),
      category("pcat_b_child", "pcat_c_parent"),
      category("pcat_c_parent", null),
    ];
    const graph = jest.fn(async (input: Record<string, unknown>) => {
      if (input["entity"] !== "product_category") return { data: [] };
      const after = (input["filters"] as { id?: { $gt: string } } | undefined)?.id?.$gt;
      return {
        data: records
          .filter((r) => after === undefined || r.id > after)
          .slice(0, RECONCILE_PAGE_SIZE),
      };
    });
    const inPayload = new Set<string>();
    writeDocument.mockImplementation(async (input: unknown) => {
      const { document } = input as {
        document: { fields: { medusaId: string }; references: { parent?: string | null } };
      };
      inPayload.add(document.fields.medusaId);
      const parent = document.references.parent;
      return {
        result: {
          id: 1,
          created: true,
          skipped: false,
          missing: parent && !inPayload.has(parent) ? [parent] : [],
        },
      };
    });
    const run = await reconcile(containerOf(graph, []) as never, { kind: "reconcile" });
    const childWrites = writeDocument.mock.calls.filter(
      ([input]) =>
        (input as { document: { fields: { medusaId: string } } }).document.fields.medusaId ===
        "pcat_b_child",
    );
    expect(childWrites).toHaveLength(2);
    expect(run?.collections.categories).toMatchObject({
      created: RECONCILE_PAGE_SIZE + 1,
      failed: 0,
      relinkFailed: 0,
    });
  });

  describe("the late parent's second write (LOG-06 relinkFailed tracking)", () => {
    const category = (id: string, parent: string | null) => ({
      id,
      handle: id,
      name: id,
      rank: 0,
      parent_category_id: parent,
      updated_at: UPDATED_AT,
      deleted_at: null,
    });
    // The child ends page 1; its parent would be on page 2.
    const pageOne = [
      ...Array.from({ length: RECONCILE_PAGE_SIZE - 1 }, (_, i) =>
        category(`pcat_a${String(i).padStart(3, "0")}`, null),
      ),
      category("pcat_b_child", "pcat_c_parent"),
    ];
    const childWrites = () =>
      writeDocument.mock.calls.filter(
        ([input]) =>
          (input as { document: { fields: { medusaId: string } } }).document.fields.medusaId ===
          "pcat_b_child",
      ).length;
    const missingParent = (fail: (writes: number) => boolean) => {
      let childWritten = 0;
      writeDocument.mockImplementation(async (input: unknown) => {
        const { document } = input as {
          document: { fields: { medusaId: string }; references: { parent?: string | null } };
        };
        if (document.fields.medusaId === "pcat_b_child") {
          childWritten++;
          if (fail(childWritten)) throw new Error("payload down");
        }
        return {
          result: {
            id: 1,
            created: true,
            skipped: false,
            missing: document.references.parent ? [document.references.parent] : [],
          },
        };
      });
    };

    it("still writes it when a later page cannot be read", async () => {
      missingParent(() => false);
      const graph = jest.fn(async (input: Record<string, unknown>) => {
        if (input["entity"] !== "product_category") return { data: [] };
        if (input["filters"] !== undefined) throw new Error("connection reset");
        return { data: pageOne };
      });
      await reconcile(containerOf(graph, []) as never, { kind: "reconcile" });
      expect(childWrites()).toBe(2);
    });

    it("tracks relink failure in relinkFailed without decrementing created (LOG-06)", async () => {
      missingParent((writes) => writes === 2);
      const graph = jest.fn(async (input: Record<string, unknown>) => {
        if (input["entity"] !== "product_category") return { data: [] };
        const after = (input["filters"] as { id?: { $gt: string } } | undefined)?.id?.$gt;
        return {
          data: after === undefined ? pageOne : [category("pcat_c_parent", null)],
        };
      });
      const run = await reconcile(containerOf(graph, []) as never, { kind: "reconcile" });
      expect(run?.collections.categories).toMatchObject({
        created: RECONCILE_PAGE_SIZE + 1,
        failed: 0,
        relinkFailed: 1,
      });
      expect(run?.errors).toContain("categories pcat_b_child: payload down");
    });

    it("records relinkFailed when relink still reports unresolved references (O3)", async () => {
      missingParent(() => false);
      const graph = jest.fn(async (input: Record<string, unknown>) => {
        if (input["entity"] !== "product_category") return { data: [] };
        const after = (input["filters"] as { id?: { $gt: string } } | undefined)?.id?.$gt;
        return {
          data: after === undefined ? pageOne : [category("pcat_c_parent", null)],
        };
      });
      const run = await reconcile(containerOf(graph, []) as never, { kind: "reconcile" });
      expect(run?.collections.categories).toMatchObject({
        created: RECONCILE_PAGE_SIZE + 1,
        failed: 0,
        relinkFailed: 1,
      });
      expect(run?.errors).toContain("categories pcat_b_child: missing reference(s) pcat_c_parent");
    });
  });

  it("skips a scheduled reconcile cleanly when another sync holds the bulk lock (ARCH-06)", async () => {
    const info = jest.fn();
    const graph = jest.fn(async () => ({ data: [] }));
    const service = fakeService(() => []);
    const locking = {
      execute: jest.fn(async () => {
        throw new Error("Timed-out acquiring lock");
      }),
    };
    const container = {
      hasRegistration: (key: string) => key === PAYLOAD_MODULE || key === Modules.LOCKING,
      resolve: (key: string) =>
        key === PAYLOAD_MODULE
          ? service
          : key === Modules.LOCKING
            ? locking
            : key === ContainerRegistrationKeys.QUERY
              ? { graph }
              : { info, warn: jest.fn() },
    };
    const run = await reconcile(container as never, { kind: "reconcile" });
    expect(run).toBeUndefined();
    expect(graph).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith(expect.stringContaining("skipping scheduled reconcile"));
  });

  it("records a failed SyncRun with runId and error message when bulk lock acquisition fails (M1)", async () => {
    const warn = jest.fn();
    const graph = jest.fn(async () => ({ data: [] }));
    const service = fakeService(() => []);
    const locking = {
      execute: jest.fn(async () => {
        throw new Error("Timed-out acquiring lock");
      }),
    };
    const container = {
      hasRegistration: (key: string) => key === PAYLOAD_MODULE || key === Modules.LOCKING,
      resolve: (key: string) =>
        key === PAYLOAD_MODULE
          ? service
          : key === Modules.LOCKING
            ? locking
            : key === ContainerRegistrationKeys.QUERY
              ? { graph }
              : { info: jest.fn(), warn },
    };
    const run = await reconcile(container as never, {
      kind: "bulk",
      force: true,
      runId: "run_lock_timeout",
    });
    expect(run).toMatchObject({
      kind: "bulk",
      runId: "run_lock_timeout",
      errors: ["bulk sync could not acquire lock: Timed-out acquiring lock"],
    });
    expect(service.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "bulk",
        runId: "run_lock_timeout",
        errors: ["bulk sync could not acquire lock: Timed-out acquiring lock"],
      }),
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("bulk sync could not acquire lock"));
  });

  it("records a failed SyncRun when an error occurs inside the locked bulk run before recordRun (M1)", async () => {
    const warn = jest.fn();
    const service = fakeService(() => []);
    service.setSyncStatus.mockRejectedValueOnce(new Error("redis connection lost"));
    const locking = {
      execute: jest.fn(async (_key: string, fn: () => Promise<unknown>) => fn()),
    };
    const container = {
      hasRegistration: (key: string) => key === PAYLOAD_MODULE || key === Modules.LOCKING,
      resolve: (key: string) =>
        key === PAYLOAD_MODULE
          ? service
          : key === Modules.LOCKING
            ? locking
            : key === ContainerRegistrationKeys.QUERY
              ? { graph: jest.fn(async () => ({ data: [] })) }
              : { info: jest.fn(), warn },
    };
    const run = await reconcile(container as never, {
      kind: "bulk",
      force: true,
      runId: "run_in_flight_fail",
    });
    expect(run).toMatchObject({
      kind: "bulk",
      runId: "run_in_flight_fail",
      errors: ["bulk sync failed: redis connection lost"],
    });
    expect(service.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({ runId: "run_in_flight_fail" }),
    );
  });

  it("refreshes bulk sync status TTL during long multi-page runs (O2) and stamps Pass 2 deletes with verifiedAt (O4)", async () => {
    let nowMs = Date.parse("2026-10-28T12:00:00.000Z");
    const nowSpy = jest.spyOn(Date, "now").mockImplementation(() => nowMs);
    const service = fakeService((collection) =>
      collection === "products" ? [listed("prod_deleted", 99)] : [],
    );
    const pageOne = Array.from({ length: RECONCILE_PAGE_SIZE }, (_, i) =>
      product(`prod_${String(i).padStart(3, "0")}`),
    );
    const graph = jest.fn(async (input: Record<string, unknown>) => {
      if (input["entity"] !== "product") return { data: [] };
      const filters = input["filters"] as { id?: string[] | { $gt: string } } | undefined;
      if (Array.isArray(filters?.id)) {
        return { data: [] };
      }
      if (filters?.id?.$gt !== undefined) {
        // Advance clock by 65s between pages to trigger the O2 heartbeat refresh.
        nowMs += 65_000;
        return { data: [product("prod_last")] };
      }
      return { data: pageOne };
    });
    const container = {
      hasRegistration: (key: string) => key === PAYLOAD_MODULE,
      resolve: (key: string) =>
        key === PAYLOAD_MODULE
          ? service
          : key === ContainerRegistrationKeys.QUERY
            ? { graph }
            : { info: jest.fn(), warn: jest.fn() },
    };
    const beforeVerify = Date.now();
    try {
      await reconcile(container as never, { kind: "bulk", runId: "run_heartbeat" });
    } finally {
      nowSpy.mockRestore();
    }
    // Initial setSyncStatus("running") + at least one heartbeat refresh after 65s.
    expect(service.setSyncStatus.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(markDeleted).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: "products",
        medusaId: "prod_deleted",
        medusaUpdatedAt: expect.any(String),
      }),
    );
    const deleteInput = markDeleted.mock.calls[0]![0] as { medusaUpdatedAt: string };
    expect(Date.parse(deleteInput.medusaUpdatedAt)).toBeGreaterThanOrEqual(beforeVerify);
  });
});

describe("enqueueBulkSync (ARCH-06 single-flight async bulk sync)", () => {
  it("emits one event and joins concurrent callers onto the active runId", async () => {
    const service = fakeService(() => []);
    const emit = jest.fn(async () => undefined);
    const container = {
      hasRegistration: (key: string) => key === PAYLOAD_MODULE,
      resolve: (key: string) =>
        key === PAYLOAD_MODULE
          ? service
          : key === Modules.EVENT_BUS
            ? { emit }
            : { info: jest.fn(), warn: jest.fn() },
    };

    const [first, second] = await Promise.all([
      enqueueBulkSync(container as never),
      enqueueBulkSync(container as never),
    ]);

    expect(first).toMatchObject({ accepted: true, alreadyRunning: false, status: "queued" });
    expect(second).toMatchObject({
      accepted: true,
      alreadyRunning: true,
      status: "queued",
      runId: first?.runId,
    });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({
      name: PAYLOAD_BULK_SYNC_EVENT,
      data: { runId: first?.runId, startedAt: first?.startedAt },
    });
  });

  it("clears status back to idle if emitting the bulk event fails", async () => {
    const service = fakeService(() => []);
    const emit = jest.fn(async () => {
      throw new Error("redis down");
    });
    const container = {
      hasRegistration: (key: string) => key === PAYLOAD_MODULE,
      resolve: (key: string) =>
        key === PAYLOAD_MODULE
          ? service
          : key === Modules.EVENT_BUS
            ? { emit }
            : { info: jest.fn(), warn: jest.fn() },
    };

    await expect(enqueueBulkSync(container as never)).rejects.toThrow("redis down");
    expect(await service.syncStatus()).toEqual({ state: "idle", runId: null, startedAt: null });
  });
});

/** A container whose Query answers `graph` and whose Payload streams `stored` as its products. */
function containerOf(
  graph: (input: Record<string, unknown>) => Promise<{ data: unknown[] }>,
  stored: Listed[],
) {
  const service = fakeService((collection) => (collection === "products" ? stored : []));
  return {
    hasRegistration: (key: string) => key === PAYLOAD_MODULE,
    resolve: (key: string) =>
      key === PAYLOAD_MODULE
        ? service
        : key === ContainerRegistrationKeys.QUERY
          ? { graph }
          : { info: jest.fn(), warn: jest.fn() },
  };
}
