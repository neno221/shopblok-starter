// The deployments' variable table (M7 T114): held to `.railway/railway.ts`, the secrets table and
// the integrations' keys, so DEPLOY.md, `bootstrap --deployment` and `pnpm staging:secrets` cannot
// drift from what the platforms are given.
import { createRailwayContext, project, type ResourceNode, type ServiceNode } from "railway/iac";
import { describe, expect, it } from "vitest";
import program from "../../.railway/railway.ts";
import { secretsOf } from "./deploy-secrets.ts";
import { deploymentRefusal, deployVariables, formatDeploymentPlan } from "./deploy-variables.ts";

async function railwayVariables(
  service: string,
  environment: "staging" | "production" = "staging",
): Promise<string[]> {
  const definition = await program(
    createRailwayContext({ environment, projectName: "shopblok" }),
    project,
  );
  const node = ((definition.resources ?? []).flat() as ResourceNode[]).find(
    (resource) => resource.name === service,
  ) as ServiceNode;
  return Object.keys(node.variables ?? {}).sort();
}

const names = (
  app: "backend" | "storefront",
  sources?: readonly string[],
  env: "staging" | "production" = "staging",
) => [
  ...new Set(
    deployVariables(env)
      .filter((each) => each.app === app && (!sources || sources.includes(each.source)))
      .map((each) => each.name),
  ),
];

describe("deployVariables", () => {
  it.each(["staging", "production"] as const)(
    "names exactly what railway.ts gives Medusa's server on %s, by hand-set shared variables aside",
    async (envName) => {
      const server = await railwayVariables("medusa", envName);
      // The worker's switch is the worker's only.
      const table = names("backend", ["config", "secret", "integration", "seed"], envName).filter(
        (name) => name !== "DISABLE_MEDUSA_ADMIN",
      );
      expect(server).toEqual([...table].sort());
    },
  );

  it.each(["staging", "production"] as const)(
    "gives the worker on %s the same and its admin switch, without the seed's",
    async (envName) => {
      const worker = await railwayVariables("medusa-worker", envName);
      const seed = names("backend", ["seed"], envName);
      const table = names("backend", ["config", "secret", "integration"], envName);
      expect(worker).toEqual([...table].sort());
      expect(seed.some((name) => worker.includes(name))).toBe(false);
    },
  );

  it("omits SEED_DEMO, STOREFRONT_PREVIEW_ORIGINS, DESIGN_SYSTEM_ENABLED, and E2E_TEST_ROUTES in production", () => {
    const prodBackend = names("backend", undefined, "production");
    const prodStorefront = names("storefront", undefined, "production");
    expect(prodBackend).not.toContain("SEED_DEMO");
    expect(prodBackend).not.toContain("STOREFRONT_PREVIEW_ORIGINS");
    expect(prodBackend).toContain("STOREFRONT_ORIGINS");
    expect(prodStorefront).not.toContain("DESIGN_SYSTEM_ENABLED");
    expect(prodStorefront).not.toContain("E2E_TEST_ROUTES");
    expect(prodStorefront).toContain("CSP_REPORT_ONLY_UNTIL");
    expect(prodStorefront).toContain("PAYLOAD_DATABASE_URL_DIRECT");
  });

  it("includes optional integration keys (part.optionalMissing) without duplicating config/by-hand keys", () => {
    const backendIntegrations = names("backend", ["integration"]);
    const storefrontIntegrations = names("storefront", ["integration"]);
    expect(backendIntegrations).toEqual(
      expect.arrayContaining([
        "S3_REGION",
        "POSTHOG_HOST",
        "SENTRY_TRACES_SAMPLE_RATE",
        "SENTRY_RELEASE",
        "STRIPE_WEBHOOK_SECRET_PREVIOUS",
      ]),
    );
    expect(storefrontIntegrations).toEqual(
      expect.arrayContaining([
        "PAYLOAD_DATABASE_URL",
        "PAYLOAD_DATABASE_URL_DIRECT",
        "S3_REGION",
        "NEXT_PUBLIC_POSTHOG_HOST",
        "RESEND_NEWSLETTER_SEGMENT_ID",
        "SENTRY_TRACES_SAMPLE_RATE",
        "SENTRY_RELEASE",
        "SENTRY_AUTH_TOKEN",
        "SENTRY_ORG",
        "SENTRY_PROJECT",
      ]),
    );
    expect(backendIntegrations).not.toContain("SENTRY_ENVIRONMENT");
    expect(storefrontIntegrations).not.toContain("SENTRY_ENVIRONMENT");
    const all = deployVariables();
    expect(all.find((each) => each.name === "POSTHOG_HOST")?.optional).toBe(true);
    expect(all.find((each) => each.name === "S3_REGION")?.optional).toBe(true);
    expect(all.find((each) => each.name === "STRIPE_API_KEY")?.optional).toBeUndefined();
    expect(all.find((each) => each.name === "PAYLOAD_DATABASE_URL")?.optional).toBeUndefined();
    expect(all.find((each) => each.name === "PAYLOAD_DATABASE_URL_DIRECT")?.optional).toBe(true);
  });

  it("lists every generated secret of each app, optional *_PREVIOUS rotation secrets, and the fingerprints", () => {
    for (const app of ["backend", "storefront"] as const) {
      const listed = names(app, ["secret"]);
      for (const { variable } of secretsOf(app)) expect(listed).toContain(variable);
      expect(listed).toContain("SHOPBLOK_SECRET_FINGERPRINTS");
      expect(listed).toContain("STOREFRONT_SIGNING_SECRET_PREVIOUS");
    }
    expect(names("storefront", ["secret"])).toContain("REVALIDATE_SECRET_PREVIOUS");
    expect(names("backend", ["secret"])).not.toContain("REVALIDATE_SECRET_PREVIOUS");
  });

  it("names each variable once per app and source", () => {
    for (const envName of ["staging", "production"] as const) {
      const keys = deployVariables(envName).map(
        (each) => `${each.app}:${each.source}:${each.name}`,
      );
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("holds names only: no row looks like a value", () => {
    for (const envName of ["staging", "production"] as const) {
      for (const each of deployVariables(envName)) {
        expect(each.name).toMatch(/^[A-Z][A-Z0-9_]*$/);
        expect(each.note).not.toMatch(/sk_|pk_|re_[A-Za-z0-9]|whsec_|postgres:\/\//);
      }
    }
  });
});

describe("bootstrap --deployment", () => {
  it("prints the names by app, and the first deployment's order", () => {
    const text = formatDeploymentPlan();
    expect(text).toContain("Medusa on Railway");
    expect(text).toContain("The storefront on Vercel");
    expect(text).toContain("SEED_ON_BUILD");
    expect(text).toMatch(/Nothing is written here/);
  });

  it("plain bootstrap refuses on a deployment", () => {
    expect(deploymentRefusal({})).toBeUndefined();
    expect(deploymentRefusal({ DEPLOY_ENV: " " })).toBeUndefined();
    expect(deploymentRefusal({ DEPLOY_ENV: "staging" })).toMatch(/--deployment/);
    expect(deploymentRefusal({ VERCEL_ENV: "preview", DEPLOY_ENV: "staging" })).toMatch(
      /DEPLOY_ENV and VERCEL_ENV are set/,
    );
  });
});
