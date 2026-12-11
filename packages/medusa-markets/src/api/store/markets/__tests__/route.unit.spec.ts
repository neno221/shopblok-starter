import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

import type { MarketMap } from "../../../../lib/types";
import { MARKETS_UPDATED_EVENT } from "../../../../workflows/save-market-country";
import {
  GET,
  invalidateMarketsCache,
  MARKETS_CACHE_INVALIDATION_EVENTS,
  readCachedMap,
  STORE_MARKETS_CACHE_KEY,
  STORE_MARKETS_CACHE_TAG,
  STORE_MARKETS_CACHE_TTL_SECONDS,
  STORE_MARKETS_MEMORY_TTL_MS,
} from "../route";

const mapA: MarketMap = {
  primaryCountry: "cy",
  fallbackMarket: "en-us",
  countries: [{ code: "cy", enabled: true, languages: ["en", "el"] }],
  languages: [
    { code: "en", medusaLocale: "en-US" },
    { code: "el", medusaLocale: "el-GR" },
  ],
};

const mapB: MarketMap = {
  ...mapA,
  countries: [
    ...mapA.countries,
    { code: "at", enabled: true, languages: ["de"], domain: "shop.example.at" },
  ],
};

function fakeEventBus() {
  const listeners = new Map<string, Array<(event: unknown) => Promise<void> | void>>();
  return {
    subscribe: jest.fn((event: string, fn: (e: unknown) => Promise<void> | void) => {
      const list = listeners.get(event) ?? [];
      list.push(fn);
      listeners.set(event, list);
    }),
    emitEvent: async (event: string) => {
      for (const fn of listeners.get(event) ?? []) {
        await fn({ name: event, data: {} });
      }
    },
    subscribedEvents: () => [...listeners.keys()],
  };
}

function fakeScope(registrations: Record<string, unknown>): MedusaContainer {
  const has = (key: string) => Object.prototype.hasOwnProperty.call(registrations, key);
  return {
    hasRegistration: has,
    resolve: <T = unknown>(key: string): T => {
      if (!has(key)) throw new Error(`Missing ${key}`);
      return registrations[key] as T;
    },
  } as unknown as MedusaContainer;
}

