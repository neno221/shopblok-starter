import type { Logger } from "@medusajs/framework/types";

import {
  createPayloadClient,
  PayloadRequestError,
  type PayloadClient,
  type PayloadDoc,
} from "./client";
import { SYNCED_FIELDS, type SyncCollection, type SyncDocument } from "./mapping";
import { createSyncStateStore, type SyncStateStore } from "./state";

export type PayloadModuleOptions = {
  serverUrl: string;
  apiKey: string;
  userCollection?: string;
  /** Shared Redis URL for sync status and lastRun across server/worker processes (`LOG-18`). */
  redisUrl?: string;
  /** Tests hand in a fake. */
  fetch?: typeof fetch;
  /** Tests hand in an isolated state store. */
  stateStore?: SyncStateStore;
};

/** A document's synced fields as they were before a write: what a compensation puts back. */
export type Snapshot = Record<string, unknown>;

export type Written = {
  id: number | string;
  /** The synced fields before the write; null when the write created the document or skipped it. */
  previous: Snapshot | null;
  /** True when a strictly newer `medusaUpdatedAt` was already stored, or already marked deleted. */
  skipped?: boolean;
};

/** One collection's part of a run. */
export type RunCounts = {
  created: number;
  updated: number;
  deleted: number;
  unchanged: number;
  failed: number;
  relinkFailed: number;
};

/** A reconcile or bulk run, for Settings → Payload. */
export type SyncRun = {
  kind: "reconcile" | "bulk";
  runId?: string;
  startedAt: string;
  finishedAt: string;
  collections: Record<SyncCollection, RunCounts>;
  errors: string[];
};

export type BulkSyncState = "idle" | "queued" | "running";

export type BulkSyncStatus = {
  state: BulkSyncState;
  runId: string | null;
  startedAt: string | null;
};

/** A synced document as the reconcile job compares it (`LOG-06`: every synced field). */
export type Listed = {
  id: number | string;
  medusaId: string;
  title: string | null;
  handle: string | null;
  thumbnail?: string | null;
  rank?: number | null;
  medusaUpdatedAt: string | null;
  deletedInMedusa: boolean;
  /** A category's parent, as a Payload id. */
  parent: number | string | null;
};

export type LinkReferencesOptions = {
  medusaId?: string;
  medusaUpdatedAt?: string;
};

export type LinkedReferences = {
  missing: string[];
  /** Previous reference fields before the patch, for compensation; null when nothing changed. */
  previous: Snapshot | null;
  skipped?: boolean;
};

const PAGE_SIZE = 500;
const LOOKUP_BATCH_SIZE = 50;

const idOf = (value: unknown): number | string | null =>
  typeof value === "number" || typeof value === "string"
    ? value
    : value !== null && typeof value === "object" && "id" in value
      ? ((value as { id: number | string }).id ?? null)
      : null;

function parseTime(value: unknown): number | null {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value !== "string" || value === "") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * True when Payload already holds a strictly newer `medusaUpdatedAt` than the incoming write, so
 * an out-of-order event cannot regress fresher data (`LOG-06`). Equal timestamps remain allowed so
 * reconcile drift-healing, relinks, and same-millisecond writes still apply.
 */
export function isStaleUpdate(existingUpdatedAt: unknown, incomingUpdatedAt: unknown): boolean {
  const existingMs = parseTime(existingUpdatedAt);
  const incomingMs = parseTime(incomingUpdatedAt);
  return existingMs !== null && incomingMs !== null && incomingMs < existingMs;
}

function syncedSelect(collection: SyncCollection): Record<string, true> {
  return Object.fromEntries(SYNCED_FIELDS[collection].map((field) => [field, true as const]));
}

function toListed(collection: SyncCollection, document: PayloadDoc): Listed | null {
  if (typeof document.medusaId !== "string") return null;
  return {
    id: document.id,
    medusaId: document.medusaId,
    title: typeof document.title === "string" ? document.title : null,
    handle: typeof document.handle === "string" ? document.handle : null,
    ...(collection === "products"
      ? { thumbnail: typeof document.thumbnail === "string" ? document.thumbnail : null }
      : {}),
    ...(collection === "categories"
      ? { rank: typeof document.rank === "number" ? document.rank : null }
      : {}),
    medusaUpdatedAt: typeof document.medusaUpdatedAt === "string" ? document.medusaUpdatedAt : null,
    deletedInMedusa: document.deletedInMedusa === true,
    parent: idOf(document.parent),
  };
}

