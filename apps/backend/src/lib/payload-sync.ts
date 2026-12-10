import { randomUUID } from "node:crypto";

import type { ILockingModule, MedusaContainer } from "@medusajs/framework/types";
import type { SyncExport } from "@shopblok/fixtures/sync" with { "resolution-mode": "import" };
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";

import { PAYLOAD_MODULE } from "../modules/payload";
import {
  ENTITY,
  QUERY_FIELDS,
  SYNC_COLLECTIONS,
  documentOf,
  isoTime,
  parentsFirst,
  type SyncCollection,
  type SyncDocument,
} from "../modules/payload/mapping";
import type PayloadModuleService from "../modules/payload/service";
import type { BulkSyncState, Listed, RunCounts, SyncRun } from "../modules/payload/service";
import {
  markPayloadDeletedWorkflow,
  syncPayloadDocumentWorkflow,
} from "../workflows/sync-to-payload";

/**
 * The Medusa → Payload sync (D75; the market map left it with M4b, D95, so it carries products,
 * categories and collections only): what to read from Medusa, and when to write. The subscriber
 * syncs what an event names; the reconcile job and the async bulk subscriber compare everything
 * in bounded streams (`reconcile`); `export-for-payload.ts` writes the same documents to a file
 * for bootstrap. The writes themselves are the workflows in `src/workflows/sync-to-payload.ts`.
 */

/** Event emitted by `POST /admin/payload/sync` so the worker runs bulk reconciliation asynchronously (`ARCH-06`). */
export const PAYLOAD_BULK_SYNC_EVENT = "shopblok.payload.bulk_sync";
const BULK_SYNC_LOCK_KEY = "payload-sync:bulk";
const BULK_ENQUEUE_LOCK_KEY = "payload-sync:bulk:enqueue";

type Query = { graph: (input: Record<string, unknown>) => Promise<{ data: unknown[] }> };

const queryOf = (container: MedusaContainer): Query =>
  container.resolve(ContainerRegistrationKeys.QUERY) as unknown as Query;

const loggerOf = (container: MedusaContainer) =>
  container.resolve(ContainerRegistrationKeys.LOGGER);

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

let warnedOff = false;

/** The module, or undefined (once logged) when `PAYLOAD_SERVER_URL` or `PAYLOAD_API_KEY` is unset. */
export function payloadModule(container: MedusaContainer): PayloadModuleService | undefined {
  if (container.hasRegistration(PAYLOAD_MODULE)) {
    return container.resolve<PayloadModuleService>(PAYLOAD_MODULE);
  }
  if (!warnedOff) {
    warnedOff = true;
    loggerOf(container).info(
      "payload-sync: off (PAYLOAD_SERVER_URL or PAYLOAD_API_KEY is not set; `pnpm bootstrap` writes both).",
    );
  }
  return undefined;
}

/** The records `ids` names as sync documents, deleted ones too (an event's few ids). */
export async function readDocuments(
  query: Query,
  collection: SyncCollection,
  ids: string[],
): Promise<SyncDocument[]> {
  const { data } = await query.graph({
    entity: ENTITY[collection],
    fields: QUERY_FIELDS[collection],
    filters: { id: ids },
    withDeleted: true,
  });
  return data.map((record) => documentOf(collection, record));
}

/**
 * The reconcile's page (D149): Medusa's records are read 200 at a time, so a large catalog is
 * never one query or one array (SETUP T60's known limit, closed in T112).
 */
export const RECONCILE_PAGE_SIZE = 200;

/**
 * Medusa's live records of a collection as sync documents, one page at a time, ordered by id.
 * Each page starts after the last id of the one before (a keyset, not an offset), so a record
 * deleted while the pages are read never shifts a live one out of the read: a live record missing
 * from the reconcile's read would be marked deleted in Payload.
 */
