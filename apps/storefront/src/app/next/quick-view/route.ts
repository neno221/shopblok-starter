import { quickViewResponse } from "../../../lib/listing/quick-view";
import { checkRouteLimit } from "../../../lib/security/route-limit";

// D101, D102 (T83): the quick view's product for the listing's dialog, loaded on the first press.
// Under `/next`, which the proxy's matcher skips; the catalog's, so a shared cache may keep it a
// minute (`lib/listing/quick-view.ts`).
export async function GET(request: Request) {
  const limited = checkRouteLimit("quick-view", request);
  if (limited !== null) return limited;
  return quickViewResponse(request);
}