/**
 * The Payload module (D75, SPEC §6.2): writes Medusa's catalog (products, categories and collections) into Payload over REST,
 * as the `medusa-sync` integration. Steps and jobs call it; it reads nothing from Medusa itself
 * (a module sees only its own container), so the reads are in `src/lib/payload-sync.ts`.
 */
export default class PayloadModuleService {
  protected readonly client: PayloadClient;
  protected readonly logger: Logger;
  protected readonly state_: SyncStateStore;
  readonly __hooks: { onApplicationShutdown: () => Promise<void> };

  constructor({ logger }: { logger: Logger }, options: PayloadModuleOptions) {
    this.logger = logger;
    this.client = createPayloadClient({
      serverUrl: options.serverUrl,
      apiKey: options.apiKey,
      userCollection: options.userCollection,
      fetch: options.fetch,
    });
    this.state_ =
      options.stateStore ??
      createSyncStateStore(options.redisUrl, (message) => this.logger.warn(message));
    this.__hooks = {
      onApplicationShutdown: async () => {
        await this.close();
      },
    };
  }

  async findByMedusaId(collection: SyncCollection, medusaId: string): Promise<PayloadDoc | null> {
    const { docs } = await this.client.find(collection, {
      where: { medusaId: { equals: medusaId } },
      limit: 1,
    });
    return docs[0] ?? null;
  }

  /**
   * Finds the most recently updated soft-deleted document carrying `handle` so a re-created Medusa
   * record re-attaches to its existing Payload document and preserves authored CMS content
   * (`LOG-18`).
   */
  async findSoftDeletedByHandle(
    collection: SyncCollection,
    handle: string,
  ): Promise<PayloadDoc | null> {
    if (handle === "") return null;
    const { docs } = await this.client.find(collection, {
      where: {
        handle: { equals: handle },
        deletedInMedusa: { equals: true },
      },
      sort: "-updatedAt",
      limit: 1,
    });
    const candidate = docs[0];
    if (
      candidate === undefined ||
      candidate.handle !== handle ||
      candidate.deletedInMedusa !== true
    ) {
      return null;
    }
    return candidate;
  }

  /**
   * An e-mail's template in one language (T70, D84), English where that language has no text;
   * `null` when Payload has none of the type. `timeoutMs` is the e-mail's own limit (2 s).
   */
  async findEmailTemplate(
    type: string,
    language: string,
    timeoutMs: number,
  ): Promise<PayloadDoc | null> {
    const { docs } = await this.client.find("email-templates", {
      where: { type: { equals: type } },
      limit: 1,
      locale: language,
      fallbackLocale: "en",
      timeoutMs,
    });
    return docs[0] ?? null;
  }

  /** The synced fields of a stored document, references as Payload ids. */
  snapshot(collection: SyncCollection, document: PayloadDoc): Snapshot {
    const snapshot: Snapshot = {};
    for (const name of [...SYNCED_FIELDS[collection], "syncedAt"]) {
      const value = document[name];
      snapshot[name] = name === "parent" ? idOf(value) : (value ?? null);
    }
    return snapshot;
  }

  private async updateIfFresh(
    collection: SyncCollection,
    existing: PayloadDoc,
    document: SyncDocument,
    data: Record<string, unknown>,
  ): Promise<Written> {
    if (isStaleUpdate(existing.medusaUpdatedAt, document.fields.medusaUpdatedAt)) {
      return { id: existing.id, previous: null, skipped: true };
    }
    const previous = this.snapshot(collection, existing);
    await this.client.update(collection, existing.id, data);
    return { id: existing.id, previous, skipped: false };
  }

