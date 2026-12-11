import { describe, expect, it } from "vitest";
import {
  fingerprint,
  FINGERPRINTS_VARIABLE,
  formatFingerprints,
  generateValue,
  isShared,
  parseFingerprints,
  payloadDatabaseTlsCheck,
  postgresTls,
  secretFingerprintCheck,
  SECRETS,
  secretsOf,
} from "./deploy-secrets.ts";

const SHARED = "a".repeat(64);

/** Both apps' copies of every shared secret, and the fingerprints `staging:secrets` would set. */
function deployed(overrides: Record<string, string> = {}) {
  const values = new Map(
    SECRETS.map((spec) => [spec.name, `${spec.name.toLowerCase()}-${SHARED}`]),
  );
  const prints = new Map(
    SECRETS.filter(isShared).map((spec) => [
      spec.name,
      fingerprint(spec.name, values.get(spec.name)!),
    ]),
  );
  const envOf = (app: "backend" | "storefront") => {
    const env: Record<string, string> = { [FINGERPRINTS_VARIABLE]: formatFingerprints(prints) };
    for (const { spec, variable } of secretsOf(app)) env[variable] = values.get(spec.name)!;
    return { ...env, ...overrides };
  };
  return { backend: envOf("backend"), storefront: envOf("storefront"), values };
}

describe("the secrets' table (D134)", () => {
  it("holds every secret D134 names, each with a rotation rule, and the MFA key alone locks out", () => {
    expect(SECRETS.map((spec) => spec.name)).toEqual([
      "JWT_SECRET",
      "COOKIE_SECRET",
      "PAYLOAD_SECRET",
      "PAYLOAD_API_KEY",
      "REVALIDATE_SECRET",
      "STOREFRONT_SIGNING_SECRET",
      "PREVIEW_SECRET",
      "CRON_SECRET",
      "AUTH_MFA_ENCRYPTION_KEY",
      "MEILI_MASTER_KEY",
    ]);
    expect(SECRETS.filter((spec) => spec.rotation === "lock-out").map((spec) => spec.name)).toEqual(
      ["AUTH_MFA_ENCRYPTION_KEY"],
    );
  });

  it("names the shared ones: both apps hold them, or Meilisearch and the backend", () => {
    expect(SECRETS.filter(isShared).map((spec) => spec.name)).toEqual([
      "PAYLOAD_API_KEY",
      "REVALIDATE_SECRET",
      "STOREFRONT_SIGNING_SECRET",
      "CRON_SECRET",
      "MEILI_MASTER_KEY",
    ]);
    expect(secretsOf("backend").find((s) => s.spec.name === "MEILI_MASTER_KEY")?.variable).toBe(
      "MEILISEARCH_API_KEY",
    );
  });

  it("generates hex of the table's length, a new value each time", () => {
    const [a, b] = [generateValue({ bytes: 32 }), generateValue({ bytes: 32 })];
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });
});

describe("fingerprints", () => {
  it("are 16 hex characters, differ by name for one value, and never contain the value", () => {
    const print = fingerprint("REVALIDATE_SECRET", SHARED);
    expect(print).toMatch(/^[0-9a-f]{16}$/);
    expect(fingerprint("CRON_SECRET", SHARED)).not.toBe(print);
    expect(SHARED).not.toContain(print);
  });

  it("round-trip through the variable, in the table's order", () => {
    const prints = new Map([
      ["CRON_SECRET", "0123456789abcdef"],
      ["PAYLOAD_API_KEY", "fedcba9876543210"],
    ]);
    const text = formatFingerprints(prints);
    expect(text).toBe("PAYLOAD_API_KEY:fedcba9876543210,CRON_SECRET:0123456789abcdef");
    expect(parseFingerprints(text)).toEqual(prints);
  });

  it("refuse an entry that is not NAME:hex, without echoing it", () => {
    const parsed = parseFingerprints("CRON_SECRET:a-secret-value");
    expect(typeof parsed).toBe("string");
    expect(parsed).not.toContain("a-secret-value");
  });
});