export async function* readDocumentPages(
  query: Query,
  collection: SyncCollection,
  pageSize: number = RECONCILE_PAGE_SIZE,
): AsyncGenerator<SyncDocument[]> {
  let after: string | undefined;
  for (;;) {
    const { data } = await query.graph({
      entity: ENTITY[collection],
      fields: QUERY_FIELDS[collection],
      ...(after === undefined ? {} : { filters: { id: { $gt: after } } }),
      pagination: { take: pageSize, order: { id: "ASC" } },
    });
    if (data.length === 0) return;
    const page = data.map((record) => documentOf(collection, record));
    yield page;
    if (data.length < pageSize) return;
    after = page[page.length - 1]!.fields.medusaId;
  }
}

/** A workflow throws its step's error serialized, `{ message, name, stack }`, not an `Error`. */
export const message = (error: unknown): string =>
  error !== null && typeof error === "object" && "message" in error
    ? String((error as { message: unknown }).message)
    : String(error);

/**
 * What an event names: each record is read again (an event carries ids only) and written; a
 * record Medusa no longer has at all is marked deleted. Never throws: a failure is logged, and the
 * reconcile job catches up.
 */
export async function syncRecords(
  container: MedusaContainer,
  collection: SyncCollection,
  ids: string[],
): Promise<void> {
  if (ids.length === 0 || payloadModule(container) === undefined) return;
  const logger = loggerOf(container);
  let documents: SyncDocument[];
  try {
    documents = parentsFirst(await readDocuments(queryOf(container), collection, ids));
  } catch (error) {
    logger.warn(`payload-sync: could not read ${collection} ${ids.join(", ")}: ${message(error)}`);
    return;
  }
  const found = new Set(documents.map((document) => document.fields.medusaId));
  for (const document of documents) {
    try {
      const { result } = await syncPayloadDocumentWorkflow(container).run({
        input: { collection, document },
      });
      if (result.missing.length > 0) {
        logger.info(
          `payload-sync: ${collection} ${document.fields.medusaId} refers to ${result.missing.join(", ")}, not in Payload yet; the reconcile job links it later.`,
        );
      }
    } catch (error) {
      logger.warn(
        `payload-sync: ${collection} ${document.fields.medusaId} not written: ${message(error)}`,
      );
    }
  }
  for (const medusaId of ids.filter((id) => !found.has(id))) {
    try {
      await markPayloadDeletedWorkflow(container).run({ input: { collection, medusaId } });
    } catch (error) {
      logger.warn(`payload-sync: ${collection} ${medusaId} not marked deleted: ${message(error)}`);
    }
  }
}

const sameTime = (a: string | null, b: unknown): boolean =>
  a !== null && typeof b === "string" && new Date(a).getTime() === new Date(b).getTime();

/**
 * Why a stored document needs a write, or null when every synced field and reference matches
 * Medusa's record (`LOG-06`: compares `title`, `handle`, `thumbnail`, `rank`, `deletedInMedusa`,
 * `medusaUpdatedAt`, and `parent`).
 */
export function needsWrite(
  document: SyncDocument,
  stored: Listed | undefined,
  medusaIdOfPayloadId: ReadonlyMap<string, string>,
): "create" | "update" | null {
  if (stored === undefined) return "create";
  if (stored.deletedInMedusa !== document.fields.deletedInMedusa) return "update";
  if (!sameTime(stored.medusaUpdatedAt, document.fields.medusaUpdatedAt)) return "update";
  for (const [field, value] of Object.entries(document.fields)) {
    if (field === "medusaId" || field === "deletedInMedusa" || field === "medusaUpdatedAt") {
      continue;
    }
    const current = (stored as Record<string, unknown>)[field] ?? null;
    if (current !== (value ?? null)) return "update";
  }
  if ("parent" in document.references) {
    const parent =
      stored.parent === null ? null : (medusaIdOfPayloadId.get(String(stored.parent)) ?? null);
    if (parent !== document.references.parent) return "update";
  }
  return null;
}

const emptyCounts = (): RunCounts => ({
  created: 0,
  updated: 0,
  deleted: 0,
  unchanged: 0,
  failed: 0,
  relinkFailed: 0,
});

