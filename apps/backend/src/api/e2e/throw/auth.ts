import { createHash, timingSafeEqual } from "node:crypto";
import type { MedusaRequest } from "@medusajs/framework/http";
import { deployEnv } from "../../../config/deploy-env";
import type { Env } from "../../../config/modules";

export const E2E_ROUTES_SECRET_HEADER = "x-e2e-routes-secret";
const E2E_MARKER_RE = /^[A-Za-z0-9._-]{1,64}$/;

export function sanitizeE2eMarker(raw: unknown): string {
  return typeof raw === "string" && E2E_MARKER_RE.test(raw) ? raw : "none";
}

function readHeader(headers: MedusaRequest["headers"], name: string): string {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() !== target) continue;
    if (Array.isArray(value)) return (value[0] ?? "").trim();
    return typeof value === "string" ? value.trim() : "";
  }
  return "";
}

function e2eRoutesAllowed(env: Env): boolean {
  if (env.E2E_TEST_ROUTES !== "true") return false;
  const vercelEnv = (env.VERCEL_ENV ?? "").trim();
  const named = (env.DEPLOY_ENV ?? "").trim();
  try {
    if (deployEnv(env) === "production") return false;
  } catch {
    return false;
  }
  if (vercelEnv === "production") return false;
  if (vercelEnv !== "" && vercelEnv !== "development" && vercelEnv !== "preview") {
    return false;
  }
  if (named !== "" && named !== "staging") {
    return vercelEnv === "preview" && named === "production";
  }
  return true;
}

export function isBackendE2eAuthorized(
  headers: MedusaRequest["headers"],
  env: Env = process.env,
): boolean {
  if (!e2eRoutesAllowed(env)) return false;
  const vercelEnv = (env.VERCEL_ENV ?? "").trim();
  const named = (env.DEPLOY_ENV ?? "").trim();
  const expected = (env.E2E_ROUTES_SECRET ?? "").trim();
  const enforceSecret = vercelEnv !== "" || named !== "" || expected !== "";
  if (!enforceSecret) return true;
  if (expected === "") return false;
  const provided = readHeader(headers, E2E_ROUTES_SECRET_HEADER);
  if (provided === "") return false;
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}
