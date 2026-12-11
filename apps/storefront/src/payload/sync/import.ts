import type { Payload, TypedUser } from "payload";
import type {
  ImportCounts,
  SyncCollection,
  SyncDocument,
  SyncExport,
} from "@shopblok/registry/sync";
import { idOf } from "../id-of";

/**
 * Bootstrap's first sync, the Payload half (D75, `pnpm bootstrap` step 10; M9 ARCH-06 & LOG-18):
 * the documents the backend's `export-for-payload.ts` wrote, upserted in bounded select-projected
 * batches by `medusaId` through the Local API as the `medusa-sync` integration (`overrideAccess:
 * false`, so the same field access applies as to the backend's REST writes), then the references,
 * then keyset-paginated soft deletes. The market map is not part of it (M4b, D95: Medusa holds it).
 * A document that already matches Medusa is not written, so a second bootstrap changes nothing.
 */

export const SYNC_COLLECTIONS = [
  "products",
  "categories",
  "collections",
] as const satisfies readonly SyncCollection[];

export const IMPORT_PAGE_SIZE = 200;

export type { ImportCounts, SyncDocument, SyncExport };

type Stored = Record<string, unknown> & { id: number | string; medusaId: string };

/** Only the fields compared by the import — never rich text, blocks, galleries, or SEO metadata. */
const SYNC_SELECT: Record<SyncCollection, Record<string, true>> = {
  products: {
    medusaId: true,
    title: true,
    handle: true,
    thumbnail: true,
    deletedInMedusa: true,
    medusaUpdatedAt: true,
  },
  categories: {
    medusaId: true,
    title: true,
    handle: true,
    rank: true,
    parent: true,
    deletedInMedusa: true,
    medusaUpdatedAt: true,
  },
  collections: {
    medusaId: true,
    title: true,
    handle: true,
    deletedInMedusa: true,
    medusaUpdatedAt: true,
  },
};

/** No revalidation per write: nothing has cached these yet, and a script has no Next cache. */
const CONTEXT = { disableRevalidate: true };

const sameValue = (field: string, stored: unknown, wanted: unknown): boolean => {
  if (field === "medusaUpdatedAt") {
    return (
      typeof stored === "string" &&
      typeof wanted === "string" &&
      Date.parse(stored) === Date.parse(wanted)
    );
  }
  return (stored ?? null) === (wanted ?? null);
};

