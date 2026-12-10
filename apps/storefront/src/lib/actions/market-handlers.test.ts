import { beforeEach, describe, expect, it, vi } from "vitest";
import { MedusaRequestError } from "../medusa/sdk";
import { seeded } from "../markets/test-maps";

const updateTag = vi.fn();
vi.mock("next/cache", () => ({ updateTag }));
vi.mock("../markets/cached-market-map", () => ({ getRenderMarketMap: async () => seeded }));

const getMarketContext = vi.fn();
vi.mock("../market-context", () => ({ getMarketContext }));

const getCart = vi.fn();
const moveCart = vi.fn();
vi.mock("../medusa/cart", () => ({ getCart, moveCart }));

const setChosenMarket = vi.fn();
vi.mock("../medusa/cookies", () => ({ setChosenMarket }));

const { rememberMarketAction } = await import("./market-handlers");

const cart = { id: "cart_1", regionId: "reg_eu", locale: "el-GR" };
const movedCart = { id: "cart_1", regionId: "reg_us", locale: "en-US" };
const usContext = {
  market: { key: "en-us", medusaLocale: "en-US" },
  region: { id: "reg_us" },
};

beforeEach(() => {
  vi.clearAllMocks();
  getMarketContext.mockResolvedValue(usContext);
  getCart.mockResolvedValue(cart);
  moveCart.mockResolvedValue(movedCart);
});

describe("rememberMarketAction (M9 LOG-16)", () => {
  it("returns { market, cartMoved: true } and updates the cart tag when the cart moves", async () => {
    expect(await rememberMarketAction({ market: "en-us" })).toEqual({
      ok: true,
      data: { market: "en-us", cartMoved: true },
    });
    expect(setChosenMarket).toHaveBeenCalledWith("en-us");
    expect(updateTag).toHaveBeenCalledWith("cart");
  });

  it("returns cartMoved: false when there is no cart, the cart is already in that market, or market context is unavailable", async () => {
    getCart.mockResolvedValueOnce(null);
    expect(await rememberMarketAction({ market: "en-us" })).toEqual({
      ok: true,
      data: { market: "en-us", cartMoved: false },
    });

    moveCart.mockResolvedValueOnce(cart);
    expect(await rememberMarketAction({ market: "en-us" })).toEqual({
      ok: true,
      data: { market: "en-us", cartMoved: false },
    });

    getMarketContext.mockResolvedValueOnce(null);
    expect(await rememberMarketAction({ market: "en-us" })).toEqual({
      ok: true,
      data: { market: "en-us", cartMoved: false },
    });
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("keeps the market choice, logs, and returns cartMoved: false on MedusaRequestError", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    moveCart.mockRejectedValueOnce(new MedusaRequestError("no price in USD", "rejected", 400));
    expect(await rememberMarketAction({ market: "en-us" })).toEqual({
      ok: true,
      data: { market: "en-us", cartMoved: false },
    });
    expect(setChosenMarket).toHaveBeenCalledWith("en-us");
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("not moved to en-us"));
    expect(updateTag).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
