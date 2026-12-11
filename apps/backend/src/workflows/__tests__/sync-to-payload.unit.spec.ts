import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";

import { PAYLOAD_MODULE } from "../../modules/payload";
import type { SyncDocument } from "../../modules/payload/mapping";
import {
  linkPayloadReferencesStep,
  markPayloadDeletedWorkflow,
  payloadSyncHandleLockKey,
  payloadSyncLockKey,
  syncPayloadDocumentWorkflow,
  writePayloadDocumentStep,
} from "../sync-to-payload";

const failAfterLinkStep = createStep("fail-after-link", async (_input: { missing: string[] }) => {
  throw new Error("downstream failure");
});

const syncThenFailWorkflow = createWorkflow(
  "test-sync-then-fail",
  (input: { collection: "categories"; document: SyncDocument }) => {
    const written = writePayloadDocumentStep(input);
    const linkInput = transform({ input, written }, ({ input, written }) => ({
      collection: input.collection,
      medusaId: input.document.fields.medusaId,
      id: written.id,
      references: input.document.references,
      medusaUpdatedAt:
        typeof input.document.fields.medusaUpdatedAt === "string"
          ? input.document.fields.medusaUpdatedAt
          : undefined,
      skipped: written.skipped,
    }));
    const linked = linkPayloadReferencesStep(linkInput);
    const failed = failAfterLinkStep(linked);
    return new WorkflowResponse(failed);
  },
);

describe("sync-to-payload workflow steps (LOG-06)", () => {
  const categoryDoc: SyncDocument = {
    fields: {
      medusaId: "pcat_child",
      title: "Shirts",
      handle: "shirts",
      rank: 1,
      deletedInMedusa: false,
      medusaUpdatedAt: "2026-10-28T10:00:00.000Z",
    },
    references: { parent: "pcat_parent" },
  };

  function makeContainer() {
    const lockCalls: string[] = [];
    const activeLocks: string[] = [];
    const heldWhenAcquiringHandle: string[][] = [];
    const execute = jest.fn(async (key: string, fn: () => Promise<unknown>) => {
      lockCalls.push(key);
      if (key.startsWith("payload-sync-handle:")) {
        heldWhenAcquiringHandle.push([...activeLocks]);
      }
      activeLocks.push(key);
      try {
        return await fn();
      } finally {
        activeLocks.pop();
      }
    });
    const service = {
      writeDocument: jest.fn(async () => ({
        id: 12,
        previous: { title: "Old", handle: "old", rank: 0 },
        skipped: false,
      })),
      linkReferences: jest.fn(async () => ({
        missing: [],
        previous: { parent: 9 },
        skipped: false,
      })),
      markDeleted: jest.fn(async () => ({
        id: 12,
        previous: { deletedInMedusa: false, medusaUpdatedAt: "2026-10-27T00:00:00.000Z" },
        skipped: false,
      })),
      restoreDocument: jest.fn(async () => undefined),
      removeDocument: jest.fn(async () => undefined),
    };
    const container = createMedusaContainer();
    container.register({
      [PAYLOAD_MODULE]: { resolve: () => service },
      [Modules.LOCKING]: { resolve: () => ({ execute }) },
    });
    return { container, service, execute, lockCalls, heldWhenAcquiringHandle };
  }

  it("formats lock keys per collection:medusaId and collection:handle (O1)", () => {
    expect(payloadSyncLockKey("products", "prod_1")).toBe("payload-sync:products:prod_1");
    expect(payloadSyncLockKey("categories", "pcat_1")).toBe("payload-sync:categories:pcat_1");
    expect(payloadSyncHandleLockKey("products", "linen-shirt")).toBe(
      "payload-sync-handle:products:linen-shirt",
    );
  });

  it("serializes write (Level-1 doc -> nested Level-2 handle), link, and delete under Modules.LOCKING (O1)", async () => {
    const { container, service, lockCalls, heldWhenAcquiringHandle } = makeContainer();

    const { result } = await syncPayloadDocumentWorkflow(container).run({
      input: { collection: "categories", document: categoryDoc },
      throwOnError: true,
    });
    expect(result).toEqual({ id: 12, created: false, skipped: false, missing: [] });

    const { result: delResult } = await markPayloadDeletedWorkflow(container).run({
      input: {
        collection: "categories",
        medusaId: "pcat_child",
        medusaUpdatedAt: "2026-10-28T11:00:00.000Z",
      },
      throwOnError: true,
    });
    expect(delResult).toEqual({ found: true, skipped: false });
    expect(service.markDeleted).toHaveBeenCalledWith(
      "categories",
      "pcat_child",
      "2026-10-28T11:00:00.000Z",
    );
    expect(lockCalls).toEqual([
      "payload-sync:categories:pcat_child",
      "payload-sync-handle:categories:shirts",
      "payload-sync:categories:pcat_child",
      "payload-sync:categories:pcat_child",
    ]);
    // Level-2 handle lock was acquired strictly while holding Level-1 document lock.
    expect(heldWhenAcquiringHandle).toEqual([["payload-sync:categories:pcat_child"]]);
  });

  it("compensates linkPayloadReferencesStep and writePayloadDocumentStep under lock on failure", async () => {
    const { container, service, lockCalls, heldWhenAcquiringHandle } = makeContainer();

    await expect(
      syncThenFailWorkflow(container).run({
        input: { collection: "categories", document: categoryDoc },
        throwOnError: true,
      }),
    ).rejects.toMatchObject({ message: "downstream failure" });

    // Compensations run in reverse order: linkReferences first ({ parent: 9 }), then writeDocument.
    expect(service.restoreDocument).toHaveBeenNthCalledWith(1, "categories", 12, { parent: 9 });
    expect(service.restoreDocument).toHaveBeenNthCalledWith(2, "categories", 12, {
      title: "Old",
      handle: "old",
      rank: 0,
    });
    expect(lockCalls).toEqual([
      "payload-sync:categories:pcat_child",
      "payload-sync-handle:categories:shirts",
      "payload-sync:categories:pcat_child",
      "payload-sync:categories:pcat_child",
      "payload-sync:categories:pcat_child",
      "payload-sync-handle:categories:shirts",
    ]);
    expect(heldWhenAcquiringHandle).toEqual([
      ["payload-sync:categories:pcat_child"],
      ["payload-sync:categories:pcat_child"],
    ]);
  });

  it("skips linkReferences and produces no destructive undo when writeDocument is skipped as stale", async () => {
    const { container, service } = makeContainer();
    service.writeDocument.mockResolvedValueOnce({
      id: 12,
      previous: null as never,
      skipped: true,
    });

    await expect(
      syncThenFailWorkflow(container).run({
        input: { collection: "categories", document: categoryDoc },
        throwOnError: true,
      }),
    ).rejects.toMatchObject({ message: "downstream failure" });

    expect(service.linkReferences).not.toHaveBeenCalled();
    expect(service.removeDocument).not.toHaveBeenCalled();
    expect(service.restoreDocument).not.toHaveBeenCalled();
  });
});
