// `pnpm staging:secrets` (M7 D134, T114) against stand-ins for Vercel, Railway and Stripe: what it
// writes where, that a second run keeps what is there, that it refuses another project before its
// first write, and that its output holds no value it has seen.
import { beforeEach, describe, expect, it } from "vitest";
import { SECRETS, fingerprint, parseFingerprints, postgresTls } from "./deploy-secrets.ts";
import {
  RAILWAY_API,
  STRIPE_API,
  STRIPE_WEBHOOK_PATH,
  VERCEL_API,
  parseArgs,
  runStagingSecrets,
  withTls,
  type Fetch,
} from "./staging-secrets.ts";

const RAILWAY_PROJECT = "rw-project-1";
const VERCEL_PROJECT = "prj_staging";
const SERVICES = ["medusa", "medusa-worker", "meilisearch", "redis"];
const NEON_PAYLOAD_URL =
  "postgresql://neondb_owner:pg-password-1234@ep-cool-breeze-1234-pooler.eu-central-1.aws.neon.tech/neondb";

type VercelEnv = {
  id: string;
  key: string;
  type: string;
  target: string[];
  value: string;
  gitBranch?: string;
  customEnvironmentIds?: string[];
};

const PROD_RAILWAY_PROJECT = "rw-project-prod";
const PROD_VERCEL_PROJECT = "prj_production";

/** The three platforms' state, and every request that changed it. */
function platforms(opts?: {
  vercelPageSize?: number;
  stripePageSize?: number;
  railwayProjectId?: string;
  vercelProjectId?: string;
  environmentName?: string;
  domain?: string;
}) {
  const railwayProject = opts?.railwayProjectId ?? RAILWAY_PROJECT;
  const vercelProject = opts?.vercelProjectId ?? VERCEL_PROJECT;
  const state = {
    railway: {
      projectId: railwayProject,
      environmentName: opts?.environmentName ?? "staging",
      variables: new Map<string, Record<string, string | null>>(
        SERVICES.map((name): [string, Record<string, string | null>] => [name, {}]),
      ),
      domain: (opts?.domain ?? "medusa-staging.up.railway.app") as string | undefined,
    },
    vercel: {
      teams: ["team_1"],
      project: {
        id: vercelProject,
        link: { org: "neno221", repo: "shopblok-starter" },
        rootDirectory: "apps/storefront",
      },
      envs: [] as VercelEnv[],
    },
    stripe: { endpoints: [] as { id: string; url: string; secret: string; created: number }[] },
    writes: [] as string[],
    seen: [] as string[],
  };
  let ids = 0;
  let createdClock = 1_760_000_000;

  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  const fetch: Fetch = async (url, init = {}) => {
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? init.body : "";
    state.seen.push(`${method} ${url}`);
    if (url === RAILWAY_API) {
      const { query, variables } = JSON.parse(body) as {
        query: string;
        variables: Record<string, unknown>;
      };
      const serviceName = (id: unknown) => String(id).replace(/^svc-/, "");
      if (query.includes("projectToken"))
        return reply({
          data: { projectToken: { projectId: state.railway.projectId, environmentId: "env-1" } },
        });
      if (query.includes("environment(id"))
        return reply({
          data: { environment: { id: "env-1", name: state.railway.environmentName } },
        });
      if (query.includes("project(id"))
        return reply({
          data: {
            project: {
              services: { edges: SERVICES.map((name) => ({ node: { id: `svc-${name}`, name } })) },
            },
          },
        });
      if (query.includes("domains("))
        return reply({
          data: {
            domains: {
              serviceDomains: state.railway.domain ? [{ domain: state.railway.domain }] : [],
              customDomains: [],
            },
          },
        });
      if (query.includes("variables("))
        return reply({
          data: { variables: state.railway.variables.get(serviceName(variables.serviceId)) },
        });
      if (query.includes("variableCollectionUpsert")) {
        const input = variables.input as {
          projectId: string;
          environmentId: string;
          serviceId: string;
          variables: Record<string, string>;
          skipDeploys: boolean;
        };
        expect(input.projectId).toBe(railwayProject);
        expect(input.skipDeploys).toBe(true);
        const name = serviceName(input.serviceId);
        state.railway.variables.set(name, {
          ...state.railway.variables.get(name),
          ...input.variables,
        });
        state.writes.push(`railway ${name}`);
        return reply({ data: { variableCollectionUpsert: true } });
      }
      if (query.includes("variableDelete")) {
        const input = variables.input as {
          projectId: string;
          environmentId: string;
          serviceId: string;
          name: string;
        };
        expect(input.projectId).toBe(railwayProject);
        const svc = serviceName(input.serviceId);
        const nextVars = { ...state.railway.variables.get(svc) };
        delete nextVars[input.name];
        state.railway.variables.set(svc, nextVars);
        state.writes.push(`railway delete ${svc}:${input.name}`);
        return reply({ data: { variableDelete: true } });
      }
      return reply({ errors: [{ message: `unknown query ${query}` }] });
    }
    if (url.startsWith(VERCEL_API)) {
      const parsed = new URL(url);
      const path = parsed.pathname;
      if (path === "/v2/teams") return reply({ teams: state.vercel.teams.map((id) => ({ id })) });
      expect(parsed.searchParams.get("teamId")).toBe("team_1");
      if (path === `/v9/projects/${vercelProject}` && method === "GET")
        return reply(state.vercel.project);
      const delEnv = new RegExp(`^/v9/projects/${vercelProject}/env/(.+)$`).exec(path);
      if (delEnv && method === "DELETE") {
        state.vercel.envs = state.vercel.envs.filter((each) => each.id !== delEnv[1]);
        state.writes.push(`vercel delete ${delEnv[1]}`);
        return reply({ deleted: true });
      }
      if (path.startsWith("/v9/projects/")) return reply({ error: "not found" }, 404);
      if (path === `/v10/projects/${vercelProject}/env` && method === "GET") {
        const all = state.vercel.envs.map(({ value: _value, ...rest }) => rest);
        const pageSize = opts?.vercelPageSize;
        if (!pageSize) return reply({ envs: all });
        const offset = Number(parsed.searchParams.get("until") ?? "0");
        const slice = all.slice(offset, offset + pageSize);
        const next = offset + pageSize < all.length ? offset + pageSize : null;
        return reply({ envs: slice, pagination: { next } });
      }
      const single = new RegExp(`^/v1/projects/${vercelProject}/env/(.+)$`).exec(path);
      if (single) {
        const entry = state.vercel.envs.find((each) => each.id === single[1]);
        // Vercel never returns a sensitive value.
        return reply(entry?.type === "sensitive" ? { ...entry, value: "" } : entry);
      }
      if (path === `/v10/projects/${vercelProject}/env` && method === "POST") {
        expect(parsed.searchParams.get("upsert")).toBe("true");
        for (const entry of JSON.parse(body) as Omit<VercelEnv, "id">[]) {
          // The upsert replaces the project-wide entry only, as Vercel matches by branch too.
          state.vercel.envs = state.vercel.envs.filter(
            (each) => each.key !== entry.key || each.gitBranch || each.customEnvironmentIds,
          );
          state.vercel.envs.push({ id: `env_${++ids}`, ...entry });
        }
        state.writes.push("vercel");
        return reply({ created: [] });
      }
      return reply({ error: `unknown ${method} ${path}` }, 404);
    }
    if (url.startsWith(STRIPE_API)) {
      const parsed = new URL(url);
      const path = parsed.pathname;
      if (path === "/v1/webhook_endpoints" && method === "GET") {
        const all = state.stripe.endpoints.map(({ id, url, created }) => ({ id, url, created }));
        const pageSize = opts?.stripePageSize;
        if (!pageSize) return reply({ data: all, has_more: false });
        const startingAfter = parsed.searchParams.get("starting_after");
        const startIdx =
          startingAfter === null ? 0 : all.findIndex((each) => each.id === startingAfter) + 1;
        const slice = all.slice(startIdx, startIdx + pageSize);
        return reply({ data: slice, has_more: startIdx + pageSize < all.length });
      }
      if (path === "/v1/webhook_endpoints" && method === "POST") {
        const form = new URLSearchParams(body);
        const endpoint = {
          id: `we_${++ids}`,
          url: form.get("url")!,
          secret: `whsec_${"s".repeat(20)}${ids}`,
          created: ++createdClock,
        };
        expect(form.getAll("enabled_events[]")).toContain("payment_intent.succeeded");
        state.stripe.endpoints.push(endpoint);
        state.writes.push("stripe create");
        return reply(endpoint);
      }
      const removal = /^\/v1\/webhook_endpoints\/(.+)$/.exec(path);
      if (removal && method === "DELETE") {
        state.stripe.endpoints = state.stripe.endpoints.filter((each) => each.id !== removal[1]);
        state.writes.push("stripe delete");
        return reply({ deleted: true });
      }
    }
    return reply({ error: `unexpected ${method} ${url}` }, 500);
  };
  return { state, fetch };
}