  /**
   * Upserts a document's fields by `medusaId` (the references are `linkReferences`'s):
   * - Guards `medusaUpdatedAt` monotonicity so out-of-order events never overwrite newer state.
   * - Re-attaches a live document to a soft-deleted Payload document sharing its `handle` so
   *   CMS content and internal links survive delete + recreate (`LOG-18`).
   * - Retries `409` (and Payload's `400` unique validation) collisions as an update (`LOG-06`).
   *
   * Callers serialize per `collection:medusaId` via `Modules.LOCKING` (`sync-to-payload.ts`).
   */
  async writeDocument(collection: SyncCollection, document: SyncDocument): Promise<Written> {
    const data = { ...document.fields, syncedAt: new Date().toISOString() };
    const existing = await this.findByMedusaId(collection, document.fields.medusaId);
    if (existing !== null) {
      return this.updateIfFresh(collection, existing, document, data);
    }

    try {
      if (
        document.fields.deletedInMedusa !== true &&
        typeof document.fields.handle === "string" &&
        document.fields.handle !== ""
      ) {
        const softDeleted = await this.findSoftDeletedByHandle(collection, document.fields.handle);
        if (softDeleted !== null) {
          const previous = this.snapshot(collection, softDeleted);
          await this.client.update(collection, softDeleted.id, data);
          this.logger.info(
            `payload-sync: re-attached ${collection} ${document.fields.medusaId} to soft-deleted document ${softDeleted.id} (handle "${document.fields.handle}")`,
          );
          return { id: softDeleted.id, previous, skipped: false };
        }
      }

      const created = await this.client.create(collection, data);
      return { id: created.id, previous: null, skipped: false };
    } catch (error) {
      if (error instanceof PayloadRequestError && (error.status === 409 || error.status === 400)) {
        const collided = await this.findByMedusaId(collection, document.fields.medusaId);
        if (collided !== null) {
          return this.updateIfFresh(collection, collided, document, data);
        }
      }
      throw error;
    }
  }

  /** Puts a document's synced fields back as they were (a compensation). */
  async restoreDocument(collection: SyncCollection, id: number | string, previous: Snapshot) {
    await this.client.update(collection, id, previous);
  }

  /** Removes a document the failed run created (a compensation). */
  async removeDocument(collection: SyncCollection, id: number | string) {
    await this.client.delete(collection, id);
  }

  /**
   * Writes the references as Payload ids. A target that is not in Payload yet is written as
   * empty and named in `missing`; the reconcile job sees the difference and writes it later.
   * Returns `previous` reference values so the workflow step can compensate cleanly (`LOG-06`).
   */
  async linkReferences(
    collection: SyncCollection,
    id: number | string,
    references: SyncDocument["references"],
    options?: LinkReferencesOptions,
  ): Promise<LinkedReferences> {
    const entries = Object.entries(references);
    if (entries.length === 0) return { missing: [], previous: null, skipped: false };

    let previous: Snapshot | null = null;
    if (options?.medusaId !== undefined) {
      const current = await this.findByMedusaId(collection, options.medusaId);
      if (
        current === null ||
        String(current.id) !== String(id) ||
        (options.medusaUpdatedAt !== undefined &&
          isStaleUpdate(current.medusaUpdatedAt, options.medusaUpdatedAt))
      ) {
        return { missing: [], previous: null, skipped: true };
      }
      previous = {};
      for (const [name] of entries) {
        previous[name] = idOf(current[name]);
      }
    }

    const data: Record<string, number | string | null> = {};
    const missing: string[] = [];
    for (const [name, medusaId] of entries) {
      if (medusaId === null) {
        data[name] = null;
        continue;
      }
      // Every reference so far is a category's parent.
      const target = await this.findByMedusaId("categories", medusaId);
      if (target === null) missing.push(medusaId);
      data[name] = target?.id ?? null;
    }
    if (previous !== null && entries.every(([name]) => data[name] === previous[name])) {
      return { missing, previous: null, skipped: false };
    }
    await this.client.update(collection, id, data);
    return { missing, previous, skipped: false };
  }

  /**
   * Soft delete (D75): the document stays, marked, so the CMS content and references survive.
   * Persists `medusaUpdatedAt` and guards monotonicity against newer updates (`LOG-06`).
   */
  async markDeleted(
    collection: SyncCollection,
    medusaId: string,
    medusaUpdatedAt?: string,
  ): Promise<Written | null> {
    const existing = await this.findByMedusaId(collection, medusaId);
    if (existing === null) return null;
    const now = new Date().toISOString();
    const targetUpdatedAt = medusaUpdatedAt ?? now;
    if (isStaleUpdate(existing.medusaUpdatedAt, targetUpdatedAt)) {
      return { id: existing.id, previous: null, skipped: true };
    }
    if (existing.deletedInMedusa === true && existing.medusaUpdatedAt != null) {
      return { id: existing.id, previous: null, skipped: true };
    }
    const previous = this.snapshot(collection, existing);
    await this.client.update(collection, existing.id, {
      deletedInMedusa: true,
      medusaUpdatedAt: targetUpdatedAt,
      syncedAt: now,
    });
    return { id: existing.id, previous, skipped: false };
  }

