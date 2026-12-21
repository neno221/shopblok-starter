// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Events from "../analytics/events";
import type * as Source from "./source";
import { getSnapshot, resetVisitor, setVisitor } from "./store";
import { resetGuestWishlistStore } from "./wishlist";

// M6 D124 (T97, PR 138 review): the visitor is asked for once per page load and market, and again
// on the page an auth action redirected to (its mark), so PostHog follows a sign-in or sign-out
// and `signed_up` is sent there.
const path = vi.hoisted(() => ({ current: "/us/login" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.current }));
const loadVisitor = vi.hoisted(() => vi.fn(async () => true));
vi.mock("./source", async (actual) => ({
  ...(await actual<typeof Source>()),
  loadVisitor,
}));
const trackSignedUp = vi.hoisted(() => vi.fn());
vi.mock("../analytics/events", async (actual) => ({
  ...(await actual<typeof Events>()),
  trackSignedUp,
}));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
  loadVisitor.mockClear();
  trackSignedUp.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("VisitorSource", () => {
  it("asks once per market, and again on the page an auth action left its mark for", async () => {
    const { VisitorSource } = await import("./visitor-source");
    const root = createRoot(document.createElement("div"));
    const draw = async (pathname: string, market = "en-us") => {
      path.current = pathname;
      await act(async () => root.render(<VisitorSource market={market} />));
    };
    await draw("/us/login");
    await draw("/us/store");
    expect(loadVisitor).toHaveBeenCalledTimes(1);
    // The sign-in's redirect: the mark is there on the page it lands on, and taken.
    document.cookie = "_shopblok_visitor_changed=1; Path=/";
    await draw("/us/account");
    expect(loadVisitor).toHaveBeenCalledTimes(2);
    expect(document.cookie).not.toContain("_shopblok_visitor_changed=1");
    await draw("/us/store");
    expect(loadVisitor).toHaveBeenCalledTimes(2);
    // Another market asks again, as before.
    await draw("/cy", "el-cy");
    expect(loadVisitor).toHaveBeenCalledTimes(3);
    await act(async () => root.unmount());
    expect(trackSignedUp).toHaveBeenCalledTimes(3);
  });

  it("follows a guest's wishlist changed in another tab, not a customer's (M17)", async () => {
    const { VisitorSource } = await import("./visitor-source");
    const key = "shopblok:wishlist";
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(<VisitorSource market="en-us" />));
    const change = async (ids: string[], eventKey: string | null = key) => {
      window.localStorage.setItem(
        key,
        JSON.stringify(ids.map((productId) => ({ productId, addedAt: 1 }))),
      );
      await act(async () => {
        const newValue = eventKey === null ? null : window.localStorage.getItem(key);
        window.dispatchEvent(new StorageEvent("storage", { key: eventKey, newValue }));
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    const wishlist = () => {
      const visitor = getSnapshot();
      return visitor === "unknown" ? visitor : visitor.wishlist;
    };
    setVisitor({ cartCount: 0, consent: null });
    await change(["prod_A"]);
    await vi.waitFor(() => expect(wishlist()).toEqual(["prod_A"]));
    // Another key is not the wishlist's.
    await change(["prod_A", "prod_B"], "shopblok:compare:en-us");
    expect(wishlist()).toEqual(["prod_A"]);
    // Storage cleared (a null key): the server is asked who the visitor is now.
    loadVisitor.mockClear();
    window.localStorage.clear();
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(loadVisitor).toHaveBeenCalledWith("en-us", window.location.pathname);
    setVisitor({
      cartCount: 0,
      consent: null,
      customer: { firstName: "A" },
      wishlist: ["prod_S"],
    });
    await change(["prod_C"]);
    expect(wishlist()).toEqual(["prod_S"]);
    // Unmounted: nothing listens.
    setVisitor({ cartCount: 0, consent: null });
    await act(async () => root.unmount());
    await change(["prod_D"]);
    expect(wishlist()).toEqual([]);
    window.localStorage.clear();
    resetGuestWishlistStore();
    resetVisitor();
  });
});

// PR 199 review, 1: the other tab removes the list both when it is emptied and when a sign-in there
// merged it, so this tab asks the server which it was. `loadVisitor` is the real one here.
describe("a guest's list removed in another tab", () => {
  const key = "shopblok:wishlist";
  const guest = ["prod_A", "prod_B", "prod_C"];

  it.each([
    ["merged at a sign-in", { firstName: "A" }, guest],
    ["emptied", null, []],
  ])("asks the server again when it was %s", async (_, customer, ids) => {
    const real = await vi.importActual<typeof Source>("./source");
    loadVisitor.mockImplementation(real.loadVisitor as () => Promise<boolean>);
    const fetcher = vi.fn(async () =>
      Response.json({
        cartCount: 0,
        customer,
        suggestion: null,
        wishlist: customer === null ? null : ids,
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const { VisitorSource } = await import("./visitor-source");
    const root = createRoot(document.createElement("div"));
    // The first ask is not this test's: the guest and their three products are set by hand.
    loadVisitor.mockImplementationOnce(async () => true);
    await act(async () => root.render(<VisitorSource market="en-us" />));
    setVisitor({ cartCount: 0, consent: null, wishlist: guest });
    window.localStorage.removeItem(key);
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key, newValue: null }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await vi.waitFor(() => expect(getSnapshot()).toMatchObject({ customer, wishlist: ids }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
    loadVisitor.mockReset();
    loadVisitor.mockResolvedValue(true);
    vi.unstubAllGlobals();
    resetGuestWishlistStore();
    resetVisitor();
  });
});
