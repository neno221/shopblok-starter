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
});