  /**
   * Fetches only the Payload documents matching a bounded batch of `medusaIds`, projected to
   * `SYNCED_FIELDS` (`ARCH-06`, `LOG-06`).
   */
  async findDocumentsByMedusaIds(
    collection: SyncCollection,
    medusaIds: readonly string[],
  ): Promise<Map<string, Listed>> {
    const unique = [...new Set(medusaIds)];
    const found = new Map<string, Listed>();
    const select = syncedSelect(collection);
    for (let i = 0; i < unique.length; i += LOOKUP_BATCH_SIZE) {
      const chunk = unique.slice(i, i + LOOKUP_BATCH_SIZE);
      const result = await this.client.find(collection, {
        where: { medusaId: { in: chunk } },
        limit: chunk.length,
        page: 1,
        select,
      });
      for (const document of result.docs) {
        const listed = toListed(collection, document);
        if (listed !== null) found.set(listed.medusaId, listed);
      }
    }
    return found;
  }

  /** Resolves Payload document ids to their `medusaId` in bounded batches (for category parents). */
  async findMedusaIdsByPayloadIds(
    collection: SyncCollection,
    ids: readonly (number | string)[],
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids.map((id) => String(id)))];
    const found = new Map<string, string>();
    for (let i = 0; i < unique.length; i += LOOKUP_BATCH_SIZE) {
      const chunk = unique.slice(i, i + LOOKUP_BATCH_SIZE);
      const result = await this.client.find(collection, {
        where: { id: { in: chunk } },
        limit: chunk.length,
        page: 1,
        select: { medusaId: true },
      });
      for (const document of result.docs) {
        if (typeof document.medusaId === "string") {
          found.set(String(document.id), document.medusaId);
        }
      }
    }
    return found;
  }

  /**
   * Streams synced documents one keyset page at a time (`id > after`), projected to
   * `SYNCED_FIELDS`, so reconcile never buffers an entire Payload collection in memory (`ARCH-06`).
   */
  async *listDocumentPages(
    collection: SyncCollection,
    pageSize: number = PAGE_SIZE,
  ): AsyncGenerator<Listed[]> {
    const select = syncedSelect(collection);
    let after: number | string | undefined;
    for (;;) {
      const result = await this.client.find(collection, {
        ...(after === undefined ? {} : { where: { id: { greater_than: after } } }),
        limit: pageSize,
        page: 1,
        sort: "id",
        select,
      });
      const page: Listed[] = [];
      for (const document of result.docs) {
        const listed = toListed(collection, document);
        if (listed !== null) page.push(listed);
      }
      if (page.length > 0) yield page;
      if (!result.hasNextPage || result.docs.length < pageSize) return;
      const last = result.docs[result.docs.length - 1]!.id;
      if (last === after) return;
      after = last;
    }
  }

  /** Every synced document of a collection, collected from `listDocumentPages`. */
  async listDocuments(collection: SyncCollection): Promise<Listed[]> {
    const listed: Listed[] = [];
    for await (const page of this.listDocumentPages(collection)) {
      listed.push(...page);
    }
    return listed;
  }

  /** The last reconcile or bulk run (shared via Redis across server/worker processes, `LOG-18`). */
  async lastRun(): Promise<SyncRun | null> {
    return this.state_.getLastRun();
  }

  async recordRun(run: SyncRun): Promise<void> {
    await this.state_.setLastRun(run);
    const total = Object.values(run.collections).reduce(
      (sum, counts) => ({
        written: sum.written + counts.created + counts.updated + counts.deleted,
        failed: sum.failed + counts.failed + counts.relinkFailed,
      }),
      { written: 0, failed: 0 },
    );
    const message = `payload-sync: ${run.kind} wrote ${total.written} documents (${total.failed} failed)`;
    if (total.failed > 0 || run.errors.length > 0) this.logger.warn(message);
    else this.logger.info(message);
  }

  async syncStatus(): Promise<BulkSyncStatus> {
    return this.state_.getStatus();
  }

  async setSyncStatus(status: BulkSyncStatus, ttlMs?: number): Promise<void> {
    await this.state_.setStatus(status, ttlMs);
  }

  async clearSyncStatus(runId?: string): Promise<void> {
    await this.state_.clearStatus(runId);
  }

  async close(): Promise<void> {
    await this.state_.close();
  }
}
