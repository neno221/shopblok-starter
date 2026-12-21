// `pnpm staging:secrets [--env=staging|production]` (M7 D134, T114; M9 D172, T131, T141):
// generates deployment secrets and writes them — plus Neon Payload Postgres' URI (and, on staging
// only, the integrations' test keys and Stripe's test webhook) — straight into Railway's `staging`
// or `production` environment and Vercel's project through their APIs. Also supports zero-downtime
// dual-key rotation (`--rotate=<NAME>` and `--retire=<NAME>`, GAP-02). The runner is here, with
// every platform call behind `fetch`, so its test drives it against stand-ins for Vercel, Railway
// and Stripe; `scripts/staging-secrets.ts` is the command.
//
// What it promises:
// - it acts only on the named environment's projects (`STAGING_*` or `PRODUCTION_*`), and refuses
//   any mismatch or staging/production collision before its first write;
// - on `--env=production`, it copies ZERO integration keys and never touches Stripe webhooks
//   (live keys are entered directly by the owner in platform dashboards, GO-LIVE.md step 4);
// - it prints names and outcomes only: every line goes through `maskKeys` with every value it has
//   generated, copied or been given;
// - it never reads a secret back from Vercel (write-only) or sealed Railway variables (`null`).
import { hostOf, isLocalHost } from "./checks.ts";
import {
  DUAL_KEY_SECRETS,
  FINGERPRINTS_VARIABLE,
  SECRETS,
  dualKeySpec,
  fingerprint,
  formatFingerprints,
  generateValue,
  parseFingerprints,
  postgresTls,
  type SecretSpec,
} from "./deploy-secrets.ts";
import { deployVariables, type DeployTargetEnv } from "./deploy-variables.ts";
import { maskKeys } from "./no-keys.ts";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type Env = Readonly<Record<string, string | undefined>>;

export const VERCEL_API = "https://api.vercel.com";
export const RAILWAY_API = "https://backboard.railway.com/graphql/v2";
export const STRIPE_API = "https://api.stripe.com";
const MAX_PAGES = 100;

/** Default Railway environment when `--env` is omitted (backwards-compatible). */
export const RAILWAY_ENVIRONMENT: DeployTargetEnv = "staging";
/** Railway's services, as `.railway/railway.ts` names them. */
export const RAILWAY_SERVICES = {
  backend: ["medusa", "medusa-worker"],
  meilisearch: ["meilisearch"],
  server: "medusa",
} as const;
/** What the storefront Vercel project builds (G11 / GO-LIVE.md): this repository's storefront. */
export const STOREFRONT_REPOSITORY = "neno221/shopblok-starter";
export const STOREFRONT_ROOT = "apps/storefront";
/** Default Vercel targets for staging (D132: Production is staging, previews share it). */
export const VERCEL_TARGETS = ["production", "preview"] as const;
/** Vercel target environments per deployment stage (production writes to Production only). */
export const VERCEL_TARGETS_BY_ENV: Readonly<Record<DeployTargetEnv, readonly string[]>> = {
  staging: ["production", "preview"],
  production: ["production"],
};

/** Where Medusa's Stripe provider takes its webhooks, and the events it handles. */
export const STRIPE_WEBHOOK_PATH = "/hooks/payment/stripe_stripe";
export const STRIPE_EVENTS = [
  "payment_intent.amount_capturable_updated",
  "payment_intent.succeeded",
  "payment_intent.payment_failed",
  "payment_intent.partially_funded",
] as const;
/** The fingerprints' record that the webhook's secret is stored (it is no table secret). */
export const WEBHOOK_RECORD = "STRIPE_WEBHOOK_SECRET";

export const HELP = `pnpm staging:secrets [--env=staging|production] [--dry-run] [--rotate=<NAME> [--force]] [--retire=<NAME>]

Generates deployment secrets and sets them plus Neon's Payload database URI in Railway and Vercel
(D134, D172, M9 T141). Prints names only.

  --env=staging|production  target environment (default: staging).
                            - staging: requires STAGING_{VERCEL,RAILWAY}_PROJECT_ID; copies test
                              integration keys, STAGING_PAYLOAD_DATABASE_URL (or DATABASE_URI),
                              and Stripe test webhook to Railway staging & Vercel production+preview.
                            - production: requires PRODUCTION_{VERCEL,RAILWAY}_PROJECT_ID; copies
                              PRODUCTION_PAYLOAD_DATABASE_URL and ZERO integration keys (live keys
                              belong in platform dashboards, GO-LIVE.md step 4) to Railway
                              production & Vercel production only.
  --dry-run                 say what it would do; writes nothing
  --rotate=<NAME>           rotate one secret (table secret, or STRIPE_WEBHOOK_SECRET on staging).
                            Dual-key secrets (REVALIDATE_SECRET, STOREFRONT_SIGNING_SECRET,
                            STRIPE_WEBHOOK_SECRET) stage <NAME>_PREVIOUS for zero-downtime rollout
                            (pass PREVIOUS_<NAME> when sealed on Railway, or --force for in-place).
                            AUTH_MFA_ENCRYPTION_KEY locks out enrolled admins: only with --force.
  --retire=<NAME>           remove <NAME>_PREVIOUS and its fingerprint after a dual-key rollout
                            (${DUAL_KEY_SECRETS.map((each) => each.name).join(", ")})
  -h, --help                this text`;

export type Options = {
  env: DeployTargetEnv;
  dryRun: boolean;
  rotate: string | undefined;
  retire: string | undefined;
  force: boolean;
};

const ROTATABLE_NAMES = [...SECRETS.map((each) => each.name), WEBHOOK_RECORD];
const RETIRABLE_NAMES = DUAL_KEY_SECRETS.map((each) => each.name);

export function parseArgs(argv: readonly string[]): Options | "help" | { error: string } {
  const options: Options = {
    env: "staging",
    dryRun: false,
    rotate: undefined,
    retire: undefined,
    force: false,
  };
  for (const arg of argv) {
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--force") options.force = true;
    else if (arg.startsWith("--env=")) {
      const target = arg.slice("--env=".length).trim();
      if (target !== "staging" && target !== "production")
        return { error: `--env must be "staging" or "production", not "${target}".` };
      options.env = target;
    } else if (arg.startsWith("--rotate=")) options.rotate = arg.slice("--rotate=".length).trim();
    else if (arg.startsWith("--retire=")) options.retire = arg.slice("--retire=".length).trim();
    else if (arg === "-h" || arg === "--help") return "help";
    else return { error: `Unknown option ${arg}` };
  }
  if (options.rotate !== undefined && options.retire !== undefined)
    return { error: "--rotate and --retire cannot be combined in one run." };
  if (options.rotate !== undefined) {
    if (!ROTATABLE_NAMES.includes(options.rotate))
      return {
        error: `--rotate takes one of: ${ROTATABLE_NAMES.join(", ")}.`,
      };
    if (options.rotate === WEBHOOK_RECORD && options.env === "production")
      return {
        error: `${WEBHOOK_RECORD} cannot be rotated via --env=production (live Stripe keys are never in a session); rotate it in Stripe and Railway dashboards (GO-LIVE.md, "Rotating a secret").`,
      };
    const spec = SECRETS.find((each) => each.name === options.rotate);
    if (spec?.rotation === "lock-out" && !options.force)
      return {
        error: `${spec.name}: ${spec.effect}. Run it again with --force if that is what you want.`,
      };
  }
  if (options.retire !== undefined) {
    if (!RETIRABLE_NAMES.includes(options.retire))
      return {
        error: `--retire takes a dual-key secret: ${RETIRABLE_NAMES.join(", ")}.`,
      };
  }
  if (options.force && options.rotate === undefined && options.retire !== WEBHOOK_RECORD)
    return { error: `--force goes with --rotate or --retire=${WEBHOOK_RECORD} only.` };
  return options;
}