const session = {
  VERCEL_TOKEN: "vercel-token-abcdefgh",
  RAILWAY_TOKEN: "railway-token-abcdefgh",
  STAGING_VERCEL_PROJECT_ID: VERCEL_PROJECT,
  STAGING_RAILWAY_PROJECT_ID: RAILWAY_PROJECT,
  STAGING_PAYLOAD_DATABASE_URL: NEON_PAYLOAD_URL,
  STRIPE_API_KEY: `sk_test_${"a".repeat(24)}`,
  NEXT_PUBLIC_STRIPE_KEY: `pk_test_${"b".repeat(24)}`,
  RESEND_API_KEY: `re_${"c".repeat(24)}`,
  RESEND_FROM_EMAIL: "Shop <onboarding@resend.dev>",
  STAGING_S3_ENDPOINT: "https://account.r2.cloudflarestorage.com",
  STAGING_S3_ACCESS_KEY_ID: "r2-access-key-id-1234",
  STAGING_S3_SECRET_ACCESS_KEY: "r2-secret-access-key-1234",
  STAGING_S3_BUCKET: "shopblok-staging",
  STAGING_S3_PRIVATE_BUCKET: "shopblok-staging-private",
  STAGING_S3_PUBLIC_URL: "https://pub-1234.r2.dev",
};

let counter = 0;
/** A known, recognisable value per secret, so the test can look for it in the output. */
const generate = () => `generated-secret-${String(++counter).padStart(4, "0")}-${"x".repeat(40)}`;

async function run(
  fetch: Fetch,
  argv: string[] = [],
  env: Record<string, string> = session,
): Promise<{ code: number; output: string }> {
  const lines: string[] = [];
  const code = await runStagingSecrets({
    argv,
    env,
    fetch,
    log: (line) => lines.push(line),
    generate,
  });
  return { code, output: lines.join("\n") };
}

/** Every value the platforms now hold, and every value the session held. */
function values(state: ReturnType<typeof platforms>["state"]): string[] {
  return [
    ...[...state.railway.variables.values()].flatMap((each) => Object.values(each)),
    ...state.vercel.envs.map((each) => each.value),
    ...state.stripe.endpoints.map((each) => each.secret),
    ...Object.values(session),
  ].filter(
    (each): each is string =>
      typeof each === "string" && each.length >= 8 && !/^shopblok-staging/.test(each),
  );
}

function expectNoValue(output: string, state: ReturnType<typeof platforms>["state"]) {
  for (const each of values(state)) expect(output, "a value was printed").not.toContain(each);
}

