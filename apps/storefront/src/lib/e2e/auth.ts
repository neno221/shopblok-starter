import { createHash, timingSafeEqual } from "node:crypto";
import { e2eRoutesEnabled, rawEnv as env, type RawEnv } from "../env-shared";

export const E2E_ROUTES_SECRET_HEADER = "x-e2e-routes-secret";

const E2E_MARKER_RE = /^[A-Za-z0-9._-]{1,64}$/;

export type HeaderSource =
  Headers | Record<string, string | string[] | undefined> | { get(name: string): string | null };

function readHeader(source: HeaderSource, name: string): string {
  if (typeof (source as { get?: unknown }).get === "function") {
    return ((source as { get(key: string): string | null }).get(name) ?? "").trim();
  }
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(
    source as Record<string, string | string[] | undefined>,
  )) {
    if (key.toLowerCase() !== target) continue;
    if (Array.isArray(value)) return (value[0] ?? "").trim();
    return typeof value === "string" ? value.trim() : "";
  }
  return "";
}

/**
 * Deployed environments (`VERCEL_ENV` or `DEPLOY_ENV` set, e.g. Vercel preview or staging) MUST
 * configure `E2E_ROUTES_SECRET` and send it on every E2E route request; if unset, routes fail
 * closed (`404`). Local `next start` / CI `e2e-smoke` runs with neither var set.
 */
export function e2eSecretRequired(source: RawEnv = env): boolean {
  const vercelEnv = (source.VERCEL_ENV ?? "").trim();
  const named = (source.DEPLOY_ENV ?? "").trim();
  return vercelEnv !== "" || named !== "";
}

export function isE2eRequestAuthorized(headers: HeaderSource, source: RawEnv = env): boolean {
  if (!e2eRoutesEnabled(source)) return false;
  const expected = (source.E2E_ROUTES_SECRET ?? "").trim();
  const enforceSecret = e2eSecretRequired(source) || expected !== "";
  if (!enforceSecret) return true;
  if (expected === "") return false;
  const provided = readHeader(headers, E2E_ROUTES_SECRET_HEADER);
  if (provided === "") return false;
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export function sanitizeE2eMarker(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "none";
  return E2E_MARKER_RE.test(raw) ? raw : "none";
}
