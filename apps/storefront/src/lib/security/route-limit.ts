import "server-only";
import { visitorAddress, visitorHeaders } from "./client-signature";
import { memoryLimit, type LimitAnswer } from "./rate-limit";

// M9 T133 (SEC-06): per-instance, per-IP rate limiting for storefront Route Handlers and
// unauthenticated Server Actions that must not call Medusa on every request.

const MINUTE = 60_000;

export const ROUTE_LIMITS = {
  monitoring: { limit: 120, windowMs: MINUTE },
  revalidate: { limit: 300, windowMs: MINUTE },
  status: { limit: 180, windowMs: MINUTE },
  visitor: { limit: 240, windowMs: MINUTE },
  cart: { limit: 240, windowMs: MINUTE },
  listing: { limit: 240, windowMs: MINUTE },
  search: { limit: 240, windowMs: MINUTE },
  "quick-view": { limit: 240, windowMs: MINUTE },
  "block-tab": { limit: 240, windowMs: MINUTE },
  "guest-wishlist": { limit: 120, windowMs: MINUTE },
  "newsletter-ip": { limit: 30, windowMs: MINUTE },
  "ds-session": { limit: 600, windowMs: MINUTE },
} as const satisfies Record<string, { limit: number; windowMs: number }>;

export type RouteLimitName = keyof typeof ROUTE_LIMITS;

const limiters = new Map<RouteLimitName, ReturnType<typeof memoryLimit>>();

function limiterFor(name: RouteLimitName) {
  let limiter = limiters.get(name);
  if (limiter === undefined) {
    const { limit, windowMs } = ROUTE_LIMITS[name];
    limiter = memoryLimit(limit, windowMs);
    limiters.set(name, limiter);
  }
  return limiter;
}

/** For unit tests: clears all per-route and per-action memory limiters. */
export function resetRouteLimits(): void {
  limiters.clear();
}

type HeaderReader = { get(name: string): string | null };

/**
 * Checks a per-IP route limit for a Route Handler. Returns `null` when allowed, or a `429`
 * response with `Retry-After` and `Cache-Control: private, no-store` when exceeded.
 */
export function checkRouteLimit(name: RouteLimitName, request: Request): Response | null {
  const address = visitorAddress(request.headers);
  if (limiterFor(name).hit(address)) return null;
  const retryAfter = Math.max(1, Math.ceil(ROUTE_LIMITS[name].windowMs / 1000));
  return new Response("Too Many Requests", {
    status: 429,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Retry-After": String(retryAfter),
      "Cache-Control": "private, no-store",
    },
  });
}

/** Checks a per-IP memory limit inside a Server Action (no Medusa round-trip). */
export function checkActionLimit(
  name: RouteLimitName,
  headers: HeaderReader | undefined = visitorHeaders(),
): LimitAnswer {
  const address = headers === undefined ? undefined : visitorAddress(headers);
  if (limiterFor(name).hit(address)) return { allowed: true };
  return { allowed: false, retryAfter: Math.max(1, Math.ceil(ROUTE_LIMITS[name].windowMs / 1000)) };
}
