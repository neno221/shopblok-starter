import { describe, expect, it } from "vitest";
import {
  seedAdminEmail,
  shouldSeedPayloadDemoContent,
  stagingPayloadSeedRefusal,
  stagingResultLine,
  unusablePassword,
} from "./staging";

// Staging's Production build on Vercel (D132, D133): `VERCEL_ENV=production` with `DEPLOY_ENV`.
const staging = {
  VERCEL_ENV: "production",
  DEPLOY_ENV: "staging",
  NODE_ENV: "production",
  SEED_ADMIN_EMAIL: " Owner@Example.com ",
  PAYLOAD_API_KEY: "payload-key",
  RESEND_API_KEY: "re_test",
  RESEND_FROM_EMAIL: "onboarding@resend.dev",
};

const production = {
  VERCEL_ENV: "production",
  DEPLOY_ENV: "production",
  NODE_ENV: "production",
  SEED_ADMIN_EMAIL: " Owner@Example.com ",
  PAYLOAD_API_KEY: "payload-key",
  RESEND_API_KEY: "re_live_standin",
  RESEND_FROM_EMAIL: "Shop <shop@example.com>",
};

describe("stagingPayloadSeedRefusal (M7 D148, 5; M9 T141, GO-LIVE step 0)", () => {
  it("runs in staging's and production's Production builds (without SEED_DEMO in production)", () => {
    expect(stagingPayloadSeedRefusal(staging)).toBeUndefined();
    expect(stagingPayloadSeedRefusal(production)).toBeUndefined();
    expect(stagingPayloadSeedRefusal({ ...production, SEED_DEMO: "false" })).toBeUndefined();
    expect(stagingPayloadSeedRefusal({ ...production, DEPLOY_ENV: "" })).toBeUndefined();
  });

  it("refuses SEED_DEMO, local SMTP, and resend.dev in production, plus development, previews, and bad DEPLOY_ENV", () => {
    expect(stagingPayloadSeedRefusal({ ...production, SEED_DEMO: "true" })).toMatch(/SEED_DEMO/);
    expect(
      stagingPayloadSeedRefusal({
        ...production,
        RESEND_API_KEY: "",
        SMTP_HOST: "localhost",
      }),
    ).toMatch(/Resend/);
    expect(
      stagingPayloadSeedRefusal({ ...production, RESEND_FROM_EMAIL: "onboarding@resend.dev" }),
    ).toMatch(/resend\.dev/);
    expect(stagingPayloadSeedRefusal({ NODE_ENV: "development" })).toMatch(/deployment only/);
    expect(stagingPayloadSeedRefusal({ ...staging, VERCEL_ENV: "preview" })).toMatch(/preview/);
    expect(stagingPayloadSeedRefusal({ ...production, VERCEL_ENV: "preview" })).toMatch(/preview/);
    expect(stagingPayloadSeedRefusal({ ...staging, DEPLOY_ENV: "Staging" })).toMatch(/DEPLOY_ENV/);
  });

  it("seeds Payload demo content on staging only, never in production", () => {
    expect(shouldSeedPayloadDemoContent(staging)).toBe(true);
    expect(shouldSeedPayloadDemoContent(production)).toBe(false);
    expect(shouldSeedPayloadDemoContent({ NODE_ENV: "development" })).toBe(false);
  });

  it("refuses without an address or the integrations key", () => {
    expect(stagingPayloadSeedRefusal({ ...staging, SEED_ADMIN_EMAIL: "owner" })).toMatch(
      /SEED_ADMIN_EMAIL/,
    );
    expect(stagingPayloadSeedRefusal({ ...staging, PAYLOAD_API_KEY: " " })).toMatch(
      /PAYLOAD_API_KEY/,
    );
  });

  it("refuses without an e-mail adapter, which would print the reset token in the log", () => {
    expect(stagingPayloadSeedRefusal({ ...staging, RESEND_API_KEY: "" })).toMatch(/token/);
    // Mailpit is an adapter: a local check of the staging seed sends its e-mail there.
    expect(
      stagingPayloadSeedRefusal({ ...staging, RESEND_API_KEY: "", SMTP_HOST: "localhost" }),
    ).toBeUndefined();
  });

  it("reads the address trimmed and lowercased", () => {
    expect(seedAdminEmail(staging)).toBe("owner@example.com");
  });
});

describe("the seed's secrets", () => {
  it("makes a long random password, a new one each time", () => {
    const first = unusablePassword();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(unusablePassword()).not.toBe(first);
  });

  it("prints the outcomes only, including content: 'skipped' in production", () => {
    const line = stagingResultLine({
      admin: "created",
      integration: "created",
      content: { created: 3, updated: 0, unchanged: 1, kept: 0 },
    });
    expect(JSON.parse(line)).toEqual({
      seedStagingPayload: {
        admin: "created",
        integration: "created",
        content: { created: 3, updated: 0, unchanged: 1, kept: 0 },
      },
    });
    expect(line).not.toMatch(/@|payload-key|re_test/);

    const prodLine = stagingResultLine({
      admin: "created",
      integration: "created",
      content: "skipped",
    });
    expect(JSON.parse(prodLine)).toEqual({
      seedStagingPayload: {
        admin: "created",
        integration: "created",
        content: "skipped",
      },
    });
  });
});
