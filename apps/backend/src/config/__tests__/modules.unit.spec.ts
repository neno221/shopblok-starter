import {
  buildModules,
  getRedisUrl,
  has,
  R2_KEYS,
  r2Enabled,
  stripeEnabled,
  type Env,
} from "../modules";

const TRANSLATION = "@medusajs/medusa/translation";
const REVIEWS = "./src/modules/reviews";
const WISHLIST = "./src/modules/wishlist";
const NOTIFICATION = "@medusajs/medusa/notification";
const ANALYTICS = "@medusajs/medusa/analytics";
const EVENT_BUS = "@medusajs/medusa/event-bus-redis";
const WORKFLOW_ENGINE = "@medusajs/medusa/workflow-engine-redis";
const LOCKING = "@medusajs/medusa/locking";
const CACHING = "@medusajs/medusa/caching";
const PAYLOAD = "./src/modules/payload";
const SEARCH = "@medusajs/medusa/search";
const PAYMENT = "@medusajs/medusa/payment";
const FILE = "@medusajs/medusa/file";

const REDIS_URL = "redis://localhost:6380";

const resolves = (env: Env): unknown[] =>
  buildModules(env).map((entry) => (entry as { resolve?: unknown }).resolve);

const entry = (env: Env, resolve: string) => {
  const found = buildModules(env).find(
    (candidate) => (candidate as { resolve?: unknown }).resolve === resolve,
  );
  if (!found) {
    throw new Error(`${resolve} is not registered`);
  }
  return found as { options: Record<string, unknown> & { providers?: Record<string, unknown>[] } };
};

