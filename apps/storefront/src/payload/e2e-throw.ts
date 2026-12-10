import type { Endpoint } from "payload";
import { isE2eRequestAuthorized, sanitizeE2eMarker } from "../lib/e2e/auth";

/**
 * Test-only (404 unless E2E_TEST_ROUTES=true, and secret-protected when VERCEL_ENV/DEPLOY_ENV is
 * set, T96/T130): `GET /api/e2e/throw?marker=…` throws, so that `e2e/integrations/sentry.spec.ts`
 * sees a Payload 500 go through `afterError` to Sentry once, scrubbed. Read per request, as the
 * `/next/e2e` routes' gate does: a deployment is a production build too.
 */
export const e2eThrowEndpoint: Endpoint = {
  path: "/e2e/throw",
  method: "get",
  handler: (req) => {
    if (!isE2eRequestAuthorized(req.headers ?? {})) {
      return Response.json({ message: "Not Found" }, { status: 404 });
    }
    const marker = sanitizeE2eMarker(
      new URL(req.url ?? "/", "http://x/").searchParams.get("marker"),
    );
    throw new Error(`e2e: Payload's test error ${marker}`);
  },
};
