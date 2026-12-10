import { afterEach, describe, expect, it, vi } from "vitest";
import { E2E_ROUTES_SECRET_HEADER } from "../../../../lib/e2e/auth";

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { GET } from "./route";

afterEach(() => vi.unstubAllEnvs());

describe("GET /next/e2e/throw", () => {
  it("answers 404 in preview without x-e2e-routes-secret", async () => {
    vi.stubEnv("E2E_TEST_ROUTES", "true");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("E2E_ROUTES_SECRET", "route-secret");

    const res = await GET(new Request("http://localhost:8000/next/e2e/throw?marker=ok"));
    expect(res.status).toBe(404);
  });

  it("throws with a sanitized marker when authorized", async () => {
    vi.stubEnv("E2E_TEST_ROUTES", "true");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("E2E_ROUTES_SECRET", "route-secret");

    await expect(
      GET(
        new Request("http://localhost:8000/next/e2e/throw?marker=t96-shop_2.1", {
          headers: { [E2E_ROUTES_SECRET_HEADER]: "route-secret" },
        }),
      ),
    ).rejects.toThrow("e2e: the storefront's test error t96-shop_2.1");

    await expect(
      GET(
        new Request("http://localhost:8000/next/e2e/throw?marker=bad%20space%0Anewline", {
          headers: { [E2E_ROUTES_SECRET_HEADER]: "route-secret" },
        }),
      ),
    ).rejects.toThrow("e2e: the storefront's test error none");
  });
});
