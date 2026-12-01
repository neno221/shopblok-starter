import { expect, test } from "./support/csp";
import { bypassWanted, isRemote, remoteOrigin } from "./support/remote";

// M7 D136 (3), T118: the remote mode's bypass path, proved against `support/bypass-stand-in.ts`
// (a local stand-in for Vercel's Deployment Protection) since T118 has no Vercel project. It runs
// only in the remote mode with VERCEL_AUTOMATION_BYPASS_SECRET and E2E_FOREIGN_ORIGIN (the
// stand-in's foreign origin), which CI's remote proof sets; anywhere else it skips.
//
// What it holds: the secret went to the target once, from the global setup, with the request for
// its cookie; every way a suite talks to the target (a page, a context it opens, the `request`
// fixture, Node's `fetch`) gets through on the cookie alone; and a foreign origin, reached each of
// those ways, never sees the secret or the target's cookie. Its mutation: the secret moved into
// `extraHTTPHeaders` fails the last test (the foreign origin sees it) and the first (the target
// sees it again on every request).

const foreign = (process.env["E2E_FOREIGN_ORIGIN"] ?? "").trim().replace(/\/+$/, "");
test.skip(
  !isRemote() || !bypassWanted() || foreign === "",
  "the bypass stand-in's proof: the remote mode with VERCEL_AUTOMATION_BYPASS_SECRET and E2E_FOREIGN_ORIGIN",
);
test.describe.configure({ mode: "serial" });

type Seen = { withSecret: { path: string; method: string; setCookie: boolean }[] };

async function seenByTarget(): Promise<Seen> {
  const response = await fetch(`${remoteOrigin()}/__stand-in/seen`);
  return (await response.json()) as Seen;
}

test("the secret went to the target once, asking for the cookie", async () => {
  const { withSecret } = await seenByTarget();
  expect(withSecret).toEqual([{ path: "/robots.txt", method: "GET", setCookie: true }]);
});

test("a page, a new context, the request fixture and Node's fetch get through on the cookie", async ({
  page,
  browser,
  request,
}) => {
  expect((await page.goto("/us"))?.status()).toBe(200);
  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    expect((await other.goto(`${remoteOrigin()}/us`))?.status()).toBe(200);
  } finally {
    await context.close();
  }
  expect((await request.get("/us")).status()).toBe(200);
  expect((await fetch(`${remoteOrigin()}/us`)).status).toBe(200);
  // Still once: none of these sent the secret.
  expect((await seenByTarget()).withSecret).toHaveLength(1);
});

test("a foreign origin never sees the secret or the target's cookie", async ({
  page,
  request,
}) => {
  // The browser goes there from the shop's page (a fetch from the page would be the CSP's to
  // block before it left), then the `request` fixture and Node's `fetch` ask it.
  await page.goto("/us");
  expect((await page.goto(`${foreign}/a-navigation`))?.status()).toBe(200);
  expect((await request.get(`${foreign}/the-request-fixture`)).status()).toBe(200);
  expect((await fetch(`${foreign}/node-fetch`)).status).toBe(200);
  const { seen } = (await (await fetch(`${foreign}/__seen`)).json()) as {
    seen: { path: string; bypassHeader: boolean; targetCookie: boolean }[];
  };
  expect(seen.map((each) => each.path)).toEqual(
    expect.arrayContaining(["/a-navigation", "/the-request-fixture", "/node-fetch"]),
  );
  expect(
    seen.filter((each) => each.bypassHeader || each.targetCookie),
    "requests to the foreign origin that carried the secret or the target's cookie",
  ).toEqual([]);
});
