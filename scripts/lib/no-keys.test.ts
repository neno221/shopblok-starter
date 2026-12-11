import { describe, expect, it } from "vitest";
import { ALLOWED_FAKE_KEYS, describeFindings, findKeys, isBinary, maskKeys } from "./no-keys.ts";

// The keys below are built from parts, so this file itself never holds one for `pnpm check:keys`
// to find (but the allowed fake, which it must let through).
const fill = (n: number, chars = "aB3dE5gH7jK9mN1pQ") => chars.repeat(4).slice(0, n);
const key = (prefix: string, n = 24) => `${prefix}${fill(n)}`;

const hex = (n: number) => "0123456789abcdef".repeat(8).slice(0, n);
const kinds = (text: string) => findKeys("f.ts", text).map((f) => f.kind);

describe("findKeys", () => {
  it("finds each kind of key at its real length", () => {
    expect(kinds(`STRIPE_API_KEY=${key("sk_test_")}`)).toEqual(["stripe-secret"]);
    expect(kinds(`STRIPE_API_KEY=${key("sk_live_")}`)).toEqual(["stripe-secret"]);
    expect(kinds(`const k = "${key("rk_live_")}";`)).toEqual(["stripe-restricted"]);
    expect(kinds(`NEXT_PUBLIC_STRIPE_KEY=${key("pk_live_")}`)).toEqual(["stripe-publishable-live"]);
    expect(kinds(`STRIPE_WEBHOOK_SECRET=${key("whsec_", 32)}`)).toEqual(["stripe-webhook"]);
    expect(kinds(`RESEND_API_KEY=re_${fill(8)}_${fill(24)}`)).toEqual(["resend"]);
    // T97: a PostHog personal key; the project key (public) is not one.
    expect(kinds(`POSTHOG_PERSONAL=phx_${fill(40)}`)).toEqual(["posthog-personal"]);
    expect(kinds(`NEXT_PUBLIC_POSTHOG_KEY=phc_${fill(40)}`)).toEqual([]);
    expect(kinds(`id: ${"AKIA"}${"ABCDEFGHIJKLMNOP"}`)).toEqual(["aws-access-key"]);
    expect(kinds(`S3_SECRET_ACCESS_KEY=${hex(64)}`)).toEqual(["s3-key"]);
    expect(kinds(`  S3_ACCESS_KEY_ID: "${hex(32)}"`)).toEqual(["s3-key"]);
    expect(kinds(`R2_ADMIN_ACCESS_KEY_ID=${hex(32)}`)).toEqual(["s3-key"]);
    expect(kinds(`R2_ADMIN_SECRET_ACCESS_KEY=${hex(64)}`)).toEqual(["s3-key"]);
    expect(kinds(`STAGING_S3_ACCESS_KEY_ID=${hex(32)}`)).toEqual(["s3-key"]);
    expect(kinds(`STAGING_S3_SECRET_ACCESS_KEY=${hex(64)}`)).toEqual(["s3-key"]);
    expect(kinds(`PRODUCTION_S3_ACCESS_KEY_ID=${hex(32)}`)).toEqual(["s3-key"]);
    expect(kinds(`PRODUCTION_S3_SECRET_ACCESS_KEY=${hex(64)}`)).toEqual(["s3-key"]);
    expect(kinds(`BACKUP_S3_ACCESS_KEY_ID=${hex(32)}`)).toEqual(["s3-key"]);
    expect(kinds(`BACKUP_S3_SECRET_ACCESS_KEY=${hex(64)}`)).toEqual(["s3-key"]);
    expect(kinds(`BACKUP_ENCRYPTION_KEY=${hex(64)}`)).toEqual(["backup-encryption-key"]);
    expect(kinds(`BACKUP_ENCRYPTION_KEY=${hex(16)}`)).toEqual([]);
    expect(kinds(`PAYLOAD_API_KEY=${fill(24)}`)).toEqual(["payload-api-key"]);
    expect(
      kinds(
        "DATABASE_URL=postgresql://app:" + fill(16) + "@ep-prod.eu-central-1.aws.neon.tech/shop",
      ),
    ).toEqual(["db-uri"]);
    expect(kinds("REDIS_URL=rediss://default:" + fill(16) + "@redis.prod.cloud:6379")).toEqual([
      "db-uri",
    ]);
    expect(kinds(`${"-----BEGIN"} PRIVATE ${"KEY-----"}`)).toEqual(["pem-private-key"]);
    expect(kinds(`${"-----BEGIN"} RSA PRIVATE ${"KEY-----"}`)).toEqual(["pem-private-key"]);
  });

  it("ignores local/example DB URIs and short PAYLOAD_API_KEY placeholders", () => {
    for (const text of [
      "DATABASE_URL=postgres://postgres:postgres@localhost:15432/shop",
      "DATABASE_URL=postgresql://app:localpassword@127.0.0.1:5432/shop",
      "REDIS_URL=redis://:localpassword@redis.railway.internal:6379",
      "DATABASE_URL=postgresql://u:longpassword123@db.example.com:5432/shop",
      "PAYLOAD_API_KEY=payload-key",
      "PAYLOAD_API_KEY:fedcba9876543210",
    ]) {
      expect(kinds(text), text).toEqual([]);
    }
  });

  it("finds R2's hex keys only as the value of their own names", () => {
    for (const text of [
      "S3_SECRET_ACCESS_KEY=",
      "S3_ACCESS_KEY_ID=",
      "S3_ACCESS_KEY_ID: ${{ secrets.S3_ACCESS_KEY_ID }}",
      `checksum=${hex(64)}`,
      `MY_S3_SECRET_ACCESS_KEY=${hex(64)}`,
      `S3_SECRET_ACCESS_KEY=${hex(12)}`,
    ]) {
      expect(kinds(text), text).toEqual([]);
    }
  });

  it("finds two keys on one line, and gives the line", () => {
    const text = `one\nA=${key("sk_test_")} B=${key("whsec_")}\n`;
    expect(findKeys("x/.env", text)).toEqual([
      { file: "x/.env", line: 2, kind: "stripe-secret", name: "Stripe secret key" },
      { file: "x/.env", line: 2, kind: "stripe-webhook", name: "Stripe webhook signing secret" },
    ]);
  });

  it("ignores identifiers that end in a prefix, short placeholders and Stripe's publishable test key", () => {
    for (const text of [
      `task_test_${fill(24)}`,
      `desk_live_${fill(24)}`,
      `store_${fill(24)}`,
      `are_${fill(24)}`,
      `fire_${fill(24)}`,
      "sk_test_… and pk_live_… in the docs",
      "STRIPE_API_KEY: sk_live_fake",
      "re_x and whsec_x",
      `NEXT_PUBLIC_STRIPE_KEY=${key("pk_test_")}`,
      `XAKIA${"ABCDEFGHIJKLMNOP"}`,
      `AKIA${"ABCDEFGHIJKLMNOPQ"}`,
      "pnpm-lock: sha512-ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij==",
    ]) {
      expect(kinds(text), text).toEqual([]);
    }
  });

  it("lets the allowed fakes through, and only those", () => {
    const [fake] = [...ALLOWED_FAKE_KEYS];
    expect(fake).toBeDefined();
    expect(kinds(`STRIPE_API_KEY=${fake}`)).toEqual([]);
    expect(kinds(`STRIPE_API_KEY=${fake}1`)).toEqual(["stripe-secret"]);
  });

  it("never puts the key into what it prints", () => {
    const secret = key("sk_live_");
    const lines = describeFindings(findKeys("apps/backend/.env", `STRIPE_API_KEY=${secret}`));
    expect(lines).toEqual(["apps/backend/.env:1: a Stripe secret key (stripe-secret)"]);
    expect(lines.join()).not.toContain(secret.slice(8));
  });
});

