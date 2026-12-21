import { buildConfig, getSecret } from "../config";
import { buildModules, type Env } from "../modules";

const REDIS_URL = "redis://localhost:6380";
/** What any deployment has to set besides. */
const SECRETS = { JWT_SECRET: "jwt", COOKIE_SECRET: "cookie" };

const http = (env: Env) => buildConfig(env).projectConfig?.http;

describe("getSecret", () => {
  it("returns a set secret under every NODE_ENV", () => {
    for (const NODE_ENV of [
      undefined,
      "",
      "development",
      "test",
      "staging",
      "production",
      "prod",
    ]) {
      expect(getSecret({ NODE_ENV, JWT_SECRET: "s3cret" }, "JWT_SECRET")).toBe("s3cret");
    }
  });

  it("turns a blank or whitespace-only secret into undefined where Medusa may use its default", () => {
    for (const NODE_ENV of [undefined, "", "development", "test"]) {
      expect(getSecret({ NODE_ENV, JWT_SECRET: "" }, "JWT_SECRET")).toBeUndefined();
      expect(getSecret({ NODE_ENV, JWT_SECRET: "   " }, "JWT_SECRET")).toBeUndefined();
      expect(getSecret({ NODE_ENV }, "JWT_SECRET")).toBeUndefined();
    }
  });

  it("keeps a blank, whitespace-only, or missing secret blank anywhere else, including any deployEnv(), so a deploy can't use the default", () => {
    for (const NODE_ENV of ["staging", "production", "prod"]) {
      expect(getSecret({ NODE_ENV, JWT_SECRET: "" }, "JWT_SECRET")).toBe("");
      expect(getSecret({ NODE_ENV, JWT_SECRET: "   " }, "JWT_SECRET")).toBe("");
      expect(getSecret({ NODE_ENV }, "JWT_SECRET")).toBe("");
    }
    for (const env of [
      { DEPLOY_ENV: "production" },
      { DEPLOY_ENV: "production", NODE_ENV: "development" },
      { DEPLOY_ENV: "staging", NODE_ENV: "" },
      { VERCEL_ENV: "production", NODE_ENV: "test" },
      { VERCEL_ENV: "preview", NODE_ENV: "development" },
    ]) {
      expect(getSecret({ ...env, JWT_SECRET: "" }, "JWT_SECRET")).toBe("");
      expect(getSecret({ ...env, JWT_SECRET: "   " }, "JWT_SECRET")).toBe("");
      expect(getSecret(env, "JWT_SECRET")).toBe("");
    }
  });
});

