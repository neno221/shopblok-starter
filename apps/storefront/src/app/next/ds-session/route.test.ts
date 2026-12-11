import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { payloadSigningKey } from "../../../lib/security/payload-token";
import { resetRouteLimits } from "../../../lib/security/route-limit";

const auth = vi.fn();
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("../../../lib/cms/payload", () => ({
  getPayloadClient: async () => ({ auth }),
}));

import { GET } from "./route";

function signToken(claims: Record<string, unknown>, secret = "ds-session-secret"): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${part({ alg: "HS256", authVersion: 1, typ: "JWT" })}.${part({
    exp: Math.floor(Date.now() / 1000) + 600,
    ...claims,
  })}`;
  const signature = createHmac("sha256", payloadSigningKey(secret))
    .update(unsigned)
    .digest("base64url");
  return `${unsigned}.${signature}`;
}

describe("GET /next/ds-session (M9 T140, SEC-22)", () => {
  afterEach(() => {
    auth.mockReset();
    resetRouteLimits();
    vi.unstubAllEnvs();
  });

  it("rejects missing or invalid cookies without calling Payload", async () => {
    vi.stubEnv("PAYLOAD_SECRET", "ds-session-secret");
    vi.stubEnv("PAYLOAD_DATABASE_URL", "postgres://user:pass@localhost:5432/payload");

    const anon = await GET(new Request("http://localhost:8000/next/ds-session"));
    expect(anon.status).toBe(401);
    expect(anon.headers.get("cache-control")).toContain("no-store");
    expect(auth).not.toHaveBeenCalled();

    const bad = await GET(
      new Request("http://localhost:8000/next/ds-session", {
        headers: { cookie: "payload-token=not.a.token" },
      }),
    );
    expect(bad.status).toBe(401);
    expect(auth).not.toHaveBeenCalled();
  });

  it("returns 200 for an active staff session and forwards only a JWT header derived from payload-token", async () => {
    vi.stubEnv("PAYLOAD_SECRET", "ds-session-secret");
    vi.stubEnv("PAYLOAD_DATABASE_URL", "postgres://user:pass@localhost:5432/payload");
    const token = signToken({ id: 7, collection: "users", role: "editor", sid: "sess-1" });
    auth.mockResolvedValueOnce({ user: { id: 7, collection: "users", role: "editor" } });

    const response = await GET(
      new Request("http://localhost:8000/next/ds-session", {
        headers: {
          cookie: `other=1; payload-token=${token}`,
          authorization: "integrations API-Key should-not-be-forwarded",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(auth).toHaveBeenCalledTimes(1);
    const forwardedHeaders = (auth.mock.calls[0]?.[0] as { headers: Headers }).headers;
    expect(forwardedHeaders.get("authorization")).toBe(`JWT ${token}`);
    expect(forwardedHeaders.get("cookie")).toBeNull();
  });

  it("returns 401 when Payload reports the session revoked, user deleted, or user demoted", async () => {
    vi.stubEnv("PAYLOAD_SECRET", "ds-session-secret");
    vi.stubEnv("PAYLOAD_DATABASE_URL", "postgres://user:pass@localhost:5432/payload");
    const token = signToken({ id: 7, collection: "users", role: "editor", sid: "sess-1" });

    for (const resolved of [
      { user: null },
      { user: { id: 7, collection: "integrations", role: "admin" } },
      { user: { id: 7, collection: "users", role: "customer" } },
    ]) {
      auth.mockResolvedValueOnce(resolved);
      const response = await GET(
        new Request("http://localhost:8000/next/ds-session", {
          headers: { cookie: `payload-token=${token}` },
        }),
      );
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ ok: false });
    }
  });

  it("fails closed with 401 when Payload DB is unavailable or throws", async () => {
    vi.stubEnv("PAYLOAD_SECRET", "ds-session-secret");
    vi.stubEnv("PAYLOAD_DATABASE_URL", "");
    const token = signToken({ id: 7, collection: "users", role: "admin" });

    const noDb = await GET(
      new Request("http://localhost:8000/next/ds-session", {
        headers: { cookie: `payload-token=${token}` },
      }),
    );
    expect(noDb.status).toBe(401);
    expect(auth).not.toHaveBeenCalled();

    vi.stubEnv("PAYLOAD_DATABASE_URL", "postgres://user:pass@localhost:5432/payload");
    auth.mockRejectedValueOnce(new Error("db down"));
    const errored = await GET(
      new Request("http://localhost:8000/next/ds-session", {
        headers: { cookie: `payload-token=${token}` },
      }),
    );
    expect(errored.status).toBe(401);
  });

  it("does not consume shared rate-limit quota on unauthenticated or oversized cookies (M9 T140, MF-5)", async () => {
    vi.stubEnv("PAYLOAD_SECRET", "ds-session-secret");
    vi.stubEnv("PAYLOAD_DATABASE_URL", "postgres://user:pass@localhost:5432/payload");

    const huge = await GET(
      new Request("http://localhost:8000/next/ds-session", {
        headers: { cookie: `payload-token=${"a".repeat(5000)}` },
      }),
    );
    expect(huge.status).toBe(401);

    for (let i = 0; i < 650; i += 1) {
      const flood = await GET(
        new Request("http://localhost:8000/next/ds-session", {
          headers: { cookie: "payload-token=forged.jwt.sig" },
        }),
      );
      expect(flood.status).toBe(401);
    }
    expect(auth).not.toHaveBeenCalled();

    const token = signToken({ id: 7, collection: "users", role: "admin", sid: "sess-ok" });
    auth.mockResolvedValueOnce({ user: { id: 7, collection: "users", role: "admin" } });
    const allowed = await GET(
      new Request("http://localhost:8000/next/ds-session", {
        headers: { cookie: `payload-token=${token}` },
      }),
    );
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toEqual({ ok: true });
  });
});
