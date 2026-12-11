import { z } from "zod";

/**
 * The Medusa → Payload sync's schemas and shapes (T60, D75; moved from `@shopblok/fixtures/sync`
 * in M9 T139 ARCH-02), shared by the backend (which writes them), the storefront's import (which
 * reads them), and bootstrap (which reports the import's counts).
 */

export const SYNC_COLLECTIONS = ["products", "categories", "collections"] as const;

export const SyncCollectionSchema = z.enum(SYNC_COLLECTIONS);
export type SyncCollection = z.infer<typeof SyncCollectionSchema>;

/** One document: the synced fields, and the references to other documents by Medusa id. */
export const SyncDocumentSchema = z.object({
  fields: z.object({ medusaId: z.string().min(1) }).catchall(z.unknown()),
  references: z.record(z.string(), z.string().nullable()),
});
export type SyncDocument = z.infer<typeof SyncDocumentSchema>;

/** What `export-for-payload.ts` writes and `import-from-medusa.ts` reads (bootstrap step 10). */
export const SyncExportSchema = z.object({
  exportedAt: z.string(),
  documents: z.object({
    products: z.array(SyncDocumentSchema),
    categories: z.array(SyncDocumentSchema),
    collections: z.array(SyncDocumentSchema),
  }),
});
export type SyncExport = z.infer<typeof SyncExportSchema>;

/** What `import-from-medusa.ts` prints as `{"importFromMedusa":…}`. */
export const ImportCountsSchema = z.object({
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  deleted: z.number().int().nonnegative(),
  unchanged: z.number().int().nonnegative(),
});
export type ImportCounts = z.infer<typeof ImportCountsSchema>;
