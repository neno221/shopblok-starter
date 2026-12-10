import { readFileSync } from "node:fs";
import path from "node:path";

// M7 D154, T118: the suites' **remote mode**. With `E2E_BASE_URL` set, the suites start nothing
// and run against that origin only, as they would against a deployment (T116: a Vercel preview,
// staging): its own `next start` in T118's proof, on an origin other than the usual
// http://localhost:8000, which is left off. What a deployment does not offer the suites stays
// behind: the apps' `.env` files, Mailpit, Redis, Medusa's Admin API and its log, the servers' PID
// files. The helpers that reach those refuse in the remote mode (`refuseInRemoteMode`), so a suite
// that needs them and forgot its skip fails instead of passing against the wrong stack, and each
// such suite skips itself with a notice (`localStackOnly`), which `remote-skips-reporter.ts` lists
// at the end of the run.
//
// What a remote run may be given, each in the environment (never from a file): E2E_ADMIN_EMAIL and
// E2E_ADMIN_PASSWORD (a Payload admin of the target), MEDUSA_BACKEND_URL and
// NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY (the target's public Medusa and its publishable key, which the
// catalog helpers read), STOREFRONT_PRERENDER_PRODUCTS and STOREFRONT_LISTING_PAGE_SIZE (what the
// target was built with), and, for a protected Vercel deployment, VERCEL_AUTOMATION_BYPASS_SECRET.
//
// **A protected deployment** (D136 (3)): `remote-setup.ts`, Playwright's global setup, sends the
// secret ONCE, to the target's own origin, with `x-vercel-set-bypass-cookie: true`, and keeps the
// cookie the target answers with in a storage state (`BYPASS_STATE`). The config hands that state
// to every browser context and request context (Playwright applies `use.storageState` to the
// contexts a test opens itself too); Node's own `fetch` gets the cookie through
// `installTargetCookies()`, for the target's origin only. The secret itself is never in
// `extraHTTPHeaders`, which would send it to every origin a page or a test talks to.

/** The remote mode's target, as given (`E2E_BASE_URL`), or undefined in the usual local run. */
export function remoteBase(): string | undefined {
  const value = process.env["E2E_BASE_URL"]?.trim();
  return value === undefined || value === "" ? undefined : value;
}

/** Whether the suites run in the remote mode (`E2E_BASE_URL` set). */
export const isRemote = (): boolean => remoteBase() !== undefined;

/**
 * The target's origin in the remote mode; throws when `E2E_BASE_URL` is not exactly an origin. A
 * trailing slash or a space is refused too: the suites and the config join paths to the raw value
 * (`base()`, `use.baseURL`), so `…app/` would ask for `…app//api/…`. The global setup calls this
 * first, so a run with such a value stops before any test.
 */
export function remoteOrigin(): string {
  const value = process.env["E2E_BASE_URL"];
  if (remoteBase() === undefined || value === undefined)
    throw new Error("remoteOrigin(): E2E_BASE_URL is not set");
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (url?.origin !== value) {
    throw new Error(
      `E2E_BASE_URL must be an origin (scheme, host and port, no path and no trailing slash), such as https://shopblok-abc.vercel.app, not "${value}"`,
    );
  }
  return url.origin;
}

/** The prefix of every skip reason this mode gives, which the reporter collects. */
export const REMOTE_SKIP_PREFIX = "remote mode: needs";

/**
 * The file's tests are skipped in the remote mode, with `needs` as the notice: what of the local
 * stack they read (Mailpit, Redis, Medusa's Admin API, the servers' logs, the apps' `.env`). Call
 * it at the top of the file, after the imports, or as a test's first line for that test alone.
 */
export function localStackOnly(
  test: { skip: (condition: boolean, description: string) => void },
  needs: string,
): void {
  test.skip(isRemote(), `${REMOTE_SKIP_PREFIX} ${needs}`);
}

/** The annotation a test gets for a part it left out in the remote mode (`localPart`). */
export const REMOTE_PART_ANNOTATION = "remote mode: left out";

/**
 * For one part of a test that needs the local stack, where the rest of the test runs remotely (a
 * purchase whose e-mail is read from Medusa's log): true in the usual local run; in the remote
 * mode false, with an annotation that names `needs`, which the reporter lists.
 */
export function localPart(
  testInfo: { annotations: { type: string; description?: string }[] },
  needs: string,
): boolean {
  if (!isRemote()) return true;
  testInfo.annotations.push({ type: REMOTE_PART_ANNOTATION, description: needs });
  return false;
}

/** Thrown by a helper that reaches into the local stack while the suites run remotely. */
export class RemoteModeError extends Error {
  constructor(what: string) {
    super(
      `remote mode (E2E_BASE_URL=${remoteBase() ?? ""}): ${what} is the local stack's, which a deployment does not offer. A suite that needs it skips itself in the remote mode: localStackOnly(test, "…") from e2e/support/remote.ts.`,
    );
    this.name = "RemoteModeError";
  }
}

