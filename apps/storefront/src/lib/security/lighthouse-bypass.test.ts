import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const bypass = require("../../../lighthouse-bypass.cjs") as {
  compileBypassPattern: (raw: string | undefined) => RegExp | null;
  trusted: (hostname: string, env?: Record<string, string | undefined>) => boolean;
  hasBypassCookie: (
    cookies: { name: string; value: string; domain: string }[],
    hostname: string,
  ) => boolean;
};

describe("lighthouse-bypass.cjs hardening (M9 T140, SEC-22)", () => {
  it("compiles narrow host patterns and rejects invalid, ReDoS, dot-wildcard, and foreign-matching patterns", () => {
    const valid = bypass.compileBypassPattern("shopblok-[a-z0-9-]+-acme\\.vercel\\.app");
    expect(valid).not.toBeNull();
    expect(valid?.test("shopblok-git-main-acme.vercel.app")).toBe(true);
    expect(valid?.test("evil.vercel.app")).toBe(false);

    const plus = String.fromCharCode(43);
    const nestedShallow = ["(a", `${plus})`, plus, String.raw`\.vercel\.app`].join("");
    const nestedDeep = ["((a)", `${plus})`, plus, String.raw`\.vercel\.app`].join("");
    const nestedOuter = ["((a", `${plus}))`, plus, String.raw`\.vercel\.app`].join("");

    for (const bad of [
      "",
      "   ",
      "(unclosed",
      nestedShallow,
      nestedDeep,
      nestedOuter,
      "shopblok-.*\\.vercel\\.app",
      "shopblok-.+\\.vercel\\.app",
      "[a-z0-9-]+\\.vercel\\.app",
      "a".repeat(257),
    ]) {
      expect(bypass.compileBypassPattern(bad), bad).toBeNull();
    }
  });

  it("trusts hosts via LHCI_BYPASS_HOSTS or validated LHCI_BYPASS_PATTERN only", () => {
    const env = {
      LHCI_BYPASS_HOSTS: "shopblok.vercel.app, shopblok-ch.vercel.app",
      LHCI_BYPASS_PATTERN: "shopblok-[a-z0-9-]+-acme\\.vercel\\.app",
    };
    expect(bypass.trusted("shopblok.vercel.app", env)).toBe(true);
    expect(bypass.trusted("SHOPBLOK-CH.VERCEL.APP", env)).toBe(true);
    expect(bypass.trusted("shopblok-pr-1-acme.vercel.app", env)).toBe(true);
    expect(bypass.trusted("evil.vercel.app", env)).toBe(false);
    expect(
      bypass.trusted("evil.vercel.app", {
        LHCI_BYPASS_PATTERN: ".*\\.vercel\\.app",
      }),
    ).toBe(false);
  });

  it("checks specifically for a non-empty _vercel_jwt cookie scoped to the target hostname", () => {
    expect(
      bypass.hasBypassCookie(
        [{ name: "other_cookie", value: "abc", domain: "shopblok.vercel.app" }],
        "shopblok.vercel.app",
      ),
    ).toBe(false);
    expect(
      bypass.hasBypassCookie(
        [{ name: "_vercel_jwt", value: "   ", domain: "shopblok.vercel.app" }],
        "shopblok.vercel.app",
      ),
    ).toBe(false);
    expect(
      bypass.hasBypassCookie(
        [{ name: "_vercel_jwt", value: "tok", domain: "other.vercel.app" }],
        "shopblok.vercel.app",
      ),
    ).toBe(false);
    for (const emptyDomain of ["", ".", "   "]) {
      expect(
        bypass.hasBypassCookie(
          [{ name: "_vercel_jwt", value: "tok", domain: emptyDomain }],
          "shopblok.vercel.app.",
        ),
        JSON.stringify(emptyDomain),
      ).toBe(false);
    }
    expect(
      bypass.hasBypassCookie(
        [{ name: "_vercel_jwt", value: "tok", domain: ".shopblok.vercel.app" }],
        "shopblok.vercel.app",
      ),
    ).toBe(true);
  });
});
