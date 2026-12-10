import {
  ACTIVE_PROVIDERS_ERROR_COOLDOWN_MS,
  ACTIVE_PROVIDERS_TTL_MS,
  activeProviders,
  chooseSearchLocale,
  forgetActiveProviders,
  localizeSearchBody,
  localizeStoreSearch,
} from "../../api/store/search/locale";

const SUPPORTED = ["en-US", "el-GR", "de-DE", "fr-FR"];

describe("chooseSearchLocale", () => {
  it("keeps a locale the store supports, whatever its case", () => {
    expect(chooseSearchLocale("el-GR", SUPPORTED)).toBe("el-GR");
    expect(chooseSearchLocale("el-gr", SUPPORTED)).toBe("el-GR");
  });

  it("falls back to the default locale for anything else", () => {
    // `normalizeLocale` passes these through unchanged, so the request can carry them.
    for (const requested of ["zz-ZZ", "it-IT", "el", "en-US-x-y-z", "../etc", "", undefined]) {
      expect(chooseSearchLocale(requested, SUPPORTED)).toBe("en-US");
    }
  });

  it("falls back to the default locale when the store has none", () => {
    expect(chooseSearchLocale("el-GR", [])).toBe("en-US");
  });
});

describe("localizeSearchBody", () => {
  it("overwrites the caller's locales with the request's, for a provider that takes them", () => {
    const body = {
      entity: "product",
      search_options: { locales: ["zz-ZZ", "de-DE"], facets: [{ field: "category_ids" }] },
    };

    localizeSearchBody(body, "el-GR", () => true);

    expect(body.search_options).toEqual({
      locales: ["el-GR"],
      facets: [{ field: "category_ids" }],
    });
  });

  it("removes the caller's locales for a provider that refuses them, and keeps the rest", () => {
    const body = {
      entity: "product",
      search_options: { locales: ["de-DE"], typo_tolerance: true },
    };

    localizeSearchBody(body, "el-GR", () => false);

    expect(body.search_options).toEqual({ typo_tolerance: true });
  });

  it("handles every query of a multi-query body, each by its own index", () => {
    const body = {
      queries: [{ entity: "product" }, { entity: "meili", search_options: { locales: ["fr-FR"] } }],
    };

    localizeSearchBody(body, "de-DE", (entity) => entity === "meili");

    expect(body.queries).toEqual([
      { entity: "product", search_options: {} },
      { entity: "meili", search_options: { locales: ["de-DE"] } },
    ]);
  });
});

describe("localizeStoreSearch (PR 139's review, item 2)", () => {
  const run = async (provider: string) => {
    const body = { entity: "product", search_options: { locales: ["zz-ZZ"] } };
    const search = {
      listIndexes: async () => [{ name: "product", entity: "product", provider }],
    };
    const req = {
      validatedBody: body,
      locale: "el-GR",
      scope: {
        resolve: (key: string) =>
          ({
            search,
            query: {
              graph: async () => ({
                data: [{ supported_locales: [{ locale_code: "el-GR" }] }],
              }),
            },
          })[key],
      },
    };
    const next = jest.fn();

    await localizeStoreSearch(req as never, {} as never, next);
    expect(next).toHaveBeenCalled();

    return body.search_options;
  };

  it("sends the locale when the index's active version is on Meilisearch", async () => {
    expect(await run("meilisearch")).toEqual({ locales: ["el-GR"] });
  });

  it("sends none while the active version is still on Postgres, whatever the default provider", async () => {
    // During a switch, or while the new version's seed keeps failing, Postgres answers.
    expect(await run("search-postgres")).toEqual({});
  });

  it("calls next without throwing and strips caller locales when listIndexes or storeLocales fails (LOG-17)", async () => {
    forgetActiveProviders();
    const warn = jest.fn();
    const body = { entity: "product", search_options: { locales: ["zz-ZZ"] } };
    const req = {
      validatedBody: body,
      locale: "el-GR",
      scope: {
        resolve: (key: string) =>
          ({
            search: {
              listIndexes: async () => {
                throw new Error("db pool exhausted");
              },
            },
            query: {
              graph: async () => {
                throw new Error("query timeout");
              },
            },
            logger: { warn },
          })[key],
      },
    };
    const next = jest.fn();
    await expect(localizeStoreSearch(req as never, {} as never, next)).resolves.toBeUndefined();
    expect(next).toHaveBeenCalledTimes(1);
    expect(body.search_options).toEqual({});
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("db pool exhausted"));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("query timeout"));
  });
});