/** Throws `RemoteModeError` for `what` in the remote mode; does nothing otherwise. */
export function refuseInRemoteMode(what: string): void {
  if (isRemote()) throw new RemoteModeError(what);
}

/** The storage state the global setup writes for a protected target: the bypass cookie only. */
export const BYPASS_STATE = path.resolve(
  import.meta.dirname,
  "../../.e2e-remote/bypass-state.json",
);

/** Whether this run goes through a protected target's bypass (the secret is set). */
export const bypassWanted = (): boolean =>
  isRemote() && (process.env["VERCEL_AUTOMATION_BYPASS_SECRET"] ?? "").trim() !== "";

type StoredCookie = { name: string; value: string; domain: string; path: string };

/** Whether a cookie stored for `domain` belongs to `hostname` (RFC 6265's domain match). */
export function cookieMatches(domain: string, hostname: string): boolean {
  const bare = domain.replace(/^\./, "").toLowerCase();
  const host = hostname.toLowerCase();
  return host === bare || host.endsWith(`.${bare}`);
}

/** The `Cookie` header's value for the target, from the storage state; blank without one. */
export function targetCookieHeader(stateFile = BYPASS_STATE, origin = remoteOrigin()): string {
  let cookies: StoredCookie[];
  try {
    cookies = (JSON.parse(readFileSync(stateFile, "utf8")) as { cookies: StoredCookie[] }).cookies;
  } catch {
    return "";
  }
  const { hostname, pathname } = new URL(origin);
  return cookies
    .filter((cookie) => cookieMatches(cookie.domain, hostname) && pathname.startsWith(cookie.path))
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

let installed = false;

/** Header carrying `E2E_ROUTES_SECRET` to deployed E2E routes (M9 T130, SEC-07). */
export const E2E_ROUTES_SECRET_HEADER = "x-e2e-routes-secret";

const E2E_ROUTE_PATH_RE =
  /^(?:\/next\/e2e(?:\/|$)|\/api\/e2e(?:\/|$)|\/e2e(?:\/|$)|\/(?:[a-z]{2,3}(?:-[a-z]{2}|\/[a-z]{2,3})?\/)?(?:e2e-taint|e2e-cms)(?:\.rsc|\/|$))/;

export function e2eRoutesSecret(): string | undefined {
  const value = process.env["E2E_ROUTES_SECRET"]?.trim();
  return value === undefined || value === "" ? undefined : value;
}

export function e2eRoutesHeaders(): Record<string, string> {
  const secret = e2eRoutesSecret();
  return secret === undefined ? {} : { [E2E_ROUTES_SECRET_HEADER]: secret };
}

export function isE2eRoutePath(pathname: string): boolean {
  return E2E_ROUTE_PATH_RE.test(pathname);
}

/**
 * Node's `fetch` in the suites' workers sends the bypass cookie to the target's origin (and only
 * there) when `VERCEL_AUTOMATION_BYPASS_SECRET` is set, and attaches `x-e2e-routes-secret` ONLY
 * to the target/Medusa origins on E2E route paths when `E2E_ROUTES_SECRET` is set. Idempotent.
 */
export function installTargetCookies(): void {
  const bypass = bypassWanted();
  const routesSecret = e2eRoutesSecret();
  if (installed || (!bypass && routesSecret === undefined)) return;
  installed = true;
  const bypassOrigin = bypass ? remoteOrigin() : undefined;
  const routeOrigins = new Set<string>();
  if (routesSecret !== undefined) {
    routeOrigins.add(isRemote() ? remoteOrigin() : "http://localhost:8000");
    const medusaEnv = process.env["MEDUSA_BACKEND_URL"]?.trim();
    if (medusaEnv && URL.canParse(medusaEnv)) {
      routeOrigins.add(new URL(medusaEnv).origin);
    } else if (!isRemote()) {
      routeOrigins.add("http://localhost:9000");
    }
  }
  const original = globalThis.fetch;
  let header: string | undefined;
  globalThis.fetch = (input: string | URL | Request, init?: RequestInit) => {
    const address = input instanceof Request ? input.url : String(input);
    // An address `fetch` cannot read is its own to refuse (a rejected promise, never a throw).
    if (!URL.canParse(address)) return original(input, init);
    const parsed = new URL(address);
    const addBypass = bypassOrigin !== undefined && parsed.origin === bypassOrigin;
    const addSecret =
      routesSecret !== undefined &&
      routeOrigins.has(parsed.origin) &&
      isE2eRoutePath(parsed.pathname);
    let cookieValue = "";
    if (addBypass) {
      header ??= targetCookieHeader(BYPASS_STATE, bypassOrigin);
      cookieValue = header;
    }
    if (cookieValue === "" && !addSecret) return original(input, init);
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
    if (cookieValue !== "") {
      const own = headers.get("cookie");
      headers.set("cookie", own ? `${own}; ${cookieValue}` : cookieValue);
    }
    if (addSecret && !headers.has(E2E_ROUTES_SECRET_HEADER)) {
      headers.set(E2E_ROUTES_SECRET_HEADER, routesSecret);
    }
    return original(input, { ...init, headers });
  };
}
