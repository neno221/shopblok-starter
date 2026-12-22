import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  decideJobs,
  NIGHTLY_SCHEDULE,
  isDependencyFile,
  isDocs,
  outputLines,
  runtimeImports,
  sharedAreas,
  type Importer,
} from "./ci-gate.ts";

const pr = (files: string[], importers: Importer[] = []) =>
  decideJobs({ event: "pull_request", files, importers });
const jobs = ({
  e2e,
  designSystem,
  windows,
}: {
  e2e: boolean;
  designSystem: boolean;
  windows: boolean;
}) => ({
  e2e,
  designSystem,
  windows,
});

describe("decideJobs on a pull request", () => {
  it("runs neither e2e-smoke nor design-system for a docs-only change", () => {
    expect(jobs(pr(["docs/plans/M2.md", "README.md", "docs/adr/0005-x.md"]))).toEqual({
      e2e: false,
      designSystem: false,
      windows: false,
    });
  });

  it("runs design-system only for a change under packages/ui/src/molecules", () => {
    expect(jobs(pr(["packages/ui/src/molecules/price-block.tsx", "docs/SETUP.md"]))).toEqual({
      e2e: false,
      designSystem: true,
      windows: false,
    });
  });

  it("runs design-system only for the DS page's own files, its spec and its screenshots", () => {
    for (const file of [
      "packages/registry/src/index.ts",
      "packages/ui/src/primitives/dialog.tsx",
      "packages/ui/src/organisms/header/classic.tsx",
      "packages/ui/src/templates/home.tsx",
      "apps/storefront/src/design-system/stories/atoms.tsx",
      "apps/storefront/src/app/design-system/[locale]/(overview)/page.tsx",
      "apps/storefront/e2e/design-system.spec.ts",
      "apps/storefront/e2e/dev-console-ds.spec.ts",
      "apps/storefront/e2e/thumbnails.spec.ts",
      "apps/storefront/e2e/support/settle.ts",
      "apps/storefront/e2e/__screenshots__/design-system/atoms/button/en-375.png",
      "packages/ui/src/sections/hero.tsx",
    ]) {
      expect(jobs(pr([file])), file).toEqual({
        e2e: false,
        designSystem: true,
        windows: false,
      });
    }
  });

  it("runs both for a change under apps/storefront/src/lib", () => {
    expect(jobs(pr(["apps/storefront/src/lib/env.ts"]))).toEqual({
      e2e: true,
      designSystem: true,
      windows: false,
    });
  });

  it("runs both for the atoms, the tokens and the other shared packages", () => {
    for (const file of [
      "packages/ui/src/atoms/button.tsx",
      "packages/ui/tokens/shopblok.tokens.json",
      "packages/ui/src/styles/tokens.css",
      "packages/i18n/src/index.ts",
      "packages/fixtures/src/design-system.ts",
    ]) {
      expect(jobs(pr([file])), file).toEqual({
        e2e: true,
        designSystem: true,
        windows: false,
      });
    }
  });

  it("runs all three for a lockfile change, and for any package.json", () => {
    for (const file of [
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "package.json",
      "packages/registry/package.json",
    ]) {
      expect(jobs(pr([file])), file).toEqual({
        e2e: true,
        designSystem: true,
        windows: true,
      });
    }
  });

  it("runs both for the workflow, the actions and this gate", () => {
    for (const file of [
      ".github/workflows/ci.yml",
      ".github/actions/start-storefront/action.yml",
      ".github/scripts/stop-tree.sh",
      "scripts/lib/ci-gate.ts",
      "apps/storefront/next.config.ts",
      "apps/storefront/playwright.config.ts",
    ]) {
      expect(jobs(pr([file])), file).toEqual({
        e2e: true,
        designSystem: true,
        windows: false,
      });
    }
  });

  it("runs e2e-smoke and not design-system for the backend, the market pages and their specs", () => {
    for (const file of [
      "apps/backend/src/modules/x.ts",
      "apps/storefront/src/app/(storefront)/[market]/page.tsx",
      "apps/storefront/src/payload/collections/pages.ts",
      "apps/storefront/e2e/markets.spec.ts",
      "infra/postgres/init.sql",
      "scripts/bootstrap.ts",
    ]) {
      expect(jobs(pr([file])), file).toEqual({
        e2e: true,
        designSystem: false,
        windows: false,
      });
    }
  });

  it("runs both for the Payload blocks and the fields they are made of, which the DS's panel reads (T63)", () => {
    for (const file of [
      "apps/storefront/src/payload/blocks/faq.ts",
      "apps/storefront/src/payload/fields/link.ts",
      "apps/storefront/src/payload/locales.ts",
    ]) {
      expect(jobs(pr([file])), file).toEqual({ e2e: true, designSystem: true, windows: false });
    }
  });

  it("fails open: globals.css, the DS flag and a file on no list run both", () => {
    for (const file of [
      "apps/storefront/src/styles/globals.css",
      "apps/storefront/src/lib/env.ts",
      "apps/storefront/src/lib/visitor/store.ts",
      "apps/storefront/src/new-folder/thing.ts",
      ".github/ISSUE_TEMPLATE/bug.yml",
      "turbo.json",
    ]) {
      expect(jobs(pr([file])), file).toEqual({ e2e: true, designSystem: true, windows: false });
    }
  });

  it("does not run design-system for a unit test outside the DS, and runs it for one inside", () => {
    expect(jobs(pr(["apps/storefront/src/lib/markets/url.test.ts"]))).toEqual({
      e2e: true,
      designSystem: false,
      windows: false,
    });
    expect(jobs(pr(["apps/storefront/src/design-system/catalog.test.ts"]))).toEqual({
      e2e: false,
      designSystem: true,
      windows: false,
    });
  });

  it("runs neither for files only tools read, and e2e-smoke for .env.example (bootstrap)", () => {
    for (const file of [
      "renovate.json",
      ".editorconfig",
      ".gitignore",
      "apps/backend/.gitignore",
      "apps/storefront/eslint.config.mjs",
      "packages/registry/eslint.config.mjs",
      "packages/config/eslint/next.mjs",
      "packages/config/prettier.config.mjs",
      "apps/storefront/components.json",
      "packages/ui/components.json",
    ]) {
      expect(jobs(pr([file])), file).toEqual({ e2e: false, designSystem: false, windows: false });
    }
    expect(jobs(pr(["apps/storefront/.env.example"]))).toEqual({
      e2e: true,
      designSystem: false,
      windows: false,
    });
  });

  it("runs every job when the API listed no file", () => {
    expect(jobs(pr([]))).toEqual({
      e2e: true,
      designSystem: true,
      windows: true,
    });
  });

  it("says why for each job", () => {
    expect(pr(["docs/SETUP.md", "apps/storefront/src/lib/env.ts"]).reasons).toEqual([
      "e2e-smoke: runs (apps/storefront/src/lib/env.ts is not docs, tooling or the design system's own)",
      "design-system: runs (apps/storefront/src/lib/env.ts)",
      "windows-smoke: skipped (no dependency file)",
      "integrations-live: runs (as e2e-smoke: apps/storefront/src/lib/env.ts)",
      "deploy-config: skipped (no file of Medusa's image or the deploy configs)",
    ]);
    expect(pr(["packages/registry/package.json"]).reasons).toEqual([
      "e2e-smoke: runs (packages/registry/package.json, a dependency file)",
      "design-system: runs (packages/registry/package.json)",
      "windows-smoke: runs (packages/registry/package.json)",
      "integrations-live: runs (as e2e-smoke: packages/registry/package.json)",
      "deploy-config: runs (packages/registry/package.json)",
    ]);
    expect(pr(["docs/SETUP.md"]).reasons).toEqual([
      "e2e-smoke: skipped (every file is docs, tooling or the design system's own)",
      "design-system: skipped (every file is docs, tooling or one the DS pages cannot reach)",
      "windows-smoke: skipped (no dependency file)",
      "integrations-live: skipped (as e2e-smoke)",
      "deploy-config: skipped (no file of Medusa's image or the deploy configs)",
    ]);
  });

  it("runs integrations-live exactly when e2e-smoke runs (M6 D114)", () => {
    for (const files of [
      ["docs/SETUP.md"],
      ["apps/storefront/src/lib/env.ts"],
      ["packages/ui/src/molecules/x.tsx"],
      ["apps/backend/src/modules.ts"],
      ["renovate.json"],
      [],
    ]) {
      const decision = pr(files);
      expect(decision.integrations, files.join()).toBe(decision.e2e);
    }
  });
});

