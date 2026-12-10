import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  INGEST_LIMIT_PER_MINUTE,
  MAX_INGEST_BODY_BYTES,
  UPSTREAM_TIMEOUT_MS,
  classifyIngestPath,
  resolvePosthogOrigins,
} from "../../../lib/analytics/ingest-proxy";

const connectionMock = vi.fn(async () => undefined);
vi.mock("next/server", () => ({ connection: connectionMock }));

async function load() {
  vi.resetModules();
  return import("./route");
}

function makeRequest(
  pathAndQuery: string,
  init: RequestInit & { headers?: Record<string, string> } = {},
): Request {
  return new Request(`http://localhost:8000${pathAndQuery}`, {
    method: "POST",
    ...init,
    headers: {
      "content-type": "application/json",
      ...init.headers,
    },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  connectionMock.mockClear();
  fetchMock = vi.fn(
    async () =>
      new Response('{"status":1}', {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test_key");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "");
  vi.stubEnv("DEPLOY_ENV", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("E2E_TEST_ROUTES", "");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  warnSpy.mockRestore();
});

describe("ingest-proxy helpers", () => {
  it("allowlists only PostHog ingestion endpoints and clean /static/ asset paths", () => {
    for (const path of [
      "/ingest/e/",
      "/ingest/e",
      "/ingest/batch/",
      "/ingest/batch",
      "/ingest/decide/",
      "/ingest/decide",
      "/ingest/flags/",
      "/ingest/flags",
      "/ingest/s/",
      "/ingest/s",
    ]) {
      expect(classifyIngestPath(path), path).toBe("post");
    }
    for (const path of ["/ingest/static/array.js", "/ingest/static/1.447.12/surveys.js"]) {
      expect(classifyIngestPath(path), path).toBe("static");
    }
    for (const bad of [
      "/ingest",
      "/ingest/",
      "/ingest/e/extra",
      "/ingest/api/projects/1",
      "/ingest/static/",
      "/ingest/static/array.js/",
      "/ingest/static/../secret.js",
      "/ingest/static/%2e%2e/secret.js",
      "/ingest/static/./array.js",
      "/ingest/static/a//b.js",
      "/other/e/",
    ]) {
      expect(classifyIngestPath(bad), bad).toBeUndefined();
    }
  });

  it("restricts NEXT_PUBLIC_POSTHOG_HOST to EU/US PostHog or dev/E2E loopback only", () => {
    expect(resolvePosthogOrigins({ NODE_ENV: "production" })).toEqual({
      ingest: "https://eu.i.posthog.com",
      assets: "https://eu-assets.i.posthog.com",
    });
    expect(
      resolvePosthogOrigins({
        NODE_ENV: "production",
        NEXT_PUBLIC_POSTHOG_HOST: "https://us.i.posthog.com/",
      }),
    ).toEqual({
      ingest: "https://us.i.posthog.com",
      assets: "https://us-assets.i.posthog.com",
    });
    // Loopback allowed in dev, test, and non-deployed E2E
    expect(
      resolvePosthogOrigins({
        NODE_ENV: "development",
        NEXT_PUBLIC_POSTHOG_HOST: "http://127.0.0.1:8971",
      }),
    ).toEqual({
      ingest: "http://127.0.0.1:8971",
      assets: "http://127.0.0.1:8971",
    });
    expect(
      resolvePosthogOrigins({
        NODE_ENV: "production",
        E2E_TEST_ROUTES: "true",
        NEXT_PUBLIC_POSTHOG_HOST: "http://127.0.0.1:8971",
      }),
    ).toEqual({
      ingest: "http://127.0.0.1:8971",
      assets: "http://127.0.0.1:8971",
    });
    // Loopback refused on deployments (even with E2E_TEST_ROUTES=true) and plain prod
    for (const env of [
      { NODE_ENV: "production", NEXT_PUBLIC_POSTHOG_HOST: "http://127.0.0.1:8971" },
      {
        NODE_ENV: "production",
        E2E_TEST_ROUTES: "true",
        VERCEL_ENV: "preview",
        NEXT_PUBLIC_POSTHOG_HOST: "http://127.0.0.1:8971",
      },
      {
        NODE_ENV: "development",
        DEPLOY_ENV: "staging",
        NEXT_PUBLIC_POSTHOG_HOST: "http://localhost:8971",
      },
      {
        NODE_ENV: "test",
        DEPLOY_ENV: "production",
        NEXT_PUBLIC_POSTHOG_HOST: "http://[::1]:8971",
      },
    ]) {
      expect(resolvePosthogOrigins(env), JSON.stringify(env)).toBeUndefined();
    }
    // Arbitrary or malformed hosts always refused
    for (const host of [
      "http://eu.i.posthog.com",
      "https://evil.example",
      "https://eu.i.posthog.com:8443",
      "https://eu.i.posthog.com@evil.example",
      "https://eu.i.posthog.com/path",
      "https://eu.i.posthog.com?q=1",
      "http://169.254.169.254",
      "not-a-url",
    ]) {
      expect(
        resolvePosthogOrigins({ NODE_ENV: "development", NEXT_PUBLIC_POSTHOG_HOST: host }),
        host,
      ).toBeUndefined();
    }
  });
});

describe("/ingest/[...path] route handler (SEC-01)", () => {
  it("calls connection() and returns 404 when NEXT_PUBLIC_POSTHOG_KEY is unset or blank", async () => {
    const { GET, POST } = await load();
    for (const key of ["", "   "]) {
      vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", key);
      const postRes = await POST(makeRequest("/ingest/e/", { body: "{}" }));
      const getRes = await GET(makeRequest("/ingest/static/array.js", { method: "GET" }));
      expect(postRes.status).toBe(404);
      expect(getRes.status).toBe(404);
    }
    expect(connectionMock).toHaveBeenCalledTimes(4);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards allowlisted POST requests with query string and strips cookies & proxy headers", async () => {
    const { POST } = await load();
    const response = await POST(
      makeRequest("/ingest/e/?ip=0&compression=gzip-js", {
        headers: {
          "content-type": "text/plain;charset=UTF-8",
          "content-encoding": "gzip",
          "user-agent": "Mozilla/5.0 Test",
          cookie: "_medusa_jwt=jwt_secret; _shopblok_express_cart=express_secret; ph_test=1",
          authorization: "Bearer top-secret",
          "x-forwarded-for": "203.0.113.10",
          "x-forwarded-host": "internal.example",
          "x-forwarded-proto": "https",
          "x-vercel-id": "fra1::abc",
          "x-vercel-protection-bypass": "bypass-secret",
          "x-real-ip": "203.0.113.10",
          "x-e2e-routes-secret": "e2e-secret",
        },
        body: '{"event":"$pageview"}',
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 1 });
    expect(connectionMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://eu.i.posthog.com/e/?ip=0&compression=gzip-js");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual");
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);

    const forwarded = init.headers as Headers;
    expect(forwarded.get("cookie")).toBeNull();
    expect(forwarded.get("authorization")).toBeNull();
    expect(forwarded.get("x-forwarded-for")).toBeNull();
    expect(forwarded.get("x-forwarded-host")).toBeNull();
    expect(forwarded.get("x-forwarded-proto")).toBeNull();
    expect(forwarded.get("x-vercel-id")).toBeNull();
    expect(forwarded.get("x-vercel-protection-bypass")).toBeNull();
    expect(forwarded.get("x-real-ip")).toBeNull();
    expect(forwarded.get("x-e2e-routes-secret")).toBeNull();
    expect(forwarded.get("content-type")).toBe("text/plain;charset=UTF-8");
    expect(forwarded.get("content-encoding")).toBe("gzip");
    expect(forwarded.get("user-agent")).toBe("Mozilla/5.0 Test");
  });

  it("forwards GET /static/* to the regional assets origin and strips Set-Cookie from responses", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://us.i.posthog.com");
    fetchMock.mockResolvedValueOnce(
      new Response("console.log('ok')", {
        status: 200,
        headers: {
          "content-type": "application/javascript",
          "cache-control": "public, max-age=3600",
          "set-cookie": "ph_track=evil; Path=/; HttpOnly",
          "x-extra-internal": "drop",
        },
      }),
    );
    const { GET } = await load();
    const response = await GET(
      makeRequest("/ingest/static/array.js", {
        method: "GET",
        headers: {
          cookie: "_medusa_jwt=secret",
          "x-vercel-id": "fra1::1",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("console.log('ok')");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("x-extra-internal")).toBeNull();
    expect(response.headers.get("content-type")).toBe("application/javascript");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://us-assets.i.posthog.com/static/array.js");
    expect(init.body).toBeUndefined();
    expect((init.headers as Headers).get("cookie")).toBeNull();
    expect((init.headers as Headers).get("x-vercel-id")).toBeNull();
  });

  it("rejects disallowed paths (404) and mismatched methods (405) without calling fetch", async () => {
    const { GET, POST } = await load();
    expect((await POST(makeRequest("/ingest/api/projects/1", { body: "{}" }))).status).toBe(404);
    expect((await GET(makeRequest("/ingest/static/../secret", { method: "GET" }))).status).toBe(
      404,
    );
    expect((await GET(makeRequest("/ingest/e/", { method: "GET" }))).status).toBe(405);
    expect((await POST(makeRequest("/ingest/static/array.js", { body: "{}" }))).status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses invalid NEXT_PUBLIC_POSTHOG_HOST (500) and upstream 3xx redirects (502)", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://evil.example");
    const { POST } = await load();
    expect((await POST(makeRequest("/ingest/e/", { body: "{}" }))).status).toBe(500);
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://eu.i.posthog.com");
    fetchMock.mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: "https://evil.example/steal" } }),
    );
    const redirected = await POST(makeRequest("/ingest/e/", { body: "{}" }));
    expect(redirected.status).toBe(502);
    expect(redirected.headers.get("location")).toBeNull();
  });

  it("handles null-body 204/304 upstream responses and upstream timeouts/errors", async () => {
    const { GET, POST } = await load();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect((await POST(makeRequest("/ingest/e/", { body: "{}" }))).status).toBe(204);

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }));
    expect((await GET(makeRequest("/ingest/static/array.js", { method: "GET" }))).status).toBe(304);

    const timeoutErr = new Error("timed out");
    timeoutErr.name = "TimeoutError";
    fetchMock.mockRejectedValueOnce(timeoutErr);
    expect((await POST(makeRequest("/ingest/e/", { body: "{}" }))).status).toBe(504);

    fetchMock.mockRejectedValueOnce(new TypeError("network failed"));
    expect((await POST(makeRequest("/ingest/e/", { body: "{}" }))).status).toBe(502);
  });

  it("caps POST bodies at MAX_INGEST_BODY_BYTES (413) for declared and streamed lengths", async () => {
    const { POST } = await load();
    const oversized = "x".repeat(MAX_INGEST_BODY_BYTES + 1);
    expect((await POST(makeRequest("/ingest/e/", { body: oversized }))).status).toBe(413);

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_INGEST_BODY_BYTES + 1));
        controller.close();
      },
    });
    const chunked = new Request("http://localhost:8000/ingest/e/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect((await POST(chunked)).status).toBe(413);
    expect(
      (await POST(makeRequest("/ingest/e/", { headers: { "content-length": "abc" } }))).status,
    ).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 408 Request Timeout and cancels a stalled POST body stream", async () => {
    vi.useFakeTimers();
    const { POST } = await load();
    const cancelSpy = vi.fn();
    const stalled = new ReadableStream<Uint8Array>({
      cancel: cancelSpy,
    });
    const request = new Request("http://localhost:8000/ingest/e/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stalled,
      duplex: "half",
    } as RequestInit);

    const responsePromise = POST(request);
    await vi.advanceTimersByTimeAsync(UPSTREAM_TIMEOUT_MS + 1);
    const response = await responsePromise;

    expect(response.status).toBe(408);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("enforces per-IP memoryLimit and returns 429 with Retry-After", async () => {
    vi.stubEnv("E2E_TEST_ROUTES", "true");
    const { POST } = await load();
    const from = (ip: string) =>
      makeRequest("/ingest/e/", { headers: { "x-e2e-client-ip": ip }, body: "{}" });

    for (let i = 0; i < INGEST_LIMIT_PER_MINUTE; i += 1) {
      expect((await POST(from("198.51.100.10"))).status).toBe(200);
    }
    const limited = await POST(from("198.51.100.10"));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect((await POST(from("198.51.100.11"))).status).toBe(200);
  });
});
