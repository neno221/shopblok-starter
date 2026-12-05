import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const cacheTag = vi.fn();
vi.mock("next/cache", () => ({
  cacheTag: (...args: unknown[]) => cacheTag(...args),
  cacheLife: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const findGlobal = vi.fn();
vi.mock("./payload", () => ({ getPayloadClient: async () => ({ findGlobal }) }));

import type { SiteSetting } from "../../payload-types";
import { DEFAULT_SHOP_FEATURES } from "../site";
import { features } from "./features";

beforeEach(() => {
  vi.stubEnv("PAYLOAD_DATABASE_URL", "postgres://localhost/payload");
  cacheTag.mockClear();
  findGlobal.mockReset();
});

describe("features (M8 D167)", () => {
  it("returns every feature on without a database (D73 stand-in) and reads nothing", async () => {
    vi.stubEnv("PAYLOAD_DATABASE_URL", "");
    expect(await features({ market: { language: "en" }, draft: false })).toEqual(
      DEFAULT_SHOP_FEATURES,
    );
    expect(await features()).toEqual({ reviews: true, wishlist: true, compare: true });
    expect(findGlobal).not.toHaveBeenCalled();
  });

  it("returns every feature on when site-settings has never been saved", async () => {
    findGlobal.mockResolvedValue({ id: 1 } as SiteSetting);
    expect(await features({ market: { language: "de" }, draft: false })).toEqual({
      reviews: true,
      wishlist: true,
      compare: true,
    });
    expect(cacheTag).toHaveBeenCalledWith("global:site-settings:de");
  });

  it("reads a saved site-settings with wishlist off as wishlist false and the others true", async () => {
    findGlobal.mockResolvedValue({
      id: 1,
      updatedAt: "2026-12-05T10:00:00.000Z",
      storeName: "Shopblok",
      features: { reviews: true, wishlist: false, compare: true },
    } as SiteSetting);
    expect(await features({ market: { language: "en" }, draft: false })).toEqual({
      reviews: true,
      wishlist: false,
      compare: true,
    });
  });

  it("falls back to every feature on when Payload fails, logging the error", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    findGlobal.mockRejectedValue(new Error("connection refused"));
    expect(await features()).toEqual({ reviews: true, wishlist: true, compare: true });
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("a Payload read failed"),
      expect.any(Error),
    );
    error.mockRestore();
  });
});
