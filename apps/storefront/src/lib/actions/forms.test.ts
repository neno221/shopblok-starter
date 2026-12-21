import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
vi.mock("next/navigation", () => ({ redirect }));
const leaveFlash = vi.fn(async () => "key");
vi.mock("../flash", () => ({ leaveFlash }));
vi.mock("../market-context", () => ({
  getMarketContext: vi.fn(async () => ({ url: (path: string) => `/us${path}` })),
}));
const refused = { ok: false, form: "unavailable", errors: {} };
vi.mock("./cart-handlers", () => ({
  applyPromoAction: vi.fn(async () => refused),
  removePromoAction: vi.fn(async () => refused),
  removeLineAction: vi.fn(async () => refused),
  updateLineAction: vi.fn(async () => refused),
}));
vi.mock("./checkout-handlers", () => ({}));
const limited = { ok: false, form: "too-many", errors: {}, retryAfter: 300 };
vi.mock("./account-handlers", () => ({
  ADDRESS_FIELDS: [],
  saveProfileAction: vi.fn(async () => limited),
}));

const { applyPromoForm, removePromoForm } = await import("./forms");
const { saveProfileForm } = await import("./account-forms");
const { removeLineAction } = await import("./cart-handlers");

const code = (value: string) => {
  const data = new FormData();
  data.set("code", value);
  return data;
};

beforeEach(() => {
  leaveFlash.mockClear();
});

// The cart page reads a flash's `code` as a refused apply, beside the promotion field (PR 80
// review, item 1), so only the apply form types it back.
describe("the cart page's promotion forms", () => {
  it("types a refused code back in", async () => {
    await expect(applyPromoForm("en-us", code("SUMMER10"))).rejects.toThrow(
      "redirect /us/cart?f=key",
    );
    expect(leaveFlash).toHaveBeenCalledWith("/us/cart", {
      form: "unavailable",
      errors: {},
      values: { code: "SUMMER10" },
    });
  });

  it("does not type back a code it failed to take off", async () => {
    await expect(removePromoForm("en-us", code("SUMMER10"))).rejects.toThrow(
      "redirect /us/cart?f=key",
    );
    expect(leaveFlash).toHaveBeenCalledWith("/us/cart", { form: "unavailable", errors: {} });
  });
});

// Bug audit 2026-12-19, M12: without the wait in the flash, the page always says one minute.
describe("a rate limit's wait", () => {
  it("is kept by a cart form", async () => {
    vi.mocked(removeLineAction).mockResolvedValueOnce({
      ok: false,
      form: "too-many",
      errors: {},
      retryAfter: 300,
    });
    const { removeLineForm } = await import("./forms");
    await expect(removeLineForm("en-us", new FormData())).rejects.toThrow("redirect");
    expect(leaveFlash).toHaveBeenCalledWith("/us/cart", {
      form: "too-many",
      errors: {},
      retryAfter: 300,
    });
  });

  it("is kept by an account form", async () => {
    await expect(saveProfileForm("en-us", new FormData())).rejects.toThrow("redirect");
    expect(leaveFlash).toHaveBeenCalledWith("/us/account/profile", {
      form: "too-many",
      errors: {},
      values: {},
      retryAfter: 300,
    });
  });
});
