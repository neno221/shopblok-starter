import type { APIResponse } from "@playwright/test";
import { MONACO_CDN } from "../src/lib/security/csp";
import { appEnv, targetSetting } from "./support/app-env";
import { catalogHandles } from "./support/catalog";
import { expect, test } from "./support/csp";
import { base } from "./support/server";

// M7 D137, D138, D140 (T106): the headers on each route type of a production build (`next start`),
// as e2e-smoke runs it. Each route answers with D137's headers and exactly one policy header
// (`Content-Security-Policy`, or the report-only one under `CSP_MODE=report-only`), never both,
// never two: the shop's pages, the routes under `/next` and the DS the static policy, `/admin` and
// Payload's `/api` the admin's (D141, T107); `withPayload`'s client hints on `/admin` only; no
// HSTS without `DEPLOY_ENV=production`; Medusa without `X-Powered-By`. Then `/next/csp-report`'s
// answers.

const POLICY_HEADERS = ["content-security-policy", "content-security-policy-report-only"];

/**
 * The policy header this build sends, from the same `CSP_MODE` the build read. Read when a test
 * asks: in the remote mode a missing `CSP_MODE` refuses (T118), and loading the file must not.
 */
const expectedPolicy = () =>
  targetSetting("CSP_MODE") === "report-only"
    ? "content-security-policy-report-only"
    : "content-security-policy";

const D137: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
  "reporting-endpoints": 'csp-endpoint="/next/csp-report"',
};

/** Every value of every header, by lower-case name, so a header sent twice shows twice. */
function all(response: APIResponse): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const { name, value } of response.headersArray()) {
    const key = name.toLowerCase();
    out.set(key, [...(out.get(key) ?? []), value]);
  }
  return out;
}

/** Which policy a route type answers with: the shop's static one (D138) or the admin's (D141). */
type Kind = "static" | "admin";

let routes: { name: string; path: string; policy: Kind }[] = [];

test.beforeAll(async ({ request }) => {
  const [handle] = await catalogHandles();
  // A published CMS page at the top level, in English; the journal's index when there is none.
  const pages = await request.get(
    "/api/pages?where[_status][equals]=published&where[parent][exists]=false&locale=en&limit=1&depth=0",
  );
  const slug = pages.ok()
    ? ((await pages.json()) as { docs: { slug?: string }[] }).docs[0]?.slug
    : undefined;
  routes = [
    { name: "home", path: "/", policy: "static" },
    { name: "a market's home", path: "/us", policy: "static" },
    { name: "a product page", path: `/us/products/${handle}`, policy: "static" },
    { name: "a listing", path: "/us/store", policy: "static" },
    { name: "a CMS page", path: slug ? `/us/${slug}` : "/us/journal", policy: "static" },
    { name: "search", path: "/us/search?q=shirt", policy: "static" },
    { name: "a 404", path: "/us/no-such-page-t106", policy: "static" },
    { name: "the DS", path: "/design-system/en", policy: "static" },
    { name: "/next/status", path: "/next/status", policy: "static" },
    { name: "Payload's /api", path: "/api/pages?limit=1&depth=0", policy: "admin" },
    { name: "/admin", path: "/admin", policy: "admin" },
    { name: "Payload's sign-in", path: "/admin/login", policy: "admin" },
    // The first-user form and its endpoint go through the proxy (M7 D136, 6), which leaves them
    // to `headers()`'s admin policy.
    { name: "the first-user form", path: "/admin/create-first-user", policy: "admin" },
  ];
});

test("every route type has D137's headers and exactly one policy header", async ({ request }) => {
  for (const route of routes) {
    const response = await request.get(route.path, { maxRedirects: 0 });
    const headers = all(response);
    for (const [name, value] of Object.entries(D137)) {
      expect(headers.get(name), `${route.name}: ${name}`).toEqual([value]);
    }
    const permissions = headers.get("permissions-policy") ?? [];
    expect(permissions, `${route.name}: Permissions-Policy`).toHaveLength(1);
    expect(permissions[0]).toContain("camera=()");
    expect(permissions[0]).toContain('payment=(self "https://js.stripe.com"');
    expect(headers.has("x-powered-by"), `${route.name}: X-Powered-By`).toBe(false);

    const policies = POLICY_HEADERS.flatMap((name) =>
      (headers.get(name) ?? []).map((value) => ({ name, value })),
    );
    expect(
      policies.map((p) => p.name),
      `${route.name}: exactly one policy header`,
    ).toEqual([expectedPolicy()]);
    const policy = policies[0]!.value;
    expect(policy, route.name).toContain("default-src 'self'");
    expect(policy, route.name).toContain("object-src 'none'");
    expect(policy, route.name).toContain("frame-ancestors 'self'");
    expect(policy, route.name).toContain("report-uri /next/csp-report");
    expect(policy, route.name).toContain("report-to csp-endpoint");
    // The static and the admin's policy keep `'unsafe-inline'`; only the nine routes have a nonce.
    expect(policy, route.name).toContain("script-src 'self' 'unsafe-inline'");
    expect(policy, route.name).not.toContain("'nonce-");
    if (route.policy === "admin") {
      // Payload's code fields load Monaco from jsdelivr (D141's fallback, csp.ts): the admin's
      // policy names that one pinned path, nothing wider of the CDN.
      expect(policy.match(/https:\/\/cdn\.jsdelivr\.net[^\s;]*/g), route.name).toEqual([
        MONACO_CDN,
        MONACO_CDN,
        MONACO_CDN,
      ]);
      // Live preview frames the shop's own pages; the account's avatar is Gravatar's (D18).
      expect(policy, route.name).toContain("frame-src 'self';");
      expect(policy, route.name).toContain("https://www.gravatar.com");
      expect(policy, route.name).not.toMatch(/youtube|vimeo|stripe/);
    } else {
      expect(policy, route.name).not.toContain("jsdelivr");
      expect(policy, route.name).not.toContain("gravatar");
    }
    // A production build: React's eval is for `next dev` only.
    expect(policy, route.name).not.toContain("'unsafe-eval'");
    // On plain http (these suites' localhost) Chromium would upgrade every redirect's target to
    // https, so the policy leaves the directive out there; on https it is in (csp.test.ts).
    if (targetSetting("NEXT_PUBLIC_BASE_URL").startsWith("http://")) {
      expect(policy, route.name).not.toContain("upgrade-insecure-requests");
    }
  }
});

