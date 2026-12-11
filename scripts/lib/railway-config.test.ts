// `.railway/railway.ts` (M7 D132, D135; M9 T140, T141): the graphs Railway's CLI would plan for
// `staging` and `production`, checked without Railway. Evaluated the way the CLI evaluates it,
// with a context for an environment.
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRailwayContext, project, type ResourceNode, type ServiceNode } from "railway/iac";
import { describe, expect, it } from "vitest";
import program, {
  BACKUP_WATCH_PATTERNS,
  BRANCH_BY_ENV,
  ENVIRONMENT,
  ENVIRONMENTS,
  REGION,
  WATCH_PATTERNS,
} from "../../.railway/railway.ts";
import { corsProblems } from "./cors-check.ts";
import { secretsOf } from "./deploy-secrets.ts";

async function graph(environment: string = ENVIRONMENT) {
  const definition = await program(
    createRailwayContext({ environment, projectName: "shopblok" }),
    project,
  );
  const resources = (definition.resources ?? []).flat() as ResourceNode[];
  const byName = (name: string) => {
    const found = resources.find((resource) => resource.name === name);
    if (found === undefined) throw new Error(`no ${name}`);
    return found as ServiceNode;
  };
  return { resources, byName };
}

const literal = (node: ServiceNode, name: string) => {
  const value = node.variables?.[name];
  return value?.type === "literal" ? value.value : value;
};

