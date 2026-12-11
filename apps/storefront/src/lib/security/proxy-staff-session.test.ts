import { describe, expect, it, vi } from "vitest";
import { DS_SESSION_ROUTE, verifyActiveStaffSession } from "./proxy-staff-session";

describe("verifyActiveStaffSession (M9 T140, SEC-22)", () => {
  const token = "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0.sig_123";

  it("rejects empty or malformed tokens without fetching", async () => {
    const fetcher = vi.fn();
    expect(await verifyActiveStaffSession(undefined, { fetcher })).toBe(false);
    expect(await verifyActiveStaffSession("", { fetcher })).toBe(false);
    expect(await verifyActiveStaffSession("bad; token", { fetcher })).toBe(false);
    expect(await verifyActiveStaffSession("a.b\r\nX-Injected: 1", { fetcher })).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("calls /next/ds-session with cookie, bypass headers, redirect: manual, and no-store", async () => {
    const fetcher = vi.fn(async () => Response.json({ ok: true }, { status: 200 }));
    const ok = await verifyActiveStaffSession(token, {
      env: {
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        VERCEL_URL: "shop-preview.vercel.app",
        VERCEL_AUTOMATION_BYPASS_SECRET: "bypass-secret",
      },
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(ok).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe(`https://shop-preview.vercel.app${DS_SESSION_ROUTE}`);
    expect(init.cache).toBe("no-store");
    expect(init.redirect).toBe("manual");
    expect(init.headers).toMatchObject({
      cookie: `payload-token=${token}`,
      "x-vercel-protection-bypass": "bypass-secret",
    });
  });

  it("fails closed on non-200, redirect, invalid body, or network failure", async () => {
    const cases: (() => Promise<Response>)[] = [
      async () => Response.json({ ok: false }, { status: 401 }),
      async () =>
        new Response(null, { status: 302, headers: { location: "https://evil.example" } }),
      async () => new Response("<html>200</html>", { status: 200 }),
      async () => Response.json({ ok: false }, { status: 200 }),
      async () => {
        throw new Error("ECONNREFUSED");
      },
    ];
    for (const impl of cases) {
      const fetcher = vi.fn(impl);
      expect(
        await verifyActiveStaffSession(token, {
          env: { NEXT_PUBLIC_BASE_URL: "http://localhost:8000" },
          fetcher: fetcher as unknown as typeof fetch,
        }),
      ).toBe(false);
    }
  });
});