test("each policy is the same string wherever it is sent (one table, one build)", async ({
  request,
}) => {
  const values: Record<Kind, Set<string>> = { static: new Set(), admin: new Set() };
  for (const route of routes) {
    const response = await request.get(route.path, { maxRedirects: 0 });
    values[route.policy].add(response.headers()[expectedPolicy()] ?? "");
  }
  expect([...values.static]).toHaveLength(1);
  expect([...values.admin]).toHaveLength(1);
  expect([...values.admin][0]).not.toBe([...values.static][0]);
});

test("withPayload's client hints are on /admin only", async ({ request }) => {
  for (const route of routes) {
    const headers = all(await request.get(route.path, { maxRedirects: 0 }));
    const vary = (headers.get("vary") ?? []).join(", ").toLowerCase();
    if (route.path.startsWith("/admin")) {
      expect(headers.get("accept-ch"), `${route.name}: Accept-CH`).toEqual([
        "Sec-CH-Prefers-Color-Scheme",
      ]);
      expect(headers.get("critical-ch"), `${route.name}: Critical-CH`).toEqual([
        "Sec-CH-Prefers-Color-Scheme",
      ]);
      continue;
    }
    expect(headers.has("accept-ch"), `${route.name}: Accept-CH`).toBe(false);
    expect(headers.has("critical-ch"), `${route.name}: Critical-CH`).toBe(false);
    expect(vary, `${route.name}: Vary`).not.toContain("sec-ch-prefers-color-scheme");
  }
});

test("no HSTS without DEPLOY_ENV=production", async ({ request }) => {
  test.skip(
    targetSetting("DEPLOY_ENV") === "production",
    "this build is the production deployment's",
  );
  for (const route of routes) {
    const headers = all(await request.get(route.path, { maxRedirects: 0 }));
    expect(headers.has("strict-transport-security"), route.name).toBe(false);
  }
});

test("Medusa's /store/products has nosniff and no X-Powered-By", async () => {
  const backend = appEnv("storefront", "MEDUSA_BACKEND_URL");
  const response = await fetch(`${backend}/store/products?limit=1`, {
    headers: {
      "x-publishable-api-key": appEnv("storefront", "NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY"),
    },
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("x-powered-by")).toBeNull();
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
});

const report = (documentUri: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    "csp-report": {
      "document-uri": documentUri,
      "effective-directive": "script-src-elem",
      "violated-directive": "script-src-elem",
      "blocked-uri": "https://example.com/x.js",
      "original-policy": "default-src 'self'",
      disposition: "enforce",
      "status-code": 200,
      ...extra,
    },
  });

test("/next/csp-report takes both formats and refuses what it should", async ({ request }) => {
  const url = "/next/csp-report";
  const stamp = Date.now().toString(36);
  const legacy = await request.post(url, {
    headers: { "content-type": "application/csp-report" },
    data: report(`${base()}/us?t106=${stamp}`),
  });
  expect(legacy.status()).toBe(204);
  const reportingApi = await request.post(url, {
    headers: { "content-type": "application/reports+json" },
    data: JSON.stringify([
      {
        type: "csp-violation",
        url: `${base()}/us`,
        body: {
          documentURL: `${base()}/us/store?t106=${stamp}`,
          blockedURL: "inline",
          effectiveDirective: "script-src-elem",
          disposition: "enforce",
          statusCode: 200,
        },
      },
    ]),
  });
  expect(reportingApi.status()).toBe(204);
  const tooBig = await request.post(url, {
    headers: { "content-type": "application/csp-report" },
    data: report(`${base()}/us`, { "script-sample": "x".repeat(9 * 1024) }),
  });
  expect(tooBig.status(), "a 9 KB report").toBe(413);
  const wrongType = await request.post(url, {
    headers: { "content-type": "application/json" },
    data: report(`${base()}/us`),
  });
  expect(wrongType.status()).toBe(415);
  const notAReport = await request.post(url, {
    headers: { "content-type": "application/csp-report" },
    data: "{}",
  });
  expect(notAReport.status()).toBe(400);
  // Answers with D137's headers and the policy, as every route under `/next` does.
  expect(all(legacy).get(expectedPolicy())).toHaveLength(1);
});

test("a script a page adds from a foreign host is blocked and fails the CSP fixture", async ({
  page,
}) => {
  // The fixture's own check (T106's mutation 2): the violation must be seen. `test.fail` turns the
  // fixture's failure at the end of the test into the expected outcome.
  test.fail(true, "the fixture fails this test on the violation it provokes");
  await page.goto("/us");
  await page.evaluate(() => {
    const script = document.createElement("script");
    script.src = "https://example.com/x.js";
    document.head.append(script);
  });
  await page.waitForTimeout(500);
});
