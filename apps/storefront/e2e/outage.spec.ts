import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { APIResponse } from "@playwright/test";
import { shellExpireSeconds } from "../src/lib/shell-expire";
import { expect, test } from "./support/csp";
import { catalogHandles, OUTAGE_SUBJECTS, prerenderCap } from "./support/catalog";
import { stopBackend } from "./support/backend-control";
import { api } from "./support/payload-rest";
import { adminToken } from "./support/server";

// T49, D67 item 2, ADR 0004: what the shop answers while Medusa is down, against `next start` built
// with STOREFRONT_PRERENDER_PRODUCTS (4 in CI). The subjects are taken from past the cap, so they were not
// prerendered: O2's page is rendered once here before the stop, O3's never is. `catalog.spec.ts`
// visits the first of them (the hoodie, in the demo catalog), so O3 is the last. The spec leaves
// Medusa down; `ci.yml` starts it again and `outage-recovery.spec.ts` checks O5.
//
// M7 T118 (D154): in the remote mode (`support/remote.ts`) the same checks run against the target,
// and the backend is stopped through `.github/scripts/e2e-backend.sh` (`docker compose` here,
// Railway's API in T116) instead of by PID (`support/backend-control.ts`). With
// `E2E_SHELL_EXPIRE_SECONDS` (the build's and the server's, `shellExpireSeconds`) the spec also runs
// ADR 0004's expiry check: a page left without a request for longer than its own `expire` while
// Medusa is down (five minutes more, at 300).
//
// M7 D142 (T108): the storefront's limits are Medusa's, so with Medusa down a form still sends (the
// limit lets it through, with one log line a minute in the storefront's log, which CI names in
// `E2E_STOREFRONT_LOG`). The form's page is drawn once before the stop, so it is served from the
// cache during the outage, as O2's product page is.

const MARKET = "/us";
const stamp = Date.now().toString(36);
const formSlug = `e2e-outage-form-${stamp}`;
let token = "";
let formPage: number | undefined;
let contact = 0;

test.beforeAll(async ({ request }) => {
  token = await adminToken();
  const forms = await api<{ docs: { id: number }[] }>(
    token,
    "GET",
    "/api/forms?where[seedKey][equals]=contact&limit=1&depth=0",
  );
  contact = forms.docs[0]?.id ?? 0;
  const created = await api<{ doc: { id: number } }>(token, "POST", "/api/pages?locale=en", {
    title: `Outage form ${stamp}`,
    slug: formSlug,
    layout: [{ blockType: "formBlock", variant: "standard", heading: "Write", form: contact }],
    _status: "published",
  });
  formPage = created.doc.id;
  expect((await request.get(`${MARKET}/${formSlug}`)).status()).toBe(200);
});

test.afterAll(async () => {
  if (formPage !== undefined)
    await api(token, "DELETE", `/api/pages/${formPage}`).catch(() => undefined);
  const { docs } = await api<{ docs: { id: number; submissionData: { value: string }[] }[] }>(
    token,
    "GET",
    `/api/form-submissions?where[form][equals]=${contact}&sort=-createdAt&limit=20&depth=0`,
  ).catch(() => ({ docs: [] }));
  for (const doc of docs)
    if (doc.submissionData.some((row) => row.value.includes(stamp)))
      await api(token, "DELETE", `/api/form-submissions/${doc.id}`).catch(() => undefined);
});
/** The map's `revalidate` (D58): past it a route's own entry is stale, and still answers. */
const ROUTE_REVALIDATE_MS = 30_000;
/**
 * ADR 0004's expiry check (reading 3). Every page under `[market]` has the market map's `expire`
 * (an hour; `E2E_SHELL_EXPIRE_SECONDS` in T118's proof), and a request after it renders the page
 * again, synchronously. ADR 0004 accepts the last good page or a 5xx for it, never a 200 error
 * page; S4's prototype answered one 500, then 200.
 *
 * T118 found that on Next 16.4.6's `next start` this render never answered (for the homes and the
 * policy page), and the address stayed without an answer after Medusa was back, until a restart.
 * The cause was Next's (ADR 0004, "The expiry hang"): a second read of a `"use cache"` entry that
 * had failed in the same render never ended, so the render waited forever and every later request
 * joined it. Next 16.5.0 carries the fix upstream (previously backported to 16.4.6 by
 * `patches/next@16.4.6.patch`, dropped in M8 T119), and the page now answers 500 once, then the
 * last good page. `outage-recovery.spec.ts` checks the address once Medusa is back.
 * Its subject is the US policy page, which no check after this spec asks for until then (the bypass
 * run that follows in CI asks for `/us`).
 */
