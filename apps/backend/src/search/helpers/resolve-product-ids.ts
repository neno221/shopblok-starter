import type { RemoteQueryFunction, SearchTypes } from "@medusajs/framework/types";

const RESOLVE_BATCH_SIZE = 200;

// Core emits either a single `{ id }` or a batch of them.
function payloadIds(data: unknown): string[] {
  return (Array.isArray(data) ? data : [data])
    .map((entry) => (entry as { id?: string } | undefined)?.id)
    .filter((id): id is string => Boolean(id));
}

// `price-list.prices_{added,updated,removed}` carry `{ id, price_set_ids }`.
function payloadPriceSetIds(data: unknown): string[] {
  const ids = (Array.isArray(data) ? data : [data]).flatMap((entry) => {
    const value = (entry as { price_set_ids?: unknown } | null | undefined)?.price_set_ids;
    return Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  });
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && id !== ""))];
}

/**
 * The products behind rows of another entity, read through `query.graph`.
 * Deleted rows are soft-deleted, so they're still readable with `withDeleted`,
 * which is how a deleted variant or category still leads back to its products.
 */
async function relatedProductIds(
  query: RemoteQueryFunction,
  entity: string,
  fields: string[],
  ids: string[],
  pick: (row: Record<string, any>) => (string | null | undefined)[],
  withDeleted: boolean,
): Promise<string[]> {
  const { data } = await query.graph({
    entity,
    fields,
    filters: { id: ids },
    withDeleted,
  });

  return (data as (Record<string, any> | null | undefined)[])
    .flatMap((row) => (row ? pick(row) : []))
    .filter((id): id is string => Boolean(id));
}

/** The ids of the products behind a to-many relation read as `[{ id }, …]`. */
function relationIds(relation: ({ id?: string | null } | null)[] | null | undefined) {
  return (relation ?? []).map((product) => product?.id);
}

/** Resolves price sets to their owning product ids in bounded batches (`LOG-17`). */
export async function productIdsForPriceSets(
  query: Pick<RemoteQueryFunction, "graph">,
  priceSetIds: readonly string[],
): Promise<string[]> {
  const uniqueSets = [...new Set(priceSetIds.filter((id) => id !== ""))];
  if (uniqueSets.length === 0) return [];
  const productIds = new Set<string>();

  for (let i = 0; i < uniqueSets.length; i += RESOLVE_BATCH_SIZE) {
    const chunk = uniqueSets.slice(i, i + RESOLVE_BATCH_SIZE);
    const { data } = await query.graph({
      entity: "product_variant_price_set",
      fields: ["variant.product_id"],
      filters: { price_set_id: chunk },
      withDeleted: true,
    });
    for (const row of data as (Record<string, any> | null | undefined)[]) {
      const productId = row?.variant?.product_id ?? row?.variant?.product?.id;
      if (typeof productId === "string" && productId !== "") {
        productIds.add(productId);
      }
    }
  }

  return [...productIds];
}

/**
 * Resolves price lists to every affected product id (`LOG-17`). `withDeleted` is true only for
 * `price-list.deleted` (whose prices are soft-deleted with the list), never for live lists so
 * previously removed prices are not re-indexed.
 */
export async function productIdsForPriceLists(
  query: Pick<RemoteQueryFunction, "graph">,
  priceListIds: readonly string[],
  withDeleted: boolean,
): Promise<string[]> {
  const uniqueLists = [...new Set(priceListIds.filter((id) => id !== ""))];
  if (uniqueLists.length === 0) return [];
  const priceSetIds = new Set<string>();

  for (let i = 0; i < uniqueLists.length; i += RESOLVE_BATCH_SIZE) {
    const chunk = uniqueLists.slice(i, i + RESOLVE_BATCH_SIZE);
    const { data } = await query.graph({
      entity: "price",
      fields: ["price_set_id"],
      filters: { price_list_id: chunk },
      withDeleted,
    });
    for (const row of data as (Record<string, any> | null | undefined)[]) {
      if (typeof row?.price_set_id === "string" && row.price_set_id !== "") {
        priceSetIds.add(row.price_set_id);
      }
    }
  }

  return productIdsForPriceSets(query, [...priceSetIds]);
}