describe("buildModules", () => {
  describe("env cases from the plan", () => {
    it("registers translation, reviews, wishlist, notification and analytics only when the env is empty", () => {
      expect(resolves({})).toEqual([TRANSLATION, REVIEWS, WISHLIST, NOTIFICATION, ANALYTICS]);
    });

    it("adds the three Redis modules when REDIS_URL is set", () => {
      expect(resolves({ REDIS_URL })).toEqual([
        TRANSLATION,
        REVIEWS,
        WISHLIST,
        NOTIFICATION,
        ANALYTICS,
        EVENT_BUS,
        WORKFLOW_ENGINE,
        LOCKING,
      ]);
    });

    it("adds caching when REDIS_URL and MEDUSA_FF_CACHING are both set", () => {
      expect(resolves({ REDIS_URL, MEDUSA_FF_CACHING: "true" })).toEqual([
        TRANSLATION,
        REVIEWS,
        WISHLIST,
        NOTIFICATION,
        ANALYTICS,
        EVENT_BUS,
        WORKFLOW_ENGINE,
        LOCKING,
        CACHING,
      ]);
    });
  });

  describe("Redis", () => {
    it("treats a blank REDIS_URL as unset", () => {
      expect(resolves({ REDIS_URL: "" })).toEqual([
        TRANSLATION,
        REVIEWS,
        WISHLIST,
        NOTIFICATION,
        ANALYTICS,
      ]);
      expect(resolves({ REDIS_URL: "   " })).toEqual([
        TRANSLATION,
        REVIEWS,
        WISHLIST,
        NOTIFICATION,
        ANALYTICS,
      ]);
    });

    it("passes the URL to every Redis module in the shape its module expects", () => {
      const env = { REDIS_URL, MEDUSA_FF_CACHING: "true" };

      expect(entry(env, EVENT_BUS).options).toEqual({
        redisUrl: REDIS_URL,
        jobOptions: {
          attempts: 5,
          backoff: { type: "exponential", delay: 30_000 },
        },
      });
      expect(entry(env, WORKFLOW_ENGINE).options).toEqual({ redis: { redisUrl: REDIS_URL } });
      expect(entry(env, LOCKING).options.providers).toEqual([
        {
          resolve: "@medusajs/medusa/locking-redis",
          id: "locking-redis",
          is_default: true,
          options: { redisUrl: REDIS_URL },
        },
      ]);
      expect(entry(env, CACHING).options.providers).toEqual([
        {
          resolve: "@medusajs/medusa/caching-redis",
          id: "caching-redis",
          is_default: true,
          options: { redisUrl: REDIS_URL },
        },
      ]);
    });

    it("trims the URL", () => {
      expect(entry({ REDIS_URL: `  ${REDIS_URL}\n` }, EVENT_BUS).options).toEqual({
        redisUrl: REDIS_URL,
        jobOptions: {
          attempts: 5,
          backoff: { type: "exponential", delay: 30_000 },
        },
      });
    });
  });

  describe("caching", () => {
    it("stays off without REDIS_URL, so it never registers without a provider", () => {
      expect(resolves({ MEDUSA_FF_CACHING: "true" })).toEqual([
        TRANSLATION,
        REVIEWS,
        WISHLIST,
        NOTIFICATION,
        ANALYTICS,
      ]);
    });

    it("stays off unless MEDUSA_FF_CACHING is the string true, as Medusa reads the flag", () => {
      for (const value of ["", "false", "1", "yes", "0"]) {
        expect(resolves({ REDIS_URL, MEDUSA_FF_CACHING: value })).not.toContain(CACHING);
      }
      expect(resolves({ REDIS_URL, MEDUSA_FF_CACHING: "TRUE" })).toContain(CACHING);
    });

    it("never enables the in-memory provider", () => {
      const { options } = entry({ REDIS_URL, MEDUSA_FF_CACHING: "true" }, CACHING);
      expect(options).not.toHaveProperty("in_memory");
    });
  });

  describe("notification", () => {
    it("registers the local provider for email and for feed, with or without Redis", () => {
      for (const env of [{}, { REDIS_URL }]) {
        const { providers } = entry(env, NOTIFICATION).options;
        expect(providers).toEqual([
          {
            resolve: "@medusajs/medusa/notification-local",
            id: "local",
            options: { name: "Local Notification Provider", channels: ["email", "feed"] },
          },
        ]);
      }
    });

    describe("Resend (M6 D121)", () => {
      const RESEND_ENV = {
        RESEND_API_KEY: " re_test_key ",
        RESEND_FROM_EMAIL: " shop@example.com ",
      };

      it("takes the email channel from the local provider with both keys, trimmed", () => {
        expect(entry(RESEND_ENV, NOTIFICATION).options.providers).toEqual([
          {
            resolve: "@medusajs/medusa/notification-local",
            id: "local",
            options: { name: "Local Notification Provider", channels: ["feed"] },
          },
          {
            resolve: "./src/modules/resend",
            id: "resend",
            options: { channels: ["email"], api_key: "re_test_key", from: "shop@example.com" },
          },
        ]);
      });

      it.each([
        { RESEND_API_KEY: "re_test_key" },
        { RESEND_FROM_EMAIL: "shop@example.com" },
        { RESEND_API_KEY: "re_test_key", RESEND_FROM_EMAIL: " " },
      ])("leaves email on the console without both keys (%j)", (env) => {
        const providers = entry(env, NOTIFICATION).options.providers ?? [];
        expect(providers.map((provider) => provider.id)).toEqual(["local"]);
        expect(providers[0]?.options).toEqual({
          name: "Local Notification Provider",
          channels: ["email", "feed"],
        });
      });
    });
  });

  describe("analytics (M6 D124)", () => {
    it("always registers the module, with analytics-local without PostHog's key", () => {
      for (const env of [{}, { REDIS_URL }, { POSTHOG_HOST: "https://eu.i.posthog.com" }]) {
        expect(entry(env, ANALYTICS).options.providers).toEqual([
          { resolve: "@medusajs/medusa/analytics-local", id: "local" },
        ]);
      }
    });

    it("takes PostHog with the key, trimmed, on the EU host unless POSTHOG_HOST says otherwise", () => {
      expect(entry({ POSTHOG_EVENTS_API_KEY: " phc_key " }, ANALYTICS).options.providers).toEqual([
        {
          resolve: "@medusajs/medusa/analytics-posthog",
          id: "posthog",
          options: { posthogEventsKey: "phc_key", posthogHost: "https://eu.i.posthog.com" },
        },
      ]);
      expect(
        entry(
          { POSTHOG_EVENTS_API_KEY: "phc_key", POSTHOG_HOST: " http://127.0.0.1:8971 " },
          ANALYTICS,
        ).options.providers?.[0]?.options,
      ).toEqual({ posthogEventsKey: "phc_key", posthogHost: "http://127.0.0.1:8971" });
      expect(entry({ POSTHOG_EVENTS_API_KEY: " " }, ANALYTICS).options.providers?.[0]?.id).toBe(
        "local",
      );
    });
  });

  describe("payment (M6 D117, T100)", () => {
    // A test fixture's stand-ins, not keys (D115).
    const STRIPE = { STRIPE_API_KEY: " sk_test_fake ", STRIPE_WEBHOOK_SECRET: " stand-in " };

    it("registers Stripe only with both keys, so a half-set Stripe keeps the system payment", () => {
      expect(resolves(STRIPE)).toContain(PAYMENT);
      expect(stripeEnabled(STRIPE)).toBe(true);
      for (const env of [
        {},
        { STRIPE_API_KEY: "sk_test_fake" },
        { STRIPE_WEBHOOK_SECRET: "stand-in" },
        { STRIPE_API_KEY: " ", STRIPE_WEBHOOK_SECRET: "stand-in" },
      ]) {
        expect(resolves(env)).not.toContain(PAYMENT);
        expect(stripeEnabled(env)).toBe(false);
      }
    });

    it("takes the trimmed keys, manual capture, automatic payment methods, and optional previous webhook secret", () => {
      expect(entry(STRIPE, PAYMENT).options.providers).toEqual([
        {
          resolve: "./src/modules/stripe-payment",
          id: "stripe",
          options: {
            apiKey: "sk_test_fake",
            webhookSecret: "stand-in",
            capture: false,
            automaticPaymentMethods: true,
          },
        },
      ]);
      expect(
        entry({ ...STRIPE, STRIPE_WEBHOOK_SECRET_PREVIOUS: " old-stand-in " }, PAYMENT).options
          .providers,
      ).toEqual([
        {
          resolve: "./src/modules/stripe-payment",
          id: "stripe",
          options: {
            apiKey: "sk_test_fake",
            webhookSecret: "stand-in",
            webhookSecretPrevious: "old-stand-in",
            capture: false,
            automaticPaymentMethods: true,
          },
        },
      ]);
    });
  });

  describe("file (M6 D127, T95)", () => {
    // Stand-ins, not keys (D115).
    const R2 = {
      S3_ENDPOINT: " https://account.r2.cloudflarestorage.com ",
      S3_ACCESS_KEY_ID: "id",
      S3_SECRET_ACCESS_KEY: "secret",
      S3_BUCKET: "shopblok-dev",
      S3_PRIVATE_BUCKET: "shopblok-dev-private",
      S3_PUBLIC_URL: "https://pub-x.r2.dev",
    };

    it("registers the R2 provider only with every key, the private bucket among them", () => {
      expect(resolves(R2)).toEqual([TRANSLATION, REVIEWS, WISHLIST, NOTIFICATION, FILE, ANALYTICS]);
      expect(r2Enabled(R2)).toBe(true);
      for (const key of R2_KEYS) {
        expect(resolves({ ...R2, [key]: " " })).not.toContain(FILE);
        expect(r2Enabled({ ...R2, [key]: undefined })).toBe(false);
      }
      // Without them Medusa keeps its default, file-local.
      expect(resolves({})).not.toContain(FILE);
    });

    it("passes the trimmed keys, and `auto` for a blank region", () => {
      expect(entry(R2, FILE).options.providers).toEqual([
        {
          resolve: "./src/modules/r2-file",
          id: "r2",
          options: {
            endpoint: "https://account.r2.cloudflarestorage.com",
            region: "auto",
            access_key_id: "id",
            secret_access_key: "secret",
            bucket: "shopblok-dev",
            private_bucket: "shopblok-dev-private",
            file_url: "https://pub-x.r2.dev",
          },
        },
      ]);
      expect(
        entry({ ...R2, S3_REGION: " eu " }, FILE).options.providers?.[0]?.options,
      ).toMatchObject({ region: "eu" });
    });
  });

  describe("payload (D75)", () => {
    const PAYLOAD_ENV = { PAYLOAD_SERVER_URL: " http://localhost:8000 ", PAYLOAD_API_KEY: "key-1" };

    it("registers the sync only with both the server URL and the API key", () => {
      expect(resolves(PAYLOAD_ENV)).toEqual([
        TRANSLATION,
        REVIEWS,
        WISHLIST,
        PAYLOAD,
        NOTIFICATION,
        ANALYTICS,
      ]);
      expect(resolves({ PAYLOAD_SERVER_URL: "http://localhost:8000" })).not.toContain(PAYLOAD);
      expect(resolves({ PAYLOAD_API_KEY: "key-1" })).not.toContain(PAYLOAD);
      expect(resolves({ ...PAYLOAD_ENV, PAYLOAD_API_KEY: " " })).not.toContain(PAYLOAD);
    });

    it("passes the trimmed values, and the integrations collection by default", () => {
      expect(entry(PAYLOAD_ENV, PAYLOAD).options).toEqual({
        serverUrl: "http://localhost:8000",
        apiKey: "key-1",
        userCollection: "integrations",
      });
      expect(
        entry({ ...PAYLOAD_ENV, PAYLOAD_USER_COLLECTION: "machines" }, PAYLOAD).options
          .userCollection,
      ).toBe("machines");
      expect(entry({ ...PAYLOAD_ENV, REDIS_URL }, PAYLOAD).options.redisUrl).toBe(REDIS_URL);
    });
  });

  describe("search (T94)", () => {
    const MEILI = { MEILISEARCH_HOST: " http://localhost:7701 ", MEILISEARCH_API_KEY: "test-key" };

    it("registers the Search Module only with both the host and the key", () => {
      expect(resolves(MEILI)).toEqual([
        TRANSLATION,
        REVIEWS,
        WISHLIST,
        NOTIFICATION,
        SEARCH,
        ANALYTICS,
      ]);
      expect(resolves({ MEILISEARCH_HOST: "http://localhost:7701" })).not.toContain(SEARCH);
      expect(resolves({ MEILISEARCH_API_KEY: "test-key" })).not.toContain(SEARCH);
      expect(resolves({ ...MEILI, MEILISEARCH_API_KEY: " " })).not.toContain(SEARCH);
    });

    it("makes Meilisearch the default and keeps Postgres registered beside it", () => {
      expect(entry(MEILI, SEARCH).options).toEqual({
        default_provider: "meilisearch",
        providers: [
          {
            resolve: "@medusajs/medusa/search-postgres",
            id: "postgres",
            options: { engine: "native" },
          },
          {
            resolve: "./src/modules/meilisearch-search",
            id: "meilisearch",
            options: { host: "http://localhost:7701", api_key: "test-key" },
          },
        ],
      });
    });

    it("passes MEILISEARCH_INDEX_PREFIX as the module's index_prefix, trimmed", () => {
      expect(
        entry({ ...MEILI, MEILISEARCH_INDEX_PREFIX: " shop_1 " }, SEARCH).options,
      ).toMatchObject({
        index_prefix: "shop_1",
      });
      expect(entry({ ...MEILI, MEILISEARCH_INDEX_PREFIX: "" }, SEARCH).options).not.toHaveProperty(
        "index_prefix",
      );
    });

    it("refuses a prefix Meilisearch or the locale indexes could not use", () => {
      for (const prefix of ["Shop", "shop-1", "_shop", "shop.1", "a".repeat(41)]) {
        expect(() => buildModules({ ...MEILI, MEILISEARCH_INDEX_PREFIX: prefix })).toThrow(
          /MEILISEARCH_INDEX_PREFIX/,
        );
      }
    });

    it("ignores the prefix without the keys", () => {
      expect(resolves({ MEILISEARCH_INDEX_PREFIX: "Not Valid" })).toEqual([
        TRANSLATION,
        REVIEWS,
        WISHLIST,
        NOTIFICATION,
        ANALYTICS,
      ]);
    });
  });

  describe("purity", () => {
    it("reads only the env it is given, never process.env", () => {
      const before = process.env.REDIS_URL;
      process.env.REDIS_URL = REDIS_URL;
      try {
        expect(resolves({})).toEqual([TRANSLATION, REVIEWS, WISHLIST, NOTIFICATION, ANALYTICS]);
      } finally {
        if (before === undefined) {
          delete process.env.REDIS_URL;
        } else {
          process.env.REDIS_URL = before;
        }
      }
    });

    it("returns a new list each call and leaves the env alone", () => {
      const env = Object.freeze({ REDIS_URL, MEDUSA_FF_CACHING: "true" });
      const first = buildModules(env);
      const second = buildModules(env);

      expect(first).toEqual(second);
      expect(first).not.toBe(second);
      expect(env).toEqual({ REDIS_URL, MEDUSA_FF_CACHING: "true" });
    });

    it("has no empty entries and no duplicates", () => {
      const list = resolves({ REDIS_URL, MEDUSA_FF_CACHING: "true" });

      expect(list.every(Boolean)).toBe(true);
      expect(new Set(list).size).toBe(list.length);
    });
  });
});

describe("has", () => {
  it("is true only when every key is set to something other than blank", () => {
    expect(has({ A: "1", B: "2" }, "A", "B")).toBe(true);
    expect(has({ A: "1" }, "A", "B")).toBe(false);
    expect(has({ A: "1", B: "" }, "A", "B")).toBe(false);
    expect(has({ A: "1", B: "  " }, "A", "B")).toBe(false);
    expect(has({ A: "1", B: undefined }, "A", "B")).toBe(false);
  });

  it("is false with no keys", () => {
    expect(has({ A: "1" })).toBe(false);
  });
});

describe("getRedisUrl", () => {
  it("returns the trimmed URL, or undefined when it is not set", () => {
    expect(getRedisUrl({ REDIS_URL: ` ${REDIS_URL} ` })).toBe(REDIS_URL);
    expect(getRedisUrl({ REDIS_URL: "" })).toBeUndefined();
    expect(getRedisUrl({})).toBeUndefined();
  });
});
