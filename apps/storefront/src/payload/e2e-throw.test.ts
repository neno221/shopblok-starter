import type { PayloadRequest } from "payload";
import { afterEach, describe, expect, it, vi } from "vitest";
import { E2E_ROUTES_SECRET_HEADER } from "../lib/e2e/auth";
import { e2eThrowEndpoint } from "./e2e-throw";

afterEach(() => vi.unstubAllEnvs());

function makeReq(url: string, headers: HeadersInit = {}): PayloadRequest {
  return { url, headers: new Headers(headers) } as unknown as PayloadRequest;
}

describe("Payload e2eThrowEndpoint", () => {
  it("answers 404 unless E2E_TEST_ROUTES=true", async () => {
    const res = await e2eThrowEndpoint.handler(makeReq("http://localhost:8000/api/e2e/throw"));
    expect(res.status).toBe(404);
  });

  it("requires x-e2e-routes-secret when VERCEL_ENV or DEPLOY_ENV is set", async () => {
    vi.stubEnv("E2E_TEST_ROUTES", "true");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("E2E_ROUTES_SECRET", "payload-secret");

    expect(
      (await e2eThrowEndpoint.handler(makeReq("http://localhost:8000/api/e2e/throw"))).status,
    ).toBe(404);

    expect(() =>
      e2eThrowEndpoint.handler(
        makeReq("http://localhost:8000/api/e2e/throw?marker=t96-payload_1.0", {
          [E2E_ROUTES_SECRET_HEADER]: "payload-secret",
        }),
      ),
    ).toThrow("e2e: Payload's test error t96-payload_1.0");
  });

  it("handles relative and missing req.url values without TypeError before marker sanitization", () => {
    vi.stubEnv("E2E_TEST_ROUTES", "true");

    expect(() => e2eThrowEndpoint.handler(makeReq("/api/e2e/throw?marker=rel_1.0"))).toThrow(
      "e2e: Payload's test error rel_1.0",
    );
    expect(() =>
      e2eThrowEndpoint.handler({ headers: new Headers() } as unknown as PayloadRequest),
    ).toThrow("e2e: Payload's test error none");
  });

  it("sanitizes unsafe marker values to `none`", () => {
    vi.stubEnv("E2E_TEST_ROUTES", "true");

    for (const marker of ["", "bad\ninjection", "bad marker", "../etc", "a".repeat(65)]) {
      expect(() =>
        e2eThrowEndpoint.handler(
          makeReq(`http://localhost:8000/api/e2e/throw?marker=${encodeURIComponent(marker)}`),
        ),
      ).toThrow("e2e: Payload's test error none");
    }
  });
});
