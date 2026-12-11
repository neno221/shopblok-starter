import { describe, expect, it } from "vitest";
import {
  ImportCountsSchema,
  SYNC_COLLECTIONS,
  SyncCollectionSchema,
  SyncDocumentSchema,
  SyncExportSchema,
} from "./sync";

describe("@shopblok/registry/sync schemas (ARCH-02)", () => {
  it("parses valid sync collections, documents, exports, and import counts", () => {
    for (const collection of SYNC_COLLECTIONS) {
      expect(SyncCollectionSchema.parse(collection)).toBe(collection);
    }

    const doc = {
      fields: { medusaId: "prod_01", title: "Linen Shirt", handle: "linen-shirt" },
      references: { parent: null, category: "pcat_01" },
    };
    expect(SyncDocumentSchema.parse(doc)).toEqual(doc);

    const exported = {
      exportedAt: "2026-12-10T00:00:00.000Z",
      documents: { products: [doc], categories: [], collections: [] },
    };
    expect(SyncExportSchema.parse(exported)).toEqual(exported);

    const counts = { created: 3, updated: 1, deleted: 0, unchanged: 5 };
    expect(ImportCountsSchema.parse(counts)).toEqual(counts);
  });

  it("rejects invalid collections, missing medusaId, and negative counts", () => {
    expect(SyncCollectionSchema.safeParse("markets").success).toBe(false);
    expect(SyncDocumentSchema.safeParse({ fields: { medusaId: "" }, references: {} }).success).toBe(
      false,
    );
    expect(
      ImportCountsSchema.safeParse({ created: -1, updated: 0, deleted: 0, unchanged: 0 }).success,
    ).toBe(false);
  });
});
