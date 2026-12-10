import { afterEach, describe, expect, it, vi } from "vitest";
import { E2E_ROUTES_SECRET_HEADER } from "./auth";

const mockedHeaders = vi.hoisted(() => ({ value: new Headers() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => mockedHeaders.value) }));

afterEach(() => {
  mockedHeaders.value = new Headers();
  vi.unstubAllEnvs();
});

describe("e2eGate", () => {
  it("answers 404 and lets nothing run unless E2E_TEST_ROUTES is exactly `true`", async () => {
    const { e2eGate } = await import("./gate");
    for (const value of [undefined, "", "1", "TRUE", "false"]) {
      vi.stubEnv("E2E_TEST_ROUTES", value as string);
      const response = await e2eGate();
      expect(response?.status, `E2E_TEST_ROUTES=${String(value)}`).toBe(404);
      expect(await response?.text()).toBe("Not Found");
    }
  });

  it("lets the route run locally when E2E_TEST_ROUTES is `true` and neither DEPLOY_ENV nor VERCEL_ENV is set", async () => {
    const { e2eGate } = await import("./gate");
    vi.stubEnv("E2E_TEST_ROUTES", "true");
    expect(await e2eGate()).toBeNull();
  });

  it("makes the handler dynamic before it reads the variable", async () => {
    const { connection } = await import("next/server");
    const { e2eGate } = await import("./gate");
    vi.mocked(connection).mockClear();
    vi.stubEnv("E2E_TEST_ROUTES", "true");
    await e2eGate();
    expect(connection).toHaveBeenCalledTimes(1);
  });

  it("fails closed with 404 when VERCEL_ENV or DEPLOY_ENV is set and E2E_ROUTES_SECRET is unset", async () => {
    const { e2eGate } = await import("./gate");
    vi.stubEnv("E2E_TEST_ROUTES", "true");

    vi.stubEnv("VERCEL_ENV", "preview");
    expect(
      (
        await e2eGate(
          new Request("http://localhost:8000/next/e2e/counter", {
            headers: { [E2E_ROUTES_SECRET_HEADER]: "anything" },
          }),
        )
      )?.status,
    ).toBe(404);

    vi.unstubAllEnvs();
    vi.stubEnv("E2E_TEST_ROUTES", "true");
    vi.stubEnv("DEPLOY_ENV", "staging");
    expect((await e2eGate(new Request("http://localhost:8000/next/e2e/counter")))?.status).toBe(
      404,
    );
  });

  it("requires matching x-e2e-routes-secret header when deployed and passes when valid", async () => {
    const { e2eGate } = await import("./gate");
    vi.stubEnv("E2E_TEST_ROUTES", "true");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("E2E_ROUTES_SECRET", "top-secret-preview-token");

    expect((await e2eGate(new Request("http://localhost:8000/next/e2e/counter")))?.status).toBe(
      404,
    );
    expect(
      (
        await e2eGate(
          new Request("http://localhost:8000/next/e2e/counter", {
            headers: { [E2E_ROUTES_SECRET_HEADER]: "wrong-secret" },
          }),
        )
      )?.status,
    ).toBe(404);

    expect(
      await e2eGate(
        new Request("http://localhost:8000/next/e2e/counter", {
          headers: { [E2E_ROUTES_SECRET_HEADER]: "top-secret-preview-token" },
        }),
      ),
    ).toBeNull();

    // Also verifies header-fallback path (no Request arg, reading next/headers)
    expect((await e2eGate())?.status).toBe(404);
    mockedHeaders.value = new Headers({ [E2E_ROUTES_SECRET_HEADER]: "top-secret-preview-token" });
    expect(await e2eGate()).toBeNull();
  });

  it("stays closed on production deployments even with a valid E2E_ROUTES_SECRET", async () => {
    const { e2eGate } = await import("./gate");
    vi.stubEnv("E2E_TEST_ROUTES", "true");
    vi.stubEnv("E2E_ROUTES_SECRET", "top-secret");

    for (const patch of [
      { DEPLOY_ENV: "production" },
      { VERCEL_ENV: "production" },
      { VERCEL_ENV: "production", DEPLOY_ENV: "staging" },
    ]) {
      vi.stubEnv("DEPLOY_ENV", patch.DEPLOY_ENV ?? "");
      vi.stubEnv("VERCEL_ENV", patch.VERCEL_ENV ?? "");
      const res = await e2eGate(
        new Request("http://localhost:8000/next/e2e/counter", {
          headers: { [E2E_ROUTES_SECRET_HEADER]: "top-secret" },
        }),
      );
      expect(res?.status, JSON.stringify(patch)).toBe(404);
    }
  });
});