describe("GET /store/markets cache (M9 T138, ARCH-09)", () => {
  it("caches in memory when Modules.CACHING is unregistered, coalesces concurrent reads, and expires after TTL", async () => {
    const bus = fakeEventBus();
    const scope = fakeScope({ [Modules.EVENT_BUS]: bus });
    let now = 1_000;
    let release!: (value: MarketMap) => void;
    const load = jest
      .fn<Promise<MarketMap>, [MedusaContainer]>()
      .mockImplementationOnce(
        () =>
          new Promise<MarketMap>((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValueOnce(mapB);

    // Concurrent calls coalesce into a single load.
    const first = readCachedMap(scope, { load, now: () => now });
    const second = readCachedMap(scope, { load, now: () => now });
    release(mapA);
    await expect(Promise.all([first, second])).resolves.toEqual([mapA, mapA]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(bus.subscribedEvents()).toEqual([...MARKETS_CACHE_INVALIDATION_EVENTS]);

    // Cached hit before TTL.
    now += STORE_MARKETS_MEMORY_TTL_MS - 1;
    await expect(readCachedMap(scope, { load, now: () => now })).resolves.toEqual(mapA);
    expect(load).toHaveBeenCalledTimes(1);

    // Expires at TTL and reloads.
    now += 1;
    await expect(readCachedMap(scope, { load, now: () => now })).resolves.toEqual(mapB);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it.each([MARKETS_UPDATED_EVENT, "region.created", "region.updated", "region.deleted"])(
    "invalidates in-memory cache immediately on %s (including in-flight generation guard)",
    async (eventName) => {
      const bus = fakeEventBus();
      const scope = fakeScope({ [Modules.EVENT_BUS]: bus });
      const load = jest.fn().mockResolvedValueOnce(mapA).mockResolvedValueOnce(mapB);

      await expect(readCachedMap(scope, { load })).resolves.toEqual(mapA);
      await bus.emitEvent(eventName);
      await expect(readCachedMap(scope, { load })).resolves.toEqual(mapB);
      expect(load).toHaveBeenCalledTimes(2);

      // Invalidation mid-flight prevents stale value from populating the cache.
      let finishStale!: (value: MarketMap) => void;
      const midFlightLoad = jest
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<MarketMap>((resolve) => {
              finishStale = resolve;
            }),
        )
        .mockResolvedValueOnce(mapB);
      await bus.emitEvent(eventName);
      const stalePromise = readCachedMap(scope, { load: midFlightLoad });
      await bus.emitEvent(eventName);
      finishStale(mapA);
      await expect(stalePromise).resolves.toEqual(mapA);
      await expect(readCachedMap(scope, { load: midFlightLoad })).resolves.toEqual(mapB);
      expect(midFlightLoad).toHaveBeenCalledTimes(2);
    },
  );

  it("synchronously invalidates both in-memory slots and Modules.CACHING via invalidateMarketsCache without waiting for event delivery (MF-1)", async () => {
    // 1. In-memory path: invalidates cached entry AND bumps generation for in-flight reads before any event fires.
    const bus = fakeEventBus();
    const memScope = fakeScope({ [Modules.EVENT_BUS]: bus });
    const memLoad = jest.fn().mockResolvedValueOnce(mapA).mockResolvedValueOnce(mapB);

    await expect(readCachedMap(memScope, { load: memLoad })).resolves.toEqual(mapA);
    await invalidateMarketsCache(memScope);
    await expect(readCachedMap(memScope, { load: memLoad })).resolves.toEqual(mapB);
    expect(memLoad).toHaveBeenCalledTimes(2);

    // Mid-flight read started before synchronous invalidation must not repopulate the cache.
    let finishStale!: (value: MarketMap) => void;
    const midLoad = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<MarketMap>((resolve) => {
            finishStale = resolve;
          }),
      )
      .mockResolvedValueOnce(mapB);
    await invalidateMarketsCache(memScope);
    const stalePromise = readCachedMap(memScope, { load: midLoad });
    await invalidateMarketsCache(memScope);
    finishStale(mapA);
    await expect(stalePromise).resolves.toEqual(mapA);
    await expect(readCachedMap(memScope, { load: midLoad })).resolves.toEqual(mapB);
    expect(midLoad).toHaveBeenCalledTimes(2);

    // 2. Distributed caching path: clears STORE_MARKETS_CACHE_TAG even before any read attached a slot,
    //    and fails open if caching.clear rejects.
    const store = new Map<string, unknown>();
    const caching = {
      get: jest.fn(async ({ key }: { key: string }) => store.get(key)),
      set: jest.fn(async ({ key, data }: { key: string; data: unknown }) => {
        store.set(key, data);
      }),
      clear: jest.fn(async () => {
        store.clear();
      }),
    };
    const redisScope = fakeScope({ [Modules.CACHING]: caching });
    const redisLoad = jest.fn().mockResolvedValueOnce(mapA).mockResolvedValueOnce(mapB);

    await expect(readCachedMap(redisScope, { load: redisLoad })).resolves.toEqual(mapA);
    await invalidateMarketsCache(redisScope);
    expect(caching.clear).toHaveBeenCalledWith({
      tags: [STORE_MARKETS_CACHE_TAG],
      options: { autoInvalidate: true },
    });
    await expect(readCachedMap(redisScope, { load: redisLoad })).resolves.toEqual(mapB);
    expect(redisLoad).toHaveBeenCalledTimes(2);

    // Failing caching.clear must fail open (never reject a committed write/compensation).
    const brokenCaching = {
      clear: jest.fn().mockRejectedValue(new Error("redis unavailable")),
    };
    await expect(
      invalidateMarketsCache(fakeScope({ [Modules.CACHING]: brokenCaching })),
    ).resolves.toBeUndefined();
  });

  it("bypasses in-memory caching when any eventBus.subscribe call fails and Modules.CACHING is unregistered (Opt-1)", async () => {
    const partialBus = {
      subscribe: jest.fn((event: string) => {
        if (event === "region.deleted") throw new Error("subscribe unsupported");
      }),
    };
    const scope = fakeScope({ [Modules.EVENT_BUS]: partialBus });
    const load = jest.fn().mockResolvedValueOnce(mapA).mockResolvedValueOnce(mapB);

    await expect(readCachedMap(scope, { load })).resolves.toEqual(mapA);
    await expect(readCachedMap(scope, { load })).resolves.toEqual(mapB);
    expect(load).toHaveBeenCalledTimes(2);
    expect(partialBus.subscribe).toHaveBeenCalledTimes(MARKETS_CACHE_INVALIDATION_EVENTS.length);
  });

  it("uses Modules.CACHING directly with tags and awaits pending clears without stale local caching", async () => {
    const store = new Map<string, unknown>();
    const caching = {
      get: jest.fn(async ({ key }: { key: string }) => store.get(key)),
      set: jest.fn(async ({ key, data }: { key: string; data: unknown }) => {
        store.set(key, data);
      }),
      clear: jest.fn(async () => {
        store.clear();
      }),
    };
    const bus = fakeEventBus();
    const scope = fakeScope({ [Modules.CACHING]: caching, [Modules.EVENT_BUS]: bus });
    const load = jest.fn().mockResolvedValueOnce(mapA).mockResolvedValueOnce(mapB);

    await expect(readCachedMap(scope, { load })).resolves.toEqual(mapA);
    expect(caching.set).toHaveBeenCalledWith({
      key: STORE_MARKETS_CACHE_KEY,
      data: mapA,
      ttl: STORE_MARKETS_CACHE_TTL_SECONDS,
      tags: [STORE_MARKETS_CACHE_TAG, "Region:list:*"],
      options: { autoInvalidate: true },
    });

    // Hit from distributed cache.
    await expect(readCachedMap(scope, { load })).resolves.toEqual(mapA);
    expect(load).toHaveBeenCalledTimes(1);
    expect(caching.get).toHaveBeenCalledTimes(2);

    // Worker-side clear in Redis is visible immediately on server without any local event.
    store.clear();
    await expect(readCachedMap(scope, { load })).resolves.toEqual(mapB);
    expect(load).toHaveBeenCalledTimes(2);

    // Local event bus invalidation clears the distributed cache tag.
    await bus.emitEvent(MARKETS_UPDATED_EVENT);
    expect(caching.clear).toHaveBeenCalledWith({
      tags: [STORE_MARKETS_CACHE_TAG],
      options: { autoInvalidate: true },
    });
  });

  it("fails open when Modules.CACHING errors or when neither cache nor event bus is registered", async () => {
    const brokenCaching = {
      get: jest.fn().mockRejectedValue(new Error("redis down")),
      set: jest.fn().mockRejectedValue(new Error("redis down")),
      clear: jest.fn().mockRejectedValue(new Error("redis down")),
    };
    const load = jest.fn().mockResolvedValue(mapA);

    await expect(
      readCachedMap(fakeScope({ [Modules.CACHING]: brokenCaching }), { load }),
    ).resolves.toEqual(mapA);
    await expect(readCachedMap(fakeScope({}), { load })).resolves.toEqual(mapA);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("GET handler responds with { markets }", async () => {
    const caching = {
      get: jest.fn().mockResolvedValue(mapA),
      set: jest.fn(),
      clear: jest.fn(),
    };
    const json = jest.fn();
    await GET(
      { scope: fakeScope({ [Modules.CACHING]: caching }) } as unknown as MedusaRequest,
      { json } as unknown as MedusaResponse,
    );
    expect(json).toHaveBeenCalledWith({ markets: mapA });
  });
});