describe("decideJobs and the importers of the DS-only folders", () => {
  const molecule = "packages/ui/src/molecules/product-card/standard.tsx";

  it("runs e2e-smoke for a molecule once a storefront route imports the molecules", () => {
    const importer = {
      file: "apps/storefront/src/app/(storefront)/[market]/page.tsx",
      specifier: "@shopblok/ui/molecules/product-card",
    };
    expect(jobs(pr([molecule]))).toEqual({
      e2e: false,
      designSystem: true,
      windows: false,
    });
    expect(jobs(pr([molecule], [importer]))).toEqual({
      e2e: true,
      designSystem: true,
      windows: false,
    });
    expect(pr([molecule], [importer]).reasons[0]).toBe(
      "shared, because code outside the DS imports them: packages/ui/src/molecules/",
    );
  });

  it("counts a relative import from an atom into the molecules", () => {
    const importer = {
      file: "packages/ui/src/atoms/button.tsx",
      specifier: "../molecules/x",
    };
    expect(sharedAreas([importer])).toEqual(["packages/ui/src/molecules/"]);
  });

  it("runs e2e-smoke for a template once a storefront route imports it (T42, D67)", () => {
    const template = "packages/ui/src/templates/home.tsx";
    const importer = {
      file: "apps/storefront/src/app/(storefront)/[market]/page.tsx",
      specifier: "@shopblok/ui/templates/home",
    };
    // DS-only while nothing outside imports it: the gate's templates area.
    expect(jobs(pr([template]))).toEqual({ e2e: false, designSystem: true, windows: false });
    expect(sharedAreas([importer])).toEqual(["packages/ui/src/templates/"]);
    expect(jobs(pr([template], [importer]))).toEqual({
      e2e: true,
      designSystem: true,
      windows: false,
    });
    expect(pr([template], [importer]).reasons[0]).toBe(
      "shared, because code outside the DS imports them: packages/ui/src/templates/",
    );
  });

  it("runs e2e-smoke for a section once a storefront route imports it (T57, D87 item 1)", () => {
    const section = "packages/ui/src/sections/hero.tsx";
    const importer = {
      file: "apps/storefront/src/app/(storefront)/[market]/[...slug]/page.tsx",
      specifier: "@shopblok/ui/sections/hero",
    };
    expect(jobs(pr([section]))).toEqual({ e2e: false, designSystem: true, windows: false });
    expect(sharedAreas([importer])).toEqual(["packages/ui/src/sections/"]);
    expect(jobs(pr([section], [importer]))).toEqual({
      e2e: true,
      designSystem: true,
      windows: false,
    });
    for (const specifier of ["@shopblok/ui/sections-old/x", "@shopblok/ui/section/x"]) {
      expect(sharedAreas([{ ...importer, specifier }]), specifier).toEqual([]);
    }
  });

  it("runs both jobs for a thumbnail, which Payload's admin shows (T57, D87 item 1)", () => {
    expect(
      jobs(pr(["apps/storefront/public/registry/molecules/product-card-minimal.png"])),
    ).toEqual({
      e2e: true,
      designSystem: true,
      windows: false,
    });
  });

  it("matches the templates by their package name, with or without a subpath, and not a lookalike", () => {
    const from = (specifier: string) => ({
      file: "apps/storefront/src/app/(storefront)/[market]/page.tsx",
      specifier,
    });
    for (const specifier of ["@shopblok/ui/templates", "@shopblok/ui/templates/product-detail"]) {
      expect(sharedAreas([from(specifier)]), specifier).toEqual(["packages/ui/src/templates/"]);
    }
    for (const specifier of ["@shopblok/ui/templates-old/x", "@shopblok/ui/template/x"]) {
      expect(sharedAreas([from(specifier)]), specifier).toEqual([]);
    }
  });

  it("follows a page, its template and the molecules the template imports", () => {
    const chain: Importer[] = [
      {
        file: "apps/storefront/src/app/(storefront)/[market]/products/[handle]/page.tsx",
        specifier: "@shopblok/ui/templates/product-detail",
      },
      {
        file: "packages/ui/src/templates/product-detail.tsx",
        specifier: "../molecules/price-block/standard",
      },
    ];
    expect(sharedAreas(chain)).toEqual([
      "packages/ui/src/molecules/",
      "packages/ui/src/templates/",
    ]);
    // A template nothing outside the DS imports shares nothing, whatever it imports itself.
    expect(sharedAreas(chain.slice(1))).toEqual([]);
    expect(
      jobs(pr(["packages/ui/src/molecules/price-block/standard.tsx"], chain.slice(1))),
    ).toEqual({ e2e: false, designSystem: true, windows: false });
  });

  it("counts the registry as shared once a storefront file outside the DS imports it", () => {
    const importer = {
      file: "apps/storefront/src/payload.config.ts",
      specifier: "@shopblok/registry",
    };
    expect(sharedAreas([importer])).toEqual(["packages/registry/"]);
    expect(pr(["packages/registry/src/index.ts"], [importer]).e2e).toBe(true);
  });

  it("follows an import chain through the DS: a page, an organism, its molecules, the registry", () => {
    const chain: Importer[] = [
      {
        file: "apps/storefront/src/app/(storefront)/[market]/layout.tsx",
        specifier: "@shopblok/ui/organisms/header/classic",
      },
      {
        file: "packages/ui/src/organisms/header/classic.tsx",
        specifier: "../../molecules/market-switcher/standard",
      },
      {
        file: "packages/ui/src/molecules/market-switcher/standard.tsx",
        specifier: "@shopblok/registry",
      },
    ];
    expect(sharedAreas(chain)).toEqual([
      "packages/registry/",
      "packages/ui/src/molecules/",
      "packages/ui/src/organisms/",
    ]);
    expect(jobs(pr(["packages/ui/src/molecules/market-switcher/standard.tsx"], chain))).toEqual({
      e2e: true,
      designSystem: true,
      windows: false,
    });
    // Without the page, nothing outside the DS reaches the chain.
    expect(sharedAreas(chain.slice(1))).toEqual([]);
  });

  it("does not count the design system importing its own folders", () => {
    expect(
      sharedAreas([
        {
          file: "apps/storefront/src/design-system/stories/molecules.tsx",
          specifier: "@shopblok/ui/molecules/x",
        },
        {
          file: "packages/ui/src/organisms/header/classic.tsx",
          specifier: "../../molecules/market-switcher",
        },
        {
          file: "apps/storefront/e2e/design-system.spec.ts",
          specifier: "@shopblok/registry",
        },
      ]),
    ).toEqual([]);
  });

  it("does not count an import of the atoms or of an unrelated package", () => {
    expect(
      sharedAreas([
        {
          file: "apps/storefront/src/app/global-not-found.tsx",
          specifier: "@shopblok/ui/atoms/button",
        },
        { file: "apps/storefront/src/lib/env.ts", specifier: "zod" },
        { file: "packages/ui/src/atoms/flag.tsx", specifier: "./flag-code" },
      ]),
    ).toEqual([]);
  });
});