/** A step that cannot go on: its message names what is wrong, never a value. */
export class Refusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Refusal";
  }
}

const value = (env: Env, name: string): string | undefined => env[name]?.trim() || undefined;

// ---------------------------------------------------------------------------------------------
// What to write

export type Target =
  { platform: "railway"; service: string } | { platform: "vercel"; sensitive: boolean };

export type Write = { variable: string; value: string; targets: Target[] };

const railway = (services: readonly string[]): Target[] =>
  services.map((service) => ({ platform: "railway", service }));
const vercel = (sensitive = true): Target[] => [{ platform: "vercel", sensitive }];

function targetsOf(home: SecretSpec["homes"][number]): Target[] {
  if (home.app === "backend") return railway(RAILWAY_SERVICES.backend);
  if (home.app === "meilisearch") return railway(RAILWAY_SERVICES.meilisearch);
  return vercel();
}

export type SecretDecision = { spec: SecretSpec; action: "kept" | "set" | "rotate" };

/**
 * Which secrets get a new value: one with no fingerprint, whose Vercel copy does not cover every
 * target for the active environment (`production`+`preview` on staging, `production` on
 * production), or whose Railway copy is missing on any target service (`medusa`, `medusa-worker`,
 * `meilisearch`) is set; `--rotate` sets it again. Railway sealed variables appear in GraphQL with
 * value `null`, which still counts as set.
 */
export function decideSecrets(input: {
  prints: ReadonlyMap<string, string>;
  vercelTargets: ReadonlyMap<string, ReadonlySet<string>>;
  railwayVars: ReadonlyMap<string, ReadonlyMap<string, string | null>>;
  rotate: string | undefined;
  expectedVercelTargets?: readonly string[];
}): SecretDecision[] {
  const wantTargets = input.expectedVercelTargets ?? VERCEL_TARGETS;
  return SECRETS.map((spec) => {
    if (input.rotate === spec.name) return { spec, action: "rotate" };
    const hasTargets = spec.homes.every((home) => {
      if (home.app === "storefront") {
        const targets = input.vercelTargets.get(home.variable);
        return wantTargets.every((target) => targets?.has(target) ?? false);
      }
      const services =
        home.app === "backend" ? RAILWAY_SERVICES.backend : RAILWAY_SERVICES.meilisearch;
      return services.every(
        (service) => input.railwayVars.get(service)?.has(home.variable) ?? false,
      );
    });
    return { spec, action: input.prints.has(spec.name) && hasTargets ? "kept" : "set" };
  });
}

/** The writes for the secrets that get a value, one per home, and their new fingerprints. */
export function secretWrites(
  decisions: readonly SecretDecision[],
  prints: ReadonlyMap<string, string>,
  generate: (spec: SecretSpec) => string = generateValue,
): { writes: Write[]; prints: Map<string, string> } {
  const next = new Map(prints);
  const writes: Write[] = [];
  for (const { spec, action } of decisions) {
    if (action === "kept") continue;
    const secret = generate(spec);
    next.set(spec.name, fingerprint(spec.name, secret));
    for (const home of spec.homes)
      writes.push({
        variable: home.variable,
        value: secret,
        targets: targetsOf(home),
      });
  }
  return { writes, prints: next };
}

/**
 * The integrations' keys the session holds for staging (`deployVariables("staging")`'s
 * `integration` rows): R2's from `STAGING_S3_*`, every other from the same name. A key the session
 * lacks is `missing` (that integration stays on its fallback). Stripe's webhook secret, its
 * rotation previous variable, and Payload's database addresses have their own steps.
 * Never called on `--env=production` (live keys are entered directly by the owner).
 */
export function integrationWrites(
  env: Env,
  targetEnv: DeployTargetEnv = "staging",
): {
  writes: Write[];
  missing: string[];
  optionalMissing: string[];
} {
  if (targetEnv === "production") {
    return { writes: [], missing: [], optionalMissing: [] };
  }
  const excluded = new Set([
    WEBHOOK_RECORD,
    "STRIPE_WEBHOOK_SECRET_PREVIOUS",
    "PAYLOAD_DATABASE_URL",
    "PAYLOAD_DATABASE_URL_DIRECT",
  ]);
  const rows = deployVariables("staging").filter(
    (each) => each.source === "integration" && !excluded.has(each.name),
  );
  const byName = new Map<string, { targets: Target[]; optional: boolean }>();
  for (const row of rows) {
    // A `NEXT_PUBLIC_` value is written into the browser's bundle: Vercel takes it as Config only.
    const targets =
      row.app === "backend"
        ? railway(RAILWAY_SERVICES.backend)
        : vercel(!row.name.startsWith("NEXT_PUBLIC_"));
    const prev = byName.get(row.name);
    byName.set(row.name, {
      targets: [...(prev?.targets ?? []), ...targets],
      optional: prev === undefined ? Boolean(row.optional) : prev.optional && Boolean(row.optional),
    });
  }
  const writes: Write[] = [];
  const missing: string[] = [];
  const optionalMissing: string[] = [];
  for (const [variable, { targets, optional }] of byName) {
    const from = variable.startsWith("S3_") ? `STAGING_${variable}` : variable;
    const found = value(env, from);
    if (found === undefined) {
      if (optional) optionalMissing.push(from);
      else missing.push(from);
    } else {
      writes.push({ variable, value: found, targets });
    }
  }
  return { writes, missing, optionalMissing };
}

/** Only test keys reach staging (D115): a live Stripe key is refused before anything is written. */
export function liveKeyRefusal(env: Env): string | undefined {
  const secret = value(env, "STRIPE_API_KEY");
  const publishable = value(env, "NEXT_PUBLIC_STRIPE_KEY");
  if (secret !== undefined && !/^(sk|rk)_test_/.test(secret))
    return "STRIPE_API_KEY is not a test key (sk_test_ or rk_test_): staging takes test keys only.";
  if (publishable !== undefined && !publishable.startsWith("pk_test_"))
    return "NEXT_PUBLIC_STRIPE_KEY is not a test key (pk_test_): staging takes test keys only.";
  return undefined;
}

/**
 * Payload's database address for Vercel (D172): Neon (`aws-eu-central-1`), with TLS verified against
 * the system CA bundle (Let's Encrypt ISRG Root X1) via `sslmode=verify-full` and zero
 * `uselibpqcompat` or custom `sslrootcert` pinning.
 */
export function withTls(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new Refusal("Payload's database address is not a postgres:// URL.");
  }
  if (!/^postgres(?:ql)?:$/.test(parsed.protocol))
    throw new Refusal("Payload's database address is not a postgres:// URL.");
  if (parsed.hostname === "") throw new Refusal("Payload's database address has no host.");
  for (const [rawKey, rawVal] of parsed.searchParams.entries()) {
    if (rawKey.toLowerCase() === "host") {
      const bare = rawVal.trim().replace(/^\[(.*)\]$/, "$1");
      if (bare === "" || isLocalHost(bare))
        throw new Refusal(
          "Payload's database address must not use a local or empty host parameter.",
        );
      throw new Refusal("Payload's database address must not override host in query parameters.");
    }
  }
  const strip = new Set(["sslmode", "uselibpqcompat", "sslrootcert", "ssl"]);
  for (const key of [...new Set(parsed.searchParams.keys())]) {
    if (strip.has(key.toLowerCase())) parsed.searchParams.delete(key);
  }
  parsed.searchParams.set("sslmode", "verify-full");
  const result = parsed.toString();
  const tls = postgresTls(result);
  if (tls === "invalid" || !tls.tls || tls.mode !== "verify-full" || tls.libpq || tls.rootCert) {
    throw new Refusal("Payload's database address must enforce sslmode=verify-full.");
  }
  return result;
}

