import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLIENT_HEADER,
  clientHeader,
  clientSignature,
  e2eClientIpAllowed,
  normalizeIp,
  signedClientHeader,
  visitorAddress,
} from "./client-signature";

const headersOf = (entries: Record<string, string>) => new Headers(entries);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("clientSignature (M7 D142)", () => {
  // The same vector as the backend's `signature.unit.spec.ts`: the two copies of the scheme agree.
  it("matches the backend's vector", () => {
    const input = {
      address: "203.0.113.7",
      time: 1764170000,
      method: "post",
      path: "/store/carts/cart_1/complete",
    };
    expect(clientSignature("vector-secret", input)).toBe(
      "5bd5e694c290ba6dd227990c58be2ffe98853165c6d87b5f14d57cc9b1bb2d89",
    );
    expect(clientHeader("vector-secret", input)).toBe(
      "v1;203.0.113.7;1764170000;5bd5e694c290ba6dd227990c58be2ffe98853165c6d87b5f14d57cc9b1bb2d89",
    );
  });

  it("binds the method and the path", () => {
    const base = { address: "203.0.113.7", time: 1764170000, method: "POST", path: "/store/carts" };
    const signature = clientSignature("s", base);
    expect(clientSignature("s", { ...base, method: "GET" })).not.toBe(signature);
    expect(clientSignature("s", { ...base, path: "/store/carts/x" })).not.toBe(signature);
    expect(clientSignature("s", { ...base, address: "203.0.113.8" })).not.toBe(signature);
  });
});