describe("secretFingerprintCheck (doctor --app)", () => {
  it("is green when each app's shared secrets match", () => {
    const { backend, storefront } = deployed();
    expect(secretFingerprintCheck(backend, "backend", true)?.level).toBe("ok");
    expect(secretFingerprintCheck(storefront, "storefront", true)?.level).toBe("ok");
  });

  it("names a shared secret that differs from its fingerprint, and never prints a value", () => {
    const stale = `stale-${SHARED}`;
    const { storefront } = deployed({ REVALIDATE_SECRET: stale });
    const check = secretFingerprintCheck(storefront, "storefront", true);
    expect(check?.level).toBe("error");
    expect(check?.details).toEqual(["REVALIDATE_SECRET: does not match its fingerprint"]);
    expect(JSON.stringify(check)).not.toContain(stale);
    expect(JSON.stringify(check)).not.toContain(SHARED);
  });

  it("checks the Meilisearch key under the backend's own variable name", () => {
    const { backend } = deployed({ MEILISEARCH_API_KEY: "another" });
    expect(secretFingerprintCheck(backend, "backend", true)?.details).toEqual([
      "MEILISEARCH_API_KEY: does not match its fingerprint",
    ]);
  });

  it("on a deployment, is an error without the fingerprints; elsewhere says nothing", () => {
    expect(secretFingerprintCheck({}, "backend", true)?.level).toBe("error");
    expect(secretFingerprintCheck({}, "backend", false)).toBeUndefined();
  });

  it("is an error for a fingerprinted secret this app lacks, or a set one with no fingerprint on a deployment", () => {
    const { backend } = deployed({ CRON_SECRET: "" });
    expect(secretFingerprintCheck(backend, "backend", true)?.details).toEqual([
      "CRON_SECRET: not set, but fingerprinted",
    ]);
    const unlisted = {
      CRON_SECRET: "x",
      PAYLOAD_API_KEY: "y",
      [FINGERPRINTS_VARIABLE]: `PAYLOAD_API_KEY:${fingerprint("PAYLOAD_API_KEY", "y")}`,
    };
    expect(secretFingerprintCheck(unlisted, "backend", true)?.details).toEqual([
      "CRON_SECRET: set, but has no fingerprint",
    ]);
    expect(secretFingerprintCheck(unlisted, "backend", false)?.level).toBe("ok");
  });

  it("verifies fingerprinted *_PREVIOUS rotation secrets on verifier apps and allows manual Stripe webhook previous secret (M9 T141, GAP-02)", () => {
    const prevSigning = `prev-signing-${SHARED}`;
    const prevReval = `prev-reval-${SHARED}`;
    const { backend, storefront } = deployed();
    const prints = parseFingerprints(backend[FINGERPRINTS_VARIABLE]) as Map<string, string>;
    prints.set(
      "STOREFRONT_SIGNING_SECRET_PREVIOUS",
      fingerprint("STOREFRONT_SIGNING_SECRET_PREVIOUS", prevSigning),
    );
    prints.set("REVALIDATE_SECRET_PREVIOUS", fingerprint("REVALIDATE_SECRET_PREVIOUS", prevReval));
    const formatted = formatFingerprints(prints);
    expect(formatted).toContain(
      `REVALIDATE_SECRET:${prints.get("REVALIDATE_SECRET")},REVALIDATE_SECRET_PREVIOUS:${prints.get("REVALIDATE_SECRET_PREVIOUS")}`,
    );

    // Valid active rotation passes on both apps (backend does not hold REVALIDATE_SECRET_PREVIOUS).
    expect(
      secretFingerprintCheck(
        {
          ...backend,
          [FINGERPRINTS_VARIABLE]: formatted,
          STOREFRONT_SIGNING_SECRET_PREVIOUS: prevSigning,
          // Manual production Stripe webhook rotation without fingerprint is allowed.
          STRIPE_WEBHOOK_SECRET_PREVIOUS: "manual-prev-hook-secret",
        },
        "backend",
        true,
      )?.level,
    ).toBe("ok");
    expect(
      secretFingerprintCheck(
        {
          ...storefront,
          [FINGERPRINTS_VARIABLE]: formatted,
          STOREFRONT_SIGNING_SECRET_PREVIOUS: prevSigning,
          REVALIDATE_SECRET_PREVIOUS: prevReval,
        },
        "storefront",
        true,
      )?.level,
    ).toBe("ok");

    // Mismatched *_PREVIOUS fails immediately without leaking the secret.
    const bad = secretFingerprintCheck(
      {
        ...storefront,
        [FINGERPRINTS_VARIABLE]: formatted,
        STOREFRONT_SIGNING_SECRET_PREVIOUS: prevSigning,
        REVALIDATE_SECRET_PREVIOUS: "tampered-value",
      },
      "storefront",
      true,
    );
    expect(bad?.level).toBe("error");
    expect(bad?.details).toEqual(["REVALIDATE_SECRET_PREVIOUS: does not match its fingerprint"]);
    expect(JSON.stringify(bad)).not.toContain("tampered-value");

    // Missing fingerprinted *_PREVIOUS fails.
    const missing = secretFingerprintCheck(
      {
        ...backend,
        [FINGERPRINTS_VARIABLE]: formatted,
      },
      "backend",
      true,
    );
    expect(missing?.level).toBe("error");
    expect(missing?.details).toEqual([
      "STOREFRONT_SIGNING_SECRET_PREVIOUS: not set, but fingerprinted",
    ]);
  });
});

