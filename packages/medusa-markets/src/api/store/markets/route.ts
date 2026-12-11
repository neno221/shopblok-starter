import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { readCachedMap } from "../../../lib/cache";

export {
  invalidateMarketsCache,
  MARKETS_CACHE_INVALIDATION_EVENTS,
  readCachedMap,
  STORE_MARKETS_CACHE_KEY,
  STORE_MARKETS_CACHE_TAG,
  STORE_MARKETS_CACHE_TTL_SECONDS,
  STORE_MARKETS_MEMORY_TTL_MS,
} from "../../../lib/cache";

/**
 * `GET /store/markets` (D92, M9 T138 / ARCH-09): the market map, in the shape of
 * `@shopblok/fixtures`' `MarketMap`, cached and invalidated synchronously on writes/compensations
 * (`invalidateMarketsCache`) and via `MARKETS_UPDATED_EVENT` / `region.*`. Closed countries are in
 * it (the storefront's 404 for them needs to know them). Medusa asks every `/store` route for the
 * publishable key.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ markets: await readCachedMap(req.scope) });
}