const EXPIRY_PATH = `${MARKET}/privacy`;
/** How long the expiry check waits for an answer: a 5xx comes at once, a render in well under it. */
const EXPIRY_ANSWER_MS = 30_000;
const SHELL_EXPIRE = process.env["E2E_SHELL_EXPIRE_SECONDS"]?.trim() ?? "";
/** The server's own reading of it: 300 to 3600, else the hour (`shellExpireSeconds`). */
const PAGE_EXPIRE_MS = shellExpireSeconds() * 1000;
let stoppedAt = 0;
let expiryTitle = "";

test("the catalog rides out a Medusa outage (O2 to O4, the status route, D58's revalidate)", async ({
  request,
}) => {
  test.setTimeout(120_000);
  const handles = await catalogHandles();
  const pastCap = handles.slice(prerenderCap());
  expect(
    pastCap.length,
    "the build must leave two products to render on request",
  ).toBeGreaterThanOrEqual(2);
  const o2 = pastCap[0] as string;
  const o3 = pastCap.at(-1) as string;
  const missing = "no-such-product-t49";

  const before = await request.get(`${MARKET}/products/${o2}`);
  expect(before.status()).toBe(200);
  const title = /<title>([^<]*)<\/title>/.exec(await before.text())?.[1];
  expect(title).toBeTruthy();
  expect((await request.get(`${MARKET}/products/${missing}`)).status()).toBe(404);

  // ADR 0004's expiry check (the last test): its page, drawn now and then left alone.
  const expiryPage = await request.get(EXPIRY_PATH);
  expect(expiryPage.status()).toBe(200);
  expiryTitle = /<title>([^<]*)<\/title>/.exec(await expiryPage.text())?.[1] ?? "";
  expect(expiryTitle).toBeTruthy();

  mkdirSync(path.dirname(OUTAGE_SUBJECTS), { recursive: true });
  writeFileSync(
    OUTAGE_SUBJECTS,
    JSON.stringify({ o2, o3, market: MARKET, expiry: { path: EXPIRY_PATH, title: expiryTitle } }),
  );

  const stopped = await stopBackend();
  stoppedAt = Date.now();
  console.log(`Medusa stopped; /health refused after ${stopped.waitedMs} ms`);

  // O2: a page rendered before the outage answers as it was.
  const during = await request.get(`${MARKET}/products/${o2}`);
  expect(during.status()).toBe(200);
  expect(await during.text()).toContain(`<title>${title}</title>`);
  // O3: a page never rendered cannot be made without Medusa.
  expect((await request.get(`${MARKET}/products/${o3}`)).status()).toBeGreaterThanOrEqual(500);
  // O4: a missing product visited before is still a 404.
  expect((await request.get(`${MARKET}/products/${missing}`)).status()).toBe(404);

  // ADR 0004 reading 5: the status route says so, within its 2 s per check.
  const started = Date.now();
  const status = await request.get("/next/status");
  const took = Date.now() - started;
  expect(status.status()).toBe(503);
  expect(await status.json()).toMatchObject({ checks: { medusa: "down" } });
  expect(took).toBeLessThanOrEqual(2_010);

  // D58: past the route's `revalidate`, the regeneration fails and the page is served stale.
  const wait = ROUTE_REVALIDATE_MS + 1_000 - (Date.now() - stoppedAt);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const late = await request.get(`${MARKET}/products/${o2}`);
    expect(late.status()).toBe(200);
    expect(await late.text()).toContain(`<title>${title}</title>`);
  }
});

