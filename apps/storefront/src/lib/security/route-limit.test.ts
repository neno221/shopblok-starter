import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROUTE_LIMITS, checkActionLimit, checkRouteLimit, resetRouteLimits } from "./route-limit";

beforeEach(() => {
  vi.stubEnv("E2E_TEST_ROUTES", "true");
  resetRouteLimits();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetRouteLimits();
});

describe("route-limit (M9 T133, SEC-06)", () => {
  it("returns 429 with Retry-After and private no-store once a route's per-IP quota is exceeded", () => {
    const req = (ip: string) =>
      new Request("http://localhost:8000/next/status", {
        headers: { "x-e2e-client-ip": ip },
      });
    const limit = ROUTE_LIMITS.status.limit;
    for (let i = 0; i < limit; i += 1) {
      expect(checkRouteLimit("status", req("203.0.113.10"))).toBeNull();
    }
    const blocked = checkRouteLimit("status", req("203.0.113.10"));
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("retry-after")).toBe("60");
    expect(blocked?.headers.get("cache-control")).toBe("private, no-store");
    // A different IP has its own bucket.
    expect(checkRouteLimit("status", req("203.0.113.11"))).toBeNull();
  });

  it("enforces per-IP action limits and clears cleanly on resetRouteLimits()", () => {
    const headers = new Headers({ "x-e2e-client-ip": "198.51.100.5" });
    const limit = ROUTE_LIMITS["newsletter-ip"].limit;
    for (let i = 0; i < limit; i += 1) {
      expect(checkActionLimit("newsletter-ip", headers)).toEqual({ allowed: true });
    }
    expect(checkActionLimit("newsletter-ip", headers)).toEqual({ allowed: false, retryAfter: 60 });
    resetRouteLimits();
    expect(checkActionLimit("newsletter-ip", headers)).toEqual({ allowed: true });
  });
});
