import {
  adminEmail,
  emailFilter,
  inviteAction,
  resultLine,
  shouldSeedDemo,
  stagingSeedRefusal,
} from "../staging-seed";

const now = new Date("2026-11-26T12:00:00Z");
const later = "2026-11-27T12:00:00Z";
const earlier = "2026-11-25T12:00:00Z";
const staging = {
  DEPLOY_ENV: "staging",
  NODE_ENV: "production",
  SEED_ADMIN_EMAIL: "Owner@Example.com",
  RESEND_API_KEY: "re_test",
  RESEND_FROM_EMAIL: "onboarding@resend.dev",
};
const production = {
  DEPLOY_ENV: "production",
  NODE_ENV: "production",
  SEED_ADMIN_EMAIL: "Owner@Example.com",
  RESEND_API_KEY: "re_live_standin",
  RESEND_FROM_EMAIL: "Shop <shop@example.com>",
};

describe("stagingSeedRefusal (M7 D148, 5; M9 T141, GO-LIVE step 0)", () => {
  it("runs on staging and production (without SEED_DEMO) with a verified sender and address", () => {
    expect(stagingSeedRefusal(staging)).toBeUndefined();
    expect(stagingSeedRefusal({ ...staging, SEED_DEMO: "true" })).toBeUndefined();
    expect(stagingSeedRefusal(production)).toBeUndefined();
    expect(stagingSeedRefusal({ ...production, SEED_DEMO: "false" })).toBeUndefined();
  });

  it("refuses SEED_DEMO and resend.dev test sender in production, development, bad DEPLOY_ENV, and missing address", () => {
    expect(stagingSeedRefusal({ ...production, SEED_DEMO: "true" })).toMatch(/SEED_DEMO/);
    expect(stagingSeedRefusal({ ...production, SEED_DEMO: "1" })).toMatch(/SEED_DEMO/);
    expect(
      stagingSeedRefusal({ ...production, RESEND_FROM_EMAIL: "Shop <onboarding@resend.dev>" }),
    ).toMatch(/resend\.dev/);
    expect(stagingSeedRefusal({ NODE_ENV: "development" })).toMatch(/deployment only/);
    expect(stagingSeedRefusal({ ...staging, DEPLOY_ENV: "Staging" })).toMatch(/DEPLOY_ENV/);
    expect(stagingSeedRefusal({ ...staging, SEED_ADMIN_EMAIL: "not-an-address" })).toMatch(
      /SEED_ADMIN_EMAIL/,
    );
  });

  it("only enables demo seeding on staging with SEED_DEMO=true, never in production", () => {
    expect(shouldSeedDemo({ ...staging, SEED_DEMO: "true" })).toBe(true);
    expect(shouldSeedDemo(staging)).toBe(false);
    expect(shouldSeedDemo({ ...production, SEED_DEMO: "true" })).toBe(false);
    expect(shouldSeedDemo(production)).toBe(false);
  });

  it("refuses without Resend, which would print the invite's token in the log", () => {
    expect(stagingSeedRefusal({ ...staging, RESEND_API_KEY: "" })).toMatch(/token/);
  });

  it("reads the address trimmed and lowercased", () => {
    expect(adminEmail({ SEED_ADMIN_EMAIL: "  Owner@Example.com " })).toBe("owner@example.com");
  });
});

describe("emailFilter", () => {
  it("matches the address in any case, and escapes LIKE's wildcards", () => {
    expect(emailFilter("owner@example.com")).toEqual({ email: { $ilike: "owner@example.com" } });
    expect(emailFilter("first_last%1@example.com")).toEqual({
      email: { $ilike: "first\\_last\\%1@example.com" },
    });
  });
});

describe("inviteAction", () => {
  const email = "owner@example.com";

  it("creates an invite on the first run", () => {
    expect(inviteAction({ email, userEmails: [], invites: [], now })).toEqual({ action: "create" });
  });

  it("re-sends the open invite on a second run (the e-mail's idempotency key keeps it to one)", () => {
    const invites = [{ id: "inv_1", email, accepted: false, expires_at: later }];
    expect(inviteAction({ email, userEmails: [], invites, now })).toEqual({
      action: "send",
      inviteId: "inv_1",
    });
  });

  it("refreshes an expired invite, and picks the newest open one", () => {
    const invites = [
      { id: "inv_old", email, accepted: false, expires_at: "2026-11-01T00:00:00Z" },
      { id: "inv_new", email: "OWNER@example.com", accepted: false, expires_at: earlier },
    ];
    expect(inviteAction({ email, userEmails: [], invites, now })).toEqual({
      action: "refresh",
      inviteId: "inv_new",
    });
  });

  it("does nothing once the address is a user, and ignores accepted invites", () => {
    expect(
      inviteAction({ email, userEmails: ["Owner@example.com"], invites: [], now }).action,
    ).toBe("user-exists");
    const accepted = [{ id: "inv_1", email, accepted: true, expires_at: later }];
    expect(inviteAction({ email, userEmails: [], invites: accepted, now }).action).toBe("create");
  });
});

describe("resultLine", () => {
  it("is one JSON line with the outcomes and the public key, and nothing else", () => {
    const line = resultLine({ demo: "seeded", invite: "create", publishableKey: "pk_abc" });
    expect(JSON.parse(line)).toEqual({
      seedStaging: { demo: "seeded", invite: "create", publishableKey: "pk_abc" },
    });
    expect(line).not.toContain("\n");
  });
});