describe("buildConfig", () => {
  describe("projectConfig", () => {
    it("passes the database URL and the three CORS lists through", () => {
      const env = {
        DATABASE_URL: "postgres://localhost/medusa",
        STORE_CORS: "http://localhost:8000",
        ADMIN_CORS: "http://localhost:9000",
        AUTH_CORS: "http://localhost:8000,http://localhost:9000",
      };

      expect(buildConfig(env).projectConfig).toMatchObject({
        databaseUrl: env.DATABASE_URL,
        http: { storeCors: env.STORE_CORS, adminCors: env.ADMIN_CORS, authCors: env.AUTH_CORS },
      });
    });

    it("reads both secrets, blank ones as in .env.example", () => {
      expect(http({ JWT_SECRET: "", COOKIE_SECRET: "" })).toMatchObject({
        jwtSecret: undefined,
        cookieSecret: undefined,
      });
      expect(http({ JWT_SECRET: "a", COOKIE_SECRET: "b" })).toMatchObject({
        jwtSecret: "a",
        cookieSecret: "b",
      });
    });

    it("refuses to start a deployment with a blank secret, naming it", () => {
      for (const env of [
        { NODE_ENV: "staging" },
        { NODE_ENV: "production", REDIS_URL },
        { DEPLOY_ENV: "production", NODE_ENV: "development", REDIS_URL },
        { DEPLOY_ENV: "staging", REDIS_URL },
      ]) {
        expect(() => buildConfig({ ...env, ...SECRETS, COOKIE_SECRET: " " })).toThrow(
          "COOKIE_SECRET must be set",
        );
        expect(() => buildConfig({ ...env, ...SECRETS, JWT_SECRET: undefined })).toThrow(
          "JWT_SECRET must be set",
        );
        expect(() => buildConfig({ ...env, ...SECRETS })).not.toThrow();
      }
    });

    it("runs shared by default, and as the server or the worker by MEDUSA_WORKER_MODE (M7 D135)", () => {
      expect(buildConfig({}).projectConfig?.workerMode).toBe("shared");
      for (const mode of ["shared", "worker", "server"] as const) {
        expect(buildConfig({ MEDUSA_WORKER_MODE: ` ${mode}` }).projectConfig?.workerMode).toBe(
          mode,
        );
      }
      expect(() => buildConfig({ MEDUSA_WORKER_MODE: "workers" })).toThrow(/MEDUSA_WORKER_MODE/);
    });

    it("sets redisUrl for sessions when REDIS_URL is set, and requires it when deployEnv() is set", () => {
      expect(buildConfig({}).projectConfig).not.toHaveProperty("redisUrl");
      expect(buildConfig({ REDIS_URL: ` ${REDIS_URL}\n` }).projectConfig?.redisUrl).toBe(REDIS_URL);
      for (const env of [
        { NODE_ENV: "production" },
        { DEPLOY_ENV: "staging" },
        { DEPLOY_ENV: "production" },
        { VERCEL_ENV: "production", NODE_ENV: "development" },
      ]) {
        expect(() => buildConfig(env)).toThrow(/REDIS_URL/);
      }
    });
  });

  it("requires e-mail verification of customers who sign up with a password, always (D64)", () => {
    for (const env of [{}, { NODE_ENV: "production", REDIS_URL, ...SECRETS }]) {
      expect(buildConfig(env).projectConfig?.http?.authVerificationsPerActor).toEqual({
        customer: [{ entity_type: "email", auth_provider: "emailpass" }],
      });
    }
  });

  it("keeps the admin on unless DISABLE_MEDUSA_ADMIN is exactly true (the worker, M7 D135)", () => {
    expect(buildConfig({}).admin).not.toHaveProperty("disable");
    expect(buildConfig({ DISABLE_MEDUSA_ADMIN: "false" }).admin).not.toHaveProperty("disable");
    expect(buildConfig({ DISABLE_MEDUSA_ADMIN: "true" }).admin?.disable).toBe(true);
  });

  it("takes the admin's storefront URL from STOREFRONT_URL", () => {
    expect(buildConfig({ STOREFRONT_URL: "http://localhost:8000" }).admin?.storefrontUrl).toBe(
      "http://localhost:8000",
    );
    expect(buildConfig({}).admin?.storefrontUrl).toBeUndefined();
  });

  it("registers the markets plugin, without options (M4b, D89)", () => {
    for (const env of [{}, { NODE_ENV: "production", REDIS_URL, ...SECRETS }]) {
      expect(buildConfig(env).plugins).toEqual([
        { resolve: "@shopblok/medusa-markets", options: {} },
      ]);
    }
  });

  it("refuses an invalid DEPLOY_ENV, takes staging and production with REDIS_URL, and forbids E2E_TEST_ROUTES in production (M7 D133, M9 T130)", () => {
    expect(() => buildConfig({ DEPLOY_ENV: "prod" })).toThrow('(it is "prod")');
    expect(() => buildConfig({ DEPLOY_ENV: "staging", REDIS_URL, ...SECRETS })).not.toThrow();
    expect(() => buildConfig({ DEPLOY_ENV: "production", REDIS_URL, ...SECRETS })).not.toThrow();
    expect(() =>
      buildConfig({ DEPLOY_ENV: "production", REDIS_URL, E2E_TEST_ROUTES: "true" }),
    ).toThrow(/E2E_TEST_ROUTES/);
    expect(() =>
      buildConfig({ NODE_ENV: "production", REDIS_URL, E2E_TEST_ROUTES: "true" }),
    ).toThrow(/E2E_TEST_ROUTES/);
    expect(() =>
      buildConfig({ DEPLOY_ENV: "staging", REDIS_URL, ...SECRETS, E2E_TEST_ROUTES: "true" }),
    ).not.toThrow();
  });

  it("sets no feature flag (Medusa 2.22.7 removed the translation flag)", () => {
    expect(buildConfig({})).not.toHaveProperty("featureFlags");
  });

  it("uses the module list buildModules gives for the same env", () => {
    const env = { REDIS_URL, MEDUSA_FF_CACHING: "true" };

    expect(buildConfig(env).modules).toEqual(buildModules(env));
  });

  it("reads only the env it is given, never process.env", () => {
    const processEnv = jest.replaceProperty(process, "env", { REDIS_URL });
    try {
      expect(buildConfig({}).projectConfig).not.toHaveProperty("redisUrl");
    } finally {
      processEnv.restore();
    }
  });
});
