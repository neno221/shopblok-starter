import type { ILockingModule, MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";

import { PAYLOAD_MODULE } from "../modules/payload";
import type { SyncCollection, SyncDocument } from "../modules/payload/mapping";
import type PayloadModuleService from "../modules/payload/service";
import type { Snapshot } from "../modules/payload/service";

/**
 * The Medusa → Payload sync's writes (D75, M9 LOG-06), one document per run, serialized per
 * `collection:medusaId` via `Modules.LOCKING`, each step with its compensation: if a later step
 * fails, the document is put back as it was (or removed, when the run created it), so Payload
 * never keeps half of a write. The reads from Medusa and the choice of what to write are in
 * `src/lib/payload-sync.ts`.
 */

type DocumentInput = { collection: SyncCollection; document: SyncDocument };

type Undo =
  | { noop: true }
  | {
      noop?: false;
      collection: SyncCollection;
      medusaId: string;
      handle?: string;
      id: number | string;
      previous: Snapshot | null;
    };

/**
 * Explicit sentinel for no-op steps: Medusa's `StepResponse` replaces `undefined`/`null`
 * `compensateInput` with the step's `output`, so skipped steps must pass a defined sentinel.
 */
const NOOP_UNDO: Undo = { noop: true };

type DeleteInput = {
  collection: SyncCollection;
  medusaId: string;
  medusaUpdatedAt?: string;
};

export function payloadSyncLockKey(collection: SyncCollection, medusaId: string): string {
  return `payload-sync:${collection}:${medusaId}`;
}

export function payloadSyncHandleLockKey(collection: SyncCollection, handle: string): string {
  return `payload-sync-handle:${collection}:${handle}`;
}

function resolveLocking(container: MedusaContainer): ILockingModule | undefined {
  if (
    typeof container.hasRegistration === "function" &&
    !container.hasRegistration(Modules.LOCKING)
  ) {
    return undefined;
  }
  const locking = container.resolve(Modules.LOCKING, { allowUnregistered: true }) as
    Partial<ILockingModule> | undefined;
  return typeof locking?.execute === "function" ? (locking as ILockingModule) : undefined;
}

async function withDocumentLock<T>(
  container: MedusaContainer,
  collection: SyncCollection,
  medusaId: string,
  run: () => Promise<T>,
): Promise<T> {
  const locking = resolveLocking(container);
  if (locking === undefined) return run();
  return locking.execute(payloadSyncLockKey(collection, medusaId), run, {
    timeout: 15,
    expire: 30,
  });
}

/**
 * Level-2 handle lock acquired strictly inside Level-1 `withDocumentLock` (never in reverse order,
 * never as a parallel array) so concurrent handle re-attachments across distinct `medusaId`s
 * serialize deadlock-free (`O1`).
 */
async function withHandleLock<T>(
  container: MedusaContainer,
  collection: SyncCollection,
  handle: string | undefined,
  run: () => Promise<T>,
): Promise<T> {
  if (handle === undefined || handle === "") return run();
  const locking = resolveLocking(container);
  if (locking === undefined) return run();
  return locking.execute(payloadSyncHandleLockKey(collection, handle), run, {
    timeout: 15,
    expire: 30,
  });
}

export const writePayloadDocumentStep = createStep(
  "write-payload-document",
  async ({ collection, document }: DocumentInput, { container }) => {
    const payload: PayloadModuleService = container.resolve(PAYLOAD_MODULE);
    const medusaId = document.fields.medusaId;
    const handle =
      typeof document.fields.handle === "string" && document.fields.handle !== ""
        ? document.fields.handle
        : undefined;
    const {
      id,
      previous,
      skipped = false,
    } = await withDocumentLock(container, collection, medusaId, () =>
      withHandleLock(container, collection, handle, () =>
        payload.writeDocument(collection, document),
      ),
    );
    return new StepResponse(
      { id, created: !skipped && previous === null, skipped },
      skipped
        ? NOOP_UNDO
        : ({
            collection,
            medusaId,
            handle,
            id,
            previous,
          } satisfies Undo),
    );
  },
  async (undo: Undo | undefined, { container }) => {
    if (!undo || undo.noop) return;
    const payload: PayloadModuleService = container.resolve(PAYLOAD_MODULE);
    await withDocumentLock(container, undo.collection, undo.medusaId, () =>
      withHandleLock(container, undo.collection, undo.handle, async () => {
        if (undo.previous === null) await payload.removeDocument(undo.collection, undo.id);
        else await payload.restoreDocument(undo.collection, undo.id, undo.previous);
      }),
    );
  },
);

/** The references, as Payload ids, once the document exists (a category's parent). */
export const linkPayloadReferencesStep = createStep(
  "link-payload-references",
  async (
    input: {
      collection: SyncCollection;
      medusaId: string;
      id: number | string;
      references: SyncDocument["references"];
      medusaUpdatedAt?: string;
      skipped?: boolean;
    },
    { container },
  ) => {
    if (input.skipped) {
      return new StepResponse({ missing: [] as string[] }, NOOP_UNDO);
    }
    const payload: PayloadModuleService = container.resolve(PAYLOAD_MODULE);
    const result = await withDocumentLock(container, input.collection, input.medusaId, () =>
      payload.linkReferences(input.collection, input.id, input.references, {
        medusaId: input.medusaId,
        medusaUpdatedAt: input.medusaUpdatedAt,
      }),
    );
    return new StepResponse(
      { missing: result.missing },
      result.skipped || result.previous === null
        ? NOOP_UNDO
        : ({
            collection: input.collection,
            medusaId: input.medusaId,
            id: input.id,
            previous: result.previous,
          } satisfies Undo),
    );
  },
  async (undo: Undo | undefined, { container }) => {
    if (!undo || undo.noop || !undo.previous) return;
    const payload: PayloadModuleService = container.resolve(PAYLOAD_MODULE);
    await withDocumentLock(container, undo.collection, undo.medusaId, () =>
      payload.restoreDocument(undo.collection, undo.id, undo.previous!),
    );
  },
);

export const syncPayloadDocumentWorkflow = createWorkflow(
  "sync-payload-document",
  (input: DocumentInput) => {
    const written = writePayloadDocumentStep(input);
    const link = transform({ input, written }, ({ input, written }) => ({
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
    const linked = linkPayloadReferencesStep(link);
    return new WorkflowResponse(
      transform({ written, linked }, ({ written, linked }) => ({ ...written, ...linked })),
    );
  },
);

/** Soft delete (D75), for a record Medusa no longer has at all. */
export const markPayloadDeletedStep = createStep(
  "mark-payload-deleted",
  async (input: DeleteInput, { container }) => {
    const payload: PayloadModuleService = container.resolve(PAYLOAD_MODULE);
    const written = await withDocumentLock(container, input.collection, input.medusaId, () =>
      payload.markDeleted(input.collection, input.medusaId, input.medusaUpdatedAt),
    );
    const skipped = written?.skipped === true;
    return new StepResponse(
      { found: written !== null, skipped },
      written === null || skipped
        ? NOOP_UNDO
        : ({
            collection: input.collection,
            medusaId: input.medusaId,
            id: written.id,
            previous: written.previous,
          } satisfies Undo),
    );
  },
  async (undo: Undo | undefined, { container }) => {
    if (!undo || undo.noop || !undo.previous) return;
    const payload: PayloadModuleService = container.resolve(PAYLOAD_MODULE);
    await withDocumentLock(container, undo.collection, undo.medusaId, () =>
      payload.restoreDocument(undo.collection, undo.id, undo.previous!),
    );
  },
);

export const markPayloadDeletedWorkflow = createWorkflow(
  "mark-payload-deleted",
  (input: DeleteInput) => new WorkflowResponse(markPayloadDeletedStep(input)),
);