describe("deploy-config (M7 T114)", () => {
  it.each([
    "apps/backend/Dockerfile",
    "apps/backend/docker/shopblok.sh",
    "apps/backend/src/config/config.ts",
    ".dockerignore",
    ".nvmrc",
    "compose.yaml",
    "infra/docker-compose.yml",
    "patches/example.patch",
    ".railway/railway.ts",
    "packages/integrations/src/index.ts",
    "packages/medusa-markets/src/index.ts",
    "scripts/doctor.ts",
    "scripts/lib/doctor-checks.ts",
    "apps/storefront/vercel.json",
    "apps/storefront/scripts/vercel-build.sh",
    "apps/storefront/scripts/locked-migrate.mjs",
    "apps/storefront/package.json",
    "pnpm-lock.yaml",
    ".github/workflows/ci.yml",
    ".github/workflows/lighthouse.yml",
    ".github/actions/setup/action.yml",
    ".github/scripts/stop-tree.sh",
  ])("runs for %s", (file) => {
    expect(pr([file]).deployConfig, file).toBe(true);
  });

  it.each([
    "apps/storefront/src/lib/env.ts",
    "apps/storefront/src/payload/collections/users.ts",
    "apps/backend/README.md",
    "docs/DEPLOY.md",
    "packages/ui/src/atoms/button.md",
  ])("skips for %s", (file) => {
    expect(pr([file]).deployConfig, file).toBe(false);
  });

  it("runs on a push to main (Railway deploys after the checks) and not on the nightly", () => {
    expect(decideJobs({ event: "push", files: [] }).deployConfig).toBe(true);
    expect(
      decideJobs({ event: "schedule", files: [], schedule: NIGHTLY_SCHEDULE }).deployConfig,
    ).toBe(false);
  });
});

