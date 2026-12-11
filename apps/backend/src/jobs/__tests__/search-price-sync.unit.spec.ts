import {
  crossedBoundary,
  PRICE_TRANSITION_WINDOW_MS,
  refreshTransitionedPriceLists,
  triggerDriftCatchup,
} from "../../lib/search-price-sync";
import searchDriftCatchup, { config as driftConfig } from "../search-drift-catchup";
import searchPriceSync, { config as priceSyncConfig } from "../search-price-sync";

describe("search-price-sync and search-drift-catchup jobs (LOG-17)", () => {
  it("schedules sale transition catch-up every 10 min and drift catch-up every 6 hours", () => {
    expect(priceSyncConfig).toEqual({ name: "search-price-sync", schedule: "*/10 * * * *" });
    expect(driftConfig).toEqual({ name: "search-drift-catchup", schedule: "15 */6 * * *" });
  });

  it("detects price lists whose starts_at or ends_at crossed within the window", () => {
    const now = Date.parse("2026-12-10T12:15:00.000Z");
    expect(
      crossedBoundary({ id: "pl_1", starts_at: "2026-12-10T12:05:00.000Z", ends_at: null }, now),
    ).toBe(true);
    expect(
      crossedBoundary({ id: "pl_2", starts_at: null, ends_at: "2026-12-10T12:00:00.000Z" }, now),
    ).toBe(true);
    expect(
      crossedBoundary({ id: "pl_old", starts_at: "2026-12-10T11:59:59.000Z", ends_at: null }, now),
    ).toBe(false);
    expect(
      crossedBoundary(
        { id: "pl_future", starts_at: "2026-12-10T12:15:01.000Z", ends_at: null },
        now,
      ),
    ).toBe(false);
    expect(crossedBoundary({ id: "pl_none", starts_at: null, ends_at: null }, now)).toBe(false);
  });

  it("re-ingests only products whose active price list crossed starts_at or ends_at", async () => {
    const now = new Date("2026-12-10T12:15:00.000Z");
    const ingest = jest.fn(async () => []);
    const info = jest.fn();
    const graph = jest.fn(async (input: { entity: string }) => {
      if (input.entity === "price_list") {
        return {
          data: [
            { id: "pl_started", starts_at: "2026-12-10T12:10:00.000Z", ends_at: null },
            { id: "pl_ended", starts_at: null, ends_at: "2026-12-10T12:02:00.000Z" },
            { id: "pl_unchanged", starts_at: "2026-12-01T00:00:00.000Z", ends_at: null },
          ],
        };
      }
      if (input.entity === "price") {
        return { data: [{ price_set_id: "pset_1" }, { price_set_id: "pset_2" }] };
      }
      if (input.entity === "product_variant_price_set") {
        return {
          data: [{ variant: { product_id: "prod_1" } }, { variant: { product_id: "prod_2" } }],
        };
      }
      return { data: [] };
    });

    const container = {
      resolve: (key: string) =>
        ({
          search: {
            listIndexes: async () => [{ name: "product", status: "ready" }],
            ingest,
          },
          query: { graph },
          logger: { info, warn: jest.fn() },
        })[key],
    } as never;

    const result = await refreshTransitionedPriceLists(container, {
      now,
      windowMs: PRICE_TRANSITION_WINDOW_MS,
    });
    expect(result).toEqual({ priceLists: 2, products: 2 });
    expect(graph).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: "price_list",
        filters: { status: "active" },
        pagination: { take: 200, order: { id: "ASC" } },
      }),
    );
    expect(graph).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: "price",
        filters: { price_list_id: ["pl_started", "pl_ended"] },
        withDeleted: false,
      }),
    );
    expect(ingest).toHaveBeenCalledWith({
      name: "product.updated",
      data: [{ id: "prod_1" }, { id: "prod_2" }],
    });
    expect(info).toHaveBeenCalledWith(expect.stringContaining("re-indexed 2 product(s)"));
  });

  it("skips when search module is absent or index is still building, and logs errors without throwing", async () => {
    const reindex = jest.fn(async () => ({}));
    const building = {
      resolve: (key: string) =>
        ({
          search: {
            listIndexes: async () => [{ name: "product", status: "building" }],
            reindex,
          },
          logger: { info: jest.fn(), warn: jest.fn() },
        })[key],
    } as never;
    expect(await triggerDriftCatchup(building)).toBe(false);
    expect(reindex).not.toHaveBeenCalled();

    const ready = {
      resolve: (key: string) =>
        ({
          search: {
            listIndexes: async () => [{ name: "product", status: "ready" }],
            reindex,
          },
          logger: { info: jest.fn(), warn: jest.fn() },
        })[key],
    } as never;
    expect(await triggerDriftCatchup(ready)).toBe(true);
    expect(reindex).toHaveBeenCalledWith({ index: "product" });

    const warn = jest.fn();
    const failing = {
      resolve: (key: string) =>
        ({
          search: {
            listIndexes: async () => {
              throw new Error("search unavailable");
            },
          },
          logger: { warn },
        })[key],
    } as never;
    await expect(searchPriceSync(failing)).resolves.toBeUndefined();
    await expect(searchDriftCatchup(failing)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