describe(".railway/railway.ts", () => {
  it("supports staging and production and refuses any other environment (M9 T141, GO-LIVE step 0)", async () => {
    expect(ENVIRONMENTS).toEqual(["staging", "production"]);
    await expect(graph("staging")).resolves.toBeDefined();
    await expect(graph("production")).resolves.toBeDefined();
    await expect(graph("development")).rejects.toThrow(/staging.*production/);
    await expect(graph("qa")).rejects.toThrow(/staging.*production/);
  });

  it("has the server, the worker, Medusa Postgres, Redis and Meilisearch on staging (no Payload Postgres), all in EU", async () => {
    const { resources, byName } = await graph("staging");
    expect(
      resources
        .filter((r) => r.type !== "group")
        .map((r) => `${r.type}.${r.name}`)
        .sort(),
    ).toEqual([
      "database.medusa-postgres",
      "database.redis",
      "service.medusa",
      "service.medusa-worker",
      "service.meilisearch",
      "volume.meilisearch-data",
    ]);
    for (const name of ["medusa", "medusa-worker", "meilisearch", "medusa-postgres", "redis"])
      expect(Object.keys(byName(name).deploy?.multiRegionConfig ?? {}), name).toEqual([REGION]);
  });

  it("adds the private scheduled medusa-backup cron service on production (M9 T141, GAP-01)", async () => {
    const { resources, byName } = await graph("production");
    expect(
      resources
        .filter((r) => r.type !== "group")
        .map((r) => `${r.type}.${r.name}`)
        .sort(),
    ).toEqual([
      "database.medusa-postgres",
      "database.redis",
      "service.medusa",
      "service.medusa-backup",
      "service.medusa-worker",
      "service.meilisearch",
      "volume.meilisearch-data",
    ]);
    const backup = byName("medusa-backup");
    expect(backup.deploy?.cronSchedule).toBe("0 3 * * *");
    expect(backup.deploy?.restartPolicyType).toBe("NEVER");
    expect(backup.build).toMatchObject({
      builder: "DOCKERFILE",
      dockerfilePath: "infra/backup/Dockerfile",
      watchPatterns: BACKUP_WATCH_PATTERNS,
    });
    expect(backup.source).toMatchObject({
      repo: "neno221/shopblok-starter",
      branch: BRANCH_BY_ENV.production,
      checkSuites: true,
    });
    expect(backup.variables?.DATABASE_URL).toEqual({
      type: "reference",
      resource: "database.medusa-postgres",
      output: "DATABASE_URL",
    });
    expect(backup.variables?.BACKUP_ENCRYPTION_KEY).toEqual({ type: "preserve" });
    expect(backup.variables?.BACKUP_S3_ENDPOINT).toEqual({ type: "preserve" });
    expect(backup.variables?.BACKUP_S3_REGION).toEqual({ type: "preserve" });
    expect(backup.variables?.BACKUP_S3_BUCKET).toEqual({ type: "preserve" });
    expect(backup.variables?.BACKUP_S3_ACCESS_KEY_ID).toEqual({ type: "preserve" });
    expect(backup.variables?.BACKUP_S3_SECRET_ACCESS_KEY).toEqual({ type: "preserve" });
    expect(backup.variables?.S3_PRIVATE_BUCKET).toEqual({ type: "preserve" });
    expect(Object.keys(backup.deploy?.multiRegionConfig ?? {})).toEqual([REGION]);
  });

  it("watches every file the image is built from: each of .dockerignore's entries (PR 149's review, 8)", () => {
    const dockerignore = readFileSync(
      path.resolve(import.meta.dirname, "..", "..", ".dockerignore"),
      "utf8",
    );
    const entries = dockerignore
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("!") && !line.startsWith("!**/"))
      .map((line) => line.slice(1));
    expect(entries.length).toBeGreaterThan(10);
    for (const entry of entries) expect(WATCH_PATTERNS, entry).toContain(entry);
  });

  it("builds one image for both Medusa services from the Dockerfile, per environment branch after CI passes", async () => {
    for (const envName of ENVIRONMENTS) {
      const { byName } = await graph(envName);
      for (const name of ["medusa", "medusa-worker"]) {
        const node = byName(name);
        expect(node.build).toMatchObject({
          builder: "DOCKERFILE",
          dockerfilePath: "apps/backend/Dockerfile",
          watchPatterns: WATCH_PATTERNS,
        });
        expect(node.source).toMatchObject({
          repo: "neno221/shopblok-starter",
          branch: BRANCH_BY_ENV[envName],
        });
        expect(node.source?.checkSuites).toBe(true);
        expect(node.deploy?.startCommand).toBe("/usr/local/bin/shopblok start");
        expect(node.deploy?.restartPolicyType).toBe("ON_FAILURE");
      }
    }
  });

  it("sets /health healthchecks on medusa, medusa-worker, and meilisearch + MEILI_UPGRADE_DB=true (M9 T141, ARCH-03)", async () => {
    for (const envName of ENVIRONMENTS) {
      const { byName } = await graph(envName);
      const server = byName("medusa");
      const worker = byName("medusa-worker");
      const meili = byName("meilisearch");

      expect(server.deploy?.preDeployCommand).toEqual(["/usr/local/bin/shopblok predeploy"]);
      expect(server.deploy?.healthcheckPath).toBe("/health");
      expect(literal(server, "MEDUSA_WORKER_MODE")).toBe("server");
      expect(literal(server, "DISABLE_MEDUSA_ADMIN")).toBeUndefined();

      expect(worker.deploy?.preDeployCommand).toEqual(["/usr/local/bin/shopblok predeploy-worker"]);
      expect(worker.deploy?.healthcheckPath).toBe("/health");
      expect(literal(worker, "MEDUSA_WORKER_MODE")).toBe("worker");
      expect(literal(worker, "DISABLE_MEDUSA_ADMIN")).toBe("true");

      expect(meili.deploy?.healthcheckPath).toBe("/health");
      expect(literal(meili, "MEILI_UPGRADE_DB")).toBe("true");
    }
  });

  it("sets DEPLOY_ENV & SENTRY_ENVIRONMENT per env, omits SEED_DEMO in production, and preserves all secrets + *_PREVIOUS", async () => {
    for (const envName of ENVIRONMENTS) {
      const { byName } = await graph(envName);
      for (const name of ["medusa", "medusa-worker"]) {
        const node = byName(name);
        expect(literal(node, "DEPLOY_ENV")).toBe(envName);
        expect(literal(node, "SENTRY_ENVIRONMENT")).toBe(envName);
        for (const { variable } of secretsOf("backend"))
          expect(node.variables?.[variable], `${envName}/${name}: ${variable}`).toEqual({
            type: "preserve",
          });
        expect(node.variables?.STOREFRONT_SIGNING_SECRET_PREVIOUS).toEqual({ type: "preserve" });
        expect(node.variables?.STRIPE_WEBHOOK_SECRET_PREVIOUS).toEqual({ type: "preserve" });
      }
      expect(byName("meilisearch").variables?.MEILI_MASTER_KEY).toEqual({ type: "preserve" });
      if (envName === "staging") {
        expect(byName("medusa").variables?.SEED_DEMO).toEqual({ type: "preserve" });
      } else {
        expect(byName("medusa").variables?.SEED_DEMO).toBeUndefined();
      }
    }
  });

  it("keeps every Railway data store private with zero public tcpProxies across staging and production (SEC-09, D172)", async () => {
    for (const envName of ENVIRONMENTS) {
      const { resources } = await graph(envName);
      for (const node of resources) {
        if ("networking" in node && node.networking) {
          expect(node.networking.tcpProxies, `${envName}/${node.name}`).toBeUndefined();
        }
      }
    }
  });

  it("points Medusa at its private database and Redis, not at public addresses", async () => {
    for (const envName of ENVIRONMENTS) {
      const { byName } = await graph(envName);
      const server = byName("medusa");
      expect(server.variables?.DATABASE_URL).toEqual({
        type: "reference",
        resource: "database.medusa-postgres",
        output: "DATABASE_URL",
      });
      expect(server.variables?.REDIS_URL).toMatchObject({ resource: "database.redis" });
      expect(literal(server, "MEILISEARCH_HOST")).toContain("RAILWAY_PRIVATE_DOMAIN");
    }
  });

  it("gives staging and production valid Medusa CORS lists (previews on staging only, single/multi-market origins on production)", async () => {
    const resolve = (value: unknown, shared: Record<string, string>) =>
      Object.entries(shared)
        .reduce((text, [ref, to]) => text.split(ref).join(to), String(value))
        .replace(/\$\{\{(?:[\w-]+\.)?RAILWAY_PUBLIC_DOMAIN\}\}/g, "api.shop.example");

    const stagingGraph = await graph("staging");
    const stagingShared = {
      "${{shared.STOREFRONT_URL}}": "https://shopblok.vercel.app",
      "${{shared.STOREFRONT_PREVIEW_ORIGINS}}": String.raw`/^https:\/\/(shopblok-ch|shopblok-[a-z0-9-]+-acme)\.vercel\.app$/`,
    };
    for (const name of ["medusa", "medusa-worker"]) {
      const node = stagingGraph.byName(name);
      for (const list of ["STORE_CORS", "AUTH_CORS", "ADMIN_CORS"])
        expect(corsProblems(list, resolve(literal(node, list), stagingShared))).toEqual([]);
    }

    const prodGraph = await graph("production");
    for (const origins of [
      "https://shop.example",
      "https://shop.example,https://ch.shop.example,https://de.shop.example",
    ]) {
      const prodShared = {
        "${{shared.STOREFRONT_URL}}": "https://shop.example",
        "${{shared.STOREFRONT_ORIGINS}}": origins,
      };
      for (const name of ["medusa", "medusa-worker"]) {
        const node = prodGraph.byName(name);
        expect(String(literal(node, "STORE_CORS"))).not.toContain("STOREFRONT_PREVIEW_ORIGINS");
        expect(String(literal(node, "AUTH_CORS"))).not.toContain("STOREFRONT_PREVIEW_ORIGINS");
        for (const list of ["STORE_CORS", "AUTH_CORS", "ADMIN_CORS"])
          expect(corsProblems(list, resolve(literal(node, list), prodShared))).toEqual([]);
        expect(resolve(literal(node, "ADMIN_CORS"), prodShared)).toBe("https://api.shop.example");
      }
    }
  });

  it("pins every container image by @sha256 digest (M9 T140, DEP-01)", async () => {
    for (const envName of ENVIRONMENTS) {
      const { byName } = await graph(envName);
      for (const name of ["medusa-postgres", "redis", "meilisearch"]) {
        const node = byName(name);
        expect(node.source?.image, `${envName}/${name}`).toMatch(/@sha256:[0-9a-f]{64}$/);
      }
    }
  });
});