function validateRemotePayloadUrl(
  payloadKey: string,
  payloadUrl: string,
  targetEnv: DeployTargetEnv,
): string {
  let rawParsed: URL | undefined;
  try {
    rawParsed = new URL(payloadUrl);
  } catch {
    rawParsed = undefined;
  }
  if (rawParsed !== undefined && /^postgres(?:ql)?:$/.test(rawParsed.protocol)) {
    const rawHost = hostOf(payloadUrl) ?? "";
    if (rawHost === "" || isLocalHost(rawHost))
      throw new Refusal(
        `${payloadKey} points to a local or empty host; ${targetEnv} requires Neon Postgres (aws-eu-central-1).`,
      );
    for (const [k, v] of rawParsed.searchParams.entries()) {
      if (k.toLowerCase() === "host") {
        const qHost = v.trim().replace(/^\[(.*)\]$/, "$1");
        if (qHost === "" || isLocalHost(qHost))
          throw new Refusal(
            `${payloadKey} uses a local or empty host query parameter; ${targetEnv} requires Neon Postgres (aws-eu-central-1).`,
          );
      }
    }
  }
  return withTls(payloadUrl);
}

// ---------------------------------------------------------------------------------------------
// The platforms

async function json(response: Response, what: string): Promise<unknown> {
  const text = await response.text();
  if (!response.ok) throw new Refusal(`${what} answered ${response.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Refusal(`${what} answered with no JSON.`);
  }
}

type Json = Record<string, unknown>;
const record = (input: unknown): Json =>
  typeof input === "object" && input !== null ? (input as Json) : {};

export class RailwayApi {
  private readonly fetch: Fetch;
  private readonly token: string;
  constructor(fetch: Fetch, token: string) {
    this.fetch = fetch;
    this.token = token;
  }

  async query(query: string, variables: Json = {}): Promise<Json> {
    const response = await this.fetch(RAILWAY_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Project-Access-Token": this.token },
      body: JSON.stringify({ query, variables }),
    });
    const body = record(await json(response, "Railway"));
    // Railway answers 200 with `errors` too.
    if (Array.isArray(body.errors) && body.errors.length > 0)
      throw new Refusal(
        `Railway refused: ${body.errors.map((each) => String(record(each).message)).join("; ")}`,
      );
    return record(body.data);
  }

  /** The project and environment the project token is for. */
  async scope(): Promise<{ projectId: string; environmentId: string; environmentName: string }> {
    const token = record(
      (await this.query("query { projectToken { projectId environmentId } }")).projectToken,
    );
    const projectId = String(token.projectId ?? "");
    const environmentId = String(token.environmentId ?? "");
    const environment = record(
      (
        await this.query("query ($id: String!) { environment(id: $id) { id name } }", {
          id: environmentId,
        })
      ).environment,
    );
    return { projectId, environmentId, environmentName: String(environment.name ?? "") };
  }

  async services(projectId: string): Promise<Map<string, string>> {
    const project = record(
      (
        await this.query(
          "query ($id: String!) { project(id: $id) { services { edges { node { id name } } } } }",
          { id: projectId },
        )
      ).project,
    );
    const edges = record(project.services).edges;
    const services = new Map<string, string>();
    for (const edge of Array.isArray(edges) ? edges : []) {
      const node = record(record(edge).node);
      services.set(String(node.name), String(node.id));
    }
    return services;
  }

  /**
   * Every non-empty variable on a service (`null` for sealed variables, string otherwise).
   * Sealed variables still exist on Railway (`null`), so presence checks treat them as set.
   */
  async variables(
    scope: { projectId: string; environmentId: string },
    serviceId: string,
  ): Promise<Map<string, string | null>> {
    const data = await this.query(
      "query ($projectId: String!, $environmentId: String!, $serviceId: String) { variables(projectId: $projectId, environmentId: $environmentId, serviceId: $serviceId) }",
      { ...scope, serviceId },
    );
    const out = new Map<string, string | null>();
    for (const [key, found] of Object.entries(record(data.variables))) {
      if (found === null) out.set(key, null);
      else if (typeof found === "string" && found.trim() !== "") out.set(key, found);
    }
    return out;
  }

  /** One variable of one service, rendered. Never printed. */
  async variable(
    scope: { projectId: string; environmentId: string },
    serviceId: string,
    name: string,
  ): Promise<string | undefined> {
    const found = (await this.variables(scope, serviceId)).get(name);
    return typeof found === "string" ? found : undefined;
  }

  /** The service's public domain (Railway's or a custom one), for Stripe's webhook. */
  async publicDomain(
    scope: { projectId: string; environmentId: string },
    serviceId: string,
  ): Promise<string | undefined> {
    const data = await this.query(
      "query ($projectId: String!, $environmentId: String!, $serviceId: String!) { domains(projectId: $projectId, environmentId: $environmentId, serviceId: $serviceId) { serviceDomains { domain } customDomains { domain } } }",
      { ...scope, serviceId },
    );
    const domains = record(data.domains);
    const first = (list: unknown) =>
      Array.isArray(list) ? String(record(list[0]).domain ?? "") || undefined : undefined;
    return first(domains.customDomains) ?? first(domains.serviceDomains);
  }

  /** Writes without redeploying (`skipDeploys`): the deployments pick them up on the next one. */
  async upsert(
    scope: { projectId: string; environmentId: string },
    serviceId: string,
    variables: Record<string, string>,
  ): Promise<void> {
    await this.query(
      "mutation ($input: VariableCollectionUpsertInput!) { variableCollectionUpsert(input: $input) }",
      { input: { ...scope, serviceId, variables, replace: false, skipDeploys: true } },
    );
  }

  /** Removes a single variable (used by `--retire` to drop `*_PREVIOUS`). */
  async removeVariable(
    scope: { projectId: string; environmentId: string },
    serviceId: string,
    name: string,
  ): Promise<void> {
    await this.query("mutation ($input: VariableDeleteInput!) { variableDelete(input: $input) }", {
      input: { ...scope, serviceId, name },
    });
  }
}

export type VercelEnvEntry = {
  id: string;
  key: string;
  type: string;
  target: string[];
  gitBranch?: string;
  customEnvironmentIds?: string[];
};

export class VercelApi {
  private teamId: string | undefined;
  private readonly fetch: Fetch;
  private readonly token: string;
  constructor(fetch: Fetch, token: string) {
    this.fetch = fetch;
    this.token = token;
  }

  private url(path: string, query: Record<string, string> = {}): string {
    const url = new URL(path, VERCEL_API);
    if (this.teamId !== undefined) url.searchParams.set("teamId", this.teamId);
    for (const [key, each] of Object.entries(query)) url.searchParams.set(key, each);
    return url.toString();
  }

  private async call(path: string, init: RequestInit = {}, query: Record<string, string> = {}) {
    const response = await this.fetch(this.url(path, query), {
      ...init,
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
    });
    return record(await json(response, "Vercel"));
  }

  /** The team the token is scoped to (CLOUD.md: one team), or none for a personal account. */
  async resolveTeam(): Promise<void> {
    const teams = (await this.call("/v2/teams")).teams;
    const list = Array.isArray(teams) ? teams.map((each) => String(record(each).id)) : [];
    if (list.length > 1)
      throw new Refusal(
        "VERCEL_TOKEN reaches more than one team: scope it to the project's team (CLOUD.md).",
      );
    this.teamId = list[0];
  }

  /** The project's id, and the repository and folder it builds from. */
  async project(id: string): Promise<{ id: string; repository: string; rootDirectory: string }> {
    const found = await this.call(`/v9/projects/${encodeURIComponent(id)}`);
    const link = record(found.link);
    return {
      id: String(found.id ?? ""),
      repository: `${String(link.org ?? "")}/${String(link.repo ?? "")}`,
      rootDirectory: String(found.rootDirectory ?? ""),
    };
  }

  async envs(projectId: string): Promise<VercelEnvEntry[]> {
    const byId = new Map<string, VercelEnvEntry>();
    const seenCursors = new Set<string>();
    let until: string | undefined;
    let completed = false;
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await this.call(
        `/v10/projects/${encodeURIComponent(projectId)}/env`,
        {},
        until === undefined ? undefined : { until },
      );
      const envs = data.envs;
      for (const each of Array.isArray(envs) ? envs : []) {
        const entry = record(each);
        const id = String(entry.id);
        byId.set(id, {
          id,
          key: String(entry.key),
          type: String(entry.type),
          target: Array.isArray(entry.target) ? entry.target.map(String) : [],
          ...(typeof entry.gitBranch === "string" ? { gitBranch: entry.gitBranch } : {}),
          ...(Array.isArray(entry.customEnvironmentIds)
            ? { customEnvironmentIds: entry.customEnvironmentIds.map(String) }
            : {}),
        });
      }
      const next = record(data.pagination).next;
      if (typeof next !== "number" && typeof next !== "string") {
        completed = true;
        break;
      }
      const cursor = String(next);
      if (cursor === "") {
        completed = true;
        break;
      }
      if (seenCursors.has(cursor)) {
        throw new Refusal("Vercel env pagination repeated a cursor before reaching the end.");
      }
      seenCursors.add(cursor);
      until = cursor;
    }
    if (!completed) {
      throw new Refusal(
        `Vercel env pagination exceeded ${MAX_PAGES} pages; refusing truncated results.`,
      );
    }
    return [...byId.values()];
  }

  /** One plain variable's value: only ever the fingerprints, which are no secret. */
  async plainValue(projectId: string, entry: VercelEnvEntry): Promise<string | undefined> {
    if (entry.type === "sensitive" || entry.key !== FINGERPRINTS_VARIABLE) return undefined;
    const found = await this.call(
      `/v1/projects/${encodeURIComponent(projectId)}/env/${encodeURIComponent(entry.id)}`,
    );
    return typeof found.value === "string" ? found.value : undefined;
  }

  async upsert(
    projectId: string,
    entries: { key: string; value: string; sensitive: boolean }[],
    targets: readonly string[] = VERCEL_TARGETS,
  ): Promise<void> {
    const result = await this.call(
      `/v10/projects/${encodeURIComponent(projectId)}/env`,
      {
        method: "POST",
        body: JSON.stringify(
          entries.map((entry) => ({
            key: entry.key,
            value: entry.value,
            // Vercel's Secret (write-only, never returned) or Config (readable: the fingerprints).
            type: entry.sensitive ? "sensitive" : "encrypted",
            visibility: entry.sensitive ? "secret" : "config",
            target: [...targets],
          })),
        ),
      },
      { upsert: "true" },
    );
    // Vercel answers 201 even when it refused some entries. Their errors echo the values sent, so
    // only the names and codes are repeated.
    const failed = Array.isArray(result.failed) ? result.failed : [];
    if (failed.length > 0) {
      const named = failed.map((each) => {
        const error = record(record(each).error);
        return `${String(error.envVarKey ?? error.key ?? "?")} (${String(error.code ?? "?")})`;
      });
      throw new Refusal(`Vercel did not set ${named.join(", ")}.`);
    }
  }

  async removeEnv(projectId: string, entryId: string): Promise<void> {
    await this.call(
      `/v9/projects/${encodeURIComponent(projectId)}/env/${encodeURIComponent(entryId)}`,
      { method: "DELETE" },
    );
  }
}

export type StripeEndpointMeta = { id: string; created: number };

export class StripeApi {
  private readonly fetch: Fetch;
  private readonly key: string;
  constructor(fetch: Fetch, key: string) {
    this.fetch = fetch;
    this.key = key;
  }

  private async call(path: string, method = "GET", form?: URLSearchParams) {
    const response = await this.fetch(`${STRIPE_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.key}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      ...(form === undefined ? {} : { body: form.toString() }),
    });
    return record(await json(response, "Stripe"));
  }

  async findEndpointsWithMeta(url: string): Promise<StripeEndpointMeta[]> {
    const matches: StripeEndpointMeta[] = [];
    const seenCursors = new Set<string>();
    let startingAfter: string | undefined;
    let completed = false;
    for (let page = 0; page < MAX_PAGES; page++) {
      const path =
        startingAfter === undefined
          ? "/v1/webhook_endpoints?limit=100"
          : `/v1/webhook_endpoints?limit=100&starting_after=${encodeURIComponent(startingAfter)}`;
      const pageBody = await this.call(path);
      const list = Array.isArray(pageBody.data) ? pageBody.data.map(record) : [];
      for (const each of list) {
        if (each.url === url) {
          matches.push({
            id: String(each.id),
            created: typeof each.created === "number" ? each.created : 0,
          });
        }
      }
      if (pageBody.has_more !== true || list.length === 0) {
        completed = true;
        break;
      }
      const lastId = String(list[list.length - 1]?.id ?? "");
      if (lastId === "" || seenCursors.has(lastId)) {
        throw new Refusal("Stripe webhook pagination stalled before reaching the end.");
      }
      seenCursors.add(lastId);
      startingAfter = lastId;
    }
    if (!completed) {
      throw new Refusal(
        `Stripe webhook pagination exceeded ${MAX_PAGES} pages; refusing truncated results.`,
      );
    }
    return matches;
  }

  /** Every endpoint at `url` (an earlier roll or dual-key rotation can leave two). */
  async findEndpoints(url: string): Promise<string[]> {
    return (await this.findEndpointsWithMeta(url)).map((each) => each.id);
  }

  /** A new endpoint; Stripe returns its signing secret this once. */
  async create(url: string): Promise<{ id: string; secret: string }> {
    const form = new URLSearchParams({
      url,
      description: "Shopblok staging (pnpm staging:secrets)",
    });
    for (const event of STRIPE_EVENTS) form.append("enabled_events[]", event);
    const created = await this.call("/v1/webhook_endpoints", "POST", form);
    return { id: String(created.id), secret: String(created.secret ?? "") };
  }

  async remove(id: string): Promise<void> {
    await this.call(`/v1/webhook_endpoints/${encodeURIComponent(id)}`, "DELETE");
  }
}

