import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type {
  ICachingModuleService,
  IEventBusModuleService,
  MedusaContainer,
} from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

import { readMap } from "../../../lib/overview";
import type { MarketMap } from "../../../lib/types";
import { MARKETS_UPDATED_EVENT } from "../../../workflows/save-market-country";

/**
 * Shared cache key & tag for `GET /store/markets` (M9 T138, ARCH-09).
 * Matches `STORE_MARKETS_CACHE_TAG` in `apps/backend/src/lib/storefront-revalidate.ts` so
 * `medusa-worker` clears Redis cache entries on `shopblok.markets.updated` in split
 * server/worker deployments.
 */
export const STORE_MARKETS_CACHE_KEY = "shopblok:store:markets";
export const STORE_MARKETS_CACHE_TAG = "shopblok:store:markets";

/** Events that invalidate the cached market map (`MARKETS_UPDATED_EVENT` + Medusa `region.*`). */
export const MARKETS_CACHE_INVALIDATION_EVENTS = [
  MARKETS_UPDATED_EVENT,
  "region.created",
  "region.updated",
  "region.deleted",
] as const;

/** Redis (`Modules.CACHING`) TTL in seconds; invalidated eagerly on market/region events. */
export const STORE_MARKETS_CACHE_TTL_SECONDS = 300;
/** Process-local fallback TTL (ms) when `Modules.CACHING` is unregistered. */
export const STORE_MARKETS_MEMORY_TTL_MS = 60_000;

const SUBSCRIBER_ID = "shopblok-store-markets-cache";

type CacheSlot = {
  generation: number;
  entry?: { value: MarketMap; expiresAt: number };
  inFlight?: { generation: number; promise: Promise<MarketMap> };
  caching?: ICachingModuleService;
  pendingClear: Promise<void> | null;
};

const slotsByBus = new WeakMap<object, CacheSlot>();

function resolveOptional<T>(container: MedusaContainer, key: string): T | undefined {
  try {
    if (typeof container.hasRegistration === "function" && !container.hasRegistration(key)) {
      return undefined;
    }
    return container.resolve<T>(key);
  } catch {
    return undefined;
  }
}

function isMarketMap(value: unknown): value is MarketMap {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as { countries?: unknown }).countries) &&
    Array.isArray((value as { languages?: unknown }).languages)
  );
}

function getOrAttachSlot(
  eventBus: IEventBusModuleService,
  caching: ICachingModuleService | undefined,
): CacheSlot {
  let slot = slotsByBus.get(eventBus);
  if (slot !== undefined) {
    if (caching !== undefined) slot.caching = caching;
    return slot;
  }
  const created: CacheSlot = {
    generation: 0,
    caching,
    pendingClear: null,
  };
  slotsByBus.set(eventBus, created);
  const invalidate = async () => {
    created.generation += 1;
    created.entry = undefined;
    created.inFlight = undefined;
    if (created.caching !== undefined) {
      const cachingService = created.caching;
      const previous = created.pendingClear ?? Promise.resolve();
      const next = previous
        .then(() =>
          cachingService.clear({
            tags: [STORE_MARKETS_CACHE_TAG],
            options: { autoInvalidate: true },
          }),
        )
        .catch(() => undefined)
        .then(() => {
          if (created.pendingClear === next) created.pendingClear = null;
        });
      created.pendingClear = next;
      await next;
    }
  };
  for (const eventName of MARKETS_CACHE_INVALIDATION_EVENTS) {
    try {
      eventBus.subscribe(eventName, invalidate, { subscriberId: `${SUBSCRIBER_ID}:${eventName}` });
    } catch {
      // Ignore subscribe errors on minimal/mock containers; cache still falls back cleanly.
    }
  }
  return created;
}

/**
 * Reads the market map with caching (M9 T138, ARCH-09):
 * - When `Modules.CACHING` (Redis) is registered, caches directly in `Modules.CACHING` tagged with
 *   `STORE_MARKETS_CACHE_TAG` and `Region:list:*` (never layering an un-invalidated process-local
 *   cache on `medusa-server` when BullMQ workers run on `medusa-worker`).
 * - Otherwise, when `Modules.EVENT_BUS` is registered, caches in memory per event-bus instance
 *   with single-flight coalescing, TTL, and immediate invalidation on `MARKETS_UPDATED_EVENT` and
 *   `region.*`.
 * - Fails open to `readMap(scope)` if cache operations error or neither module is registered.
 */
export async function readCachedMap(
  scope: MedusaContainer,
  options?: { load?: (container: MedusaContainer) => Promise<MarketMap>; now?: () => number },
): Promise<MarketMap> {
  const load = options?.load ?? readMap;
  const now = options?.now ?? Date.now;
  const caching = resolveOptional<ICachingModuleService>(scope, Modules.CACHING);
  const eventBus = resolveOptional<IEventBusModuleService>(scope, Modules.EVENT_BUS);
  const slot = eventBus !== undefined ? getOrAttachSlot(eventBus, caching) : undefined;

  // 1. Distributed cache path (`Modules.CACHING` / Redis) — safe across server/worker split.
  if (caching !== undefined) {
    if (slot?.pendingClear !== null && slot?.pendingClear !== undefined) {
      await slot.pendingClear;
    }
    try {
      const hit = await caching.get({ key: STORE_MARKETS_CACHE_KEY });
      if (isMarketMap(hit)) return hit;
    } catch {
      // Fail open on cache read errors.
    }
    const generationAtStart = slot?.generation ?? 0;
    const markets = await load(scope);
    if (slot === undefined || slot.generation === generationAtStart) {
      try {
        await caching.set({
          key: STORE_MARKETS_CACHE_KEY,
          data: markets,
          ttl: STORE_MARKETS_CACHE_TTL_SECONDS,
          tags: [STORE_MARKETS_CACHE_TAG, "Region:list:*"],
          options: { autoInvalidate: true },
        });
      } catch {
        // Fail open on cache write errors.
      }
    }
    return markets;
  }

  // 2. Neither distributed caching nor an event bus -> bypass cache (cannot invalidate safely).
  if (slot === undefined) {
    return load(scope);
  }

  // 3. Process-local in-memory cache (dev / CI / non-Redis) invalidated via `Modules.EVENT_BUS`.
  if (slot.entry !== undefined && slot.entry.expiresAt > now()) {
    return slot.entry.value;
  }
  if (slot.inFlight !== undefined && slot.inFlight.generation === slot.generation) {
    return slot.inFlight.promise;
  }

  const generationAtStart = slot.generation;
  const promise = load(scope).then(
    (markets) => {
      if (slot.generation === generationAtStart) {
        slot.entry = { value: markets, expiresAt: now() + STORE_MARKETS_MEMORY_TTL_MS };
      }
      if (slot.inFlight?.promise === promise) slot.inFlight = undefined;
      return markets;
    },
    (error) => {
      if (slot.inFlight?.promise === promise) slot.inFlight = undefined;
      throw error;
    },
  );
  slot.inFlight = { generation: generationAtStart, promise };
  return promise;
}

/**
 * `GET /store/markets` (D92, M9 T138 / ARCH-09): the market map, in the shape of
 * `@shopblok/fixtures`' `MarketMap`, cached and invalidated on `MARKETS_UPDATED_EVENT` and
 * `region.*`. Closed countries are in it (the storefront's 404 for them needs to know them).
 * Medusa asks every `/store` route for the publishable key.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({ markets: await readCachedMap(req.scope) });
}
