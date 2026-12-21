import { beforeEach, describe, expect, it, vi } from "vitest";
import { seeded, withDomains } from "../markets/test-maps";
import { secretMatches } from "../secret";
import { exitPreviewResponse, previewResponse, type PreviewDeps } from "./preview";
import { PREVIEW_TOKEN_TTL_SECONDS, signPreviewToken } from "./preview-token";

const enable = vi.fn();
const disable = vi.fn();
const staffSignedIn = vi.fn(async (_headers: Headers) => true);

const NOW = 1_750_000_000_000;
const SECRET = "s3cret";

const deps: PreviewDeps = {
  secret: SECRET,
  staffSignedIn,
  marketMap: async () => seeded,
  draftMode: async () => ({ enable, disable }),
  now: () => NOW,
};

const tokenFor = (path: string, secret = SECRET, nowMs = NOW) =>
  signPreviewToken(path, secret, nowMs);

const preview = (query: string, d: PreviewDeps = deps) =>
  previewResponse(new Request(`https://shop.example/next/preview?${query}`), d);

const previewSigned = (path: string, d: PreviewDeps = deps) =>
  preview(`token=${encodeURIComponent(tokenFor(path))}`, d);

beforeEach(() => {
  enable.mockReset();
  disable.mockReset();
  staffSignedIn.mockReset();
  staffSignedIn.mockResolvedValue(true);
});

describe("secretMatches", () => {
  it("matches the secret only, and nothing when no secret is set", () => {
    expect(secretMatches("s3cret", "s3cret")).toBe(true);
    expect(secretMatches("s3cre", "s3cret")).toBe(false);
    expect(secretMatches("s3cret!", "s3cret")).toBe(false);
    expect(secretMatches(null, "s3cret")).toBe(false);
    expect(secretMatches("", "")).toBe(false);
    expect(secretMatches("x", undefined)).toBe(false);
  });
});

