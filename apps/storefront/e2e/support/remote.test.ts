import { afterEach, describe, expect, it, vi } from "vitest";

// M7 T118: the remote mode's address check and the bypass cookie for Node's `fetch` (PR 160
// review, items 7 and 8).

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("remoteOrigin", () => {
  it("takes an origin as given", async () => {
    vi.stubEnv("E2E_BASE_URL", "https://shopblok-abc.vercel.app");
    const { remoteOrigin } = await import("./remote");
    expect(remoteOrigin()).toBe("https://shopblok-abc.vercel.app");
  });

  it.each(["https://shopblok-abc.vercel.app/", "https://shopblok-abc.vercel.app/us", "not a url"])(
    "refuses %s, which the suites would join paths to as it is",
    async (value) => {
      vi.stubEnv("E2E_BASE_URL", value);
      const { remoteOrigin } = await import("./remote");
      expect(() => remoteOrigin()).toThrow(/must be an origin/);
    },
  );
});

describe("installTargetCookies", () => {
  // A host no stored state names a cookie for.
  const target = "http://remote-test.invalid";

  async function installed(): Promise<(string | null)[]> {
    vi.stubEnv("E2E_BASE_URL", target);
    vi.stubEnv("VERCEL_AUTOMATION_BYPASS_SECRET", "s");
    const sent: (string | null)[] = [];
    // As Node's fetch: an address it cannot read is a rejected promise.
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      new URL(input instanceof Request ? input.url : String(input));
      sent.push(new Headers(init?.headers).get("cookie"));
      return new Response("ok");
    });
    const { installTargetCookies } = await import("./remote");
    installTargetCookies();
    return sent;
  }

  it("sends no cookie header of its own when the state has no cookie for the target", async () => {
    const sent = await installed();
    await fetch(`${target}/us`);
    await fetch(`${target}/us`, { headers: { cookie: "own=1" } });
    expect(sent).toEqual([null, "own=1"]);
  });

  it("rejects an address it cannot read, as fetch does, instead of throwing", async () => {
    await installed();
    let promise: Promise<Response> | undefined;
    expect(() => {
      promise = fetch("/relative");
    }).not.toThrow();
    await expect(promise).rejects.toThrow();
  });

  it("sends x-e2e-routes-secret only to target and Medusa origins on E2E paths", async () => {
    vi.stubEnv("E2E_BASE_URL", target);
    vi.stubEnv("MEDUSA_BACKEND_URL", "https://api-test.invalid");
    vi.stubEnv("E2E_ROUTES_SECRET", "e2e-secret-value");
    const calls: Array<{ url: string; secret: string | null }> = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
      if (init?.headers && input instanceof Request) {
        new Headers(init.headers).forEach((v, k) => headers.set(k, v));
      }
      calls.push({ url, secret: headers.get("x-e2e-routes-secret") });
      return new Response("ok");
    });

    const { e2eRoutesHeaders, installTargetCookies } = await import("./remote");
    expect(e2eRoutesHeaders()).toEqual({ "x-e2e-routes-secret": "e2e-secret-value" });
    installTargetCookies();

    await fetch(`${target}/next/e2e/counter`);
    await fetch(`${target}/api/e2e/throw`);
    await fetch(`${target}/us/e2e-taint`);
    await fetch(`${target}/cy/en/e2e-taint`);
    await fetch(`${target}/us/e2e-taint.rsc`);
    await fetch(`${target}/cy/el/e2e-cms/home.rsc`);
    await fetch(`${target}/e2e-cms/home`);
    await fetch("https://api-test.invalid/e2e/throw");
    await fetch(`${target}/us/e2e-taint-other`);
    await fetch(`${target}/us/products/hoodie`);
    await fetch("https://evil.invalid/next/e2e/counter");

    expect(calls).toEqual([
      { url: `${target}/next/e2e/counter`, secret: "e2e-secret-value" },
      { url: `${target}/api/e2e/throw`, secret: "e2e-secret-value" },
      { url: `${target}/us/e2e-taint`, secret: "e2e-secret-value" },
      { url: `${target}/cy/en/e2e-taint`, secret: "e2e-secret-value" },
      { url: `${target}/us/e2e-taint.rsc`, secret: "e2e-secret-value" },
      { url: `${target}/cy/el/e2e-cms/home.rsc`, secret: "e2e-secret-value" },
      { url: `${target}/e2e-cms/home`, secret: "e2e-secret-value" },
      { url: "https://api-test.invalid/e2e/throw", secret: "e2e-secret-value" },
      { url: `${target}/us/e2e-taint-other`, secret: null },
      { url: `${target}/us/products/hoodie`, secret: null },
      { url: "https://evil.invalid/next/e2e/counter", secret: null },
    ]);
  });
});