export async function importFromMedusa(
  payload: Payload,
  user: TypedUser,
  exported: Pick<SyncExport, "documents">,
  pageSize: number = IMPORT_PAGE_SIZE,
): Promise<ImportCounts> {
  const limit = Math.max(1, Math.floor(pageSize));
  const counts: ImportCounts = {
    created: 0,
    updated: 0,
    deleted: 0,
    unchanged: 0,
  };
  const access = { user, overrideAccess: false, context: CONTEXT, depth: 0 } as const;
  const syncedAt = new Date().toISOString();

  for (const collection of SYNC_COLLECTIONS) {
    const documents = exported.documents[collection] ?? [];
    const select = SYNC_SELECT[collection];
    const payloadIdByMedusaId = new Map<string, number | string>();
    const currentRefsByMedusaId = new Map<string, Record<string, number | string | null>>();
    const written = new Set<string>();

    // Pass 1: bounded batches of synced fields only (references wait for pass 2).
    for (let offset = 0; offset < documents.length; offset += limit) {
      const batch = documents.slice(offset, offset + limit);
      const batchIds = batch.map((document) => document.fields.medusaId);
      const { docs } = await payload.find({
        collection,
        where: { medusaId: { in: batchIds } },
        limit: batchIds.length,
        page: 1,
        select: select as never,
        ...access,
      });
      const stored = new Map(
        (docs as unknown as Stored[]).map((document) => [document.medusaId, document]),
      );

      for (const document of batch) {
        const medusaId = document.fields.medusaId;
        let current = stored.get(medusaId);

        // LOG-18: re-attach a live document to a soft-deleted doc sharing its handle so authored
        // CMS content survives delete + recreate.
        if (
          current === undefined &&
          document.fields.deletedInMedusa !== true &&
          typeof document.fields.handle === "string" &&
          document.fields.handle !== ""
        ) {
          const { docs: softDeletedDocs } = await payload.find({
            collection,
            where: {
              and: [
                { handle: { equals: document.fields.handle } },
                { deletedInMedusa: { equals: true } },
              ],
            },
            sort: "-updatedAt",
            limit: 1,
            page: 1,
            select: select as never,
            ...access,
          });
          const candidate = softDeletedDocs[0] as unknown as Stored | undefined;
          if (
            candidate !== undefined &&
            candidate.handle === document.fields.handle &&
            candidate.deletedInMedusa === true
          ) {
            current = candidate;
          }
        }

        const changed =
          current === undefined ||
          Object.entries(document.fields).some(
            ([field, value]) => !sameValue(field, current[field], value),
          );

        let id: number | string;
        if (current === undefined) {
          const created = (await payload.create({
            collection,
            data: { ...document.fields, syncedAt } as never,
            ...access,
          })) as unknown as Stored;
          id = created.id;
          counts.created++;
          written.add(medusaId);
        } else if (changed) {
          await payload.update({
            collection,
            id: current.id,
            data: { ...document.fields, syncedAt } as never,
            ...access,
          });
          id = current.id;
          counts.updated++;
          written.add(medusaId);
        } else {
          id = current.id;
          counts.unchanged++;
        }

        payloadIdByMedusaId.set(medusaId, id);
        const refNames = Object.keys(document.references);
        if (refNames.length > 0) {
          const snapshot: Record<string, number | string | null> = {};
          for (const name of refNames) {
            snapshot[name] = current === undefined ? null : (idOf(current[name]) ?? null);
          }
          currentRefsByMedusaId.set(medusaId, snapshot);
        }
      }
    }

    // Pass 2: references, as Payload ids, now that every document exists.
    for (const document of documents) {
      const references = Object.entries(document.references);
      if (references.length === 0) continue;
      const medusaId = document.fields.medusaId;
      const id = payloadIdByMedusaId.get(medusaId);
      if (id === undefined) continue;
      const currentRefs = currentRefsByMedusaId.get(medusaId) ?? {};
      const data: Record<string, number | string | null> = {};
      for (const [field, targetMedusaId] of references) {
        let target: number | string | null = null;
        if (targetMedusaId !== null) {
          if (payloadIdByMedusaId.has(targetMedusaId)) {
            target = payloadIdByMedusaId.get(targetMedusaId) ?? null;
          } else {
            const { docs: foundTargets } = await payload.find({
              collection: "categories",
              where: { medusaId: { equals: targetMedusaId } },
              limit: 1,
              page: 1,
              select: { medusaId: true } as never,
              ...access,
            });
            const foundTarget = foundTargets[0] as unknown as Stored | undefined;
            if (foundTarget !== undefined) {
              target = foundTarget.id;
              payloadIdByMedusaId.set(targetMedusaId, foundTarget.id);
            }
          }
        }
        if ((currentRefs[field] ?? null) !== target) data[field] = target;
      }
      if (Object.keys(data).length === 0) continue;
      await payload.update({ collection, id, data: data as never, ...access });
      // A document written only for its reference counts as updated, not unchanged.
      if (!written.has(medusaId)) {
        counts.unchanged--;
        counts.updated++;
        written.add(medusaId);
      }
    }

    // Pass 3: keyset-paginated sweep of live Payload documents absent from Medusa (`ARCH-06`).
    const inMedusa = new Set(documents.map((document) => document.fields.medusaId));
    let after: number | string | undefined;
    for (;;) {
      const result = await payload.find({
        collection,
        where:
          after === undefined
            ? { deletedInMedusa: { not_equals: true } }
            : {
                and: [{ deletedInMedusa: { not_equals: true } }, { id: { greater_than: after } }],
              },
        limit,
        page: 1,
        sort: "id",
        select: { medusaId: true, deletedInMedusa: true } as never,
        ...access,
      });
      const page = result.docs as unknown as Stored[];
      for (const current of page) {
        if (inMedusa.has(current.medusaId) || current.deletedInMedusa === true) continue;
        await payload.update({
          collection,
          id: current.id,
          data: { deletedInMedusa: true, syncedAt } as never,
          ...access,
        });
        counts.deleted++;
      }
      if (page.length < limit || result.hasNextPage === false) break;
      const last = page[page.length - 1]!.id;
      if (last === after) break;
      after = last;
    }
  }

  return counts;
}
