import { blockTabResponse } from "../../../lib/cms/block-tab";
import { checkRouteLimit } from "../../../lib/security/route-limit";

// T81: a `tabs` product collection's tab, for its island: the published page's block, the tab's
// stored source in the market's region (`lib/cms/block-tab.ts`). Under `/next`, which the proxy's
// matcher skips; the catalog's, so a shared cache may keep it a minute.
export async function GET(request: Request) {
  const limited = checkRouteLimit("block-tab", request);
  if (limited !== null) return limited;
  return blockTabResponse(request);
}
