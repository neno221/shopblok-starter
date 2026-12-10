import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROUTE_LIMITS, resetRouteLimits } from "../../lib/security/route-limit";

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

const tunnelPost = vi.fn(async (_request: Request) => new Response("{}", { status: 200 }));
vi.mock("@sentry/nextjs/tunnel", () => ({
  createSentryTunnelRoute: vi.fn(() => ({ POST: tunnelPost })),
}));

const { POST } = await import("./route");

const DSN = "https://abc@o1.ingest.sentry.io/1";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
  vi.stubEnv("E2E_TEST_ROUTES", "true");
  resetRouteLimits();
  tunnelPost.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetRouteLimits();
});

describe("POST /monitoring (M9 T133, SEC-06)", () => {
  it("answers 404 without NEXT_PUBLIC_SENTRY_DSN", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    const res = await POST(new Request("http://localhost:8000/monitoring", { method: "POST" }));
    expect(res.status).toBe(404);
    expect(tunnelPost).not.toHaveBeenCalled();
  });

  it("strips cookies and sets explicit content-length when forwarding a valid envelope", async () => {
    const body = '{"dsn":"https://abc@o1.ingest.sentry.io/1"}\n{}\n';
    const res = await POST(
      new Request("http://localhost:8000/monitoring", {
        method: "POST",
        headers: {
          "content-type": "application/x-sentry-envelope",
          cookie: "_medusa_jwt=secret; payload-token=secret2",
          authorization: "Bearer secret3",
        },
        body,
      }),
    );
    expect(res.status).toBe(200);
    expect(tunnelPost).toHaveBeenCalledTimes(1);
    const forwarded = tunnelPost.mock.calls[0]?.[0] as unknown as Request;
    expect(forwarded.headers.get("cookie")).toBeNull();
    expect(forwarded.headers.get("authorization")).toBeNull();
    expect(forwarded.headers.get("content-type")).toBe("application/x-sentry-envelope");
    expect(forwarded.headers.get("content-length")).toBe(String(Buffer.byteLength(body)));
    expect(await forwarded.text()).toBe(body);
  });

  it("answers 413 for envelopes over 512 KB, declared or streamed", async () => {
    const big = "x".repeat(512 * 1024 + 1);
    const res = await POST(
      new Request("http://localhost:8000/monitoring", {
        method: "POST",
        body: big,
      }),
    );
    expect(res.status).toBe(413);
    expect(tunnelPost).not.toHaveBeenCalled();
  });

  it("answers 408 when a streaming envelope stalls past the read timeout", async () => {
    vi.useFakeTimers();
    const stalled = new ReadableStream<Uint8Array>({
      start() {},
    });
    const pending = POST(
      new Request("http://localhost:8000/monitoring", {
        method: "POST",
        body: stalled,
        duplex: "half",
      } as RequestInit),
    );
    await vi.advanceTimersByTimeAsync(5_100);
    const res = await pending;
    expect(res.status).toBe(408);
    expect(tunnelPost).not.toHaveBeenCalled();
  });

  it("throttles per IP with 429 once the monitoring quota is exceeded", async () => {
    const makeReq = () =>
      new Request("http://localhost:8000/monitoring", {
        method: "POST",
        headers: { "x-e2e-client-ip": "203.0.113.55" },
        body: "{}",
      });
    for (let i = 0; i < ROUTE_LIMITS.monitoring.limit; i += 1) {
      expect((await POST(makeReq())).status).toBe(200);
    }
    const limited = await POST(makeReq());
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
  });
});