const emptyCollections = (): Record<SyncCollection, RunCounts> =>
  Object.fromEntries(SYNC_COLLECTIONS.map((collection) => [collection, emptyCounts()])) as Record<
    SyncCollection,
    RunCounts
  >;

/** Throttle interval for refreshing Redis bulk sync status TTL during long runs (`O2`). */
export const STATUS_HEARTBEAT_MS = 60_000;

export type EnqueuedBulkSync = {
  accepted: true;
  alreadyRunning: boolean;
  status: BulkSyncState;
  runId: string;
  startedAt: string;
};

// Local single-flight queue fallback when Modules.LOCKING is absent (e.g. minimal unit tests).
let enqueueTail: Promise<void> = Promise.resolve();

async function withEnqueueLock<T>(container: MedusaContainer, run: () => Promise<T>): Promise<T> {
  const locking = resolveLocking(container);
  if (locking !== undefined) {
    return locking.execute(BULK_ENQUEUE_LOCK_KEY, run, { timeout: 10, expire: 30 });
  }
  const previous = enqueueTail;
  let release!: () => void;
  enqueueTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await run();
  } finally {
    release();
  }
}

/**
 * Enqueues an asynchronous bulk sync on Medusa's Event Bus (`ARCH-06`), guarded by a single-flight
 * lock so concurrent admin triggers join the in-flight run instead of piling up.
 */
export async function enqueueBulkSync(
  container: MedusaContainer,
): Promise<EnqueuedBulkSync | undefined> {
  const payload = payloadModule(container);
  if (payload === undefined) return undefined;

  return withEnqueueLock(container, async () => {
    const current = await payload.syncStatus();
    if (
      (current.state === "queued" || current.state === "running") &&
      current.runId !== null &&
      current.startedAt !== null
    ) {
      return {
        accepted: true,
        alreadyRunning: true,
        status: current.state,
        runId: current.runId,
        startedAt: current.startedAt,
      };
    }

    const runId = randomUUID();
    const startedAt = new Date().toISOString();
    await payload.setSyncStatus({ state: "queued", runId, startedAt });
    const bus = container.resolve(Modules.EVENT_BUS);
    try {
      await bus.emit({
        name: PAYLOAD_BULK_SYNC_EVENT,
        data: { runId, startedAt },
      });
    } catch (error) {
      await payload.clearSyncStatus(runId).catch(() => undefined);
      throw error;
    }
    return {
      accepted: true,
      alreadyRunning: false,
      status: "queued",
      runId,
      startedAt,
    };
  });
}

/**
 * Compares every synced document both ways (D75, M9 LOG-06 & ARCH-06): streams Medusa's records in
 * keyset pages of 200, fetches only each page's matching Payload docs in bounded batches to diff
 * all `SYNCED_FIELDS`, then streams Payload's documents page-by-page to soft-delete records absent
 * from Medusa (verifying candidates against live Medusa rows so records created mid-run are never
 * falsely marked deleted). `force` (the bulk sync) writes every record. Never throws; the run's
 * counts are persisted for Settings → Payload.
 */
