import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { isBackendE2eAuthorized, sanitizeE2eMarker } from "./auth";

// Test-only (404 unless E2E_TEST_ROUTES=true and authorized, M6 T96 / M9 T130):
// `GET /e2e/throw?marker=…` throws, so that the storefront's `e2e/integrations/sentry.spec.ts`
// sees a Medusa 500 reach Sentry once, through the error handler, scrubbed.
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!isBackendE2eAuthorized(req.headers)) {
    res.status(404).json({ message: "Not Found" });
    return;
  }
  const marker = sanitizeE2eMarker(req.query.marker);
  // A plain Error on purpose: Medusa answers it with a 500, which is what the spec needs.
  // eslint-disable-next-line @medusajs/use-medusa-error-not-generic-error
  throw new Error(`e2e: Medusa's test error ${marker}`);
}