describe("M9 T140 (LOG-09) CI gate hardening", () => {
  it("skips design-system for nested storefront e2e specs and locked-migrate.mjs, and runs DS-only for variants-ds.spec.ts", () => {
    expect(jobs(pr(["apps/storefront/e2e/integrations/stripe-checkout.spec.ts"]))).toEqual({
      e2e: true,
      designSystem: false,
      windows: false,
    });
    expect(jobs(pr(["apps/storefront/scripts/locked-migrate.mjs"]))).toEqual({
      e2e: true,
      designSystem: false,
      windows: false,
    });
    expect(jobs(pr(["apps/storefront/e2e/variants-ds.spec.ts"]))).toEqual({
      e2e: false,
      designSystem: true,
      windows: false,
    });
  });

  it("resolves workspace @/ alias imports into shared DS areas", () => {
    expect(
      sharedAreas([
        {
          file: "apps/storefront/src/app/(storefront)/[market]/page.tsx",
          specifier: "@/design-system/preview-frame",
        },
        {
          file: "packages/ui/src/atoms/button.tsx",
          specifier: "@/molecules/price-block",
        },
      ]),
    ).toEqual(["packages/ui/src/molecules/", "apps/storefront/src/design-system/"]);
    expect(
      sharedAreas([
        {
          file: "apps/storefront/src/app/(storefront)/[market]/page.tsx",
          specifier: "@/components/blocks/hero",
        },
      ]),
    ).toEqual([]);
  });

  it("fails closed when the GitHub PR file list is truncated at 3,000 files", () => {
    const decision = decideJobs({
      event: "pull_request",
      files: ["docs/SETUP.md"],
      truncated: true,
    });
    expect(decision).toMatchObject({
      e2e: true,
      designSystem: true,
      windows: true,
      integrations: true,
      deployConfig: true,
    });
    expect(decision.reasons.join(" ")).toContain("3000-file");
  });
});