describe("activeProviders", () => {
  beforeEach(() => forgetActiveProviders());

  it("reads the indexes once per few seconds", async () => {
    const listIndexes = jest.fn(async () => [{ name: "product", provider: "meilisearch" }]);
    const search = { listIndexes };

    await activeProviders(search, 1_000_000);
    await activeProviders(search, 1_000_000 + ACTIVE_PROVIDERS_TTL_MS - 1);
    expect(listIndexes).toHaveBeenCalledTimes(1);
    expect(
      (await activeProviders(search, 1_000_000 + ACTIVE_PROVIDERS_TTL_MS)).get("product"),
    ).toBe("meilisearch");
    expect(listIndexes).toHaveBeenCalledTimes(2);
  });

  it("falls back to stale cache after TTL expiry when listIndexes throws (LOG-17)", async () => {
    const warn = jest.fn();
    const listIndexes = jest
      .fn()
      .mockResolvedValueOnce([{ name: "product", entity: "product", provider: "meilisearch" }])
      .mockRejectedValueOnce(new Error("transient outage"));
    const search = { listIndexes };

    const fresh = await activeProviders(search, 2_000_000, warn);
    expect(fresh.get("product")).toBe("meilisearch");

    const stale = await activeProviders(search, 2_000_000 + ACTIVE_PROVIDERS_TTL_MS, warn);
    expect(stale.get("product")).toBe("meilisearch");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("stale cache"));
  });

  it("falls back to an empty map on cold-start listIndexes failure and respects error cooldown before retrying (LOG-17, M2)", async () => {
    const warn = jest.fn();
    const listIndexes = jest
      .fn()
      .mockRejectedValueOnce(new Error("cold outage"))
      .mockResolvedValueOnce([{ name: "product", entity: "product", provider: "meilisearch" }]);
    const search = { listIndexes };

    const t0 = 3_000_000;
    const fallback = await activeProviders(search, t0, warn);
    expect(fallback.size).toBe(0);
    expect(listIndexes).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("empty provider map"));

    // Second call within cooldown serves cached fallback without hammering listIndexes or re-logging.
    const duringCooldown = await activeProviders(
      search,
      t0 + ACTIVE_PROVIDERS_ERROR_COOLDOWN_MS - 1,
      warn,
    );
    expect(duringCooldown.size).toBe(0);
    expect(listIndexes).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);

    // After cooldown expires, retries and recovers cleanly.
    const recovered = await activeProviders(search, t0 + ACTIVE_PROVIDERS_ERROR_COOLDOWN_MS, warn);
    expect(recovered.get("product")).toBe("meilisearch");
    expect(listIndexes).toHaveBeenCalledTimes(2);
  });

  it("coalesces concurrent misses and respects error cooldown when serving stale cache (M2)", async () => {
    const warn = jest.fn();
    const listIndexes = jest
      .fn()
      .mockResolvedValueOnce([{ name: "product", entity: "product", provider: "meilisearch" }])
      .mockRejectedValueOnce(new Error("db hiccup"))
      .mockResolvedValueOnce([{ name: "product", entity: "product", provider: "search-postgres" }]);
    const search = { listIndexes };

    const t0 = 4_000_000;
    await activeProviders(search, t0, warn);
    const tFail = t0 + ACTIVE_PROVIDERS_TTL_MS;
    const stale1 = await activeProviders(search, tFail, warn);
    expect(stale1.get("product")).toBe("meilisearch");
    expect(listIndexes).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);

    // Within cooldown: returns stale map without re-calling listIndexes.
    const stale2 = await activeProviders(
      search,
      tFail + ACTIVE_PROVIDERS_ERROR_COOLDOWN_MS - 1,
      warn,
    );
    expect(stale2.get("product")).toBe("meilisearch");
    expect(listIndexes).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);

    // After cooldown: retries and observes updated provider.
    const fresh = await activeProviders(search, tFail + ACTIVE_PROVIDERS_ERROR_COOLDOWN_MS, warn);
    expect(fresh.get("product")).toBe("search-postgres");
    expect(listIndexes).toHaveBeenCalledTimes(3);
  });
});
