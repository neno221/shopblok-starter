import "server-only";
import { createHash } from "node:crypto";
import { env, medusaEnv } from "../env";
import { addressKey } from "./address-key";
import {
  CLIENT_HEADER,
  signedClientHeader,
  visitorAddress,
  visitorHeaders,
} from "./client-signature";

// M7 D142 (T108) + M9 T133 (SEC-06): the storefront's own rate limits. Their primary counters are
// Medusa's, in its private Redis (no data store is reachable from the internet): the storefront's
// server asks `POST /shopblok/rate-limit` with a rule's name and its key, signed for the visitor
// (`client-signature.ts`), and Medusa answers `{ allowed, retryAfter }`. When Medusa does not
// answer within 2 s, answers an error, or `STOREFRONT_SIGNING_SECRET` is unset, `consumeLimit`
// logs at most once a minute and falls back to a bounded per-instance in-memory counter matching
// Medusa's rule thresholds (so forms stay usable during a Medusa outage while floods are still
// bounded on this instance).
//
// `/next/csp-report` and `/next/*` route handlers keep their own limits in memory, per instance
// (`memoryLimit` / `route-limit.ts`), so bursts never call Medusa.

/** The storefront's rules in Medusa's table (`apps/backend/src/lib/rate-limit/rules.ts`). */
export type StorefrontRule =
  | "form"
  | "newsletter"
  | "consent"
  | "payload-login"
  | "payload-reset"
  | "form-no-script"
  | "express-cart";

export type LimitAnswer = { allowed: true } | { allowed: false; retryAfter: number };

/** How long the storefront waits for Medusa's answer before falling back to local memory. */
export const RATE_LIMIT_TIMEOUT_MS = 2_000;
export const RATE_LIMIT_PATH = "/shopblok/rate-limit";

/** An e-mail as a rule's key: trimmed, lower case, its SHA-256. Medusa never sees the address. */
export const emailKey = (email: string): string =>
  createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type FallbackScope = "address" | "address-key" | "key";
type FallbackCounter = { id: string; limit: number; windowMs: number; scope: FallbackScope };

/** Mirrors Medusa's storefront rules (`apps/backend/src/lib/rate-limit/rules.ts`) for local fallback. */
const FALLBACK_RULES: Record<StorefrontRule, readonly FallbackCounter[]> = {
  form: [
    { id: "form:address-form", limit: 10, windowMs: HOUR, scope: "address-key" },
    { id: "form:address", limit: 30, windowMs: HOUR, scope: "address" },
  ],
  newsletter: [
    { id: "newsletter:address", limit: 5, windowMs: HOUR, scope: "address" },
    { id: "newsletter:email", limit: 2, windowMs: DAY, scope: "key" },
  ],
  consent: [{ id: "consent:address", limit: 30, windowMs: HOUR, scope: "address" }],
  "payload-login": [
    { id: "payload-login:address-email", limit: 10, windowMs: 15 * MINUTE, scope: "address-key" },
    { id: "payload-login:address", limit: 30, windowMs: 15 * MINUTE, scope: "address" },
  ],
  "payload-reset": [
    { id: "payload-reset:address", limit: 5, windowMs: HOUR, scope: "address" },
    { id: "payload-reset:email", limit: 3, windowMs: HOUR, scope: "key" },
  ],
  "form-no-script": [{ id: "form-no-script:address", limit: 1, windowMs: HOUR, scope: "address" }],
  "express-cart": [{ id: "express-cart:address", limit: 10, windowMs: HOUR, scope: "address" }],
};

/** How many live windows `memoryLimit` and the fallback map keep before the oldest give way. */
export const MEMORY_LIMIT_KEYS = 5_000;

const fallbackWindows = new Map<string, { count: number; resetAt: number }>();

function hitFallbackKey(bucket: string, limit: number, windowMs: number, at: number): number {
  const current = fallbackWindows.get(bucket);
  if (current !== undefined && current.resetAt > at) {
    current.count += 1;
    fallbackWindows.delete(bucket);
    fallbackWindows.set(bucket, current);
    return current.count > limit ? Math.max(1, Math.ceil((current.resetAt - at) / 1000)) : 0;
  }
  fallbackWindows.delete(bucket);
  if (fallbackWindows.size >= MEMORY_LIMIT_KEYS) {
    for (const [name, window] of fallbackWindows) {
      if (window.resetAt <= at) fallbackWindows.delete(name);
    }
    for (const name of fallbackWindows.keys()) {
      if (fallbackWindows.size < MEMORY_LIMIT_KEYS) break;
      fallbackWindows.delete(name);
    }
  }
  fallbackWindows.set(bucket, { count: 1, resetAt: at + windowMs });
  return 1 > limit ? Math.max(1, Math.ceil(windowMs / 1000)) : 0;
}

function consumeFallback(
  rule: StorefrontRule,
  key: string | undefined,
  headers: HeaderReader | undefined,
  at: number = Date.now(),
): LimitAnswer {
  const addr = headers === undefined ? undefined : addressKey(visitorAddress(headers));
  const nonEmptyKey = key !== undefined && key !== "" ? key : undefined;
  let retryAfter = 0;
  for (const counter of FALLBACK_RULES[rule]) {
    let bucket: string | undefined;
    if (counter.scope === "address") {
      if (addr !== undefined) bucket = `${counter.id}:${addr}`;
    } else if (counter.scope === "address-key") {
      if (addr !== undefined && nonEmptyKey !== undefined) {
        bucket = `${counter.id}:${addr}:${nonEmptyKey}`;
      }
    } else if (nonEmptyKey !== undefined) {
      bucket = `${counter.id}:${nonEmptyKey}`;
    }
    if (bucket === undefined) continue;
    const wait = hitFallbackKey(bucket, counter.limit, counter.windowMs, at);
    if (wait > retryAfter) retryAfter = wait;
  }
  return retryAfter > 0 ? { allowed: false, retryAfter } : { allowed: true };
}

