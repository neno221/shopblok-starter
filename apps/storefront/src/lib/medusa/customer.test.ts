import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCookieJar } from "../../test-support/cookie-jar";
import { PUBLISHABLE_KEY, stubMedusaFetch, type MedusaCall } from "../../test-support/medusa-fetch";

const jar = createCookieJar();
vi.mock("next/headers", () => ({ cookies: jar.cookies }));

/** Medusa for a customer who exists already; `transfer` is what moving the guest cart answers. */
function medusa(transfer: { status: number; body: unknown }) {
  return stubMedusaFetch((call: MedusaCall) => {
    const path = call.url.pathname;
    if (path === "/auth/customer/emailpass") return { body: { token: "jwt_1" } };
    if (path === "/store/customers/me")
      return { body: { customer: { id: "cus_1", email: "anna@example.com" } } };
    if (path === "/store/carts/cart_1/customer") return transfer;
    return { status: 404, body: { message: `no route ${path}` } };
  });
}

beforeEach(() => {
  vi.resetModules();
  jar.reset({ _medusa_cart_id: "cart_1" });
  vi.stubEnv("MEDUSA_BACKEND_URL", "http://medusa.test:9000");
  vi.stubEnv("NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY", PUBLISHABLE_KEY);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const PRIMARY = { market: "", language: "el" };
const US = { market: "/us", language: "en" };

describe("login (D64)", () => {
  it("signs in and moves the guest cart to the customer", async () => {
    const calls = medusa({ status: 200, body: { cart: { id: "cart_1" } } });
    const { login } = await import("./customer");
    expect(await login("anna@example.com", "secret", PRIMARY)).toEqual({ state: "signed-in" });
    expect(jar.values.get("_medusa_jwt")).toBe("jwt_1");
    expect(jar.values.get("_medusa_cart_id")).toBe("cart_1");
    expect(calls.some((call) => call.url.pathname === "/store/carts/cart_1/customer")).toBe(true);
  });

  it("is still signed in when Medusa will not move the guest cart, which is dropped (PR 73 review)", async () => {
    medusa({ status: 400, body: { message: "Cannot transfer cart to a different customer" } });
    const { login } = await import("./customer");
    expect(await login("anna@example.com", "secret", PRIMARY)).toEqual({ state: "signed-in" });
    expect(jar.values.get("_medusa_jwt")).toBe("jwt_1");
    expect(jar.values.has("_medusa_cart_id")).toBe(false);
  });
});

describe("the verification link on an unverified sign-in (PR 81 review, item 6)", () => {
  /** Medusa for an identity whose e-mail is not verified: the customer cannot be created yet. */
  function unverified() {
    return stubMedusaFetch((call: MedusaCall) => {
      const path = call.url.pathname;
      if (path === "/auth/customer/emailpass") return { body: { token: "restricted_1" } };
      if (path === "/store/customers/me") return { status: 401, body: { message: "no customer" } };
      if (path === "/store/customers") return { status: 403, body: { message: "not verified" } };
      if (path === "/auth/verification/request") return { body: {} };
      return { status: 404, body: { message: `no route ${path}` } };
    });
  }

  /** Carries the cookies a response wrote into the next request, as a browser would. */
  const nextRequest = () => jar.reset(Object.fromEntries(jar.values));

  beforeEach(() => vi.stubEnv("PAYLOAD_SECRET", "test-secret"));
  afterEach(() => vi.useRealTimers());

  it("sends a link once within the wait, however often the sign-in is tried, and again after it", async () => {
    vi.useFakeTimers({ now: new Date("2026-10-26T12:00:00Z"), toFake: ["Date"] });
    const calls = unverified();
    const { login, RESEND_WAIT_MS } = await import("./customer");
    const sent = () =>
      calls.filter((call) => call.url.pathname === "/auth/verification/request").length;
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(await login("anna@example.com", "secret", US)).toMatchObject({
        state: "verification-required",
      });
      nextRequest();
    }
    expect(sent()).toBe(1);
    // The link's prefix and the copy's language (T44, T70).
    expect(
      calls.find((call) => call.url.pathname === "/auth/verification/request")?.body,
    ).toMatchObject({ entity_id: "anna@example.com", metadata: US });
    expect(jar.values.has("_medusa_jwt")).toBe(false);
    vi.setSystemTime(Date.now() + RESEND_WAIT_MS);
    await login("anna@example.com", "secret", US);
    expect(sent()).toBe(2);
  });
});

describe("logout (M9 LOG-16)", () => {
  it("sends auth headers to DELETE /auth/session and clears JWT, cart, and express cart cookies", async () => {
    jar.reset({
      _medusa_jwt: "jwt_1",
      _medusa_cart_id: "cart_1",
      _shopblok_express_cart: "cart_express_1",
    });
    const calls = stubMedusaFetch(() => ({ body: { success: true } }));
    const { logout } = await import("./customer");
    await logout();
    expect(calls.map((call) => [call.method, call.url.pathname])).toEqual([
      ["DELETE", "/auth/session"],
    ]);
    expect(calls[0]?.headers.get("authorization")).toBe("Bearer jwt_1");
    expect(jar.values.has("_medusa_jwt")).toBe(false);
    expect(jar.values.has("_medusa_cart_id")).toBe(false);
    expect(jar.values.has("_shopblok_express_cart")).toBe(false);
  });

  it("logs failures from DELETE /auth/session and still clears all three cookies in finally", async () => {
    jar.reset({
      _medusa_jwt: "jwt_1",
      _medusa_cart_id: "cart_1",
      _shopblok_express_cart: "cart_express_1",
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    stubMedusaFetch(() => ({ status: 500, body: { message: "session store down" } }));
    const { logout } = await import("./customer");
    await logout();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("DELETE /auth/session failed"));
    expect(jar.values.has("_medusa_jwt")).toBe(false);
    expect(jar.values.has("_medusa_cart_id")).toBe(false);
    expect(jar.values.has("_shopblok_express_cart")).toBe(false);
    errorSpy.mockRestore();
  });

  it("skips DELETE /auth/session when signed out while still clearing stale cart cookies", async () => {
    jar.reset({
      _medusa_cart_id: "cart_1",
      _shopblok_express_cart: "cart_express_1",
    });
    const calls = stubMedusaFetch(() => ({ body: { success: true } }));
    const { logout } = await import("./customer");
    await logout();
    expect(calls).toEqual([]);
    expect(jar.values.has("_medusa_cart_id")).toBe(false);
    expect(jar.values.has("_shopblok_express_cart")).toBe(false);
  });
});

describe("logout and what the browser kept (bug audit 2026-12-19, H8)", () => {
  const kept = {
    _medusa_jwt: "jwt_1",
    _shopblok_receipt: "order_1.signature",
    _medusa_pending_customer: "body.signature",
  };

  it.each([200, 500])(
    "clears the receipt and the pending registration (Medusa %i)",
    async (status) => {
      jar.reset(kept);
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      stubMedusaFetch(() => ({ status, body: {} }));
      const { logout } = await import("./customer");
      await logout();
      expect(jar.values.has("_shopblok_receipt")).toBe(false);
      expect(jar.values.has("_medusa_pending_customer")).toBe(false);
      errorSpy.mockRestore();
    },
  );
});

describe("moving the guest cart at sign-in (PR 199 review, 3)", () => {
  it.each([
    [429, true],
    [500, true],
    [404, false],
  ])("after a %i keeps the cart cookie: %s", async (status, kept) => {
    medusa({ status, body: { message: "no" } });
    const { login } = await import("./customer");
    expect(await login("anna@example.com", "secret", PRIMARY)).toEqual({ state: "signed-in" });
    expect(jar.values.has("_medusa_cart_id")).toBe(kept);
  });
});