describe("isBinary", () => {
  it("is a NUL byte in the first 8 KB", () => {
    expect(isBinary(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00]))).toBe(true);
    expect(isBinary(new TextEncoder().encode("plain text"))).toBe(false);
  });
});

describe("maskKeys", () => {
  it("masks every key-shaped string and every given value, and nothing else", () => {
    const stripe = key("sk_test_");
    const dsn = "https://abc123def456@o1.ingest.de.sentry.io/42";
    const text = `start STRIPE_API_KEY=${stripe}\nSentry ${dsn} ready\nkey re_${fill(8)}_${fill(24)} ok`;
    expect(maskKeys(text, [dsn, "", "short"])).toBe(
      "start STRIPE_API_KEY=***\nSentry *** ready\nkey *** ok",
    );
  });

  it("masks R2's key and DB URI passwords while keeping names/hosts", () => {
    expect(maskKeys(`S3_SECRET_ACCESS_KEY=${hex(64)} ok`)).toBe("S3_SECRET_ACCESS_KEY=*** ok");
    expect(maskKeys(`R2_ADMIN_SECRET_ACCESS_KEY=${hex(64)} ok`)).toBe(
      "R2_ADMIN_SECRET_ACCESS_KEY=*** ok",
    );
    expect(maskKeys(`PAYLOAD_API_KEY=${fill(24)} ok`)).toBe("PAYLOAD_API_KEY=*** ok");
    expect(maskKeys("postgres://postgres:postgres@localhost:15432/shop")).toBe(
      "postgres://postgres:***@localhost:15432/shop",
    );
  });

  it("masks URL-encoded and JSON-escaped variants of secret values (M9 T133, SEC-20)", () => {
    const secret = 'sec+ret/val"with\\quote';
    const urlEncoded = encodeURIComponent(secret);
    const jsonEscaped = JSON.stringify(secret).slice(1, -1);
    const log = `raw=${secret} query=${urlEncoded} json="${jsonEscaped}"`;
    expect(maskKeys(log, [secret])).toBe('raw=*** query=*** json="***"');
  });

  it("masks a value that holds a key-shaped part as a whole", () => {
    const value = `prefix-${key("whsec_")}`;
    expect(maskKeys(`a ${value} b`, [value])).toBe("a *** b");
  });
});
