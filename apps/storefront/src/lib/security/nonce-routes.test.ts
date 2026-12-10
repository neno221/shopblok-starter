import { existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { NONCE_PAGES, NONCE_ROUTES, SCOPED_NONCE_PAGES, isNonceRoute } from "./nonce-routes";

// M7 D139 (T107) & M9 T133 (SEC-12, SEC-16): the nonce pages are every page under `NONCE_ROUTES`
// plus `SCOPED_NONCE_PAGES` (pages under crawlable prefixes such as `/products/[handle]/review`,
// which must NOT add `"products"` to `NONCE_ROUTES` because `robots.ts` disallows every segment in
// `NONCE_ROUTES`).

const MARKET_DIR = fileURLToPath(new URL("../../app/(storefront)/[market]", import.meta.url));

/** Every `page.tsx` and `route.ts` under `dir`, as the segments of its path (`[id]` is `*`). */
function pagesUnder(dir: string): string[][] {
  const out: string[][] = [];
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name === "page.tsx" || entry.name === "route.ts") {
        const segments = relative(MARKET_DIR, current)
          .split(sep)
          .filter((segment) => segment !== "" && !/^\(.*\)$/.test(segment))
          .map((segment) => (/^\[.*\]$/.test(segment) ? "*" : segment));
        out.push(segments);
      }
    }
  };
  walk(dir);
  return out;
}

const key = (segments: readonly string[]) => segments.join("/");

describe("NONCE_PAGES", () => {
  it("lists exactly the app's pages under NONCE_ROUTES plus SCOPED_NONCE_PAGES", () => {
    const found = [
      ...NONCE_ROUTES.flatMap((route) => pagesUnder(join(MARKET_DIR, route))),
      ...SCOPED_NONCE_PAGES.map((segments) => [...segments]),
    ];
    expect(found.map(key).sort()).toEqual(NONCE_PAGES.map(key).sort());
  });

  it("verifies every SCOPED_NONCE_PAGES entry exists on disk and does not leak into NONCE_ROUTES", () => {
    const allMarketPages = new Set(pagesUnder(MARKET_DIR).map(key));
    for (const page of SCOPED_NONCE_PAGES) {
      expect(allMarketPages.has(key(page)), key(page)).toBe(true);
      expect(NONCE_ROUTES as readonly string[], key(page)).not.toContain(page[0]);
    }
    expect(existsSync(join(MARKET_DIR, "products", "[handle]", "review", "page.tsx"))).toBe(true);
    expect(existsSync(join(MARKET_DIR, "wishlist", "page.tsx"))).toBe(true);
  });

  it("starts each page with one of NONCE_ROUTES or SCOPED_NONCE_PAGES", () => {
    const scoped = new Set(SCOPED_NONCE_PAGES.map(key));
    for (const page of NONCE_PAGES) {
      if (scoped.has(key(page))) continue;
      expect(NONCE_ROUTES as readonly string[], key(page)).toContain(page[0]);
    }
  });
});

describe("isNonceRoute", () => {
  it.each([
    "/cart",
    "/cart.rsc",
    "/cart.segments/_tree.segment.rsc",
    "/checkout",
    "/checkout/delivery",
    "/checkout/contact.rsc",
    "/account",
    "/account/orders/order_01",
    "/account/wishlist",
    "/account/wishlist.rsc",
    "/account/wishlist.RSC",
    "/account/wishlist.segments/_index.segment.rsc",
    "/account/payment-methods/new",
    "/order/lookup",
    "/order/order_01/confirmed",
    "/order/order_01/transfer/tok",
    "/wishlist",
    "/wishlist.rsc",
    "/products/heritage-hoodie/review",
    "/products/heritage-hoodie/review.rsc",
    "/products/heritage-hoodie/review.segments/_tree.segment.rsc",
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
    "/verify",
  ])("takes %s", (path) => {
    expect(isNonceRoute(path)).toBe(true);
  });

  it.each([
    "/",
    "/store",
    "/products/shirt",
    "/products/shirt.rsc",
    "/products/shirt/reviews/2",
    "/products/shirt/review/extra",
    "/search",
    "/journal",
    "/cartography",
    "/account-help",
    "/wishlist/extra",
    // Under the nonce routes but no page: the CMS catch-all's 404, whose prerendered shell has no
    // nonce (T107's spike).
    "/cart/x",
    "/account/x",
    "/order",
    "/order/x",
    "/login/x",
    "/checkout/a/b",
  ])("leaves %s to the static policy", (path) => {
    expect(isNonceRoute(path)).toBe(false);
  });
});