describe("Payload's database over TLS (D136, D172)", () => {
  const base = "postgresql://user:pw@ep-cool-breeze-1234-pooler.eu-central-1.aws.neon.tech/neondb";

  it("reads the sslmode, libpq and sslrootcert flags, and never returns the string", () => {
    expect(postgresTls(`${base}?sslmode=verify-full`)).toEqual({
      tls: true,
      mode: "verify-full",
      libpq: false,
      rootCert: false,
    });
    expect(postgresTls(`${base}?sslmode=require&uselibpqcompat=true`)).toEqual({
      tls: true,
      mode: "require",
      libpq: true,
      rootCert: false,
    });
    expect(postgresTls(`${base}?sslmode=verify-full&sslrootcert=/tmp/ca.pem`)).toEqual({
      tls: true,
      mode: "verify-full",
      libpq: false,
      rootCert: true,
    });
    expect(postgresTls(`${base}?sslmode=verify-full&ssl=false`)).toEqual({
      tls: false,
      mode: "verify-full, ssl=false",
    });
    expect(postgresTls(`${base}?sslmode=prefer`)).toEqual({ tls: false, mode: "prefer" });
    expect(postgresTls("postgresql:///neondb?sslmode=verify-full")).toBe("invalid");
    expect(postgresTls(`${base}?host=localhost&sslmode=verify-full`)).toBe("invalid");
    expect(postgresTls(`${base}?HOST=ep-other.aws.neon.tech&sslmode=verify-full`)).toBe("invalid");
    expect(postgresTls(`${base}?sslmode=verify-full&sslmode=disable`)).toEqual({
      tls: false,
      mode: "duplicate sslmode (verify-full, disable)",
    });
    expect(postgresTls("not a url")).toBe("invalid");
  });

  it("on a deployment, errors on missing/plaintext/weaker TLS modes, duplicates, case variants, host overrides, uselibpqcompat, sslrootcert, or ssl=false/0", () => {
    for (const url of [
      base,
      "postgresql:///neondb?sslmode=verify-full",
      `${base}?host=localhost&sslmode=verify-full`,
      `${base}?HOST=127.0.0.1&sslmode=verify-full`,
      `${base}?sslmode=disable`,
      `${base}?sslmode=allow`,
      `${base}?sslmode=prefer`,
      `${base}?sslmode=require`,
      `${base}?sslmode=require&uselibpqcompat=true`,
      `${base}?sslmode=verify-ca`,
      `${base}?sslmode=no-verify`,
      `${base}?ssl=true`,
      `${base}?ssl=false`,
      `${base}?sslmode=verify-full&ssl=0`,
      `${base}?sslmode=verify-full&SSL=false`,
      `${base}?sslmode=verify-full&ssl=true&ssl=0`,
      `${base}?sslmode=verify-full&sslmode=disable`,
      `${base}?sslmode=disable&sslmode=verify-full`,
      `${base}?sslmode=verify-full&SSLMODE=verify-full`,
      `${base}?sslmode=verify-full&uselibpqcompat=true`,
      `${base}?sslmode=verify-full&USELIBPQCOMPAT=true`,
      `${base}?sslmode=verify-full&sslrootcert=/tmp/ca.crt`,
      `${base}?sslmode=verify-full&SSLROOTCERT=/tmp/ca.crt`,
    ]) {
      const check = payloadDatabaseTlsCheck({ PAYLOAD_DATABASE_URL: url }, true);
      expect(check?.level, url).toBe("error");
      expect(JSON.stringify(check)).not.toContain("pw@");
    }
  });

  it("passes only sslmode=verify-full without uselibpqcompat or sslrootcert", () => {
    const check = payloadDatabaseTlsCheck(
      { PAYLOAD_DATABASE_URL: `${base}?sslmode=verify-full` },
      true,
    );
    expect(check?.level).toBe("ok");
    expect(check?.message).toContain("verify-full");
  });

  it("says nothing outside a deployment, and is an error for a missing address on one", () => {
    expect(payloadDatabaseTlsCheck({ PAYLOAD_DATABASE_URL: base }, false)).toBeUndefined();
    expect(payloadDatabaseTlsCheck({}, true)?.level).toBe("error");
  });
});
