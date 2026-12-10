import "server-only";
import { headers } from "next/headers";
import { connection } from "next/server";
import { isE2eRequestAuthorized } from "./auth";

/**
 * The gate of every route under `/next/e2e` (plan T17 step 4). The routes exist to run ADR 0001's
 * checks (cache hits, tag revalidation, draft isolation) against a production build, and a
 * deployment is a production build too, so the build cannot decide: the answer is read per
 * request, after `connection()` has made the handler dynamic (without it Next would prerender the
 * handler and freeze the build's environment into it). Without `E2E_TEST_ROUTES=true`, or without
 * a valid `x-e2e-routes-secret` header whenever `VERCEL_ENV` or `DEPLOY_ENV` is set, the answer
 * is the same 404 as for a path that does not exist, and nothing is read or revalidated.
 *
 * Returns the response to send, or `null` when the route may run.
 */
export async function e2eGate(request?: Request): Promise<Response | null> {
  await connection();
  const requestHeaders = request?.headers ?? (await headers());
  return isE2eRequestAuthorized(requestHeaders) ? null : new Response("Not Found", { status: 404 });
}
