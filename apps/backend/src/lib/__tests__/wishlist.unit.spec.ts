import {
  WISHLIST_MAX_ITEMS,
  prepareWishlistMergeAdditions,
  sortWishlistItemsNewestFirst,
  toPublicWishlistItem,
} from "../wishlist";

describe("wishlist helpers (D164)", () => {
  it("keeps WISHLIST_MAX_ITEMS at 100", () => {
    expect(WISHLIST_MAX_ITEMS).toBe(100);
  });

  it("maps internal rows to public DTOs without leaking customer_id", () => {
    const dto = toPublicWishlistItem({
      id: "witem_1",
      product_id: "prod_1",
      variant_id: "var_1",
      created_at: new Date("2026-12-05T12:00:00.000Z"),
    });
    expect(dto).toEqual({
      product_id: "prod_1",
      variant_id: "var_1",
      created_at: "2026-12-05T12:00:00.000Z",
    });
    expect("customer_id" in dto).toBe(false);
    expect("id" in dto).toBe(false);
  });

  it("orders items newest-first by created_at descending with id descending tiebreak", () => {
    const sorted = sortWishlistItemsNewestFirst([
      { id: "witem_a", created_at: "2026-12-05T10:00:00.000Z" },
      { id: "witem_c", created_at: "2026-12-05T12:00:00.000Z" },
      { id: "witem_b", created_at: "2026-12-05T10:00:00.000Z" },
    ]);
    expect(sorted.map((row) => row.id)).toEqual(["witem_c", "witem_b", "witem_a"]);
  });

  it("deduplicates merge additions and caps total items at 100", () => {
    const existing = new Set(Array.from({ length: 98 }, (_, idx) => `prod_existing_${idx}`));
    const additions = prepareWishlistMergeAdditions(existing, [
      { product_id: "prod_existing_0", variant_id: "var_dup" },
      { product_id: "prod_new_1", variant_id: "var_1" },
      { product_id: "prod_new_1", variant_id: "var_1b" },
      { product_id: "prod_new_2" },
      { product_id: "prod_new_3" },
    ]);
    expect(additions).toEqual([
      { product_id: "prod_new_1", variant_id: "var_1" },
      { product_id: "prod_new_2", variant_id: null },
    ]);
  });

  it("returns empty additions when existing wishlist is already at 100", () => {
    const existing = new Set(Array.from({ length: 100 }, (_, idx) => `prod_${idx}`));
    expect(prepareWishlistMergeAdditions(existing, [{ product_id: "prod_extra" }])).toEqual([]);
  });
});
