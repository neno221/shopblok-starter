import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { main, readAppEnv } from "../doctor.ts";
import type { Report } from "./report.ts";
import { corsXml, withAdminOrigins } from "./s3.ts";

type RouteHandler = (req: IncomingMessage, body: string, res: ServerResponse) => void;

async function startServer(
  handler: RouteHandler,
): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => {
      handler(req, Buffer.concat(chunks).toString("utf8"), res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Expected ephemeral TCP port");
  }
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

const tempDirs: string[] = [];
const servers: { close: () => Promise<void> }[] = [];

afterEach(async () => {
  while (servers.length > 0) {
    await servers.pop()!.close();
  }
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function makeTempRoot(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "shopblok-doctor-test-"));
  tempDirs.push(dir);
  return dir;
}

describe("doctor CLI", () => {
  it("passes --app=storefront --strict --online when Medusa offers pp_stripe_stripe, and skips loadExports for backend and offline runs", async () => {
    const root = makeTempRoot();
    const medusa = await startServer((req, _body, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/health") return sendJson(res, 200, { status: "ok" });
      if (url.pathname === "/store/regions") {
        return sendJson(res, 200, {
          count: 1,
          offset: 0,
          limit: 100,
          regions: [
            {
              id: "reg_eu",
              name: "Europe",
              currency_code: "eur",
              countries: [{ iso_2: "de" }],
            },
          ],
        });
      }
      if (url.pathname === "/store/locales") {
        return sendJson(res, 200, { locales: [{ code: "en-US", name: "English" }] });
      }
      if (url.pathname === "/store/reviews") {
        return sendJson(res, 200, { reviews: [], count: 0 });
      }
      if (url.pathname === "/shopblok/wishlist-health") {
        return sendJson(res, 200, { ok: true, tables: ["wishlist", "wishlist_item"] });
      }
      if (url.pathname === "/store/payment-providers") {
        return sendJson(res, 200, {
          payment_providers: [{ id: "pp_stripe_stripe" }, { id: "pp_system_default" }],
        });
      }
      if (url.pathname === "/store/search") {
        return sendJson(res, 200, {
          results: [{ facets: { min_price_eur: { type: "stats" } } }],
        });
      }
      return sendJson(res, 404, { error: `Unexpected ${url.pathname}` });
    });
    servers.push(medusa);

    const loadExportsSpy = vi.fn(async () => ({
      exports: {
        SUPPORTED_CURRENCIES: ["eur"],
        MARKET_REGIONS: {
          Europe: { currency_code: "eur", countries: ["de"], locales: ["en-US"] },
        },
        SUPPORTED_LOCALES: ["en-US"],
      },
    }));

    const storefrontLines: string[] = [];
    const storefrontCode = await main(["--app=storefront", "--strict", "--online", "--json"], {
      root,
      env: {
        PAYLOAD_DATABASE_URL: "postgres://u:p@127.0.0.1:5432/payload",
        PAYLOAD_SECRET: "p",
        PREVIEW_SECRET: "v",
        CRON_SECRET: "r",
        STOREFRONT_SIGNING_SECRET: "g",
        MEDUSA_BACKEND_URL: medusa.url,
        NEXT_PUBLIC_BASE_URL: "http://127.0.0.1:8000",
        NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY: "pk_0123",
        NEXT_PUBLIC_STRIPE_KEY: "pk_test_123",
      },
      inspect: async () => [],
      loadExports: loadExportsSpy,
      log: (line) => storefrontLines.push(line),
    });

    const storefrontReport = JSON.parse(storefrontLines.join("\n")) as Report;
    expect(
      storefrontReport.checks.filter(
        (c) => c.level === "error" || (c.level === "warn" && !c.byHand),
      ),
    ).toEqual([]);
    expect(storefrontCode).toBe(0);
    expect(storefrontReport.checks.find((c) => c.id === "stripe-regions")).toBeUndefined();
    expect(loadExportsSpy).toHaveBeenCalledTimes(1);

    loadExportsSpy.mockClear();

    // Without --app=storefront and with backend Stripe keys unset, stripeRegionsCheck fails on pp_stripe_stripe.
    const unifiedLines: string[] = [];
    const unifiedCode = await main(["--strict", "--online", "--json"], {
      root,
      env: {
        DATABASE_URL: "postgres://u:p@127.0.0.1:5432/medusa",
        REDIS_URL: "redis://127.0.0.1:6380",
        JWT_SECRET: "j",
        COOKIE_SECRET: "c",
        AUTH_MFA_ENCRYPTION_KEY: "m",
        PAYLOAD_API_KEY: "k",
        PAYLOAD_SERVER_URL: "http://127.0.0.1:8000",
        PAYLOAD_DATABASE_URL: "postgres://u:p@127.0.0.1:5432/payload",
        PAYLOAD_SECRET: "p",
        PREVIEW_SECRET: "v",
        CRON_SECRET: "r",
        STOREFRONT_SIGNING_SECRET: "g",
        MEDUSA_BACKEND_URL: medusa.url,
        NEXT_PUBLIC_BASE_URL: "http://127.0.0.1:8000",
        NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY: "pk_0123",
      },
      inspect: async () => [],
      loadExports: loadExportsSpy,
      readMarketsExec: async () => ({ skipped: true }),
      log: (line) => unifiedLines.push(line),
    });
    const unifiedReport = JSON.parse(unifiedLines.join("\n")) as Report;
    expect(unifiedCode).toBe(1);
    expect(unifiedReport.checks.find((c) => c.id === "stripe-regions")).toMatchObject({
      level: "error",
    });

    loadExportsSpy.mockClear();

    // Backend-only and offline runs must never attempt to load backend markets.ts.
    await main(["--app=backend", "--online", "--json"], {
      root,
      env: {
        DATABASE_URL: "postgres://u:p@127.0.0.1:5432/medusa",
        REDIS_URL: "redis://127.0.0.1:6380",
        JWT_SECRET: "j",
        COOKIE_SECRET: "c",
        AUTH_MFA_ENCRYPTION_KEY: "m",
      },
      inspect: async () => [],
      loadExports: loadExportsSpy,
      readMarketsExec: async () => ({ skipped: true }),
      log: () => {},
    });
    await main(["--json"], {
      root,
      env: {},
      inspect: async () => [],
      loadExports: loadExportsSpy,
      readMarketsExec: async () => ({ skipped: true }),
      log: () => {},
    });
    expect(loadExportsSpy).not.toHaveBeenCalled();
  });

  it("paginates Medusa /store/regions and Stripe webhook_endpoints and payment_method_domains end-to-end", async () => {
    const root = makeTempRoot();
    const allRegions = Array.from({ length: 101 }, (_, idx) => ({
      id: `reg_${idx}`,
      name: `Region ${idx}`,
      currency_code: "eur",
      countries: idx === 100 ? [{ iso_2: "fr" }] : [{ iso_2: "de" }],
    }));

    const regionOffsets: string[] = [];
    const webhookCursors: (string | null)[] = [];
    const domainCursors: (string | null)[] = [];

    const medusa = await startServer((req, _body, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/health") return sendJson(res, 200, { status: "ok" });
      if (url.pathname === "/store/regions") {
        const offset = Number(url.searchParams.get("offset") ?? "0");
        const limit = Number(url.searchParams.get("limit") ?? "100");
        regionOffsets.push(String(offset));
        return sendJson(res, 200, {
          count: allRegions.length,
          offset,
          limit,
          regions: allRegions.slice(offset, offset + limit),
        });
      }
      if (url.pathname === "/store/locales") {
        return sendJson(res, 200, { locales: [{ code: "en-US", name: "English" }] });
      }
      if (url.pathname === "/store/reviews") {
        return sendJson(res, 200, { reviews: [], count: 0 });
      }
      if (url.pathname === "/shopblok/wishlist-health") {
        return sendJson(res, 200, { ok: true, tables: ["wishlist", "wishlist_item"] });
      }
      if (url.pathname === "/store/markets") {
        return sendJson(res, 200, {
          markets: {
            countries: [{ enabled: true, domain: "fr.example.com" }],
          },
        });
      }
      if (url.pathname === "/store/payment-providers") {
        return sendJson(res, 200, {
          payment_providers: [{ id: "pp_stripe_stripe" }],
        });
      }
      if (url.pathname === "/store/search") {
        return sendJson(res, 200, {
          results: [{ facets: { min_price_eur: { type: "stats" } } }],
        });
      }
      return sendJson(res, 404, {});
    });
    servers.push(medusa);

    const stripe = await startServer((req, _body, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/v1/account") {
        return sendJson(res, 200, { country: "US" });
      }
      if (url.pathname === "/v1/webhook_endpoints") {
        const after = url.searchParams.get("starting_after");
        webhookCursors.push(after);
        if (!after) {
          return sendJson(res, 200, {
            object: "list",
            has_more: true,
            data: [
              {
                id: "we_1",
                url: "https://other.example.com/hooks/payment/stripe_stripe",
                status: "enabled",
                enabled_events: ["*"],
              },
            ],
          });
        }
        return sendJson(res, 200, {
          object: "list",
          has_more: false,
          data: [
            {
              id: "we_2",
              url: `${medusa.url}/hooks/payment/stripe_stripe`,
              status: "enabled",
              enabled_events: ["*"],
            },
          ],
        });
      }
      if (url.pathname === "/v1/payment_method_domains") {
        const after = url.searchParams.get("starting_after");
        domainCursors.push(after);
        if (!after) {
          return sendJson(res, 200, {
            object: "list",
            has_more: true,
            data: [{ id: "pmd_1", domain_name: "shop.example.com", enabled: true }],
          });
        }
        return sendJson(res, 200, {
          object: "list",
          has_more: false,
          data: [{ id: "pmd_2", domain_name: "fr.example.com", enabled: true }],
        });
      }
      return sendJson(res, 404, {});
    });
    servers.push(stripe);

    const lines: string[] = [];
    await main(["--online", "--json"], {
      root,
      env: {
        DEPLOY_ENV: "production",
        DATABASE_URL: "postgres://u:p@127.0.0.1:5432/medusa",
        REDIS_URL: "redis://127.0.0.1:6380",
        JWT_SECRET: "j",
        COOKIE_SECRET: "c",
        AUTH_MFA_ENCRYPTION_KEY: "m",
        PAYLOAD_API_KEY: "k",
        PAYLOAD_SERVER_URL: "https://shop.example.com",
        PAYLOAD_DATABASE_URL: "postgres://u:p@db.neon.tech:5432/payload?sslmode=verify-full",
        PAYLOAD_SECRET: "p",
        PREVIEW_SECRET: "v",
        CRON_SECRET: "r",
        STOREFRONT_SIGNING_SECRET: "g",
        MEDUSA_BACKEND_URL: medusa.url,
        NEXT_PUBLIC_BASE_URL: "https://shop.example.com",
        NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY: "pk_0123",
        STRIPE_API_KEY: "sk_test_123",
        STRIPE_WEBHOOK_SECRET: "whsec_123",
        NEXT_PUBLIC_STRIPE_KEY: "pk_test_123",
        STRIPE_BASE_URL: stripe.url,
      },
      inspect: async () => [],
      loadExports: async () => ({
        exports: {
          SUPPORTED_CURRENCIES: ["eur"],
          MARKET_REGIONS: {
            Europe: { currency_code: "eur", countries: ["de", "fr"], locales: ["en-US"] },
          },
          SUPPORTED_LOCALES: ["en-US"],
        },
      }),
      readMarketsExec: async () => ({ skipped: true }),
      log: (line) => lines.push(line),
    });

    const report = JSON.parse(lines.join("\n")) as Report;
    expect(regionOffsets).toContain("0");
    expect(regionOffsets).toContain("100");
    expect(webhookCursors).toEqual([null, "we_1"]);
    expect(domainCursors).toEqual([null, "pmd_1"]);
    expect(report.checks.find((c) => c.id === "stripe-regions")).toMatchObject({
      level: "ok",
      message: "every region offers Stripe (101).",
    });
    expect(report.checks.find((c) => c.id === "stripe-webhook")?.level).toBe("ok");
    expect(report.checks.find((c) => c.id === "stripe-domains")?.level).toBe("ok");
  });
});