/**
 * Deleting a sales channel removes its product links, so the products can no
 * longer be found through `query.graph`. The index still holds the channel on
 * each document, which is what's searched here.
 */
async function productIdsInSalesChannels(
  query: RemoteQueryFunction,
  salesChannelIds: string[],
): Promise<string[]> {
  const ids: string[] = [];
  let skip = 0;

  while (true) {
    const { search_result: result } = await query.search({
      entity: "product",
      fields: ["id"],
      filters: { sales_channel_ids: salesChannelIds },
      pagination: { skip, take: RESOLVE_BATCH_SIZE },
    });

    ids.push(...result.hits.map((hit) => hit.id));

    if (result.hits.length < RESOLVE_BATCH_SIZE) {
      return ids;
    }

    skip += RESOLVE_BATCH_SIZE;
  }
}

export const PRODUCT_EVENTS = [
  "product.created",
  "product.updated",
  "product.deleted",
  "product-variant.created",
  "product-variant.updated",
  "product-variant.deleted",
  "price-list.created",
  "price-list.updated",
  "price-list.deleted",
  "price-list.prices_added",
  "price-list.prices_updated",
  "price-list.prices_removed",
  "product-option.created",
  "product-option.updated",
  "product-option.deleted",
  "product-option-value.updated",
  "product-option-value.deleted",
  "product-tag.updated",
  "product-tag.deleted",
  "product-category.updated",
  "product-category.deleted",
  "product-collection.updated",
  "product-collection.deleted",
  "sales-channel.deleted",
  "translation.created",
  "translation.updated",
  "translation.deleted",
] as const;

const PRICE_LIST_PRICE_EVENTS = new Set([
  "price-list.prices_added",
  "price-list.prices_updated",
  "price-list.prices_removed",
]);

/**
 * The products an event affects. A product event carries them directly; an
 * event about a variant, option, tag, category, collection, sales channel, or price list is
 * mapped to the products behind it.
 */
export async function resolveProductIds(
  event: { name: string; data: unknown },
  { container: { query } }: SearchTypes.SearchIngestionContext,
): Promise<string[]> {
  if (PRICE_LIST_PRICE_EVENTS.has(event.name)) {
    const priceSetIds = payloadPriceSetIds(event.data);
    if (priceSetIds.length > 0) {
      return productIdsForPriceSets(query, priceSetIds);
    }
    const listIds = payloadIds(event.data);
    return listIds.length > 0 ? productIdsForPriceLists(query, listIds, false) : [];
  }

  const ids = payloadIds(event.data);

  if (!ids.length) {
    return [];
  }

  const [entity] = event.name.split(".");
  const deleted = event.name.endsWith(".deleted");

  switch (entity) {
    case "product":
      return ids;
    case "product-variant":
      return relatedProductIds(
        query,
        "product_variant",
        ["product_id"],
        ids,
        (row) => [row.product_id],
        deleted,
      );
    // Since 2.16 an option can be shared by many products, so it has `products`
    // and no `product_id`.
    case "product-option":
      return relatedProductIds(
        query,
        "product_option",
        ["id", "products.id"],
        ids,
        (row) => relationIds(row.products),
        deleted,
      );
    case "product-option-value":
      return relatedProductIds(
        query,
        "product_option_value",
        ["id", "option.products.id"],
        ids,
        (row) => relationIds(row.option?.products),
        deleted,
      );
    case "product-tag":
      return relatedProductIds(
        query,
        "product_tag",
        ["products.id"],
        ids,
        (row) => relationIds(row.products),
        deleted,
      );
    case "product-category":
      return relatedProductIds(
        query,
        "product_category",
        ["products.id"],
        ids,
        (row) => relationIds(row.products),
        deleted,
      );
    case "product-collection":
      return relatedProductIds(
        query,
        "product_collection",
        ["products.id"],
        ids,
        (row) => relationIds(row.products),
        deleted,
      );
    case "price-list":
      return productIdsForPriceLists(query, ids, deleted);
    case "sales-channel":
      return productIdsInSalesChannels(query, ids);
    default:
      return [];
  }
}
