import type { MedusaContainer, RemoteQueryFunction } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";

import { productIdsForPriceLists } from "../search/helpers/resolve-product-ids";

/**
 * Scheduled search index freshness helpers (`LOG-17`):
 * - `refreshTransitionedPriceLists` re-indexes products whose active price list crossed its
 *   `starts_at` or `ends_at` boundary within the catch-up window (Medusa emits no event on time
 *   transitions).
 * - `triggerDriftCatchup` triggers a zero-downtime `swap` reindex when the `product` index is
 *   ready, healing any silent mutations that emit no event (`linkProductsToSalesChannelWorkflow`,
 *   `batchLinkProductsToCategoryWorkflow`, direct `upsertVariantPricesWorkflow`).
 */

const PRODUCT_INDEX = "product";
const PAGE_SIZE = 200;
/** 15-minute window covers the 10-minute cron tick with overlap for scheduler jitter. */
export const PRICE_TRANSITION_WINDOW_MS = 15 * 60 * 1_000;

type SearchModule = {
  listIndexes(): Promise<{ name: string; status: string }[]>;
  ingest(event: { name: string; data: { id: string }[] }): Promise<unknown>;
  reindex(input: { index: string }): Promise<unknown>;
};

export type PriceListRow = {
  id: string;
  starts_at?: string | Date | null;
  ends_at?: string | Date | null;
};

function parseTimestamp(value: string | Date | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/** True when a price list's `starts_at` or `ends_at` fell inside `[nowMs - windowMs, nowMs]`. */
export function crossedBoundary(
  row: PriceListRow,
  nowMs: number,
  windowMs: number = PRICE_TRANSITION_WINDOW_MS,
): boolean {
  const fromMs = nowMs - windowMs;
  const startsMs = parseTimestamp(row.starts_at);
  if (startsMs !== null && startsMs >= fromMs && startsMs <= nowMs) return true;
  const endsMs = parseTimestamp(row.ends_at);
  return endsMs !== null && endsMs >= fromMs && endsMs <= nowMs;
}

export async function refreshTransitionedPriceLists(
  container: MedusaContainer,
  options?: { now?: Date; windowMs?: number },
): Promise<{ priceLists: number; products: number }> {
  const search = container.resolve(Modules.SEARCH, { allowUnregistered: true }) as
    SearchModule | undefined;
  if (!search) return { priceLists: 0, products: 0 };

  const productIndex = (await search.listIndexes()).find((index) => index.name === PRODUCT_INDEX);
  if (productIndex?.status !== "ready") return { priceLists: 0, products: 0 };

  const query = container.resolve(ContainerRegistrationKeys.QUERY) as RemoteQueryFunction;
  const nowMs = (options?.now ?? new Date()).getTime();
  const windowMs = options?.windowMs ?? PRICE_TRANSITION_WINDOW_MS;

  const transitionedIds: string[] = [];
  let after: string | undefined;
  for (;;) {
    const { data } = await query.graph({
      entity: "price_list",
      fields: ["id", "starts_at", "ends_at"],
      filters: {
        status: "active",
        ...(after === undefined ? {} : { id: { $gt: after } }),
      },
      pagination: { take: PAGE_SIZE, order: { id: "ASC" } },
    });
    const rows = data as PriceListRow[];
    for (const row of rows) {
      if (typeof row?.id === "string" && crossedBoundary(row, nowMs, windowMs)) {
        transitionedIds.push(row.id);
      }
    }
    if (rows.length < PAGE_SIZE) break;
    const lastId = rows[rows.length - 1]?.id;
    if (typeof lastId !== "string" || lastId === after) break;
    after = lastId;
  }

  if (transitionedIds.length === 0) return { priceLists: 0, products: 0 };

  const productIds = await productIdsForPriceLists(query, transitionedIds, false);
  for (let i = 0; i < productIds.length; i += PAGE_SIZE) {
    const batch = productIds.slice(i, i + PAGE_SIZE);
    await search.ingest({
      name: "product.updated",
      data: batch.map((id) => ({ id })),
    });
  }

  if (productIds.length > 0) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .info(
        `[Search] search-price-sync: re-indexed ${productIds.length} product(s) from ${transitionedIds.length} transitioned price list(s)`,
      );
  }

  return { priceLists: transitionedIds.length, products: productIds.length };
}

/** Triggers a zero-downtime swap reindex of the product index when it is ready. */
export async function triggerDriftCatchup(container: MedusaContainer): Promise<boolean> {
  const search = container.resolve(Modules.SEARCH, { allowUnregistered: true }) as
    SearchModule | undefined;
  if (!search) return false;

  const productIndex = (await search.listIndexes()).find((index) => index.name === PRODUCT_INDEX);
  if (productIndex?.status !== "ready") return false;

  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .info(
      `[Search] search-drift-catchup: triggering zero-downtime swap reindex of "${PRODUCT_INDEX}"`,
    );
  await search.reindex({ index: PRODUCT_INDEX });
  return true;
}