describe("GET /next/preview", () => {
  it("turns Draft Mode on and answers 307 to the page, for staff with a signed preview token", async () => {
    const response = await previewSigned("/us/about");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("/us/about");
    expect(enable).toHaveBeenCalledOnce();
  });

  it("sends staff to an own-domain market's page at its key on this host (M7 D148, 3)", async () => {
    const domains = { ...deps, marketMap: async () => withDomains };
    for (const path of ["/de-ch/about", "/fr-ch", "/el-cy/store?page=2"]) {
      const response = await previewSigned(path, domains);
      expect(response.status, path).toBe(307);
      expect(response.headers.get("location"), path).toBe(path);
    }
    // A market on this host is never at its key, and the key of a market with no domain is no page.
    for (const path of ["/de-de/about", "/el-cy/about", "//de-ch", "/de-ch/%2F%2Fx"]) {
      const map = path === "/el-cy/about" ? deps : domains;
      expect((await previewSigned(path, map)).status, path).toBe(400);
    }
  });

  it("leaves an own-domain market's preview for its published page on its domain (M7 D148, 3)", async () => {
    const domains = { ...deps, marketMap: async () => withDomains };
    const response = await exitPreviewResponse(
      new Request("https://shop.example/next/exit-preview?path=%2Fde-ch%2Fabout%3Fx%3D1", {
        method: "POST",
      }),
      domains,
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://shop.ch/about?x=1");
    expect(disable).toHaveBeenCalledOnce();
  });

  it("answers 401 to raw ?secret=, wrong/missing/expired tokens, or mismatched ?path=, before asking Payload", async () => {
    const expired = signPreviewToken(
      "/us/about",
      SECRET,
      NOW - (PREVIEW_TOKEN_TTL_SECONDS + 5) * 1000,
    );
    const wrongKey = signPreviewToken("/us/about", "other-secret", NOW);
    const valid = tokenFor("/us/about");
    for (const query of [
      `secret=${SECRET}&path=/us/about`,
      "secret=nope&path=/",
      "path=/",
      "token=not-a-token",
      `token=${encodeURIComponent(wrongKey)}`,
      `token=${encodeURIComponent(expired)}`,
      `token=${encodeURIComponent(valid)}&path=/other`,
    ]) {
      expect((await preview(query)).status, query).toBe(401);
    }
    expect(staffSignedIn).not.toHaveBeenCalled();
    expect(enable).not.toHaveBeenCalled();
  });

  it("answers 401 without a staff session: the token alone shows nothing", async () => {
    staffSignedIn.mockResolvedValue(false);
    expect((await previewSigned("/")).status).toBe(401);
    expect(enable).not.toHaveBeenCalled();
  });

  it("hands Payload the request's headers (its cookie)", async () => {
    const request = new Request(
      `https://shop.example/next/preview?token=${encodeURIComponent(tokenFor("/"))}`,
      {
        headers: { cookie: "payload-token=abc" },
      },
    );
    await previewResponse(request, deps);
    expect(staffSignedIn.mock.calls[0]?.[0].get("cookie")).toBe("payload-token=abc");
  });

  it("answers 400 to a path that is not the shop's, and leaves Draft Mode off", async () => {
    for (const path of ["//evil.example", "https://evil.example", "/admin", "%2F%2Fevil.example"]) {
      const response = await previewSigned(path);
      expect(response.status, path).toBe(400);
    }
    expect(enable).not.toHaveBeenCalled();
  });

  it("is not cached anywhere", async () => {
    expect((await previewSigned("/")).headers.get("cache-control")).toBe("no-store");
  });

  it("trims whitespace around PREVIEW_SECRET consistently across sign and verify, and rejects blank secrets (MF-2)", async () => {
    const paddedToken = signPreviewToken("/us/about", `  ${SECRET}\n`, NOW);
    const response = await preview(`token=${encodeURIComponent(paddedToken)}`, {
      ...deps,
      secret: `\t${SECRET}  `,
    });
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("/us/about");
    expect(() => signPreviewToken("/us/about", "   ", NOW)).toThrow(/blank/i);
  });
});

describe("behind a proxy: the Host header, not request.url's (bug audit 2026-12-19, M14)", () => {
  // `/de-ch/…` is a preview path on the admin's host, and no page on `shop.ch`, its own domain.
  const domains = { ...deps, marketMap: async () => withDomains };
  const headers = { host: "shop.ch" };

  it("judges the preview's path on the asked host", async () => {
    const token = encodeURIComponent(tokenFor("/de-ch/about"));
    const request = new Request(`http://localhost:8000/next/preview?token=${token}`, { headers });
    expect((await previewResponse(request, domains)).status).toBe(400);
    expect(enable).not.toHaveBeenCalled();
  });

  it("judges the exit's path on the asked host", async () => {
    const request = new Request("http://localhost:8000/next/exit-preview?path=/de-ch/about", {
      method: "POST",
      headers,
    });
    const response = await exitPreviewResponse(request, domains);
    expect(response.headers.get("location")).toBe("/");
  });
});

describe("POST /next/exit-preview", () => {
  const exit = (body: string) =>
    exitPreviewResponse(
      new Request("https://shop.example/next/exit-preview", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body,
      }),
      deps,
    );

  it("turns Draft Mode off and answers 303 to the page", async () => {
    const response = await exit("path=%2Fus%2Fabout");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/us/about");
    expect(disable).toHaveBeenCalledOnce();
  });

  it("sends anything safeRedirect refuses to the home page, never off-site", async () => {
    for (const body of ["path=%2F%2Fevil.example", "path=https%3A%2F%2Fevil.example", ""]) {
      const response = await exit(body);
      expect(response.headers.get("location"), body).toBe("/");
    }
  });

  it("takes the path from the query string as well", async () => {
    const response = await exitPreviewResponse(
      new Request("https://shop.example/next/exit-preview?path=/ch/fr", { method: "POST" }),
      deps,
    );
    expect(response.headers.get("location")).toBe("/ch/fr");
  });
});
