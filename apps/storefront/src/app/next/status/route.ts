import { connection } from "next/server";
import { checkRouteLimit } from "../../../lib/security/route-limit";
import { statusResponse } from "../../../lib/status/status";

// D58: is the shop's data reachable? Under `/next`, which the proxy's matcher skips.
export async function GET(request: Request): Promise<Response> {
  // Without this Next prerenders the handler at build and the answer would never change.
  await connection();
  const limited = checkRouteLimit("status", request);
  if (limited !== null) return limited;
  return statusResponse();
}
