// Lives here, not next to the helper: Medusa requires every file under src/search at boot.
import type { SearchTypes } from "@medusajs/framework/types";

import { PRODUCT_EVENTS, resolveProductIds } from "../../search/helpers/resolve-product-ids";

/** A context whose `query.graph` answers with the given rows and records its calls. */
function contextWith(rows: unknown[]) {
  const graph = jest.fn().mockResolvedValue({ data: rows });
  const context = {
    container: { query: { graph } },
  } as unknown as SearchTypes.SearchIngestionContext;

  return { context, graph };
}

describe("PRODUCT_EVENTS (LOG-17)", () => {
  it("subscribes to all six price-list.* events", () => {
    for (const event of [
      "price-list.created",
      "price-list.updated",
      "price-list.deleted",
      "price-list.prices_added",
      "price-list.prices_updated",
      "price-list.prices_removed",
    ]) {
      expect(PRODUCT_EVENTS).toContain(event);
    }
  });
});

describe("resolveProductIds", () => {
  it("maps a shared option to every product that uses it", async () => {
    const { context, graph } = contextWith([
      { id: "opt_size", products: [{ id: "prod_1" }, { id: "prod_2" }] },
    ]);

    const ids = await resolveProductIds(
      { name: "product-option.created", data: { id: "opt_size" } },
      context,
    );

    expect(ids).toEqual(["prod_1", "prod_2"]);
    // Options have `products` (a shared option has many) and no `product_id`.
    expect(graph).toHaveBeenCalledWith({
      entity: "product_option",
      fields: ["id", "products.id"],
      filters: { id: ["opt_size"] },
      withDeleted: false,
    });
  });

  it("returns nothing, and does not throw, for an option no product uses yet", async () => {
    const { context } = contextWith([
      { id: "opt_new", products: [] },
      { id: "opt_unlinked" },
      null,
      undefined,
    ]);

    await expect(
      resolveProductIds({ name: "product-option.created", data: [{ id: "opt_new" }] }, context),
    ).resolves.toEqual([]);
  });

  it("maps an option value through its option's products", async () => {
    const { context, graph } = contextWith([
      { id: "optval_1", option: { products: [{ id: "prod_1" }] } },
      { id: "optval_2", option: null },
    ]);

    const ids = await resolveProductIds(
      {
        name: "product-option-value.updated",
        data: [{ id: "optval_1" }, { id: "optval_2" }],
      },
      context,
    );

    expect(ids).toEqual(["prod_1"]);
    expect(graph).toHaveBeenCalledWith({
      entity: "product_option_value",
      fields: ["id", "option.products.id"],
      filters: { id: ["optval_1", "optval_2"] },
      withDeleted: false,
    });
  });

  it("reads deleted options and values with `withDeleted`", async () => {
    const { context, graph } = contextWith([]);

    await resolveProductIds({ name: "product-option.deleted", data: { id: "opt_gone" } }, context);

    expect(graph).toHaveBeenCalledWith(expect.objectContaining({ withDeleted: true }));
  });

  it("still maps variants, tags and categories as before", async () => {
    const variants = contextWith([{ product_id: "prod_1" }]);
    const tags = contextWith([{ products: [{ id: "prod_2" }, null] }]);

    await expect(
      resolveProductIds(
        { name: "product-variant.updated", data: { id: "variant_1" } },
        variants.context,
      ),
    ).resolves.toEqual(["prod_1"]);
    await expect(
      resolveProductIds({ name: "product-tag.updated", data: { id: "ptag_1" } }, tags.context),
    ).resolves.toEqual(["prod_2"]);
  });

  it("maps price-list.prices_{added,updated,removed} via price_set_ids to deduplicated products (LOG-17)", async () => {
    for (const name of [
      "price-list.prices_added",
      "price-list.prices_updated",
      "price-list.prices_removed",
    ]) {
      const { context, graph } = contextWith([
        { variant: { product_id: "prod_1" } },
        { variant: { product_id: "prod_1" } },
        { variant: { product_id: "prod_2" } },
        { variant: null },
      ]);
      const ids = await resolveProductIds(
        { name, data: { id: "plist_1", price_set_ids: ["pset_1", "pset_2"] } },
        context,
      );
      expect(ids).toEqual(["prod_1", "prod_2"]);
      expect(graph).toHaveBeenCalledWith({
        entity: "product_variant_price_set",
        fields: ["variant.product_id"],
        filters: { price_set_id: ["pset_1", "pset_2"] },
        withDeleted: true,
      });
    }
  });

  it("maps price-list.{created,updated,deleted} through price -> product_variant_price_set (LOG-17)", async () => {
    for (const [name, expectWithDeleted] of [
      ["price-list.created", false],
      ["price-list.updated", false],
      ["price-list.deleted", true],
    ] as const) {
      const graph = jest
        .fn()
        .mockResolvedValueOnce({ data: [{ price_set_id: "pset_1" }, { price_set_id: "pset_1" }] })
        .mockResolvedValueOnce({ data: [{ variant: { product_id: "prod_9" } }] });
      const context = {
        container: { query: { graph } },
      } as unknown as SearchTypes.SearchIngestionContext;

      const ids = await resolveProductIds({ name, data: { id: "plist_1" } }, context);
      expect(ids).toEqual(["prod_9"]);
      expect(graph).toHaveBeenNthCalledWith(1, {
        entity: "price",
        fields: ["price_set_id"],
        filters: { price_list_id: ["plist_1"] },
        withDeleted: expectWithDeleted,
      });
      expect(graph).toHaveBeenNthCalledWith(2, {
        entity: "product_variant_price_set",
        fields: ["variant.product_id"],
        filters: { price_set_id: ["pset_1"] },
        withDeleted: true,
      });
    }
  });

  it("passes product events through and ignores empty or unknown ones", async () => {
    const { context, graph } = contextWith([]);

    await expect(
      resolveProductIds(
        { name: "product.updated", data: [{ id: "prod_1" }, { id: "prod_2" }] },
        context,
      ),
    ).resolves.toEqual(["prod_1", "prod_2"]);
    await expect(
      resolveProductIds({ name: "product-option.created", data: {} }, context),
    ).resolves.toEqual([]);
    await expect(
      resolveProductIds({ name: "price-list.prices_added", data: {} }, context),
    ).resolves.toEqual([]);
    await expect(
      resolveProductIds({ name: "other.created", data: { id: "x" } }, context),
    ).resolves.toEqual([]);
    expect(graph).not.toHaveBeenCalled();
  });
});
