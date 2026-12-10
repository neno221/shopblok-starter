import { POSTHOG_EU } from "../site";

/** Maximum POST body size forwarded to PostHog (512 KiB). */
export const MAX_INGEST_BODY_BYTES = 512 * 1024;

/** Maximum time spent reading an incoming POST body or waiting on PostHog upstream. */
export const UPSTREAM_TIMEOUT_MS = 5_000;

/** Per-IP request cap per minute for `/ingest/*`. */
export const INGEST_LIMIT_PER_MINUTE = 120;

const INGEST_POST_PATHS = new Set([
  "/e",
  "/e/",
  "/batch",
  "/batch/",
  "/decide",
  "/decide/",
  "/flags",
  "/flags/",
  "/s",
  "/s/",
]);

const STATIC_ASSET_PATH = /^\/static\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+$/;

export type IngestPathKind = "post" | "static";

/**
 * Classifies a `/ingest/...` pathname against PostHog's strict path allowlist.
 * Rejects traversal segments, encoded slashes, and unlisted endpoints.
 */
export function classifyIngestPath(pathname: string): IngestPathKind | undefined {
  if (!pathname.startsWith("/ingest/")) return undefined;
  const subpath = pathname.slice("/ingest".length);
  if (INGEST_POST_PATHS.has(subpath)) return "post";
  if (STATIC_ASSET_PATH.test(subpath)) {
    const segments = subpath.slice("/static/".length).split("/");
    if (segments.some((segment) => segment === "." || segment === "..")) return undefined;
    return "static";
  }
  return undefined;
}

/**
 * Loopback PostHog hosts (the E2E sink) are permitted only in local development, unit tests, or
 * non-deployed CI E2E runs, never on any Vercel or named deployment (`VERCEL_ENV` / `DEPLOY_ENV`).
 */
export function isLoopbackAllowed(source: Readonly<Record<string, string | undefined>>): boolean {
  const deployed =
    (source.DEPLOY_ENV ?? "").trim() !== "" || (source.VERCEL_ENV ?? "").trim() !== "";
  if (deployed) return false;
  const nodeEnv = (source.NODE_ENV ?? "").trim();
  return nodeEnv === "development" || nodeEnv === "test" || source.E2E_TEST_ROUTES === "true";
}

export type PosthogOrigins = {
  readonly ingest: string;
  readonly assets: string;
};

/**
 * Validates `NEXT_PUBLIC_POSTHOG_HOST`, defaulting blank to EU (`https://eu.i.posthog.com`).
 * Allows only `https://(eu|us).i.posthog.com` in deployments, or loopback in dev/E2E.
 */
export function resolvePosthogOrigins(
  source: Readonly<Record<string, string | undefined>>,
): PosthogOrigins | undefined {
  const raw = (source.NEXT_PUBLIC_POSTHOG_HOST ?? "").trim() || POSTHOG_EU;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return undefined;
  }
  if (
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.search !== "" ||
    parsed.hash !== "" ||
    (parsed.pathname !== "" && parsed.pathname !== "/")
  ) {
    return undefined;
  }
  if (parsed.protocol === "https:" && parsed.port === "") {
    if (parsed.hostname === "eu.i.posthog.com") {
      return {
        ingest: "https://eu.i.posthog.com",
        assets: "https://eu-assets.i.posthog.com",
      };
    }
    if (parsed.hostname === "us.i.posthog.com") {
      return {
        ingest: "https://us.i.posthog.com",
        assets: "https://us-assets.i.posthog.com",
      };
    }
  }
  if (
    isLoopbackAllowed(source) &&
    (parsed.protocol === "http:" || parsed.protocol === "https:") &&
    (parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "[::1]")
  ) {
    return { ingest: parsed.origin, assets: parsed.origin };
  }
  return undefined;
}

const POST_FORWARD_HEADERS = ["content-type", "content-encoding", "accept", "user-agent"] as const;
const STATIC_FORWARD_HEADERS = [
  "accept",
  "user-agent",
  "if-none-match",
  "if-modified-since",
] as const;

/**
 * Builds outbound request headers from a strict allowlist so browser `Cookie`, `Authorization`,
 * `x-forwarded-*`, `x-vercel-*`, and internal headers are never sent upstream.
 */
export function upstreamRequestHeaders(incoming: Headers, kind: IngestPathKind): Headers {
  const allowed = kind === "post" ? POST_FORWARD_HEADERS : STATIC_FORWARD_HEADERS;
  const headers = new Headers();
  for (const name of allowed) {
    const value = incoming.get(name);
    if (value !== null && value !== "") headers.set(name, value);
  }
  return headers;
}

const SAFE_RESPONSE_HEADERS = ["content-type", "cache-control", "etag", "last-modified"] as const;

/**
 * Copies only safe response headers from upstream PostHog, stripping `Set-Cookie`, `Location`,
 * hop-by-hop headers, and encoding headers already decoded by `fetch()`.
 */
export function clientResponseHeaders(upstream: Headers, kind: IngestPathKind): Headers {
  const headers = new Headers();
  for (const name of SAFE_RESPONSE_HEADERS) {
    const value = upstream.get(name);
    if (value !== null && value !== "") headers.set(name, value);
  }
  if (kind === "post" && !headers.has("cache-control")) {
    headers.set("cache-control", "private, no-store");
  }
  return headers;
}