// ---------------------------------------------------------------------------------------------
// The run

export type RunInput = {
  argv: readonly string[];
  env: Env;
  fetch: Fetch;
  log: (line: string) => void;
  /** For the test: a known value per secret. */
  generate?: (spec: SecretSpec) => string;
};

/** The names a set of writes lands on, for one line of output. */
function where(targets: readonly Target[], vercelTargets: readonly string[]): string {
  const services = targets.flatMap((each) => (each.platform === "railway" ? [each.service] : []));
  const onVercel = targets.some((each) => each.platform === "vercel");
  return [
    ...(services.length > 0 ? [`Railway ${services.join(", ")}`] : []),
    ...(onVercel ? [`Vercel ${vercelTargets.join(", ")}`] : []),
  ].join("; ");
}

/**
 * Resolves the currently active secret value to copy into `<NAME>_PREVIOUS` during dual-key
 * rotation: explicit `PREVIOUS_<NAME>` in session env, else `<NAME>` in session env, else an
 * unsealed value from Railway's `medusa` service. Validates against the active fingerprint when one
 * exists so a mismatched manual value is refused before any write.
 */
function resolveCurrentForDualRotate(input: {
  name: string;
  env: Env;
  railwayVars: ReadonlyMap<string, ReadonlyMap<string, string | null>>;
  prints: ReadonlyMap<string, string>;
}): string | undefined {
  const explicitPrev = value(input.env, `PREVIOUS_${input.name}`);
  const explicitCurr = value(input.env, input.name);
  const rwRaw = input.railwayVars.get(RAILWAY_SERVICES.server)?.get(input.name);
  const railwayCurr = typeof rwRaw === "string" && rwRaw.trim() !== "" ? rwRaw.trim() : undefined;
  const candidate = explicitPrev ?? explicitCurr ?? railwayCurr;
  if (candidate === undefined) return undefined;
  const expectedPrint = input.prints.get(input.name);
  if (expectedPrint !== undefined && fingerprint(input.name, candidate) !== expectedPrint) {
    throw new Refusal(
      `The current value supplied for ${input.name} does not match its active fingerprint in ${FINGERPRINTS_VARIABLE}; refusing to stage a mismatched ${input.name}_PREVIOUS.`,
    );
  }
  return candidate;
}