export async function reconcile(
  container: MedusaContainer,
  { kind, force = false, runId }: { kind: SyncRun["kind"]; force?: boolean; runId?: string },
): Promise<SyncRun | undefined> {
  const payload = payloadModule(container);
  if (payload === undefined) return undefined;
  const logger = loggerOf(container);
  const runStartedAt = new Date().toISOString();
  let entered = false;
  let recorded = false;

  const recordBulkFailure = async (errorMessage: string): Promise<SyncRun | undefined> => {
    if (kind !== "bulk" || runId === undefined || recorded) return undefined;
    const failedRun: SyncRun = {
      kind: "bulk",
      runId,
      startedAt: runStartedAt,
      finishedAt: new Date().toISOString(),
      collections: emptyCollections(),
      errors: [errorMessage],
    };
    recorded = true;
    await payload.recordRun(failedRun).catch(() => undefined);
    return failedRun;
  };

  const executeRun = async (): Promise<SyncRun> => {
    entered = true;
    const query = queryOf(container);
    const startedAt = new Date().toISOString();
    let lastHeartbeatAt = Date.now();
    if (runId !== undefined) {
      await payload.setSyncStatus({ state: "running", runId, startedAt });
    }
    const refreshStatusIfDue = async () => {
      if (runId === undefined) return;
      const now = Date.now();
      if (now - lastHeartbeatAt < STATUS_HEARTBEAT_MS) return;
      lastHeartbeatAt = now;
      await payload.setSyncStatus({ state: "running", runId, startedAt }).catch(() => undefined);
    };

    const errors: string[] = [];
    const collections = {} as Record<SyncCollection, RunCounts>;

    for (const collection of SYNC_COLLECTIONS) {
      const counts = emptyCounts();
      collections[collection] = counts;
      // Only the ids are kept across pages (D149): each page's documents are diffed and dropped.
      const inMedusa = new Set<string>();
      const medusaIdOfPayloadId = new Map<string, string>();
      // A category whose parent is on a later page is written first without it; it is written again
      // after the last page, once every parent exists (one more write, never a missing link).
      const again: SyncDocument[] = [];

      /** Writes one document; true when a reference's target was not in Payload yet. */
      const write = async (document: SyncDocument, need: "create" | "update"): Promise<boolean> => {
        try {
          const { result } = await syncPayloadDocumentWorkflow(container).run({
            input: { collection, document },
          });
          if (result.skipped) {
            counts.unchanged++;
            return false;
          }
          counts[need === "create" ? "created" : "updated"]++;
          return result.missing.length > 0;
        } catch (error) {
          counts.failed++;
          errors.push(`${collection} ${document.fields.medusaId}: ${message(error)}`);
          return false;
        }
      };

      /**
       * The second write of each document whose parent was not in Payload yet. Failures and
       * unresolved references are tracked in `relinkFailed` without decrementing
       * `created`/`updated` (`LOG-06`, `O3`), since the document itself was written on pass 1.
       */
      const relink = async () => {
        for (const document of again) {
          try {
            const { result } = await syncPayloadDocumentWorkflow(container).run({
              input: { collection, document },
            });
            if (result.missing.length > 0) {
              counts.relinkFailed++;
              errors.push(
                `${collection} ${document.fields.medusaId}: missing reference(s) ${result.missing.join(", ")}`,
              );
            }
          } catch (error) {
            counts.relinkFailed++;
            errors.push(`${collection} ${document.fields.medusaId}: ${message(error)}`);
          }
        }
      };

      let readComplete = false;
      try {
        for await (const page of readDocumentPages(query, collection)) {
          await refreshStatusIfDue();
          const ordered = parentsFirst(page);
          const pageIds = ordered.map((document) => document.fields.medusaId);
          for (const id of pageIds) inMedusa.add(id);

          const storedByMedusaId = await payload.findDocumentsByMedusaIds(collection, pageIds);
          if (collection === "categories") {
            const unknownParents: (number | string)[] = [];
            for (const stored of storedByMedusaId.values()) {
              medusaIdOfPayloadId.set(String(stored.id), stored.medusaId);
              if (stored.parent !== null && !medusaIdOfPayloadId.has(String(stored.parent))) {
                unknownParents.push(stored.parent);
              }
            }
            if (unknownParents.length > 0) {
              const resolvedParents = await payload.findMedusaIdsByPayloadIds(
                "categories",
                unknownParents,
              );
              for (const [payloadId, medusaId] of resolvedParents) {
                medusaIdOfPayloadId.set(payloadId, medusaId);
              }
            }
          }

          for (const document of ordered) {
            const stored = storedByMedusaId.get(document.fields.medusaId);
            const need = force
              ? stored !== undefined
                ? "update"
                : "create"
              : needsWrite(document, stored, medusaIdOfPayloadId);
            if (need === null) {
              counts.unchanged++;
              continue;
            }
            if (await write(document, need)) again.push(document);
          }
        }
        readComplete = true;
      } catch (error) {
        // A page that could not be read leaves Medusa's ids incomplete: nothing is marked deleted.
        // The pages already written still get their parents' links (PR 150 review, item 2).
        counts.failed++;
        errors.push(`${collection}: ${message(error)}`);
      }
      await relink();
      if (!readComplete) continue;

      try {
        for await (const storedPage of payload.listDocumentPages(collection)) {
          await refreshStatusIfDue();
          const candidates = storedPage.filter(
            (document) => !document.deletedInMedusa && !inMedusa.has(document.medusaId),
          );
          if (candidates.length === 0) continue;

          // Verify candidates against live Medusa records so a record created after Pass 1 passed
          // its id (and already written to Payload by the subscriber) is never marked deleted.
          // Capture `verifiedAt` right before the live query so deletes beat earlier updates
          // without clobbering records recreated strictly after verification (`O4`).
          const verifiedAt = new Date().toISOString();
          const { data: liveRows } = await query.graph({
            entity: ENTITY[collection],
            fields: ["id"],
            filters: { id: candidates.map((document) => document.medusaId) },
          });
          const alive = new Set(
            liveRows
              .map((row) => (row as { id?: unknown } | null)?.id)
              .filter((id): id is string => typeof id === "string"),
          );

          for (const document of candidates) {
            if (alive.has(document.medusaId)) continue;
            try {
              const { result } = await markPayloadDeletedWorkflow(container).run({
                input: {
                  collection,
                  medusaId: document.medusaId,
                  medusaUpdatedAt: verifiedAt,
                },
              });
              if (result.found && !result.skipped) {
                counts.deleted++;
              }
            } catch (error) {
              counts.failed++;
              errors.push(`${collection} ${document.medusaId}: ${message(error)}`);
            }
          }
        }
      } catch (error) {
        counts.failed++;
        errors.push(`${collection}: ${message(error)}`);
      }
    }

    const run: SyncRun = {
      kind,
      ...(runId !== undefined ? { runId } : {}),
      startedAt,
      finishedAt: new Date().toISOString(),
      collections,
      errors: errors.slice(0, 20),
    };
    await payload.recordRun(run);
    recorded = true;
    return run;
  };

  const locking = resolveLocking(container);
  if (locking === undefined) {
    try {
      return await executeRun();
    } catch (error) {
      const reason = message(error);
      logger.warn(`payload-sync: ${kind} failed: ${reason}`);
      return recordBulkFailure(`bulk sync failed: ${reason}`);
    }
  }
  try {
    return await locking.execute(BULK_SYNC_LOCK_KEY, executeRun, {
      timeout: kind === "bulk" ? 60 : 1,
      expire: 60,
    });
  } catch (error) {
    const reason = message(error);
    if (!entered) {
      if (kind === "reconcile") {
        logger.info(
          `payload-sync: skipping scheduled reconcile, another sync holds the lock (${reason})`,
        );
        return undefined;
      }
      logger.warn(`payload-sync: bulk sync could not acquire lock: ${reason}`);
      return recordBulkFailure(`bulk sync could not acquire lock: ${reason}`);
    }
    logger.warn(`payload-sync: ${kind} failed: ${reason}`);
    return recordBulkFailure(`bulk sync failed: ${reason}`);
  }
}

/** Everything bootstrap's import needs, from Medusa alone (`export-for-payload.ts`). */
export type { SyncExport };

export async function exportAll(container: MedusaContainer): Promise<SyncExport> {
  const query = queryOf(container);
  const documents = {} as Record<SyncCollection, SyncDocument[]>;
  for (const collection of SYNC_COLLECTIONS) {
    // The file holds everything anyway; the pages keep each query to 200 records.
    const read: SyncDocument[] = [];
    for await (const page of readDocumentPages(query, collection)) read.push(...page);
    documents[collection] = collection === "categories" ? parentsFirst(read) : read;
  }
  return { exportedAt: isoTime(new Date()), documents };
}