describe("visitorAddress (M7 D142)", () => {
  it("is 127.0.0.1 on a PC, whatever the request says", () => {
    expect(visitorAddress(headersOf({ "x-forwarded-for": "203.0.113.7" }), {})).toBe("127.0.0.1");
    expect(visitorAddress(headersOf({ "x-e2e-client-ip": "203.0.113.7" }), {})).toBe("127.0.0.1");
  });

  it("takes CI's test header only with E2E_TEST_ROUTES and no deployment", () => {
    const named = headersOf({ "x-e2e-client-ip": "203.0.113.7" });
    expect(visitorAddress(named, { E2E_TEST_ROUTES: "true" })).toBe("203.0.113.7");
    expect(
      visitorAddress(headersOf({ "x-e2e-client-ip": "nope" }), { E2E_TEST_ROUTES: "true" }),
    ).toBe("127.0.0.1");
    expect(e2eClientIpAllowed({ E2E_TEST_ROUTES: "true", DEPLOY_ENV: "staging" })).toBe(false);
    expect(visitorAddress(named, { E2E_TEST_ROUTES: "true", DEPLOY_ENV: "staging" })).toBe(
      "127.0.0.1",
    );
    expect(e2eClientIpAllowed({ E2E_TEST_ROUTES: "true", VERCEL_ENV: "preview" })).toBe(false);
  });

  it("on Vercel, trusts only x-real-ip and never falls back to client-spoofable x-forwarded-for (SEC-05)", () => {
    const vercel = { VERCEL_ENV: "production", E2E_TEST_ROUTES: "true" };
    expect(
      visitorAddress(
        headersOf({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" }),
        vercel,
      ),
    ).toBe("203.0.113.7");
    expect(visitorAddress(headersOf({ "x-real-ip": "2001:db8::1" }), vercel)).toBe("2001:db8::1");
    // Missing x-real-ip never falls back to x-forwarded-for[0].
    expect(visitorAddress(headersOf({ "x-forwarded-for": "2001:db8::1, 10.0.0.1" }), vercel)).toBe(
      undefined,
    );
    // The test header never counts there, and no address is no address.
    expect(visitorAddress(headersOf({ "x-e2e-client-ip": "203.0.113.7" }), vercel)).toBe(undefined);
  });

  it("off Vercel, supports TRUSTED_PROXY_HEADER and right-anchored TRUSTED_PROXY_HOPS (SEC-05)", () => {
    // Explicit single-IP proxy header (e.g. Cloudflare / custom nginx).
    expect(
      visitorAddress(
        headersOf({ "cf-connecting-ip": "198.51.100.9", "x-forwarded-for": "203.0.113.1" }),
        { TRUSTED_PROXY_HEADER: "cf-connecting-ip" },
      ),
    ).toBe("198.51.100.9");
    expect(
      visitorAddress(headersOf({ "cf-connecting-ip": "198.51.100.9, 10.0.0.1" }), {
        TRUSTED_PROXY_HEADER: "cf-connecting-ip",
      }),
    ).toBe(undefined);
    expect(visitorAddress(headersOf({}), { TRUSTED_PROXY_HEADER: "cf-connecting-ip" })).toBe(
      undefined,
    );

    // Right-anchored hop count over X-Forwarded-For: spoofed leftmost values are ignored.
    const xff = headersOf({ "x-forwarded-for": "1.2.3.4, 203.0.113.42, 10.0.0.2" });
    expect(visitorAddress(xff, { TRUSTED_PROXY_HOPS: "1" })).toBe("10.0.0.2");
    expect(visitorAddress(xff, { TRUSTED_PROXY_HOPS: "2" })).toBe("203.0.113.42");
    expect(visitorAddress(xff, { TRUSTED_PROXY_HOPS: "4" })).toBe(undefined);
    expect(visitorAddress(xff, { TRUSTED_PROXY_HOPS: "0" })).toBe(undefined);
    expect(visitorAddress(headersOf({}), { TRUSTED_PROXY_HOPS: "1" })).toBe(undefined);
  });

  it("normalizes bracketed IPv6 and ip:port values while rejecting invalid ports (MF-4)", () => {
    expect(normalizeIp("  [2001:db8::1]  ")).toBe("2001:db8::1");
    expect(normalizeIp("[2001:db8::1]:443")).toBe("2001:db8::1");
    expect(normalizeIp("203.0.113.7:12345")).toBe("203.0.113.7");
    expect(normalizeIp(" 203.0.113.7 ")).toBe("203.0.113.7");

    for (const bad of [
      "",
      "   ",
      "[2001:db8::1]:0",
      "[2001:db8::1]:70000",
      "[2001:db8::1]:abc",
      "[2001:db8::1]:0443",
      "203.0.113.7:0",
      "203.0.113.7:70000",
      "203.0.113.7:abc",
      "203.0.113.7:080",
      "[203.0.113.7]:443",
    ]) {
      expect(normalizeIp(bad), bad).toBe(undefined);
    }

    expect(
      visitorAddress(
        headersOf({ "x-forwarded-for": "1.2.3.4, [2001:db8::1]:443, 10.0.0.2:8080" }),
        {
          TRUSTED_PROXY_HOPS: "2",
        },
      ),
    ).toBe("2001:db8::1");
    expect(
      visitorAddress(headersOf({ "cf-connecting-ip": "203.0.113.7:12345" }), {
        TRUSTED_PROXY_HEADER: "cf-connecting-ip",
      }),
    ).toBe("203.0.113.7");
  });
});

describe("signedClientHeader (M7 D142)", () => {
  it("is nothing without the secret", () => {
    expect(signedClientHeader({ method: "GET", path: "/store/regions" }, undefined, {})).toBe(
      undefined,
    );
  });

  it("signs a call with no visitor as `server`, and a visitor's for their address", () => {
    const source = { STOREFRONT_SIGNING_SECRET: "s" };
    const call = { method: "POST", path: "/shopblok/rate-limit" };
    const server = signedClientHeader(call, undefined, source)!.split(";");
    expect([server[0], server[1]]).toEqual(["v1", "server"]);
    expect(server[3]).toBe(
      clientSignature("s", { address: "server", time: Number(server[2]), ...call }),
    );
    const visitor = signedClientHeader(call, headersOf({}), source)!.split(";");
    expect(visitor[1]).toBe("127.0.0.1");
    expect(Math.abs(Number(visitor[2]) - Date.now() / 1000)).toBeLessThan(5);
    expect(CLIENT_HEADER).toBe("x-shopblok-client");
  });

  it("goes unsigned on Vercel when Vercel names no address", () => {
    const source = { STOREFRONT_SIGNING_SECRET: "s", VERCEL_ENV: "production" };
    expect(signedClientHeader({ method: "GET", path: "/store" }, headersOf({}), source)).toBe(
      undefined,
    );
  });
});
