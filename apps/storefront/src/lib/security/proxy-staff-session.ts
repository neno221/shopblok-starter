import { protectionBypassHeaders, proxyEnv as processEnv } from "../proxy-env";
import { appRouteUrl } from "../markets/proxy-market-map";
import { marketLoadTimeoutMs } from "../markets/source";
import { PAYLOAD_TOKEN_COOKIE } from "./payload-token";

/** Where the proxy verifies active Payload staff sessions: `app/next/ds-session/route.ts`. */
export const DS_SESSION_ROUTE = "/next/ds-session";

const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

type Env = {
  NODE_ENV?: string;
  NEXT_PUBLIC_BASE_URL?: string;
  VERCEL_ENV?: string;
  VERCEL_URL?: string;
  VERCEL_AUTOMATION_BYPASS_SECRET?: string;
};

type VerifyOptions = {
  env?: Env;
  fetcher?: typeof fetch;
};

/**
 * M9 T140 (SEC-22): verifies with `/next/ds-session` (`payload.auth({ headers })`) that a staff
 * `payload-token` JWT still corresponds to an active, non-revoked staff session in Payload's
 * database. Never caches and always fails closed (`false`) on non-200, redirect, timeout, or error,
 * so signed-out, demoted, or deleted staff lose `/design-system` access immediately.
 */
export async function verifyActiveStaffSession(
  token: string | undefined,
  options: VerifyOptions = {},
): Promise<boolean> {
  if (!token || !JWT_SHAPE.test(token)) return false;
  const env: Env = options.env ?? processEnv;
  const fetcher = options.fetcher ?? fetch;
  try {
    const url = appRouteUrl(DS_SESSION_ROUTE, env);
    const response = await fetcher(url, {
      cache: "no-store",
      redirect: "manual",
      headers: {
        ...protectionBypassHeaders(env),
        cookie: `${PAYLOAD_TOKEN_COOKIE}=${token}`,
      },
      signal: AbortSignal.timeout(marketLoadTimeoutMs(env)),
    });
    if (response.status !== 200) return false;
    const body = (await response.json().catch(() => null)) as { ok?: unknown } | null;
    return body?.ok === true;
  } catch {
    return false;
  }
}
