import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { E2E_ROUTES_SECRET_HEADER, sanitizeE2eMarker } from "../auth";
import { GET } from "../route";

function makeRes() {
  const result: { statusCode?: number; body?: unknown } = {};
  const res = {
    status(code: number) {
      result.statusCode = code;
      return res;
    },
    json(body: unknown) {
      result.body = body;
      return res;
    },
  } as unknown as MedusaResponse;
  return { res, result };
}

function makeReq(
  query: Record<string, unknown> = {},
  headers: Record<string, string | string[] | undefined> = {},
): MedusaRequest {
  return { query, headers } as unknown as MedusaRequest;
}

describe("GET /e2e/throw", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.E2E_TEST_ROUTES;
    delete process.env.E2E_ROUTES_SECRET;
    delete process.env.DEPLOY_ENV;
    delete process.env.VERCEL_ENV;
    process.env.NODE_ENV = "test";
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it("answers 404 unless E2E_TEST_ROUTES is true", async () => {
    const { res, result } = makeRes();
    await GET(makeReq({ marker: "ok" }), res);
    expect(result.statusCode).toBe(404);
  });

  it("answers 404 in production even with E2E_TEST_ROUTES=true and valid secret", async () => {
    process.env.E2E_TEST_ROUTES = "true";
    process.env.DEPLOY_ENV = "production";
    process.env.E2E_ROUTES_SECRET = "secret";

    const { res, result } = makeRes();
    await GET(makeReq({ marker: "ok" }, { [E2E_ROUTES_SECRET_HEADER]: "secret" }), res);
    expect(result.statusCode).toBe(404);

    delete process.env.DEPLOY_ENV;
    process.env.NODE_ENV = "production";
    const res2 = makeRes();
    await GET(makeReq({ marker: "ok" }, { [E2E_ROUTES_SECRET_HEADER]: "secret" }), res2.res);
    expect(res2.result.statusCode).toBe(404);
  });

  it("fails closed in staging/preview if E2E_ROUTES_SECRET is unset or mismatched", async () => {
    process.env.E2E_TEST_ROUTES = "true";
    process.env.DEPLOY_ENV = "staging";

    const unsetRes = makeRes();
    await GET(makeReq({}, { [E2E_ROUTES_SECRET_HEADER]: "any" }), unsetRes.res);
    expect(unsetRes.result.statusCode).toBe(404);

    process.env.E2E_ROUTES_SECRET = "staging-secret";
    const missingRes = makeRes();
    await GET(makeReq(), missingRes.res);
    expect(missingRes.result.statusCode).toBe(404);

    const wrongRes = makeRes();
    await GET(makeReq({}, { [E2E_ROUTES_SECRET_HEADER]: "wrong" }), wrongRes.res);
    expect(wrongRes.result.statusCode).toBe(404);

    await expect(
      GET(
        makeReq({ marker: "t96-medusa_1.0" }, { [E2E_ROUTES_SECRET_HEADER]: "staging-secret" }),
        makeRes().res,
      ),
    ).rejects.toThrow("e2e: Medusa's test error t96-medusa_1.0");
  });

  it("allows local/CI test runs when neither DEPLOY_ENV nor VERCEL_ENV is set, and sanitizes marker", async () => {
    process.env.E2E_TEST_ROUTES = "true";

    await expect(GET(makeReq({ marker: "bad\nmarker" }), makeRes().res)).rejects.toThrow(
      "e2e: Medusa's test error none",
    );

    expect(sanitizeE2eMarker("abc.DEF_12-3")).toBe("abc.DEF_12-3");
    expect(sanitizeE2eMarker("a".repeat(65))).toBe("none");
    expect(sanitizeE2eMarker(["arr"])).toBe("none");
  });
});