describe("the variables doctor loads", () => {
  // Names read from the process's own environment, never from an app's.
  const processOnly = ["DOCTOR_MEDUSA_DIR", "STRIPE_BASE_URL", "RESEND_BASE_URL"];

  // A check that reads a variable `readAppEnv` leaves out always sees it unset. Literal names only:
  // the computed ones come from the tables of keys, which are loaded as such.
  it("include every one that doctor and its checks read by name", () => {
    const sources = [
      "../doctor.ts",
      "doctor-checks.ts",
      "doctor-services.ts",
      "markets-check.ts",
      "r2-checks.ts",
      "rate-limit-checks.ts",
      "stripe-checks.ts",
    ].map((file) => readFileSync(path.join(import.meta.dirname, file), "utf8"));
    const patterns = [
      /\b(?:env|envs\.backend|envs\.storefront|envs\[\w+\])\??\.([A-Z][A-Z0-9_]+)/g,
      /\b(?:isSet|value)\([^()"]*, "([A-Z][A-Z0-9_]+)"\)/g,
    ];
    const read = new Set(
      sources.flatMap((source) =>
        patterns.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[1]!)),
      ),
    );
    const loaded = new Set(Object.keys(readAppEnv("", {})));
    expect(read).toContain("MEDUSA_FF_CACHING");
    expect([...read].filter((name) => !loaded.has(name) && !processOnly.includes(name))).toEqual(
      [],
    );
  });

  it("checks R2's CORS against the address Vercel gives a deployment without NEXT_PUBLIC_BASE_URL", async () => {
    const r2 = await startServer((req, _body, res) => {
      const cors = new URL(req.url ?? "/", "http://127.0.0.1").searchParams.has("cors");
      res.writeHead(200, { "content-type": "application/xml" });
      res.end(cors ? corsXml(withAdminOrigins([], ["https://shop.vercel.app"]).rules) : "<x/>");
    });
    servers.push(r2);
    const lines: string[] = [];
    await main(["--app=storefront", "--online", "--json"], {
      root: makeTempRoot(),
      env: {
        VERCEL: "1",
        VERCEL_ENV: "production",
        VERCEL_PROJECT_PRODUCTION_URL: "shop.vercel.app",
        MEDUSA_BACKEND_URL: r2.url,
        S3_ENDPOINT: r2.url,
        S3_ACCESS_KEY_ID: "id",
        S3_SECRET_ACCESS_KEY: "secret",
        S3_BUCKET: "shop",
        S3_PUBLIC_URL: "https://media.example.com",
      },
      inspect: async () => [],
      log: (line) => lines.push(line),
    });
    const report = JSON.parse(lines.join("\n")) as Report;
    expect(report.checks.find((c) => c.id === "r2-cors")).toMatchObject({ level: "ok" });
  });
});