describe("decideJobs on other events", () => {
  it.each(["schedule", "workflow_dispatch"])("%s runs every job", (event) => {
    const decision = decideJobs({ event, files: ["docs/SETUP.md"] });
    expect(jobs(decision)).toEqual({
      e2e: true,
      designSystem: true,
      windows: true,
    });
    expect(decision.integrations).toBe(true);
    expect(decision.reasons).toEqual([
      `${event}: e2e-smoke, design-system and integrations-live run (only a pull request is gated)`,
      "windows-smoke: runs (every event but a push and a pull request)",
      `deploy-config: runs (${event})`,
    ]);
  });

  it("the nightly schedule runs integrations-live alone; the weekly one runs everything", () => {
    const nightly = decideJobs({ event: "schedule", files: [], schedule: NIGHTLY_SCHEDULE });
    expect(nightly).toMatchObject({
      e2e: false,
      designSystem: false,
      windows: false,
      integrations: true,
    });
    const weekly = decideJobs({ event: "schedule", files: [], schedule: "43 5 * * 1" });
    expect(weekly).toMatchObject({
      e2e: true,
      designSystem: true,
      windows: true,
      integrations: true,
    });
  });

  it("the nightly cron is the one ci.yml schedules, and check and backend-integration skip it", () => {
    const workflow = readFileSync(
      path.join(import.meta.dirname, "..", "..", ".github", "workflows", "ci.yml"),
      "utf8",
    );
    expect(workflow).toContain(`- cron: "${NIGHTLY_SCHEDULE}"`);
    expect(workflow.split(`github.event.schedule != '${NIGHTLY_SCHEDULE}'`).length - 1).toBe(2);
  });

  it("ci.yml takes no deployment status: Lighthouse's own workflow does (T113, PR 157 review)", () => {
    const workflows = path.join(import.meta.dirname, "..", "..", ".github", "workflows");
    // On an event it does not know the gate runs everything, and each deployment would add a run
    // of CI's checks to the deployed commit.
    expect(readFileSync(path.join(workflows, "ci.yml"), "utf8")).not.toContain("deployment_status");
    const lighthouse = readFileSync(path.join(workflows, "lighthouse.yml"), "utf8");
    expect(lighthouse).toMatch(/^ {2}deployment_status:$/m);
    expect(lighthouse).toContain("github.event.deployment_status.creator.login == 'vercel[bot]'");
    expect(lighthouse).toMatch(/^ {4}environment: lighthouse$/m);
  });

  it("lighthouse.yml without a url runs `local`, with no environment and no secret (T118)", () => {
    const lighthouse = readFileSync(
      path.join(import.meta.dirname, "..", "..", ".github", "workflows", "lighthouse.yml"),
      "utf8",
    );
    const local = /^ {2}local:\n([\s\S]*)$/m.exec(lighthouse)?.[1] ?? "";
    expect(local).toContain(
      "if: ${{ github.event_name == 'workflow_dispatch' && inputs.url == '' }}",
    );
    expect(local).not.toMatch(/^ {4}environment:/m);
    expect(local).not.toContain("secrets.");
    expect(local).toContain("scripts/payload-connections.ts");
    // The deployment path keeps its environment and takes a dispatch only with a url.
    expect(lighthouse).toContain("(github.event_name == 'workflow_dispatch' && inputs.url != '')");
  });

  it("a push to main runs e2e-smoke and design-system, and not windows-smoke (T16's rule)", () => {
    const decision = decideJobs({ event: "push", files: ["pnpm-lock.yaml"] });
    expect(jobs(decision)).toEqual({
      e2e: true,
      designSystem: true,
      windows: false,
    });
    expect(decision.reasons[1]).toBe(
      "windows-smoke: skipped (a push: the pull request ran it if it changed a dependency file)",
    );
  });

  it("a dispatch with update-baselines runs none of the three (PR 63 review)", () => {
    const decision = decideJobs({ event: "workflow_dispatch", files: [], updateBaselines: true });
    expect(jobs(decision)).toEqual({ e2e: false, designSystem: false, windows: false });
    expect(decision.integrations).toBe(false);
    expect(decision.reasons).toEqual([
      "workflow_dispatch with update-baselines: e2e-smoke, design-system, windows-smoke and integrations-live are skipped (the update-baselines job runs instead)",
      "deploy-config: skipped (update-baselines)",
    ]);
  });

  it("a dispatch with vercel-url runs none of the gated jobs: vercel-checks runs alone (T118)", () => {
    const decision = decideJobs({ event: "workflow_dispatch", files: [], vercelChecks: true });
    expect(decision).toMatchObject({
      e2e: false,
      designSystem: false,
      windows: false,
      integrations: false,
      deployConfig: false,
    });
    expect(decision.reasons).toEqual([
      "workflow_dispatch with vercel-url: vercel-checks runs alone (e2e-smoke, e2e-remote, design-system, windows-smoke, integrations-live and deploy-config are skipped)",
    ]);
  });

  it("vercel-checks: a dispatch with a URL only, no environment, the remote-checks action (T118)", () => {
    const workflow = readFileSync(
      path.join(import.meta.dirname, "..", "..", ".github", "workflows", "ci.yml"),
      "utf8",
    );
    const job = /^ {2}vercel-checks:\n([\s\S]*?)(?=^ {2}\S|^\S)/m.exec(workflow)?.[1] ?? "";
    expect(job).toContain(
      "if: ${{ github.event_name == 'workflow_dispatch' && inputs.vercel-url != '' }}",
    );
    expect(job).not.toMatch(/^ {4}environment:/m);
    expect(job).not.toMatch(/^ {4}needs:/m);
    expect(job).toContain("uses: ./.github/actions/remote-checks");
    expect(job).toContain(
      "VERCEL_AUTOMATION_BYPASS_SECRET: ${{ secrets.VERCEL_AUTOMATION_BYPASS_SECRET }}",
    );
    // The address goes through the environment, never into a script's text.
    expect(job).not.toMatch(/run: .*\$\{\{ inputs\.vercel-url/);
    // The proof job runs the same action against its own `next start` (in two parts since the CI
    // split; `e2e-remote` is the one check after them).
    const proof = /^ {2}e2e-remote-part:\n([\s\S]*?)(?=^ {2}\S|^\S)/m.exec(workflow)?.[1] ?? "";
    expect(proof).toContain("uses: ./.github/actions/remote-checks");
    expect(proof).toContain("if: needs.gate.outputs.e2e == 'true'");
    // check and backend-integration stay out of such a dispatch.
    expect(workflow.split("!inputs.vercel-url").length - 1).toBe(2);
  });

  it("integrations-live: the build knows R2's endpoint, and the server both buckets", () => {
    const workflow = readFileSync(
      path.join(import.meta.dirname, "..", "..", ".github", "workflows", "ci.yml"),
      "utf8",
    );
    const job = /^ {2}integrations-live:\n([\s\S]*?)(?=^ {2}\S|^\S)/m.exec(workflow)?.[1] ?? "";
    const step = (name: string) =>
      job.split(/^ {6}- /m).find((part) => part.startsWith(`name: ${name}`)) ?? "";
    // The admin's `connect-src` is written at build time from S3_ENDPOINT.
    expect(step("Build the storefront")).toContain("S3_ENDPOINT: ${{ vars.S3_ENDPOINT }}");
    expect(step("Start the storefront")).toContain(
      "S3_PRIVATE_BUCKET: ${{ vars.S3_PRIVATE_BUCKET }}",
    );
  });

  it("an event the gate does not know fails open", () => {
    expect(jobs(decideJobs({ event: "merge_group", files: [] }))).toEqual({
      e2e: true,
      designSystem: true,
      windows: true,
    });
  });
});

describe("runtimeImports", () => {
  it("finds static, side-effect, re-export, dynamic and require imports", () => {
    const source = [
      'import { Button } from "@shopblok/ui/atoms/button";',
      'import Default, { a, b } from "./local";',
      'import * as all from "../all";',
      'import "./styles.css";',
      'export { c } from "@shopblok/ui/molecules/c";',
      'export * from "./everything";',
      'const lazy = await import("@shopblok/ui/organisms/lazy");',
      'const old = require("legacy");',
      "import {",
      "  multi,",
      "  line,",
      '} from "@shopblok/registry";',
    ].join("\n");
    expect(runtimeImports(source).sort()).toEqual(
      [
        "../all",
        "./everything",
        "./local",
        "./styles.css",
        "@shopblok/registry",
        "@shopblok/ui/atoms/button",
        "@shopblok/ui/molecules/c",
        "@shopblok/ui/organisms/lazy",
        "legacy",
      ].sort(),
    );
  });

  it("leaves out type-only imports and re-exports, which TypeScript erases", () => {
    const source = [
      'import type { Contract } from "@shopblok/registry";',
      'export type { Money } from "@shopblok/registry/contracts";',
      "import type {",
      "  Cart,",
      '} from "@shopblok/registry";',
    ].join("\n");
    expect(runtimeImports(source)).toEqual([]);
  });

  it("keeps an import whose names are all `type`: verbatimModuleSyntax keeps the module", () => {
    expect(runtimeImports('import { type A } from "@shopblok/registry";')).toEqual([
      "@shopblok/registry",
    ]);
  });

  it("finds a template-literal import by the text before its first ${}", () => {
    const source = [
      "const a = await import(`../molecules/${name}`);",
      "const b = await import(`@shopblok/ui/organisms/${kind}/x`);",
      "const c = await import(`./plain`);",
      "const d = await import(`${anything}`);",
    ].join("\n");
    expect(runtimeImports(source).sort()).toEqual(
      ["../molecules/", "./plain", "@shopblok/ui/organisms/"].sort(),
    );
    // The prefix of a relative template names the folder, as a relative import would.
    expect(
      sharedAreas([{ file: "packages/ui/src/atoms/lazy.tsx", specifier: "../molecules/" }]),
    ).toEqual(["packages/ui/src/molecules/"]);
  });

  it("finds a stylesheet's @import, quoted or in url()", () => {
    const source = [
      '@import "tailwindcss";',
      "@import url('../../../packages/ui/src/molecules/price-block.css');",
      '@source "../";',
    ].join("\n");
    expect(runtimeImports(source).sort()).toEqual(
      ["../../../packages/ui/src/molecules/price-block.css", "tailwindcss"].sort(),
    );
  });

  it("does not read a string after `export const` as an import", () => {
    expect(runtimeImports('export const label = "molecules";\nexport default "x";')).toEqual([]);
  });
});

describe("the path helpers", () => {
  it("isDocs: the docs folder and Markdown anywhere", () => {
    expect(isDocs("docs/SETUP.md")).toBe(true);
    expect(isDocs("docs/images/kit.png")).toBe(true);
    expect(isDocs("packages/ui/NOTICE.md")).toBe(true);
    expect(isDocs("apps/storefront/src/docs.ts")).toBe(false);
  });

  it("isDependencyFile: package.json at any depth, the lockfile and the workspace file", () => {
    expect(isDependencyFile("apps/storefront/package.json")).toBe(true);
    expect(isDependencyFile("pnpm-lock.yaml")).toBe(true);
    expect(isDependencyFile("pnpm-workspace.yaml")).toBe(true);
    expect(isDependencyFile("apps/storefront/package.json.bak")).toBe(false);
    expect(isDependencyFile("packages/ui/pnpm-lock.yaml")).toBe(false);
  });

  it("outputLines: the names ci.yml reads", () => {
    expect(
      outputLines({
        e2e: false,
        designSystem: true,
        windows: false,
        integrations: true,
        deployConfig: false,
      }),
    ).toEqual([
      "e2e=false",
      "design-system=true",
      "windows=false",
      "integrations=true",
      "deploy-config=false",
    ]);
  });
});
