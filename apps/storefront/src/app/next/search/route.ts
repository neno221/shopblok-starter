import { searchResponse } from "../../../lib/listing/handlers";
import { checkRouteLimit } from "../../../lib/security/route-limit";

// D63, D66 (T50): the search overlay's results for a query (`search-overlay-island.tsx`).
export async function GET(request: Request) {
  const limited = checkRouteLimit("search", request);
  if (limited !== null) return limited;
  return searchResponse(request);
}
