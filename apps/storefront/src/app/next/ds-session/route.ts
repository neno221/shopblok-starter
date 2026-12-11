import { connection } from "next/server";
import { getPayloadClient } from "../../../lib/cms/payload";
import { cmsUnavailable } from "../../../lib/cms/read";
import { env } from "../../../lib/server-env";
import {
  PAYLOAD_TOKEN_COOKIE,
  STAFF_COLLECTION,
  STAFF_ROLES,
  verifyStaffToken,
} from "../../../lib/security/payload-token";
import { checkRouteLimit } from "../../../lib/security/route-limit";

// M9 T140 (SEC-22): active staff session check for `proxy.ts`'s design-system gate.
// `proxy.ts` cannot import Payload (`proxy-imports.test.ts`, D10), and DS pages stay prerendered
// (`ensureStatic = "navigation"`), so the proxy calls this route over HTTP (under `/next`, which
// the proxy's matcher skips) after `verifyStaffToken` passes. We re-verify the HMAC signature first
// so unauthenticated callers never touch Payload's database, then call `payload.auth({ headers })`
// with only the `payload-token` cookie to verify that the session (`sid`) is still active and the
// user still exists with a staff role.

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
};

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const equals = part.indexOf("=");
    if (equals <= 0) continue;
    if (part.slice(0, equals).trim() === name) {
      const value = part.slice(equals + 1).trim();
      return value || undefined;
    }
  }
  return undefined;
}

function denied(): Response {
  return Response.json({ ok: false }, { status: 401, headers: NO_STORE_HEADERS });
}

export async function GET(request: Request): Promise<Response> {
  await connection();
  const limited = checkRouteLimit("ds-session", request);
  if (limited !== null) return limited;

  const token = readCookie(request.headers.get("cookie"), PAYLOAD_TOKEN_COOKIE);
  if (verifyStaffToken(token, env.PAYLOAD_SECRET) === undefined || cmsUnavailable()) {
    return denied();
  }

  try {
    const payload = await getPayloadClient();
    const { user } = await payload.auth({
      headers: new Headers({ cookie: `${PAYLOAD_TOKEN_COOKIE}=${token}` }),
    });
    const role = user && "role" in user ? (user as { role?: unknown }).role : undefined;
    if (
      user?.collection !== STAFF_COLLECTION ||
      typeof role !== "string" ||
      !STAFF_ROLES.includes(role)
    ) {
      return denied();
    }
    return Response.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch {
    return denied();
  }
}
