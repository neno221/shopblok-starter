import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { request } from "@playwright/test";
import { BYPASS_STATE, bypassWanted, cookieMatches, isRemote, remoteOrigin } from "./remote";

// M7 D136 (3), T118: Playwright's global setup for the remote mode (`remote.ts`). For a protected
// target (VERCEL_AUTOMATION_BYPASS_SECRET set) it makes ONE request, to the target's own origin,
// with `x-vercel-protection-bypass` and `x-vercel-set-bypass-cookie: true`, as Vercel's docs for
// automation say, and keeps the cookie the target sets in `BYPASS_STATE`, which the config gives
// every context. Redirects are not followed: a 3xx to another origin would carry the secret there.
// Without the remote mode or the secret it only removes a state left by an earlier run.

export default async function remoteSetup(): Promise<void> {
  rmSync(BYPASS_STATE, { force: true });
  if (!isRemote()) return;
  const origin = remoteOrigin();
  console.log(`remote mode: the suites run against ${origin}; nothing is started.`);
  if (!bypassWanted()) return;
  const secret = (process.env["VERCEL_AUTOMATION_BYPASS_SECRET"] ?? "").trim();
  const context = await request.newContext();
  try {
    const response = await context.get(`${origin}/robots.txt`, {
      headers: { "x-vercel-protection-bypass": secret, "x-vercel-set-bypass-cookie": "true" },
      maxRedirects: 0,
    });
    const { hostname } = new URL(origin);
    const state = await context.storageState();
    const cookies = state.cookies.filter((cookie) => cookieMatches(cookie.domain, hostname));
    if (response.status() >= 400 || cookies.length === 0) {
      throw new Error(
        `remote mode: ${origin} answered ${response.status()} to the bypass and set no cookie; is VERCEL_AUTOMATION_BYPASS_SECRET this project's?`,
      );
    }
    mkdirSync(path.dirname(BYPASS_STATE), { recursive: true });
    // The context asked the target only, so the state holds the target's cookies and nothing else.
    await context.storageState({ path: BYPASS_STATE });
    console.log(
      `remote mode: ${origin} set its bypass cookie (${cookies.map((c) => c.name).join(", ")}).`,
    );
  } finally {
    await context.dispose();
  }
}
