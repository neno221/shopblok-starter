import type {
  ICachingModuleService,
  IEventBusModuleService,
  MedusaContainer,
} from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

import { readMap } from "./overview";
import type { MarketMap } from "./types";

/**
 * Shared cache key & tag for `GET /store/markets` (M9 T138, ARCH-09).
 * Matches `STORE_MARKETS_CACHE_TAG` in `apps/backend/src/lib/storefront-revalidate.ts` so
 * `medusa-worker` clears Redis cache entries on `shopblok.markets.updated` in split
 * server/worker deployments.
 */
export const STORE_MARKETS_CACHE_KEY = "shopblok:store:markets";
export const STORE_MARKETS_CACHE_TAG = "shopblok:store:markets";

/**
 * Events that invalidate the cached market map (`MARKETS_UPDATED_EVENT` = `"shopblok.markets.updated"`
 * from `workflows/save-market-country.ts`, plus Medusa `region.*`). Kept literal here so `lib/`
 * stays acyclic with `workflows/`.
 */
export const MARKETS_CACHE_INVALIDATION_EVENTS = [
  "shopblok.markets.updated",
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
  subscribedAll: boolean;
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

async function clearDistributedCache(
  caching: ICachingModuleService,
  slot: CacheSlot | undefined,
): Promise<void> {
  const runClear = () =>
    Promise.resolve()
      .then(() =>
        caching.clear({
          tags: [STORE_MARKETS_CACHE_TAG],
          options: { autoInvalidate: true },
        }),
      )
      .catch(() => undefined);

  if (slot === undefined) {
    await runClear();
    return;
  }

  const previous = slot.pendingClear ?? Promise.resolve();
  const next = previous.then(runClear).then(() => {
    if (slot.pendingClear === next) slot.pendingClear = null;
  });
  slot.pendingClear = next;
  await next;
}

function getOrAttachSlot(
  eventBus: IEventBusModuleService,
  caching: ICachingModuleService | undefined,
): CacheSlot {
  const existing = slotsByBus.get(eventBus);
  if (existing !== undefined) {
    if (caching !== undefined) existing.caching = caching;
    return existing;
  }
  const created: CacheSlot = {
    generation: 0,
    caching,
    pendingClear: null,
    subscribedAll: false,
  };
  slotsByBus.set(eventBus, created);
  const invalidate = async () => {
    created.generation += 1;
    created.entry = undefined;
    created.inFlight = undefined;
    if (created.caching !== undefined) {
      await clearDistributedCache(created.caching, created);
    }
  };
  let subscribedAll = true;
  for (const eventName of MARKETS_CACHE_INVALIDATION_EVENTS) {
    try {
      eventBus.subscribe(eventName, invalidate, { subscriberId: `${SUBSCRIBER_ID}:${eventName}` });
    } catch {
      subscribedAll = false;
    }
  }
  created.subscribedAll = subscribedAll;
  return created;
}

/**
 * Synchronously invalidates the in-memory `GET /store/markets` slot (if attached to `container`'s
 * event bus) and clears `STORE_MARKETS_CACHE_TAG` in `Modules.CACHING` when registered, preventing
 * read-after-write races with async event-bus delivery across `saveMarketCountryStep` /
 * `saveMarketSettingsStep` writes and compensations (M9 T138, MF-1).
 */
export async function invalidateMarketsCache(container: MedusaContainer): Promise<void> {
  const eventBus = resolveOptional<IEventBusModuleService>(container, Modules.EVENT_BUS);
  const slot = eventBus !== undefined ? slotsByBus.get(eventBus) : undefined;
  if (slot !== undefined) {
    slot.generation += 1;
    slot.entry = undefined;
    slot.inFlight = undefined;
  }
  const caching =
    resolveOptional<ICachingModuleService>(container, Modules.CACHING) ?? slot?.caching;
  if (caching !== undefined) {
    await clearDistributedCache(caching, slot);
  }
}

/**
 * Reads the market map with caching (M9 T138, ARCH-09):
 * - When `Modules.CACHING` (Redis) is registered, caches directly in `Modules.CACHING` tagged with
 *   `STORE_MARKETS_CACHE_TAG` and `Region:list:*` (never layering an un-invalidated process-local
 *   cache on `medusa-server` when BullMQ workers run on `medusa-worker`).
 * - Otherwise, when `Modules.EVENT_BUS` is registered and all invalidation subscriptions succeeded,
 *   caches in memory per event-bus instance with single-flight coalescing, TTL, and immediate
 *   invalidation on `MARKETS_UPDATED_EVENT` and `region.*`.
 * - Fails open to `readMap(scope)` if cache operations error, neither module is registered, or any
 *   event-bus subscription failed (Opt-1).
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

  // 2. Neither distributed caching nor a fully subscribed event bus -> bypass cache safely.
  if (slot === undefined || !slot.subscribedAll) {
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