export async function runStagingSecrets(input: RunInput): Promise<number> {
  const known = new Set<string>();
  const remember = (secret: string | undefined) => {
    if (secret !== undefined && secret.trim() !== "") known.add(secret.trim());
  };
  const say = (line: string) => input.log(maskKeys(line, [...known]));

  const parsed = parseArgs(input.argv);
  if (parsed === "help") {
    say(HELP);
    return 0;
  }
  if ("error" in parsed) {
    say(`staging:secrets: ${parsed.error}\n\n${HELP}`);
    return 2;
  }
  const options = parsed;
  const targetEnv = options.env;
  const vercelTargets = VERCEL_TARGETS_BY_ENV[targetEnv];
  const envFlag = targetEnv === "staging" ? "" : ` --env=${targetEnv}`;
  const env = input.env;
  // Everything the session holds that could be a value goes into the mask first.
  for (const [name, each] of Object.entries(env))
    if (
      /TOKEN|KEY|SECRET|PASSWORD|DSN|EMAIL|_URL$|_URI$|^STAGING_|^PRODUCTION_|^PREVIOUS_/.test(name)
    )
      remember(each);

  const vercelProjectVar =
    targetEnv === "staging" ? "STAGING_VERCEL_PROJECT_ID" : "PRODUCTION_VERCEL_PROJECT_ID";
  const railwayProjectVar =
    targetEnv === "staging" ? "STAGING_RAILWAY_PROJECT_ID" : "PRODUCTION_RAILWAY_PROJECT_ID";

  try {
    const required = ["VERCEL_TOKEN", "RAILWAY_TOKEN", vercelProjectVar, railwayProjectVar];
    const absent = required.filter((name) => value(env, name) === undefined);
    if (absent.length > 0)
      throw new Refusal(
        `${absent.join(", ")} not set in this session (CLOUD.md, G11 / GO-LIVE.md).`,
      );

    if (targetEnv === "staging") {
      const live = liveKeyRefusal(env);
      if (live !== undefined) throw new Refusal(live);
    } else {
      // Production isolation guard: refuse if production IDs collide with staging IDs in env.
      const stagingVercel = value(env, "STAGING_VERCEL_PROJECT_ID");
      const stagingRailway = value(env, "STAGING_RAILWAY_PROJECT_ID");
      if (stagingVercel !== undefined && stagingVercel === value(env, vercelProjectVar))
        throw new Refusal(
          "PRODUCTION_VERCEL_PROJECT_ID matches STAGING_VERCEL_PROJECT_ID: production must use its own Vercel project (GO-LIVE.md step 1).",
        );
      if (stagingRailway !== undefined && stagingRailway === value(env, railwayProjectVar))
        throw new Refusal(
          "PRODUCTION_RAILWAY_PROJECT_ID matches STAGING_RAILWAY_PROJECT_ID: verify project isolation before writing.",
        );
    }

    // 1. Which projects: both checked before anything is written.
    const railwayApi = new RailwayApi(input.fetch, value(env, "RAILWAY_TOKEN")!);
    const vercelApi = new VercelApi(input.fetch, value(env, "VERCEL_TOKEN")!);
    const wantRailway = value(env, railwayProjectVar)!;
    const wantVercel = value(env, vercelProjectVar)!;
    const scope = await railwayApi.scope();
    if (scope.projectId !== wantRailway)
      throw new Refusal(
        `RAILWAY_TOKEN is for another Railway project than ${railwayProjectVar}: nothing was written.`,
      );
    if (scope.environmentName !== targetEnv)
      throw new Refusal(
        `RAILWAY_TOKEN is for Railway's "${scope.environmentName}" environment, not "${targetEnv}": nothing was written.`,
      );
    await vercelApi.resolveTeam();
    // The token reaches other projects too (CLOUD.md): the id must name one that builds this
    // repository's storefront, so a wrong id (another shop's project) stops here.
    const project = await vercelApi.project(wantVercel);
    if (project.id !== wantVercel)
      throw new Refusal(
        `Vercel answered for another project than ${vercelProjectVar}: nothing was written.`,
      );
    if (project.repository !== STOREFRONT_REPOSITORY || project.rootDirectory !== STOREFRONT_ROOT)
      throw new Refusal(
        `${vercelProjectVar} names a Vercel project that does not build ${STOREFRONT_REPOSITORY}'s ${STOREFRONT_ROOT}: nothing was written.`,
      );
    const projectScope = { projectId: scope.projectId, environmentId: scope.environmentId };
    say(
      `staging:secrets (${targetEnv}): Railway's ${targetEnv} environment and Vercel's project, as named in the session.`,
    );

    // 2. What is there, by name and target.
    const services = await railwayApi.services(scope.projectId);
    const needed = [...RAILWAY_SERVICES.backend, ...RAILWAY_SERVICES.meilisearch];
    const lacking = needed.filter((name) => !services.has(name));
    if (lacking.length > 0)
      throw new Refusal(
        `Railway's project has no ${lacking.join(", ")}: run \`railway config apply\` first (DEPLOY.md).`,
      );
    const railwayVars = new Map<string, Map<string, string | null>>();
    for (const service of needed) {
      railwayVars.set(service, await railwayApi.variables(projectScope, services.get(service)!));
    }
    // A git branch's or a custom environment's override is someone's own: it covers no key for a
    // whole environment, and is never removed.
    const envs = (await vercelApi.envs(wantVercel)).filter(
      (entry) => !entry.gitBranch && !entry.customEnvironmentIds?.length,
    );
    const vercelTargetsMap = new Map<string, Set<string>>();
    for (const entry of envs) {
      const targets = vercelTargetsMap.get(entry.key) ?? new Set<string>();
      for (const target of entry.target) targets.add(target);
      vercelTargetsMap.set(entry.key, targets);
    }
    const hasAllVercelTargets = (key: string) =>
      vercelTargets.every((target) => vercelTargetsMap.get(key)?.has(target) ?? false);
    const printEntries = envs.filter((each) => each.key === FINGERPRINTS_VARIABLE);
    const printValues = await Promise.all(
      printEntries.map((each) => vercelApi.plainValue(wantVercel, each)),
    );
    const prodPrintIdx = printEntries.findIndex((each) => each.target.includes("production"));
    const printsText =
      printEntries.length === 0 ? undefined : printValues[prodPrintIdx >= 0 ? prodPrintIdx : 0];
    const parsedPrints = parseFingerprints(printsText);
    if (typeof parsedPrints === "string")
      throw new Refusal(
        `${FINGERPRINTS_VARIABLE} on Vercel is broken (${parsedPrints}); it is never set by hand.`,
      );

    // 2b. `--retire=<NAME>`: clean up `<NAME>_PREVIOUS` after a dual-key rollout completes.
    if (options.retire !== undefined) {
      const dual = dualKeySpec(options.retire)!;
      const railwayServicesToClear = dual.previousHomes.flatMap((home) =>
        home.app === "backend"
          ? RAILWAY_SERVICES.backend.filter(
              (svc) => railwayVars.get(svc)?.has(dual.previousName) ?? false,
            )
          : [],
      );
      const vercelEntriesToClear = dual.previousHomes.some((home) => home.app === "storefront")
        ? envs.filter((entry) => entry.key === dual.previousName)
        : [];
      const hadPrint = parsedPrints.has(dual.previousName);

      // For Stripe webhooks on staging, refuse retiring without STRIPE_API_KEY (unless --force) so
      // old Stripe webhook endpoints are not silently left dangling.
      const stripeKey = targetEnv === "staging" ? value(env, "STRIPE_API_KEY") : undefined;
      if (
        dual.stripeWebhook &&
        targetEnv === "staging" &&
        stripeKey === undefined &&
        !options.force
      ) {
        throw new Refusal(
          `--retire=${WEBHOOK_RECORD} on staging requires STRIPE_API_KEY so old Stripe webhook endpoints are deleted cleanly (pass --force to retire ${dual.previousName} without touching Stripe).`,
        );
      }
      let oldStripeEndpoints: string[] = [];
      let stripeApi: StripeApi | undefined;
      if (dual.stripeWebhook && stripeKey !== undefined) {
        const domain = await railwayApi.publicDomain(
          projectScope,
          services.get(RAILWAY_SERVICES.server)!,
        );
        if (domain !== undefined) {
          stripeApi = new StripeApi(input.fetch, stripeKey);
          const found = await stripeApi.findEndpointsWithMeta(
            `https://${domain}${STRIPE_WEBHOOK_PATH}`,
          );
          if (found.length > 1) {
            const hasTimestamps = found.every((each) => each.created > 0);
            const newestId = hasTimestamps
              ? [...found].sort((a, b) => b.created - a.created)[0]!.id
              : found[found.length - 1]!.id;
            oldStripeEndpoints = found
              .filter((each) => each.id !== newestId)
              .map((each) => each.id);
          }
        }
      }

      say(options.dryRun ? "\nWould retire (--dry-run, nothing changed):" : "\nRetiring:");
      if (
        railwayServicesToClear.length === 0 &&
        vercelEntriesToClear.length === 0 &&
        !hadPrint &&
        oldStripeEndpoints.length === 0
      ) {
        say(`  noop     ${dual.previousName} is already retired.`);
        return 0;
      }
      for (const svc of railwayServicesToClear)
        say(`  delete   ${dual.previousName}  (Railway ${svc})`);
      if (vercelEntriesToClear.length > 0)
        say(`  delete   ${dual.previousName}  (Vercel ${vercelTargets.join(", ")})`);
      if (hadPrint) say(`  update   ${FINGERPRINTS_VARIABLE} (drop ${dual.previousName})`);
      for (const id of oldStripeEndpoints) say(`  delete   old Stripe webhook endpoint ${id}`);

      if (options.dryRun) {
        say("\nstaging:secrets --dry-run: nothing written.");
        return 0;
      }

      for (const svc of railwayServicesToClear) {
        await railwayApi.removeVariable(projectScope, services.get(svc)!, dual.previousName);
        say(`Railway ${svc}: ${dual.previousName} deleted (no redeploy).`);
      }
      for (const entry of vercelEntriesToClear) {
        await vercelApi.removeEnv(wantVercel, entry.id);
      }
      if (vercelEntriesToClear.length > 0) {
        say(`Vercel: ${dual.previousName} deleted.`);
      }
      if (hadPrint) {
        const nextPrints = new Map(parsedPrints);
        nextPrints.delete(dual.previousName);
        const printsValue = formatFingerprints(nextPrints);
        for (const svc of RAILWAY_SERVICES.backend) {
          await railwayApi.upsert(projectScope, services.get(svc)!, {
            [FINGERPRINTS_VARIABLE]: printsValue,
          });
          say(`Railway ${svc}: ${FINGERPRINTS_VARIABLE} committed (no redeploy).`);
        }
        await vercelApi.upsert(
          wantVercel,
          [{ key: FINGERPRINTS_VARIABLE, value: printsValue, sensitive: false }],
          vercelTargets,
        );
        say(`Vercel: ${FINGERPRINTS_VARIABLE} committed (${vercelTargets.join(", ")}).`);
      }
      if (stripeApi !== undefined && oldStripeEndpoints.length > 0) {
        for (const id of oldStripeEndpoints) await stripeApi.remove(id);
        say(`Stripe: removed ${oldStripeEndpoints.length} retired webhook endpoint(s).`);
      }
      say(
        `\nRetired ${dual.previousName}: redeploy ${dual.redeployOrder} to stop accepting the old secret.`,
      );
      return 0;
    }

    // 3. The plan.
    const decisions = decideSecrets({
      prints: parsedPrints,
      vercelTargets: vercelTargetsMap,
      railwayVars,
      rotate: options.rotate,
      expectedVercelTargets: vercelTargets,
    });
    const secrets = secretWrites(decisions, parsedPrints, input.generate);
    for (const write of secrets.writes) remember(write.value);

    // Dual-key staging for table secrets (`REVALIDATE_SECRET`, `STOREFRONT_SIGNING_SECRET`).
    const dualRotate = options.rotate !== undefined ? dualKeySpec(options.rotate) : undefined;
    const previousWrites: Write[] = [];
    let stagedPreviousFor: string | undefined;
    if (
      dualRotate !== undefined &&
      !dualRotate.stripeWebhook &&
      parsedPrints.has(dualRotate.name)
    ) {
      const currentVal = resolveCurrentForDualRotate({
        name: dualRotate.name,
        env,
        railwayVars,
        prints: parsedPrints,
      });
      if (currentVal !== undefined) {
        remember(currentVal);
        secrets.prints.set(
          dualRotate.previousName,
          fingerprint(dualRotate.previousName, currentVal),
        );
        for (const home of dualRotate.previousHomes) {
          previousWrites.push({
            variable: home.variable,
            value: currentVal,
            targets: targetsOf(home),
          });
        }
        stagedPreviousFor = dualRotate.name;
      } else if (!options.force) {
        throw new Refusal(
          `${dualRotate.name} is sealed on Railway so its current value cannot be copied to ${dualRotate.previousName} automatically. Pass the current value in PREVIOUS_${dualRotate.name} for zero-downtime rotation, or re-run with --force to rotate in place.`,
        );
      }
    }

    const integrations = integrationWrites(env, targetEnv);
    for (const write of integrations.writes) remember(write.value);

    say(options.dryRun ? "\nWould do (--dry-run, nothing written):" : "\nSecrets:");
    for (const { spec, action } of decisions) {
      const homes = where(spec.homes.flatMap(targetsOf), vercelTargets);
      if (action === "kept") say(`  kept     ${spec.name}`);
      else if (action === "rotate") say(`  rotate   ${spec.name} (${homes}): ${spec.effect}`);
      else say(`  set      ${spec.name} (${homes})`);
    }
    for (const prev of previousWrites) {
      say(
        `  stage    ${prev.variable} (previous active value)  → ${where(prev.targets, vercelTargets)}`,
      );
    }

    if (targetEnv === "production") {
      say(
        "Integrations' keys: skipped on production (enter live keys directly in Railway and Vercel dashboards; GO-LIVE.md step 4).",
      );
    } else {
      say("Integrations' keys (from the session):");
      for (const write of integrations.writes)
        say(`  set      ${write.variable}  → ${where(write.targets, vercelTargets)}`);
      for (const name of integrations.missing)
        say(`  missing  ${name} (that integration stays on its fallback)`);
      for (const name of integrations.optionalMissing)
        say(`  optional ${name} (not set; using integration default)`);
    }

    // Payload's database URI(s) from Neon (D172): pooled (`PAYLOAD_DATABASE_URL`) and optional
    // direct/unpooled (`PAYLOAD_DATABASE_URL_DIRECT`) validated for remote host and verify-full.
    const databaseWrites: Write[] = [];
    const payloadInputs =
      targetEnv === "staging"
        ? ([
            ["STAGING_PAYLOAD_DATABASE_URL", value(env, "STAGING_PAYLOAD_DATABASE_URL")],
            ["DATABASE_URI", value(env, "DATABASE_URI")],
          ] as const)
        : ([
            ["PRODUCTION_PAYLOAD_DATABASE_URL", value(env, "PRODUCTION_PAYLOAD_DATABASE_URL")],
          ] as const);
    const payloadInput = payloadInputs.find(([, each]) => each !== undefined);
    const payloadKey = payloadInput?.[0];
    const payloadUrl = payloadInput?.[1];
    remember(payloadUrl);
    if (payloadUrl === undefined) {
      const expectedVar =
        targetEnv === "staging"
          ? "STAGING_PAYLOAD_DATABASE_URL (or DATABASE_URI)"
          : "PRODUCTION_PAYLOAD_DATABASE_URL";
      if (hasAllVercelTargets("PAYLOAD_DATABASE_URL"))
        say(`  kept     PAYLOAD_DATABASE_URL (already on Vercel; pass ${expectedVar} to update)`);
      else
        say(
          `  missing  PAYLOAD_DATABASE_URL: set ${expectedVar} to Neon's pooled aws-eu-central-1 URI (${targetEnv === "staging" ? "G11" : "GO-LIVE.md step 1"})`,
        );
    } else {
      if (
        targetEnv === "production" &&
        value(env, "STAGING_PAYLOAD_DATABASE_URL") !== undefined &&
        payloadUrl === value(env, "STAGING_PAYLOAD_DATABASE_URL")
      ) {
        throw new Refusal(
          "PRODUCTION_PAYLOAD_DATABASE_URL matches STAGING_PAYLOAD_DATABASE_URL: production must use its own Neon project (GO-LIVE.md step 1).",
        );
      }
      const copied = validateRemotePayloadUrl(payloadKey!, payloadUrl, targetEnv);
      remember(copied);
      databaseWrites.push({ variable: "PAYLOAD_DATABASE_URL", value: copied, targets: vercel() });
      say(
        `  set      PAYLOAD_DATABASE_URL (Neon Postgres, sslmode=verify-full)  → ${where(vercel(), vercelTargets)}`,
      );
    }

    const directKey =
      targetEnv === "staging"
        ? "STAGING_PAYLOAD_DATABASE_URL_DIRECT"
        : "PRODUCTION_PAYLOAD_DATABASE_URL_DIRECT";
    const directUrl = value(env, directKey);
    remember(directUrl);
    if (directUrl !== undefined) {
      if (
        targetEnv === "production" &&
        (directUrl === value(env, "STAGING_PAYLOAD_DATABASE_URL_DIRECT") ||
          directUrl === value(env, "STAGING_PAYLOAD_DATABASE_URL"))
      ) {
        throw new Refusal(
          `${directKey} matches a staging Neon URL: production must use its own Neon project.`,
        );
      }
      const copiedDirect = validateRemotePayloadUrl(directKey, directUrl, targetEnv);
      remember(copiedDirect);
      databaseWrites.push({
        variable: "PAYLOAD_DATABASE_URL_DIRECT",
        value: copiedDirect,
        targets: vercel(),
      });
      say(
        `  set      PAYLOAD_DATABASE_URL_DIRECT (Neon direct URI, sslmode=verify-full)  → ${where(vercel(), vercelTargets)}`,
      );
    }

    // Stripe's webhook (staging only — live webhooks are created by the owner in Stripe Dashboard).
    const stripeKey = targetEnv === "staging" ? value(env, "STRIPE_API_KEY") : undefined;
    let webhook:
      | {
          url: string;
          endpoints: string[];
          action: "kept" | "create" | "roll" | "rotate-dual";
          previousSecret?: string;
        }
      | undefined;
    if (targetEnv === "staging") {
      const domain = await railwayApi.publicDomain(
        projectScope,
        services.get(RAILWAY_SERVICES.server)!,
      );
      const rotateWebhook = options.rotate === WEBHOOK_RECORD;
      if (stripeKey === undefined) {
        if (rotateWebhook)
          throw new Refusal(`--rotate=${WEBHOOK_RECORD} requires STRIPE_API_KEY in the session.`);
        say("  missing  STRIPE_WEBHOOK_SECRET: no STRIPE_API_KEY in the session");
      } else if (domain === undefined) {
        if (rotateWebhook)
          throw new Refusal(
            `--rotate=${WEBHOOK_RECORD} requires Medusa's public domain on Railway (G11).`,
          );
        say("  missing  STRIPE_WEBHOOK_SECRET: Medusa's server has no public domain yet (G11)");
      } else {
        const url = `https://${domain}${STRIPE_WEBHOOK_PATH}`;
        const endpoints = await new StripeApi(input.fetch, stripeKey).findEndpoints(url);
        const webhookOnRailway = RAILWAY_SERVICES.backend.every(
          (service) => railwayVars.get(service)?.has(WEBHOOK_RECORD) ?? false,
        );
        if (rotateWebhook) {
          const currentHook = resolveCurrentForDualRotate({
            name: WEBHOOK_RECORD,
            env,
            railwayVars,
            prints: parsedPrints,
          });
          if (currentHook !== undefined) {
            remember(currentHook);
            webhook = { url, endpoints, action: "rotate-dual", previousSecret: currentHook };
            stagedPreviousFor = WEBHOOK_RECORD;
            say(
              `  rotate   ${WEBHOOK_RECORD} (zero-downtime: new endpoint + stage STRIPE_WEBHOOK_SECRET_PREVIOUS; keep old endpoint until --retire=${WEBHOOK_RECORD})`,
            );
          } else if (endpoints.length === 0 || !parsedPrints.has(WEBHOOK_RECORD)) {
            webhook = { url, endpoints, action: endpoints.length === 0 ? "create" : "roll" };
            say(
              `  ${webhook.action.padEnd(8)} Stripe's webhook endpoint for Medusa's server, and ${WEBHOOK_RECORD}`,
            );
          } else if (options.force) {
            webhook = { url, endpoints, action: "roll" };
            say(
              `  roll     ${WEBHOOK_RECORD} (--force in-place cutover: new endpoint, removing old endpoint)`,
            );
          } else {
            throw new Refusal(
              `${WEBHOOK_RECORD} is sealed on Railway so its current value cannot be copied to STRIPE_WEBHOOK_SECRET_PREVIOUS automatically. Pass the current value in PREVIOUS_${WEBHOOK_RECORD} for zero-downtime rotation, or re-run with --force to rotate in place.`,
            );
          }
        } else {
          const action =
            endpoints.length === 0
              ? "create"
              : parsedPrints.has(WEBHOOK_RECORD) && webhookOnRailway
                ? "kept"
                : "roll";
          webhook = { url, endpoints, action };
          say(
            action === "kept"
              ? `  kept     ${WEBHOOK_RECORD} (Stripe's endpoint for Medusa's server exists, its secret is stored)`
              : action === "create"
                ? `  create   Stripe's webhook endpoint for Medusa's server, and ${WEBHOOK_RECORD}`
                : `  roll     Stripe's webhook endpoint for Medusa's server (its stored secret is gone): a new endpoint and ${WEBHOOK_RECORD}`,
          );
        }
      }
    }

    // Vercel cannot turn a Secret into Config in place: such an entry goes first.
    const configKeys = new Set(
      [...secrets.writes, ...previousWrites, ...integrations.writes, ...databaseWrites]
        .filter((write) =>
          write.targets.some((target) => target.platform === "vercel" && !target.sensitive),
        )
        .map((write) => write.variable),
    );
    const stale = envs.filter(
      (entry) =>
        configKeys.has(entry.key) &&
        entry.type === "sensitive" &&
        entry.target.some((target) => vercelTargets.includes(target)),
    );
    const wider = stale.filter((entry) =>
      entry.target.some((target) => !vercelTargets.includes(target)),
    );
    if (wider.length > 0)
      throw new Refusal(
        `${wider.map((entry) => entry.key).join(", ")}: a Secret on Vercel for more than ${vercelTargets.join(", ")}. Removing it would lose the rest, and a Secret cannot be read back: nothing was written. Change it in Vercel's dashboard, then run again.`,
      );
    for (const entry of stale)
      say(`  delete   ${entry.key}  (Vercel Secret, to be written again as Config)`);

    if (options.dryRun) {
      say("\nstaging:secrets --dry-run: nothing written.");
      return 0;
    }

    // 4. The writes. Stripe's new endpoint first so its secret joins the Railway writes; on any
    // failure before fingerprints commit, best-effort delete that newly created endpoint. Write
    // SHOPBLOK_SECRET_FINGERPRINTS only as a separate final commit step after all Railway and
    // Vercel secret/integration mutations succeed; old rolled endpoints go last outside rollback.
    const writes = [
      ...secrets.writes,
      ...previousWrites,
      ...integrations.writes,
      ...databaseWrites,
    ];
    const prints = secrets.prints;
    const stripe = stripeKey === undefined ? undefined : new StripeApi(input.fetch, stripeKey);
    let createdWebhookId: string | undefined;
    try {
      if (webhook !== undefined && webhook.action !== "kept" && stripe !== undefined) {
        const created = await stripe.create(webhook.url);
        createdWebhookId = created.id;
        remember(created.secret);
        if (created.secret === "")
          throw new Refusal("Stripe returned no signing secret for the new endpoint.");
        writes.push({
          variable: WEBHOOK_RECORD,
          value: created.secret,
          targets: railway(RAILWAY_SERVICES.backend),
        });
        prints.set(WEBHOOK_RECORD, fingerprint(WEBHOOK_RECORD, created.secret));
        if (webhook.action === "rotate-dual" && webhook.previousSecret !== undefined) {
          writes.push({
            variable: "STRIPE_WEBHOOK_SECRET_PREVIOUS",
            value: webhook.previousSecret,
            targets: railway(RAILWAY_SERVICES.backend),
          });
          prints.set(
            "STRIPE_WEBHOOK_SECRET_PREVIOUS",
            fingerprint("STRIPE_WEBHOOK_SECRET_PREVIOUS", webhook.previousSecret),
          );
        }
      }

      const byService = new Map<string, Record<string, string>>();
      const toVercel: { key: string; value: string; sensitive: boolean }[] = [];
      for (const write of writes)
        for (const target of write.targets) {
          if (target.platform === "railway")
            byService.set(target.service, {
              ...byService.get(target.service),
              [write.variable]: write.value,
            });
          else
            toVercel.push({ key: write.variable, value: write.value, sensitive: target.sensitive });
        }
      for (const [service, variables] of byService) {
        await railwayApi.upsert(projectScope, services.get(service)!, variables);
        say(`Railway ${service}: ${Object.keys(variables).length} variables set (no redeploy).`);
      }
      if (toVercel.length > 0) {
        const removed: string[] = [];
        try {
          for (const entry of stale) {
            await vercelApi.removeEnv(wantVercel, entry.id);
            removed.push(entry.key);
            say(`Vercel: ${entry.key} removed, to be written again as Config.`);
          }
          await vercelApi.upsert(wantVercel, toVercel, vercelTargets);
        } catch (error) {
          if (removed.length === 0) throw error;
          throw new Refusal(
            `${error instanceof Error ? error.message : String(error)} ${removed.join(", ")} had been removed from Vercel and may now be missing: run this command again before deploying.`,
          );
        }
        say(`Vercel: ${toVercel.length} variables set (${vercelTargets.join(", ")}).`);
      }

      const printsValue = formatFingerprints(prints);
      const vercelHasAllPrints =
        printEntries.length === 1 &&
        hasAllVercelTargets(FINGERPRINTS_VARIABLE) &&
        printValues.every((each) => each === printsValue);
      const railwayPrintServices = RAILWAY_SERVICES.backend.filter((service) => {
        const current = railwayVars.get(service)?.get(FINGERPRINTS_VARIABLE);
        if (current === null) return printsText !== printsValue;
        return current !== printsValue;
      });
      if (prints.size > 0 && (!vercelHasAllPrints || railwayPrintServices.length > 0)) {
        for (const service of railwayPrintServices) {
          await railwayApi.upsert(projectScope, services.get(service)!, {
            [FINGERPRINTS_VARIABLE]: printsValue,
          });
          say(`Railway ${service}: ${FINGERPRINTS_VARIABLE} committed (no redeploy).`);
        }
        if (!vercelHasAllPrints) {
          await vercelApi.upsert(
            wantVercel,
            [{ key: FINGERPRINTS_VARIABLE, value: printsValue, sensitive: false }],
            vercelTargets,
          );
          say(`Vercel: ${FINGERPRINTS_VARIABLE} committed (${vercelTargets.join(", ")}).`);
        }
      }
      // Disarm webhook rollback once secrets and fingerprints have committed cleanly.
      createdWebhookId = undefined;
    } catch (error) {
      if (createdWebhookId !== undefined && stripe !== undefined) {
        try {
          await stripe.remove(createdWebhookId);
          say("Stripe: rolled back the newly created webhook endpoint after failure.");
        } catch {
          // Best-effort cleanup so the original error surfaces.
        }
      }
      throw error;
    }

    if (webhook?.action === "roll" && stripe !== undefined) {
      for (const endpoint of webhook.endpoints) await stripe.remove(endpoint);
      say(
        `Stripe: the old webhook endpoint removed. Redeploy Medusa's server now: until it runs with the new ${WEBHOOK_RECORD}, its signature check refuses Stripe's events, which Stripe retries (for up to three days).`,
      );
    }

    if (stagedPreviousFor !== undefined && dualRotate !== undefined) {
      say(
        `\nRotated ${dualRotate.name} (zero-downtime): redeploy ${dualRotate.redeployOrder}, then run \`pnpm staging:secrets${envFlag} --retire=${dualRotate.name}\`.`,
      );
      return 0;
    }

    const rotated = decisions.find((each) => each.action === "rotate");
    const redeploy = (spec: SecretSpec): string => {
      const apps = new Set(spec.homes.map((home) => home.app));
      return [
        ...(apps.has("meilisearch") ? ["Meilisearch"] : []),
        ...(apps.has("backend") ? ["Medusa's server and worker"] : []),
        ...(apps.has("storefront") ? ["Vercel's Production"] : []),
      ].join(", then ");
    };
    say(
      rotated !== undefined
        ? `\nRotated ${rotated.spec.name}: redeploy ${redeploy(rotated.spec)} now (DEPLOY.md, "Rotating a secret").`
        : "\nDone. Seal the new Railway variables in its dashboard (DEPLOY.md, G11), then deploy.",
    );
    return 0;
  } catch (error) {
    say(`staging:secrets: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