describe("pnpm staging:secrets (D134, D172)", () => {
  let world: ReturnType<typeof platforms>;
  beforeEach(() => {
    world = platforms();
    counter = 0;
  });

  it("sets every secret in its homes, sealed apart from the fingerprints, and prints no value", async () => {
    const { code, output } = await run(world.fetch);
    expect(code, output).toBe(0);
    const { railway, vercel, stripe } = world.state;
    const medusa = railway.variables.get("medusa")!;
    const worker = railway.variables.get("medusa-worker")!;
    const vercelValue = (key: string) => vercel.envs.find((each) => each.key === key);
    for (const spec of SECRETS)
      for (const home of spec.homes) {
        const held =
          home.app === "storefront"
            ? vercelValue(home.variable)?.value
            : railway.variables.get(home.app === "meilisearch" ? "meilisearch" : "medusa")![
                home.variable
              ];
        expect(held, `${spec.name} in ${home.app}`).toMatch(/^generated-secret-/);
        if (home.app === "backend") expect(worker[home.variable]).toBe(held);
      }
    // A shared secret is one value in both platforms.
    expect(medusa.CRON_SECRET).toBe(vercelValue("CRON_SECRET")?.value);
    expect(railway.variables.get("meilisearch")!.MEILI_MASTER_KEY).toBe(medusa.MEILISEARCH_API_KEY);
    // Vercel's types: secrets and keys sensitive; the fingerprints and what the browser's bundle
    // holds plain, in both environments.
    for (const entry of vercel.envs) {
      const readable =
        entry.key === "SHOPBLOK_SECRET_FINGERPRINTS" || entry.key.startsWith("NEXT_PUBLIC_");
      expect(entry.target).toEqual(["production", "preview"]);
      expect(entry.type, entry.key).toBe(readable ? "encrypted" : "sensitive");
      expect((entry as { visibility?: string }).visibility).toBe(readable ? "config" : "secret");
    }
    // The fingerprints match what was set, the same on both platforms.
    const prints = parseFingerprints(vercelValue("SHOPBLOK_SECRET_FINGERPRINTS")?.value) as Map<
      string,
      string
    >;
    expect(medusa.SHOPBLOK_SECRET_FINGERPRINTS).toBe(
      vercelValue("SHOPBLOK_SECRET_FINGERPRINTS")?.value,
    );
    expect(worker.SHOPBLOK_SECRET_FINGERPRINTS).toBe(
      vercelValue("SHOPBLOK_SECRET_FINGERPRINTS")?.value,
    );
    expect(prints.get("CRON_SECRET")).toBe(fingerprint("CRON_SECRET", String(medusa.CRON_SECRET)));
    // The integrations' keys, R2's under the apps' names; Payload's Neon database with verify-full TLS.
    expect(medusa.STRIPE_API_KEY).toBe(session.STRIPE_API_KEY);
    expect(medusa.S3_PRIVATE_BUCKET).toBe(session.STAGING_S3_PRIVATE_BUCKET);
    expect(vercelValue("S3_BUCKET")?.value).toBe(session.STAGING_S3_BUCKET);
    expect(vercelValue("NEXT_PUBLIC_STRIPE_KEY")?.value).toBe(session.NEXT_PUBLIC_STRIPE_KEY);
    expect(vercelValue("STRIPE_API_KEY")).toBeUndefined();
    const database = vercelValue("PAYLOAD_DATABASE_URL")?.value;
    expect(postgresTls(database)).toEqual({
      tls: true,
      mode: "verify-full",
      libpq: false,
      rootCert: false,
    });
    // Stripe's webhook, for Medusa's public address, its secret in both Medusa services.
    expect(stripe.endpoints.map((each) => each.url)).toEqual([
      `https://medusa-staging.up.railway.app${STRIPE_WEBHOOK_PATH}`,
    ]);
    expect(worker.STRIPE_WEBHOOK_SECRET).toBe(stripe.endpoints[0]!.secret);
    expect(output).toMatch(/missing {2}NEXT_PUBLIC_POSTHOG_KEY/);
    expectNoValue(output, world.state);
  });

  const oldSecret = (): VercelEnv => ({
    id: "env_old",
    key: "NEXT_PUBLIC_STRIPE_KEY",
    type: "sensitive",
    target: ["production", "preview"],
    value: "pk_test_old",
  });
  /** Vercel's answer when it takes the request and refuses one of its entries. */
  const refusingEntry: (inner: Fetch) => Fetch = (inner) => async (url, init) => {
    if (!String(url).startsWith(VERCEL_API) || init?.method !== "POST") return inner(url, init);
    return new Response(
      JSON.stringify({
        created: [],
        failed: [
          {
            error: {
              code: "ENV_CONFLICT",
              envVarKey: "NEXT_PUBLIC_STRIPE_KEY",
              value: session.NEXT_PUBLIC_STRIPE_KEY,
              message: `refused ${session.NEXT_PUBLIC_STRIPE_KEY}`,
            },
          },
        ],
      }),
      { status: 201 },
    );
  };

  it("removes a public value saved as a Secret before writing it as Config", async () => {
    world.state.vercel.envs.push(oldSecret());
    const { code, output } = await run(world.fetch);
    expect(code, output).toBe(0);
    const removed = world.state.writes.indexOf("vercel delete env_old");
    expect(removed).toBeGreaterThanOrEqual(0);
    expect(removed).toBeLessThan(world.state.writes.indexOf("vercel"));
    expect(
      world.state.vercel.envs.find((each) => each.key === "NEXT_PUBLIC_STRIPE_KEY")?.type,
    ).toBe("encrypted");
  });

  it("leaves a git branch's and a custom environment's entries alone", async () => {
    world.state.vercel.envs.push(
      oldSecret(),
      { ...oldSecret(), id: "env_branch", target: ["preview"], gitBranch: "feat/x" },
      { ...oldSecret(), id: "env_custom", target: [], customEnvironmentIds: ["env_qa"] },
    );
    const { code, output } = await run(world.fetch);
    expect(code, output).toBe(0);
    expect(world.state.writes.filter((each) => each.startsWith("vercel delete"))).toEqual([
      "vercel delete env_old",
    ]);
  });

  it("does not count a git branch's entry as covering an environment", async () => {
    world.state.vercel.envs.push({
      id: "env_branch",
      key: "PAYLOAD_DATABASE_URL",
      type: "sensitive",
      target: ["production", "preview"],
      value: "x",
      gitBranch: "feat/x",
    });
    const env: Record<string, string> = { ...session };
    delete env.STAGING_PAYLOAD_DATABASE_URL;
    const { output } = await run(world.fetch, ["--dry-run"], env);
    expect(output).toMatch(/missing {2}PAYLOAD_DATABASE_URL/);
  });

  it.each([[[]], [["--dry-run"]]])(
    "refuses to remove a Secret that reaches further than this run writes (%j)",
    async (args) => {
      world.state.vercel.envs.push({
        ...oldSecret(),
        target: ["production", "preview", "development"],
      });
      const { code, output } = await run(world.fetch, args);
      expect(code, output).toBe(1);
      expect(output).toMatch(/NEXT_PUBLIC_STRIPE_KEY: a Secret on Vercel for more than/);
      expect(world.state.writes).toEqual([]);
    },
  );

  it("says on --dry-run which Secret it would remove", async () => {
    world.state.vercel.envs.push(oldSecret());
    const { code, output } = await run(world.fetch, ["--dry-run"]);
    expect(code, output).toBe(0);
    expect(output).toMatch(/delete {3}NEXT_PUBLIC_STRIPE_KEY/);
    expect(world.state.writes).toEqual([]);
  });

  it("fails on an entry Vercel refused inside a 201, before the fingerprints, naming no value", async () => {
    const { code, output } = await run(refusingEntry(world.fetch));
    expect(code, output).toBe(1);
    expect(output).toContain("NEXT_PUBLIC_STRIPE_KEY (ENV_CONFLICT)");
    expect(output).not.toContain("may now be missing");
    expect(output).not.toContain(session.NEXT_PUBLIC_STRIPE_KEY);
    expect(world.state.railway.variables.get("medusa")!.SHOPBLOK_SECRET_FINGERPRINTS).toBe(
      undefined,
    );
  });

  it("says which removed entry may be missing when the write after it fails", async () => {
    world.state.vercel.envs.push(oldSecret());
    const { code, output } = await run(refusingEntry(world.fetch));
    expect(code, output).toBe(1);
    expect(output).toMatch(/NEXT_PUBLIC_STRIPE_KEY had been removed from Vercel and may now be/);
  });

  it("keeps everything on a second run: no new secret, no new webhook, and no fingerprint rewrite", async () => {
    await run(world.fetch);
    const before = structuredClone([...world.state.railway.variables]);
    world.state.writes = [];
    const { code, output } = await run(world.fetch);
    expect(code, output).toBe(0);
    for (const spec of SECRETS) expect(output).toContain(`kept     ${spec.name}`);
    expect(output).toMatch(/kept {5}STRIPE_WEBHOOK_SECRET/);
    expect(world.state.writes).not.toContain("stripe create");
    expect(output).not.toContain("SHOPBLOK_SECRET_FINGERPRINTS committed");
    expect([...world.state.railway.variables]).toEqual(before);
    expectNoValue(output, world.state);
  });

  it("rotates one non-dual secret by its rule, in both apps, and changes only its fingerprint", async () => {
    await run(world.fetch);
    const old = world.state.railway.variables.get("medusa")!;
    const { code, output } = await run(world.fetch, ["--rotate=CRON_SECRET"]);
    expect(code, output).toBe(0);
    const now = world.state.railway.variables.get("medusa")!;
    expect(now.CRON_SECRET).not.toBe(old.CRON_SECRET);
    expect(now.JWT_SECRET).toBe(old.JWT_SECRET);
    expect(world.state.vercel.envs.find((each) => each.key === "CRON_SECRET")?.value).toBe(
      now.CRON_SECRET,
    );
    const before = parseFingerprints(old.SHOPBLOK_SECRET_FINGERPRINTS as string) as Map<
      string,
      string
    >;
    const after = parseFingerprints(now.SHOPBLOK_SECRET_FINGERPRINTS as string) as Map<
      string,
      string
    >;
    for (const [name, print] of after)
      if (name === "CRON_SECRET") expect(print).not.toBe(before.get(name));
      else expect(print).toBe(before.get(name));
    expect(output).toMatch(/redeploy Medusa's server and worker, then Vercel's Production/);
    expectNoValue(output, world.state);
  });

  it("rolls Stripe's webhook when its secret was never stored", async () => {
    world.state.stripe.endpoints.push({
      id: "we_old",
      url: `https://medusa-staging.up.railway.app${STRIPE_WEBHOOK_PATH}`,
      secret: "whsec_lost_lost_lost_lost",
      created: 1_750_000_001,
    });
    const { code, output } = await run(world.fetch);
    expect(code, output).toBe(0);
    // The new endpoint first, every variable written, the old endpoint removed last.
    expect(world.state.writes[0]).toBe("stripe create");
    expect(world.state.writes.at(-1)).toBe("stripe delete");
    expect(world.state.stripe.endpoints.map((each) => each.id)).not.toContain("we_old");
    expect(world.state.stripe.endpoints).toHaveLength(1);
    expect(world.state.railway.variables.get("medusa")!.STRIPE_WEBHOOK_SECRET).toBe(
      world.state.stripe.endpoints[0]!.secret,
    );
    expect(output).toMatch(/Redeploy Medusa's server now/);
  });

  it("rolls back newly created webhook and withholds fingerprints when Vercel write fails, preserving old webhook", async () => {
    world.state.stripe.endpoints.push({
      id: "we_old",
      url: `https://medusa-staging.up.railway.app${STRIPE_WEBHOOK_PATH}`,
      secret: "whsec_lost_lost_lost_lost",
      created: 1_750_000_002,
    });
    const failing: Fetch = async (url, init) => {
      if (String(url).startsWith(VERCEL_API) && init?.method === "POST")
        return new Response(JSON.stringify({ error: { message: "rate limited" } }), {
          status: 429,
        });
      return world.fetch(url, init);
    };
    const failed = await run(failing);
    expect(failed.code).toBe(1);
    expect(world.state.stripe.endpoints.map((each) => each.id)).toEqual(["we_old"]);
    expect(world.state.writes).toContain("stripe delete");
    expect(
      world.state.railway.variables.get("medusa")!.SHOPBLOK_SECRET_FINGERPRINTS,
    ).toBeUndefined();
    expect(
      world.state.vercel.envs.find((each) => each.key === "SHOPBLOK_SECRET_FINGERPRINTS"),
    ).toBeUndefined();
    // Next run rolls cleanly from we_old, sets everything, and commits fingerprints last.
    const again = await run(world.fetch);
    expect(again.code, again.output).toBe(0);
    expect(world.state.stripe.endpoints).toHaveLength(1);
    expect(world.state.stripe.endpoints[0]!.id).not.toBe("we_old");
    expect(world.state.railway.variables.get("medusa")!.STRIPE_WEBHOOK_SECRET).toBe(
      world.state.stripe.endpoints[0]!.secret,
    );
    expect(
      world.state.vercel.envs.find((each) => each.key === "SHOPBLOK_SECRET_FINGERPRINTS")?.value,
    ).toBeDefined();
  });

  it("rolls back newly created webhook and commits no fingerprints when Railway or final commit fails", async () => {
    // Failure mid-Railway (medusa-worker upsert fails).
    const failingRailway: Fetch = async (url, init) => {
      if (url === RAILWAY_API && typeof init?.body === "string") {
        const parsed = JSON.parse(init.body) as {
          query: string;
          variables?: { input?: { serviceId?: string } };
        };
        if (
          parsed.query.includes("variableCollectionUpsert") &&
          parsed.variables?.input?.serviceId === "svc-medusa-worker"
        ) {
          return new Response(JSON.stringify({ errors: [{ message: "railway write error" }] }), {
            status: 200,
          });
        }
      }
      return world.fetch(url, init);
    };
    const failedRailway = await run(failingRailway);
    expect(failedRailway.code).toBe(1);
    expect(world.state.stripe.endpoints).toEqual([]);
    expect(
      world.state.railway.variables.get("medusa")!.SHOPBLOK_SECRET_FINGERPRINTS,
    ).toBeUndefined();
    expect(
      world.state.vercel.envs.find((each) => each.key === "SHOPBLOK_SECRET_FINGERPRINTS"),
    ).toBeUndefined();

    // Failure during final Vercel fingerprint commit (first Vercel POST succeeds, second fails).
    const secondWorld = platforms();
    let vercelPosts = 0;
    const failingCommit: Fetch = async (url, init) => {
      if (String(url).startsWith(VERCEL_API) && init?.method === "POST") {
        vercelPosts++;
        if (vercelPosts === 2) {
          return new Response(JSON.stringify({ error: { message: "commit failed" } }), {
            status: 500,
          });
        }
      }
      return secondWorld.fetch(url, init);
    };
    const failedCommit = await run(failingCommit);
    expect(failedCommit.code).toBe(1);
    expect(secondWorld.state.stripe.endpoints).toEqual([]);
    expect(
      secondWorld.state.vercel.envs.find((each) => each.key === "SHOPBLOK_SECRET_FINGERPRINTS"),
    ).toBeUndefined();

    // Failure deleting old webhook AFTER fingerprints committed -> preserves new endpoint & prints.
    const thirdWorld = platforms();
    thirdWorld.state.stripe.endpoints.push({
      id: "we_old",
      url: `https://medusa-staging.up.railway.app${STRIPE_WEBHOOK_PATH}`,
      secret: "whsec_lost_lost_lost_lost",
      created: 1_750_000_003,
    });
    const failingOldDelete: Fetch = async (url, init) => {
      if (String(url).includes("/v1/webhook_endpoints/we_old") && init?.method === "DELETE") {
        return new Response(JSON.stringify({ error: { message: "stripe delete error" } }), {
          status: 500,
        });
      }
      return thirdWorld.fetch(url, init);
    };
    const postCommitFail = await run(failingOldDelete);
    expect(postCommitFail.code).toBe(1);
    expect(thirdWorld.state.stripe.endpoints.map((each) => each.id)).toContain("we_old");
    expect(thirdWorld.state.stripe.endpoints).toHaveLength(2);
    expect(
      thirdWorld.state.vercel.envs.find((each) => each.key === "SHOPBLOK_SECRET_FINGERPRINTS")
        ?.value,
    ).toBeDefined();
  });

  it("reads Neon URI from STAGING_PAYLOAD_DATABASE_URL or DATABASE_URI, drops PAYLOAD_DATABASE_URL fallback, and reports env key on local/empty host", async () => {
    // Missing in session and missing on Vercel -> reports missing; ignores PAYLOAD_DATABASE_URL.
    const { STAGING_PAYLOAD_DATABASE_URL: _drop, ...withoutDb } = session;
    const missing = await run(world.fetch, [], {
      ...withoutDb,
      PAYLOAD_DATABASE_URL: `${NEON_PAYLOAD_URL}?sslmode=verify-full`,
    });
    expect(missing.code, missing.output).toBe(0);
    expect(missing.output).toMatch(/missing {2}PAYLOAD_DATABASE_URL/);

    // Provided via DATABASE_URI fallback -> masked & upgraded to sslmode=verify-full.
    const fallbackUri = `postgresql://neon:supersecret_db_pw@ep-fallback.eu-central-1.aws.neon.tech/neondb?sslmode=require&uselibpqcompat=true`;
    const withFallback = await run(world.fetch, [], { ...withoutDb, DATABASE_URI: fallbackUri });
    expect(withFallback.code, withFallback.output).toBe(0);
    expect(withFallback.output).not.toContain("supersecret_db_pw");
    expect(world.state.vercel.envs.find((each) => each.key === "PAYLOAD_DATABASE_URL")?.value).toBe(
      "postgresql://neon:supersecret_db_pw@ep-fallback.eu-central-1.aws.neon.tech/neondb?sslmode=verify-full",
    );

    // Subsequent run without DB var in session -> reports kept PAYLOAD_DATABASE_URL.
    const keptRun = await run(world.fetch, [], withoutDb);
    expect(keptRun.code, keptRun.output).toBe(0);
    expect(keptRun.output).toContain("kept     PAYLOAD_DATABASE_URL");

    // Local/empty host and ?host=localhost refused before any write, reporting matched env key.
    for (const [key, badUrl] of [
      ["STAGING_PAYLOAD_DATABASE_URL", "postgresql://postgres:secret_local_pw@localhost:5432/app"],
      ["DATABASE_URI", "postgresql://postgres:secret_local_pw@127.0.0.1:5432/app"],
      ["STAGING_PAYLOAD_DATABASE_URL", "postgresql:///neondb?sslmode=verify-full"],
      [
        "STAGING_PAYLOAD_DATABASE_URL",
        "postgresql://neon:secret_local_pw@ep-1.aws.neon.tech/neondb?host=localhost",
      ],
    ] as const) {
      const fresh = platforms();
      const res = await run(fresh.fetch, [], { ...withoutDb, [key]: badUrl });
      expect(res.code).toBe(1);
      expect(res.output).toContain(key);
      expect(res.output).not.toContain("secret_local_pw");
      expect(fresh.state.writes).toEqual([]);
    }
  });

  it("rewrites secrets whose Vercel entry misses any VERCEL_TARGETS (production or preview)", async () => {
    await run(world.fetch);
    const oldSecret = world.state.vercel.envs.find((each) => each.key === "CRON_SECRET")!.value;
    // Simulate CRON_SECRET existing on preview only (missing production).
    world.state.vercel.envs = world.state.vercel.envs.map((each) =>
      each.key === "CRON_SECRET" ? { ...each, target: ["preview"] } : each,
    );
    const { code, output } = await run(world.fetch);
    expect(code, output).toBe(0);
    expect(output).toContain("set      CRON_SECRET");
    const updated = world.state.vercel.envs.find((each) => each.key === "CRON_SECRET")!;
    expect(updated.target).toEqual(["production", "preview"]);
    expect(updated.value).not.toBe(oldSecret);
    expect(world.state.railway.variables.get("medusa")!.CRON_SECRET).toBe(updated.value);
    expect(world.state.railway.variables.get("medusa-worker")!.CRON_SECRET).toBe(updated.value);
  });

  it("rewrites multi-entry SHOPBLOK_SECRET_FINGERPRINTS on Vercel when a separate preview entry is stale", async () => {
    await run(world.fetch);
    const currentPrints = world.state.vercel.envs.find(
      (each) => each.key === "SHOPBLOK_SECRET_FINGERPRINTS",
    )!.value;
    world.state.vercel.envs = [
      ...world.state.vercel.envs.filter((each) => each.key !== "SHOPBLOK_SECRET_FINGERPRINTS"),
      {
        id: "env_fp_prod",
        key: "SHOPBLOK_SECRET_FINGERPRINTS",
        type: "encrypted",
        target: ["production"],
        value: currentPrints,
      },
      {
        id: "env_fp_preview",
        key: "SHOPBLOK_SECRET_FINGERPRINTS",
        type: "encrypted",
        target: ["preview"],
        value: "CRON_SECRET=stale",
      },
    ];
    const { code, output } = await run(world.fetch);
    expect(code, output).toBe(0);
    expect(output).toContain("Vercel: SHOPBLOK_SECRET_FINGERPRINTS committed");
    const consolidated = world.state.vercel.envs.filter(
      (each) => each.key === "SHOPBLOK_SECRET_FINGERPRINTS",
    );
    expect(consolidated).toHaveLength(1);
    expect(consolidated[0]!.target).toEqual(["production", "preview"]);
    expect(consolidated[0]!.value).toBe(currentPrints);
  });

  it("inspects Railway across medusa, medusa-worker, meilisearch and treats sealed null variables as set", async () => {
    await run(world.fetch);
    // Seal every secret/integration on Railway (`null` returned by Railway GraphQL).
    for (const svc of ["medusa", "medusa-worker", "meilisearch"]) {
      const vars = { ...world.state.railway.variables.get(svc) };
      for (const key of Object.keys(vars)) {
        if (key !== "SHOPBLOK_SECRET_FINGERPRINTS") vars[key] = null;
      }
      world.state.railway.variables.set(svc, vars);
    }
    const sealedRun = await run(world.fetch);
    expect(sealedRun.code, sealedRun.output).toBe(0);
    for (const spec of SECRETS) expect(sealedRun.output).toContain(`kept     ${spec.name}`);
    expect(sealedRun.output).toMatch(/kept {5}STRIPE_WEBHOOK_SECRET/);

    // Delete CRON_SECRET on medusa-worker only -> triggers set.
    const workerVars = { ...world.state.railway.variables.get("medusa-worker") };
    delete workerVars.CRON_SECRET;
    world.state.railway.variables.set("medusa-worker", workerVars);
    const missingWorker = await run(world.fetch);
    expect(missingWorker.code, missingWorker.output).toBe(0);
    expect(missingWorker.output).toContain("set      CRON_SECRET");
    expect(missingWorker.output).toContain("kept     JWT_SECRET");

    // Delete MEILI_MASTER_KEY on meilisearch -> triggers set.
    const meiliVars = { ...world.state.railway.variables.get("meilisearch") };
    delete meiliVars.MEILI_MASTER_KEY;
    world.state.railway.variables.set("meilisearch", meiliVars);
    const missingMeili = await run(world.fetch);
    expect(missingMeili.code, missingMeili.output).toBe(0);
    expect(missingMeili.output).toContain("set      MEILI_MASTER_KEY");

    // Delete STRIPE_WEBHOOK_SECRET on medusa-worker -> triggers webhook roll.
    const workerVars2 = { ...world.state.railway.variables.get("medusa-worker") };
    delete workerVars2.STRIPE_WEBHOOK_SECRET;
    world.state.railway.variables.set("medusa-worker", workerVars2);
    const oldId = world.state.stripe.endpoints[0]!.id;
    const missingHook = await run(world.fetch);
    expect(missingHook.code, missingHook.output).toBe(0);
    expect(missingHook.output).toMatch(/roll {5}Stripe's webhook/);
    expect(world.state.stripe.endpoints).toHaveLength(1);
    expect(world.state.stripe.endpoints[0]!.id).not.toBe(oldId);
  });

  it("paginates multi-page VercelApi.envs and StripeApi.findEndpoints responses and fails closed at MAX_PAGES", async () => {
    const paged = platforms({ vercelPageSize: 3, stripePageSize: 2 });
    paged.state.stripe.endpoints.push(
      {
        id: "we_other_1",
        url: "https://other1.example.com/hook",
        secret: "whsec_other_1111111111",
        created: 1_750_000_010,
      },
      {
        id: "we_other_2",
        url: "https://other2.example.com/hook",
        secret: "whsec_other_2222222222",
        created: 1_750_000_011,
      },
      {
        id: "we_other_3",
        url: "https://other3.example.com/hook",
        secret: "whsec_other_3333333333",
        created: 1_750_000_012,
      },
    );
    const first = await run(paged.fetch);
    expect(first.code, first.output).toBe(0);
    paged.state.seen = [];
    const second = await run(paged.fetch);
    expect(second.code, second.output).toBe(0);
    for (const spec of SECRETS) expect(second.output).toContain(`kept     ${spec.name}`);
    expect(second.output).toMatch(/kept {5}STRIPE_WEBHOOK_SECRET/);
    expect(paged.state.seen.some((each) => each.includes("until="))).toBe(true);
    expect(paged.state.seen.some((each) => each.includes("starting_after="))).toBe(true);

    // Vercel > MAX_PAGES -> fails closed before any write.
    let vPage = 0;
    const vercelOverflow: Fetch = async (url, init) => {
      if (
        String(url).includes(`/v10/projects/${VERCEL_PROJECT}/env`) &&
        (init?.method ?? "GET") === "GET"
      ) {
        vPage++;
        return new Response(JSON.stringify({ envs: [], pagination: { next: vPage } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return world.fetch(url, init);
    };
    const vFail = await run(vercelOverflow);
    expect(vFail.code).toBe(1);
    expect(vFail.output).toMatch(/exceeded 100 pages/);
    expect(world.state.writes).toEqual([]);

    // Stripe > MAX_PAGES -> fails closed before any write.
    let sPage = 0;
    const stripeOverflow: Fetch = async (url, init) => {
      if (String(url).includes("/v1/webhook_endpoints") && (init?.method ?? "GET") === "GET") {
        sPage++;
        return new Response(
          JSON.stringify({
            data: [{ id: `we_page_${sPage}`, url: "https://other.example.com" }],
            has_more: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return world.fetch(url, init);
    };
    const sFail = await run(stripeOverflow);
    expect(sFail.code).toBe(1);
    expect(sFail.output).toMatch(/exceeded 100 pages/);
    expect(world.state.writes).toEqual([]);
  });

  it("distinguishes unset optional settings from required missing keys and copies optional integration keys", async () => {
    const baseRun = await run(world.fetch);
    expect(baseRun.code, baseRun.output).toBe(0);
    expect(baseRun.output).toMatch(
      /missing {2}NEXT_PUBLIC_POSTHOG_KEY \(that integration stays on its fallback\)/,
    );
    expect(baseRun.output).toContain(
      "optional STAGING_S3_REGION (not set; using integration default)",
    );
    expect(baseRun.output).toContain("optional POSTHOG_HOST (not set; using integration default)");
    expect(baseRun.output).not.toContain(
      "STAGING_S3_REGION (that integration stays on its fallback)",
    );

    const withOptional = {
      ...session,
      STAGING_S3_REGION: "eu-central",
      POSTHOG_HOST: "https://eu.i.posthog.com",
      NEXT_PUBLIC_POSTHOG_HOST: "https://eu.i.posthog.com",
      RESEND_NEWSLETTER_SEGMENT_ID: "seg_1234567890",
      SENTRY_TRACES_SAMPLE_RATE: "0.25",
      SENTRY_RELEASE: "shopblok@1.2.3",
      SENTRY_AUTH_TOKEN: "sntrys_super_secret_auth_token_1234",
      SENTRY_ORG: "shopblok-org",
      SENTRY_PROJECT: "shopblok-storefront",
    };
    const { code, output } = await run(world.fetch, [], withOptional);
    expect(code, output).toBe(0);
    expect(output).not.toContain("sntrys_super_secret_auth_token_1234");
    const medusa = world.state.railway.variables.get("medusa")!;
    const worker = world.state.railway.variables.get("medusa-worker")!;
    const vercelValue = (key: string) =>
      world.state.vercel.envs.find((each) => each.key === key)?.value;
    expect(medusa.S3_REGION).toBe("eu-central");
    expect(worker.S3_REGION).toBe("eu-central");
    expect(medusa.POSTHOG_HOST).toBe("https://eu.i.posthog.com");
    expect(medusa.SENTRY_TRACES_SAMPLE_RATE).toBe("0.25");
    expect(medusa.SENTRY_RELEASE).toBe("shopblok@1.2.3");
    expect(vercelValue("S3_REGION")).toBe("eu-central");
    expect(vercelValue("NEXT_PUBLIC_POSTHOG_HOST")).toBe("https://eu.i.posthog.com");
    expect(vercelValue("RESEND_NEWSLETTER_SEGMENT_ID")).toBe("seg_1234567890");
    expect(vercelValue("SENTRY_TRACES_SAMPLE_RATE")).toBe("0.25");
    expect(vercelValue("SENTRY_RELEASE")).toBe("shopblok@1.2.3");
    expect(vercelValue("SENTRY_AUTH_TOKEN")).toBe("sntrys_super_secret_auth_token_1234");
    expect(vercelValue("SENTRY_ORG")).toBe("shopblok-org");
    expect(vercelValue("SENTRY_PROJECT")).toBe("shopblok-storefront");
  });

  it("writes nothing on --dry-run", async () => {
    const { code, output } = await run(world.fetch, ["--dry-run"]);
    expect(code, output).toBe(0);
    expect(world.state.writes).toEqual([]);
    expect(output).toMatch(/nothing written/);
    expectNoValue(output, world.state);
  });

  describe("refuses before its first write", () => {
    const refused = async (env: Record<string, string> = session) => {
      const result = await run(world.fetch, [], env);
      expect(result.code).toBe(1);
      expect(world.state.writes).toEqual([]);
      expect(world.state.seen.filter((each) => each.startsWith("POST https://api.vercel"))).toEqual(
        [],
      );
      expectNoValue(result.output, world.state);
      return result.output;
    };

    it("another Railway project than STAGING_RAILWAY_PROJECT_ID", async () => {
      world.state.railway.projectId = "rw-other-project";
      expect(await refused()).toMatch(/another Railway project/);
    });

    it("a Railway environment other than staging", async () => {
      world.state.railway.environmentName = "production";
      expect(await refused()).toMatch(/"production" environment/);
    });

    it("a Vercel project that does not build this repository's storefront", async () => {
      world.state.vercel.project = {
        ...world.state.vercel.project,
        link: { org: "neno221", repo: "shopbloks-next" },
      };
      expect(await refused()).toMatch(/does not build/);
    });

    it("a Vercel project id that is not the one named", async () => {
      expect(await refused({ ...session, STAGING_VERCEL_PROJECT_ID: "prj_other" })).toMatch(/404/);
    });

    it("a live Stripe key", async () => {
      expect(await refused({ ...session, STRIPE_API_KEY: `sk_live_${"z".repeat(24)}` })).toMatch(
        /test keys only/,
      );
      expect(world.state.seen).toEqual([]);
    });

    it("a missing token", async () => {
      const { VERCEL_TOKEN: _token, ...rest } = session;
      expect(await refused(rest)).toMatch(/VERCEL_TOKEN/);
    });
  });

  describe("--env=production (M9 T141, ARCH-03)", () => {
    const prodDbPw = ["prod", "pg", "secret", "9999"].join("-");
    const prodDb =
      "postgresql://neondb_owner:" +
      prodDbPw +
      "@ep-prod-eu-pooler.eu-central-1.aws.neon.tech/neondb";
    const prodDirectDb =
      "postgresql://neondb_owner:" + prodDbPw + "@ep-prod-eu.eu-central-1.aws.neon.tech/neondb";
    const prodSession = {
      VERCEL_TOKEN: "vercel-prod-token-abcdefgh",
      RAILWAY_TOKEN: "railway-prod-token-abcdefgh",
      PRODUCTION_VERCEL_PROJECT_ID: PROD_VERCEL_PROJECT,
      PRODUCTION_RAILWAY_PROJECT_ID: PROD_RAILWAY_PROJECT,
      PRODUCTION_PAYLOAD_DATABASE_URL: prodDb,
      PRODUCTION_PAYLOAD_DATABASE_URL_DIRECT: prodDirectDb,
      // Even if staging/integration keys happen to be in the shell, production must copy ZERO of them.
      STRIPE_API_KEY: `sk_live_${"z".repeat(24)}`,
      NEXT_PUBLIC_STRIPE_KEY: `pk_live_${"y".repeat(24)}`,
      RESEND_API_KEY: `re_${"r".repeat(24)}`,
      STAGING_S3_ACCESS_KEY_ID: "r2-staging-key-1234",
      S3_ACCESS_KEY_ID: "r2-direct-key-1234",
    };

    it("generates secrets, sets Vercel production target only, writes Neon URLs, and copies ZERO integration keys or webhooks", async () => {
      const prod = platforms({
        railwayProjectId: PROD_RAILWAY_PROJECT,
        vercelProjectId: PROD_VERCEL_PROJECT,
        environmentName: "production",
        domain: "api.shop.example",
      });
      const { code, output } = await run(prod.fetch, ["--env=production"], prodSession);
      expect(code, output).toBe(0);
      expect(output).toContain("Integrations' keys: skipped on production");
      const medusa = prod.state.railway.variables.get("medusa")!;
      const worker = prod.state.railway.variables.get("medusa-worker")!;
      for (const spec of SECRETS) {
        for (const home of spec.homes) {
          const held =
            home.app === "storefront"
              ? prod.state.vercel.envs.find((each) => each.key === home.variable)?.value
              : prod.state.railway.variables.get(
                  home.app === "meilisearch" ? "meilisearch" : "medusa",
                )![home.variable];
          expect(held, `${spec.name} in ${home.app}`).toMatch(/^generated-secret-/);
          if (home.app === "backend") expect(worker[home.variable]).toBe(held);
        }
      }
      // Every Vercel env targets ONLY ["production"] (no preview).
      for (const entry of prod.state.vercel.envs) {
        expect(entry.target).toEqual(["production"]);
      }
      // Both pooled and direct Neon URLs written with sslmode=verify-full.
      const pooled = prod.state.vercel.envs.find((e) => e.key === "PAYLOAD_DATABASE_URL")?.value;
      const direct = prod.state.vercel.envs.find(
        (e) => e.key === "PAYLOAD_DATABASE_URL_DIRECT",
      )?.value;
      expect(postgresTls(pooled)).toEqual({
        tls: true,
        mode: "verify-full",
        libpq: false,
        rootCert: false,
      });
      expect(postgresTls(direct)).toEqual({
        tls: true,
        mode: "verify-full",
        libpq: false,
        rootCert: false,
      });
      // Zero integration keys copied and zero Stripe API calls made.
      expect(medusa.STRIPE_API_KEY).toBeUndefined();
      expect(medusa.RESEND_API_KEY).toBeUndefined();
      expect(medusa.S3_ACCESS_KEY_ID).toBeUndefined();
      expect(medusa.STRIPE_WEBHOOK_SECRET).toBeUndefined();
      expect(
        prod.state.vercel.envs.find((e) => e.key === "NEXT_PUBLIC_STRIPE_KEY"),
      ).toBeUndefined();
      expect(
        prod.state.seen.filter(
          (each) => new URL(each.split(" ", 2)[1]!).hostname === "api.stripe.com",
        ),
      ).toEqual([]);
      expect(output).not.toContain("prod-pg-secret-9999");
      expectNoValue(output, prod.state);

      // Second run is idempotent with no fingerprint rewrite.
      prod.state.writes = [];
      const second = await run(prod.fetch, ["--env=production"], prodSession);
      expect(second.code, second.output).toBe(0);
      for (const spec of SECRETS) expect(second.output).toContain(`kept     ${spec.name}`);
      expect(second.output).not.toContain("SHOPBLOK_SECRET_FINGERPRINTS committed");
    });

    it("refuses staging/production project ID or Neon DB URL collisions before writing", async () => {
      const prod = platforms({
        railwayProjectId: PROD_RAILWAY_PROJECT,
        vercelProjectId: PROD_VERCEL_PROJECT,
        environmentName: "production",
      });
      const sameVercel = await run(prod.fetch, ["--env=production"], {
        ...prodSession,
        STAGING_VERCEL_PROJECT_ID: PROD_VERCEL_PROJECT,
      });
      expect(sameVercel.code).toBe(1);
      expect(sameVercel.output).toMatch(
        /PRODUCTION_VERCEL_PROJECT_ID matches STAGING_VERCEL_PROJECT_ID/,
      );
      expect(prod.state.writes).toEqual([]);

      const sameRailway = await run(prod.fetch, ["--env=production"], {
        ...prodSession,
        STAGING_RAILWAY_PROJECT_ID: PROD_RAILWAY_PROJECT,
      });
      expect(sameRailway.code).toBe(1);
      expect(sameRailway.output).toMatch(
        /PRODUCTION_RAILWAY_PROJECT_ID matches STAGING_RAILWAY_PROJECT_ID/,
      );
      expect(prod.state.writes).toEqual([]);

      const sameDb = await run(prod.fetch, ["--env=production"], {
        ...prodSession,
        STAGING_PAYLOAD_DATABASE_URL: prodDb,
      });
      expect(sameDb.code).toBe(1);
      expect(sameDb.output).toMatch(
        /PRODUCTION_PAYLOAD_DATABASE_URL matches STAGING_PAYLOAD_DATABASE_URL/,
      );
      expect(prod.state.writes).toEqual([]);
    });
  });

  describe("zero-downtime dual-key rotation (--rotate & --retire, M9 T141, GAP-02)", () => {
    it("rotates REVALIDATE_SECRET staging REVALIDATE_SECRET_PREVIOUS on Vercel and retires it cleanly", async () => {
      await run(world.fetch);
      const oldMedusa = { ...world.state.railway.variables.get("medusa")! };
      const oldRevalidate = String(oldMedusa.REVALIDATE_SECRET);

      const rotated = await run(world.fetch, ["--rotate=REVALIDATE_SECRET"]);
      expect(rotated.code, rotated.output).toBe(0);
      const medusa = world.state.railway.variables.get("medusa")!;
      const vercelVal = (key: string) =>
        world.state.vercel.envs.find((each) => each.key === key)?.value;

      expect(medusa.REVALIDATE_SECRET).not.toBe(oldRevalidate);
      expect(vercelVal("REVALIDATE_SECRET")).toBe(medusa.REVALIDATE_SECRET);
      expect(vercelVal("REVALIDATE_SECRET_PREVIOUS")).toBe(oldRevalidate);
      // Backend does not verify REVALIDATE_SECRET, so *_PREVIOUS is only on Vercel.
      expect(medusa.REVALIDATE_SECRET_PREVIOUS).toBeUndefined();
      const prints = parseFingerprints(String(medusa.SHOPBLOK_SECRET_FINGERPRINTS)) as Map<
        string,
        string
      >;
      expect(prints.get("REVALIDATE_SECRET")).toBe(
        fingerprint("REVALIDATE_SECRET", String(medusa.REVALIDATE_SECRET)),
      );
      expect(prints.get("REVALIDATE_SECRET_PREVIOUS")).toBe(
        fingerprint("REVALIDATE_SECRET_PREVIOUS", oldRevalidate),
      );
      expect(rotated.output).toContain("--retire=REVALIDATE_SECRET");
      expectNoValue(rotated.output, world.state);

      // --retire --dry-run changes nothing.
      world.state.writes = [];
      const dryRetire = await run(world.fetch, ["--retire=REVALIDATE_SECRET", "--dry-run"]);
      expect(dryRetire.code, dryRetire.output).toBe(0);
      expect(world.state.writes).toEqual([]);
      expect(vercelVal("REVALIDATE_SECRET_PREVIOUS")).toBe(oldRevalidate);

      // --retire removes REVALIDATE_SECRET_PREVIOUS from Vercel and drops its fingerprint.
      const retired = await run(world.fetch, ["--retire=REVALIDATE_SECRET"]);
      expect(retired.code, retired.output).toBe(0);
      expect(vercelVal("REVALIDATE_SECRET_PREVIOUS")).toBeUndefined();
      const afterPrints = parseFingerprints(
        String(world.state.railway.variables.get("medusa")!.SHOPBLOK_SECRET_FINGERPRINTS),
      ) as Map<string, string>;
      expect(afterPrints.has("REVALIDATE_SECRET_PREVIOUS")).toBe(false);
      expect(afterPrints.get("REVALIDATE_SECRET")).toBe(prints.get("REVALIDATE_SECRET"));
      expectNoValue(retired.output, world.state);

      // Second --retire is an idempotent noop.
      world.state.writes = [];
      const noop = await run(world.fetch, ["--retire=REVALIDATE_SECRET"]);
      expect(noop.code, noop.output).toBe(0);
      expect(noop.output).toContain("already retired");
      expect(world.state.writes).toEqual([]);
    });

    it("rotates STOREFRONT_SIGNING_SECRET across both verifiers, refuses sealed without PREVIOUS_* or mismatch, and retires both", async () => {
      await run(world.fetch);
      const oldSigning = String(
        world.state.railway.variables.get("medusa")!.STOREFRONT_SIGNING_SECRET,
      );

      // Seal STOREFRONT_SIGNING_SECRET on Railway -> refuses without PREVIOUS_* or --force.
      world.state.railway.variables.get("medusa")!.STOREFRONT_SIGNING_SECRET = null;
      world.state.railway.variables.get("medusa-worker")!.STOREFRONT_SIGNING_SECRET = null;
      world.state.writes = [];
      const sealedRefused = await run(world.fetch, ["--rotate=STOREFRONT_SIGNING_SECRET"]);
      expect(sealedRefused.code).toBe(1);
      expect(sealedRefused.output).toMatch(/PREVIOUS_STOREFRONT_SIGNING_SECRET/);
      expect(world.state.writes).toEqual([]);

      // Wrong PREVIOUS_STOREFRONT_SIGNING_SECRET -> fingerprint mismatch refused before write.
      const badPrev = await run(world.fetch, ["--rotate=STOREFRONT_SIGNING_SECRET"], {
        ...session,
        PREVIOUS_STOREFRONT_SIGNING_SECRET: "wrong-previous-secret-value-1234",
      });
      expect(badPrev.code).toBe(1);
      expect(badPrev.output).toMatch(/does not match its active fingerprint/);
      expect(world.state.writes).toEqual([]);

      // Correct PREVIOUS_STOREFRONT_SIGNING_SECRET -> stages *_PREVIOUS on Railway + Vercel.
      const rotated = await run(world.fetch, ["--rotate=STOREFRONT_SIGNING_SECRET"], {
        ...session,
        PREVIOUS_STOREFRONT_SIGNING_SECRET: oldSigning,
      });
      expect(rotated.code, rotated.output).toBe(0);
      expect(world.state.railway.variables.get("medusa")!.STOREFRONT_SIGNING_SECRET_PREVIOUS).toBe(
        oldSigning,
      );
      expect(
        world.state.railway.variables.get("medusa-worker")!.STOREFRONT_SIGNING_SECRET_PREVIOUS,
      ).toBe(oldSigning);
      expect(
        world.state.vercel.envs.find((e) => e.key === "STOREFRONT_SIGNING_SECRET_PREVIOUS")?.value,
      ).toBe(oldSigning);
      expectNoValue(rotated.output, world.state);

      // Retire deletes from medusa, medusa-worker, and Vercel.
      const retired = await run(world.fetch, ["--retire=STOREFRONT_SIGNING_SECRET"]);
      expect(retired.code, retired.output).toBe(0);
      expect(
        world.state.railway.variables.get("medusa")!.STOREFRONT_SIGNING_SECRET_PREVIOUS,
      ).toBeUndefined();
      expect(
        world.state.railway.variables.get("medusa-worker")!.STOREFRONT_SIGNING_SECRET_PREVIOUS,
      ).toBeUndefined();
      expect(
        world.state.vercel.envs.find((e) => e.key === "STOREFRONT_SIGNING_SECRET_PREVIOUS"),
      ).toBeUndefined();

      // Sealed + --force rotates in place without staging *_PREVIOUS.
      world.state.railway.variables.get("medusa")!.STOREFRONT_SIGNING_SECRET = null;
      const forced = await run(world.fetch, ["--rotate=STOREFRONT_SIGNING_SECRET", "--force"]);
      expect(forced.code, forced.output).toBe(0);
      expect(
        world.state.railway.variables.get("medusa")!.STOREFRONT_SIGNING_SECRET_PREVIOUS,
      ).toBeUndefined();
    });

    it("rotates STRIPE_WEBHOOK_SECRET keeping the old endpoint alive until --retire=STRIPE_WEBHOOK_SECRET", async () => {
      await run(world.fetch);
      const oldEndpoint = world.state.stripe.endpoints[0]!;
      expect(world.state.stripe.endpoints).toHaveLength(1);

      const rotated = await run(world.fetch, ["--rotate=STRIPE_WEBHOOK_SECRET"]);
      expect(rotated.code, rotated.output).toBe(0);
      expect(world.state.stripe.endpoints).toHaveLength(2);
      const newEndpoint = world.state.stripe.endpoints.find((e) => e.id !== oldEndpoint.id)!;
      const medusa = world.state.railway.variables.get("medusa")!;
      const worker = world.state.railway.variables.get("medusa-worker")!;
      expect(medusa.STRIPE_WEBHOOK_SECRET).toBe(newEndpoint.secret);
      expect(medusa.STRIPE_WEBHOOK_SECRET_PREVIOUS).toBe(oldEndpoint.secret);
      expect(worker.STRIPE_WEBHOOK_SECRET_PREVIOUS).toBe(oldEndpoint.secret);
      const prints = parseFingerprints(String(medusa.SHOPBLOK_SECRET_FINGERPRINTS)) as Map<
        string,
        string
      >;
      expect(prints.get("STRIPE_WEBHOOK_SECRET_PREVIOUS")).toBe(
        fingerprint("STRIPE_WEBHOOK_SECRET_PREVIOUS", oldEndpoint.secret),
      );
      expectNoValue(rotated.output, world.state);

      // Refuses staging --retire=STRIPE_WEBHOOK_SECRET without STRIPE_API_KEY unless --force (Opt-2).
      const { STRIPE_API_KEY: _dropStripe, ...withoutStripe } = session;
      world.state.writes = [];
      const noStripeRefusal = await run(
        world.fetch,
        ["--retire=STRIPE_WEBHOOK_SECRET"],
        withoutStripe,
      );
      expect(noStripeRefusal.code).toBe(1);
      expect(noStripeRefusal.output).toMatch(/requires STRIPE_API_KEY/);
      expect(world.state.writes).toEqual([]);
      expect(world.state.stripe.endpoints).toHaveLength(2);

      // Retire with STRIPE_API_KEY deletes STRIPE_WEBHOOK_SECRET_PREVIOUS + old Stripe endpoint (keeping newest).
      const retired = await run(world.fetch, ["--retire=STRIPE_WEBHOOK_SECRET"]);
      expect(retired.code, retired.output).toBe(0);
      expect(world.state.stripe.endpoints.map((e) => e.id)).toEqual([newEndpoint.id]);
      expect(
        world.state.railway.variables.get("medusa")!.STRIPE_WEBHOOK_SECRET_PREVIOUS,
      ).toBeUndefined();
      expect(
        world.state.railway.variables.get("medusa-worker")!.STRIPE_WEBHOOK_SECRET_PREVIOUS,
      ).toBeUndefined();
      const afterPrints = parseFingerprints(
        String(world.state.railway.variables.get("medusa")!.SHOPBLOK_SECRET_FINGERPRINTS),
      ) as Map<string, string>;
      expect(afterPrints.has("STRIPE_WEBHOOK_SECRET_PREVIOUS")).toBe(false);

      // With --force, --retire=STRIPE_WEBHOOK_SECRET works without STRIPE_API_KEY (leaving Stripe untouched).
      await run(world.fetch, ["--rotate=STRIPE_WEBHOOK_SECRET"]);
      expect(world.state.stripe.endpoints).toHaveLength(2);
      const forceRetire = await run(
        world.fetch,
        ["--retire=STRIPE_WEBHOOK_SECRET", "--force"],
        withoutStripe,
      );
      expect(forceRetire.code, forceRetire.output).toBe(0);
      expect(
        world.state.railway.variables.get("medusa")!.STRIPE_WEBHOOK_SECRET_PREVIOUS,
      ).toBeUndefined();
      expect(world.state.stripe.endpoints).toHaveLength(2);
    });
  });
});

describe("parseArgs", () => {
  it("takes --env, --rotate, --retire, and rejects invalid combinations", () => {
    expect(parseArgs([])).toMatchObject({ env: "staging", dryRun: false });
    expect(parseArgs(["--env=production"])).toMatchObject({ env: "production" });
    expect(parseArgs(["--env=preview"])).toHaveProperty("error");
    expect(parseArgs(["--rotate=CRON_SECRET"])).toMatchObject({ rotate: "CRON_SECRET" });
    expect(parseArgs(["--rotate=STRIPE_WEBHOOK_SECRET"])).toMatchObject({
      env: "staging",
      rotate: "STRIPE_WEBHOOK_SECRET",
    });
    expect(parseArgs(["--env=production", "--rotate=STRIPE_WEBHOOK_SECRET"])).toHaveProperty(
      "error",
    );
    expect(parseArgs(["--rotate=NOPE"])).toHaveProperty("error");
    expect(parseArgs(["--rotate=AUTH_MFA_ENCRYPTION_KEY"])).toHaveProperty("error");
    expect(parseArgs(["--rotate=AUTH_MFA_ENCRYPTION_KEY", "--force"])).toMatchObject({
      force: true,
    });
    expect(parseArgs(["--retire=REVALIDATE_SECRET"])).toMatchObject({
      retire: "REVALIDATE_SECRET",
    });
    expect(parseArgs(["--retire=STRIPE_WEBHOOK_SECRET"])).toMatchObject({
      retire: "STRIPE_WEBHOOK_SECRET",
    });
    expect(parseArgs(["--retire=STRIPE_WEBHOOK_SECRET", "--force"])).toMatchObject({
      retire: "STRIPE_WEBHOOK_SECRET",
      force: true,
    });
    expect(parseArgs(["--retire=CRON_SECRET"])).toHaveProperty("error");
    expect(parseArgs(["--rotate=REVALIDATE_SECRET", "--retire=REVALIDATE_SECRET"])).toHaveProperty(
      "error",
    );
    expect(parseArgs(["--retire=REVALIDATE_SECRET", "--force"])).toHaveProperty("error");
    expect(parseArgs(["--force"])).toHaveProperty("error");
  });
});

describe("withTls", () => {
  it("sets sslmode=verify-full, strips case-variant duplicates, and rejects empty/query hosts", () => {
    const url = withTls(
      `${NEON_PAYLOAD_URL}?SSLMODE=disable&sslmode=require&USELIBPQCOMPAT=true&uselibpqcompat=1&SSLROOTCERT=/tmp/ca.pem&SSL=false&ssl=0`,
    );
    const parsed = new URL(url);
    expect(parsed.searchParams.getAll("sslmode")).toEqual(["verify-full"]);
    expect([...parsed.searchParams.keys()].map((k) => k.toLowerCase())).toEqual(["sslmode"]);
    expect(() => withTls("https://not-postgres.example.com")).toThrow();
    expect(() => withTls("not a url")).toThrow();
    expect(() => withTls("postgresql:///neondb?sslmode=verify-full")).toThrow();
    expect(() => withTls(`${NEON_PAYLOAD_URL}?host=localhost`)).toThrow();
    expect(() => withTls(`${NEON_PAYLOAD_URL}?HOST=`)).toThrow();
    expect(() => withTls(`${NEON_PAYLOAD_URL}?host=ep-other.aws.neon.tech`)).toThrow();
  });
});
