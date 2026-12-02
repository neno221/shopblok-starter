import { readFileSync } from "node:fs";
import { expect, test } from "./support/csp";
import { OUTAGE_SUBJECTS } from "./support/catalog";

// T49, O5: run after `ci.yml` has started Medusa again through `start-medusa`, against the same
// `next start` (no restart): the page that could not be made during the outage is made now, and
// the status route is green again. When the outage spec ran ADR 0004's expiry check, its page
// answers again too: on Next 16.4.6 it stayed without an answer until a restart (ADR 0004, "The
// expiry hang").

test("the shop recovers once Medusa is back (O5)", async ({ request }) => {
  const { o3, market, expiry } = JSON.parse(readFileSync(OUTAGE_SUBJECTS, "utf8")) as {
    o3: string;
    market: string;
    expiry?: { path: string; title: string };
  };
  await expect
    .poll(async () => (await request.get("/next/status")).status(), {
      timeout: 30_000,
    })
    .toBe(200);
  expect((await request.get(`${market}/products/${o3}`)).status()).toBe(200);
  if (process.env["E2E_SHELL_EXPIRE_SECONDS"]?.trim() && expiry !== undefined) {
    const page = await request.get(expiry.path, { timeout: 30_000 });
    expect(page.status()).toBe(200);
    expect(await page.text()).toContain(`<title>${expiry.title}</title>`);
  }
});