test("a form still sends with Medusa down: its rate limit lets it through, with one log line", async ({
  page,
}) => {
  const log = process.env["E2E_STOREFRONT_LOG"];
  const lines = () =>
    log !== undefined && existsSync(log)
      ? readFileSync(log, "utf8")
          .split("\n")
          .filter((line) => line.includes("rate-limit: Medusa did not answer"))
      : [];
  const before = lines().length;
  for (const n of [1, 2]) {
    await page.goto(`${MARKET}/${formSlug}`);
    const form = page.locator("[data-slot=form-block]");
    const email = `outage-${n}-${stamp}@example.com`;
    await form.locator("input[name=name]").fill("Ann Example");
    await form.locator("input[name=email]").fill(email);
    await form.locator("select[name=topic]").selectOption("returns");
    await form.locator("textarea[name=message]").fill(`A question from ${email}.`);
    await form.locator("input[name=consent]").check();
    await form.locator("button[type=submit]").click();
    await expect(form.locator("[data-slot=form-block-status]")).toContainText(
      "Thank you for writing.",
    );
  }
  const { docs } = await api<{ docs: { submissionData: { value: string }[] }[] }>(
    token,
    "GET",
    `/api/form-submissions?where[form][equals]=${contact}&sort=-createdAt&limit=20&depth=0`,
  );
  expect(
    docs.filter((doc) => doc.submissionData.some((row) => row.value.includes(stamp))),
  ).toHaveLength(2);
  // Two sendings in a minute, one line (the log is throttled), when CI names the log.
  if (log !== undefined) expect(lines().length - before).toBe(1);
});

test("a page past its own expire answers with Medusa down: a 5xx or its last good page (ADR 0004's expiry check)", async ({
  request,
}) => {
  test.skip(
    SHELL_EXPIRE === "",
    "the expiry check waits out the pages' expire (an hour): a build and server with E2E_SHELL_EXPIRE_SECONDS run it",
  );
  expect(stoppedAt, "the outage test stopped Medusa").toBeGreaterThan(0);
  // Its last render was before the stop; 20 s past `expire` on top, for a render that ended late.
  const wait = stoppedAt + PAGE_EXPIRE_MS + 20_000 - Date.now();
  // Two requests of up to `EXPIRY_ANSWER_MS` each, and the sleep's overshoot.
  test.setTimeout(Math.max(wait, 0) + 2 * EXPIRY_ANSWER_MS + 30_000);
  console.log(`expiry check: ${EXPIRY_PATH} left alone for ${Math.round(wait / 1000)} s more`);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  const started = Date.now();
  const first = await request
    .get(EXPIRY_PATH, { timeout: EXPIRY_ANSWER_MS })
    .catch(() => undefined);
  const took = Date.now() - started;
  console.log(
    `expiry check: ${EXPIRY_PATH} ${first === undefined ? "gave no answer" : `answered ${first.status()}`} in ${took} ms`,
  );
  expect(first, `an answer within ${EXPIRY_ANSWER_MS / 1000} s`).toBeDefined();
  // The last good page, or a 5xx (ADR 0004), never a 200 error page.
  const lastGoodOr5xx = async (response: APIResponse | undefined) => {
    const status = response?.status() ?? 0;
    if (status === 200) expect(await response?.text()).toContain(`<title>${expiryTitle}</title>`);
    else expect(status).toBeGreaterThanOrEqual(500);
    return status;
  };
  const firstStatus = await lastGoodOr5xx(first);
  // The next visitor too: with Next 16.4.6's hang, a request after the first joined its render.
  const second = await request
    .get(EXPIRY_PATH, { timeout: EXPIRY_ANSWER_MS })
    .catch(() => undefined);
  console.log(
    `expiry check: then ${second === undefined ? "no answer" : `${second.status()}`} (the first was ${firstStatus})`,
  );
  expect(second, `a second answer within ${EXPIRY_ANSWER_MS / 1000} s`).toBeDefined();
  if (firstStatus >= 500) {
    // The failed render kept the page's last good entry (Next's response cache retains it), so
    // the next visitor gets that page, not another 5xx: "500 once, then the last good page".
    expect(second?.status()).toBe(200);
    expect(await second?.text()).toContain(`<title>${expiryTitle}</title>`);
  } else await lastGoodOr5xx(second);
});
