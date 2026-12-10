import type { APIResponse } from "@playwright/test";
import { expect, test } from "./support/csp";

// M7 T118 (D137; SETUP.md "Root files (T28)", "Proxy and the `[market]` root (T11)"): what a
// production server answers that `headers.spec.ts` does not check yet, on `next start` in e2e-smoke
// and on any target in the remote mode (T116 runs it again on Vercel).
//
// - **`.rsc`.** A dynamic page's RSC payload can be asked for as `/us.rsc` (Next's adapter output
//   names it so; `next start` asks for `/us` with the `RSC` header instead). Neither the root
//   files' rewrite (`next.config.ts`, which skips a last segment ending in `.rsc`, any case) nor
//   the proxy (its file rule skips it, so no `x-middleware-rewrite`) may answer it: the answer is
//   Next's own (a payload or its 404), never `/next/missing-file`'s plain-text "Not Found". And a
//   request for `/us` with `RSC: 1` gets the payload through the proxy, at the `?_rsc` address
//   Next sends it to first.
// - **`x-middleware-rewrite`** (D137). `next start` passes the proxy's rewrite on to the visitor
//   (`markets.spec.ts` proves a rewrite by it), so here it is only where the proxy rewrote a page
//   to its market's key, and only that path; never on what the proxy does not run for. On Vercel
//   (T116), `E2E_EXPECT_NO_REWRITE_HEADER=true` holds it absent from every response, or the proxy
//   hides it there.
// - **`Vary`.** The shop's responses vary by Next's own request headers and the encoding, nothing
//   else (no client hint: `withPayload`'s `Sec-CH-Prefers-Color-Scheme` is scoped to `/admin`).

const NEXTS_VARY = [
  "rsc",
  "next-router-state-tree",
  "next-router-prefetch",
  "next-router-segment-prefetch",
  "accept-encoding",
];
const noRewriteHeader = process.env["E2E_EXPECT_NO_REWRITE_HEADER"] === "true";

/** The proxy's rewrites (to the market's key) and the routes it does not run for. */
const PAGES = [
  { path: "/us", key: /^\/en-us$/ },
  { path: "/us/store", key: /^\/en-us\/store$/ },
  { path: "/", key: /^\/el-cy$/ },
  { path: "/us/products/demo-heritage-hoodie", key: /^\/en-us\/products\/demo-heritage-hoodie$/ },
];
const NOT_PROXIED = ["/robots.txt", "/next/status", "/favicon.ico", "/api/pages?limit=1&depth=0"];

const varyOf = (response: APIResponse): string[] =>
  (response.headers()["vary"] ?? "")
    .split(",")
    .map((each) => each.trim().toLowerCase())
    .filter((each) => each !== "");

test(".rsc paths pass through the proxy (M9 T133, SEC-12): not /next/missing-file, market keys rejected", async ({
  request,
}) => {
  for (const [path, expectedRewrite] of [
    ["/us.rsc", /^\/en-us(?:\.rsc)?$/],
    ["/us.RSC", /^\/en-us(?:\.RSC)?$/],
    ["/us/store.rsc", /^\/en-us\/store(?:\.rsc)?$/],
  ] as const) {
    const response = await request.get(path, { maxRedirects: 0 });
    const body = await response.text();
    if (noRewriteHeader) {
      expect(response.headers()["x-middleware-rewrite"], path).toBeUndefined();
    } else {
      expect(response.headers()["x-middleware-rewrite"] ?? "", path).toMatch(expectedRewrite);
    }
    expect(
      response.headers()["content-type"] === "text/plain; charset=utf-8" && body === "Not Found",
      `${path}: answered by /next/missing-file`,
    ).toBe(false);
    expect([200, 404], `${path}: ${response.status()}`).toContain(response.status());
  }
  // Raw internal market keys with .rsc (including uppercase .RSC, which `next start` forwards
  // intact to `proxy.ts`) must still be rejected by the proxy.
  for (const raw of ["/en-us.rsc", "/en-us.RSC", "/en-us/account/wishlist.rsc"]) {
    const response = await request.get(raw, { maxRedirects: 0 });
    expect(response.status(), raw).toBe(404);
  }
});

test("an RSC request for /us gets the payload through the proxy", async ({ request }) => {
  // Next 16 sends an RSC request without its cache-busting `_rsc` (a hash of the router's headers)
  // back to the address with it, as the router does; with it, the payload.
  const bare = await request.get("/us", { headers: { RSC: "1" }, maxRedirects: 0 });
  expect(bare.status()).toBe(307);
  expect(bare.headers()["location"] ?? "").toMatch(/\/us\?_rsc(=|$)/);
  const response = await request.get(bare.headers()["location"] ?? "", {
    headers: { RSC: "1" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/x-component");
  if (!noRewriteHeader)
    expect(response.headers()["x-middleware-rewrite"] ?? "").toMatch(/^\/en-us/);
});

test("x-middleware-rewrite: only the market's key, only where the proxy rewrote", async ({
  request,
}) => {
  for (const { path, key } of PAGES) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    const rewrite = response.headers()["x-middleware-rewrite"];
    if (noRewriteHeader) expect(rewrite, path).toBeUndefined();
    else expect(rewrite ?? "", path).toMatch(key);
  }
  for (const path of NOT_PROXIED) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.headers()["x-middleware-rewrite"], path).toBeUndefined();
  }
});

test("Vary: Next's own request headers and the encoding, on every page and route of the shop", async ({
  request,
}) => {
  for (const path of [
    ...PAGES.map((page) => page.path),
    "/robots.txt",
    "/next/status",
    "/us/cart",
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    for (const name of varyOf(response))
      expect(NEXTS_VARY, `${path}: Vary ${name}`).toContain(name);
  }
});