let lastLog = -Infinity;
/** One line a minute at most, so an outage does not flood the log. */
function logOnce(message: string): void {
  const now = performance.now();
  if (now - lastLog < 60_000) return;
  lastLog = now;
  console.warn(`rate-limit: ${message}; falling back to per-instance memory limits`);
}

/** For the tests: clears the log throttle and local fallback counters. */
export function resetRateLimitLog(): void {
  lastLog = -Infinity;
  fallbackWindows.clear();
}

/** For the tests: clears local fallback counters alone. */
export function resetRateLimitFallback(): void {
  fallbackWindows.clear();
}

type HeaderReader = { get(name: string): string | null };

/**
 * Consumes `rule` for the visitor this code runs for (or for `headers`, the request Payload's hooks
 * hand over) and `key`. Falls back to bounded per-instance memory limits when Medusa cannot be
 * reached or does not return a valid decision (M9 T133, SEC-06).
 */
export async function consumeLimit(
  rule: StorefrontRule,
  key?: string,
  headers: HeaderReader | undefined = visitorHeaders(),
  fetcher: typeof fetch = fetch,
): Promise<LimitAnswer> {
  let backendUrl: string;
  try {
    ({ backendUrl } = await medusaEnv());
  } catch (error) {
    logOnce(`Medusa's address is not set (${error instanceof Error ? error.message : "error"})`);
    return consumeFallback(rule, key, headers);
  }
  // Medusa's address may carry a base path, which the route sits under (as `requestPath` in
  // `lib/medusa/sdk.ts` keeps it); the signature covers the path Medusa sees.
  let url: URL;
  try {
    const base = new URL(backendUrl);
    url = new URL(`${base.pathname.replace(/\/$/, "")}${RATE_LIMIT_PATH}`, base.origin);
  } catch {
    logOnce("Medusa's address is not a URL");
    return consumeFallback(rule, key, headers);
  }
  const signature = signedClientHeader({ method: "POST", path: url.pathname }, headers);
  if (signature === undefined) {
    if ((env.STOREFRONT_SIGNING_SECRET ?? "").trim() === "") {
      logOnce("STOREFRONT_SIGNING_SECRET is not set, so Medusa cannot take the call");
    } else {
      logOnce(`visitor address is unavailable for "${rule}"`);
    }
    return consumeFallback(rule, key, headers);
  }
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: { "content-type": "application/json", [CLIENT_HEADER]: signature },
      body: JSON.stringify(key === undefined ? { rule } : { rule, key }),
      signal: AbortSignal.timeout(RATE_LIMIT_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) {
      await response.body?.cancel();
      logOnce(`Medusa answered ${response.status} for "${rule}"`);
      return consumeFallback(rule, key, headers);
    }
    const answer = (await response.json()) as { allowed?: unknown; retryAfter?: unknown };
    if (
      answer.allowed === false &&
      typeof answer.retryAfter === "number" &&
      Number.isFinite(answer.retryAfter)
    ) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil(answer.retryAfter)) };
    }
    if (answer.allowed === true) return { allowed: true };
    logOnce(`Medusa answered an invalid decision for "${rule}"`);
    return consumeFallback(rule, key, headers);
  } catch (error) {
    logOnce(
      `Medusa did not answer for "${rule}" (${error instanceof Error ? error.name : "error"})`,
    );
    return consumeFallback(rule, key, headers);
  }
}

/**
 * A fixed-window limit kept in this instance's memory, for `/next/csp-report`: `hit(address)` counts
 * one for the address (IPv6 by its /64, as Medusa counts, `addressKey`) and answers whether it is
 * still within `limit` per `windowMs`. The map is swept as it grows; when every window is still
 * live, those hit longest ago are dropped, so a flood of addresses cannot hold memory or reset the others.
 */
export function memoryLimit(limit: number, windowMs: number, now: () => number = Date.now) {
  // A `Map` keeps insertion order, and each hit moves its window to the end, so the first entries
  // are the ones hit longest ago: an address that keeps posting keeps its count.
  const windows = new Map<string, { count: number; resetAt: number }>();
  return {
    hit(address: string | undefined): boolean {
      const key = addressKey(address);
      const at = now();
      const current = windows.get(key);
      if (current !== undefined && current.resetAt > at) {
        current.count += 1;
        windows.delete(key);
        windows.set(key, current);
        return current.count <= limit;
      }
      windows.delete(key);
      if (windows.size >= MEMORY_LIMIT_KEYS) {
        for (const [name, window] of windows) if (window.resetAt <= at) windows.delete(name);
        for (const name of windows.keys()) {
          if (windows.size < MEMORY_LIMIT_KEYS) break;
          windows.delete(name);
        }
      }
      windows.set(key, { count: 1, resetAt: at + windowMs });
      return true;
    },
  };
}
