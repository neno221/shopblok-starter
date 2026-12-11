// The CI gate (M2 plan, D53; T27): which of `e2e-smoke`, `design-system`, `windows-smoke`, (M6
// D114, T93) `integrations-live` and (M7 T114) `deploy-config` a run of `.github/workflows/ci.yml`
// needs. `check` and
// `backend-integration` always run, but on the nightly schedule. On a pull request the answer comes
// from the files it changes; any other event (a push to `main`, the weekly schedule, a dispatch)
// runs `e2e-smoke`, `design-system` and `integrations-live`, and `windows-smoke` on every event but
// a push (its rule since T16). The nightly schedule runs `integrations-live` alone. Whether the
// keys may reach a run (a fork's pull request, a Renovate branch) is the job's own `if`, not the
// gate's. `scripts/ci-gate.ts` reads the PR's files and the checkout, and writes the answer for the
// workflow. Nothing here reads a file or the network.
import path from "node:path";

/** The five jobs the gate decides. */
export type Jobs = {
  e2e: boolean;
  designSystem: boolean;
  windows: boolean;
  integrations: boolean;
  /** M7 D135, T114: `deploy-config`, Medusa's image built and booted as staging runs it. */
  deployConfig: boolean;
};

/**
 * The nightly schedule (M6 D114): `integrations-live` alone, so a change at a service (an API
 * version, a test account's settings) shows within a day. The same string is `on.schedule`'s second
 * cron in ci.yml, and `check` and `backend-integration` compare `github.event.schedule` with it.
 */
export const NIGHTLY_SCHEDULE = "29 2 * * *";

/** The decision, with one line per job that says why. */
export type Decision = Jobs & { reasons: string[] };

/** A file that imports a module at run time, as `runtimeImports` finds it. */
export type Importer = { file: string; specifier: string };

/**
 * A folder or a file that only the design-system page uses. `importedAs` is the package specifier
 * other code would import it by; a relative import that resolves into `path` counts too.
 */
type DesignSystemArea = { path: string; importedAs?: RegExp };

/**
 * The design system's own files (D53's first list). A PR made only of these and of docs skips
 * `e2e-smoke`, because nothing the storefront serves outside `/design-system` imports them. The
 * `packages/` ones stop being DS-only as soon as a file outside these areas imports them (M3's
 * pages will): `decideJobs` is given the importers, and an imported area counts as shared.
 */
export const designSystemOnly: readonly DesignSystemArea[] = [
  // The registry (D40): entries and contracts. Shared since M3 through the import rule: the
  // checkout, the listing pages and the view models import its contracts at run time.
  { path: "packages/registry/", importedAs: /^@shopblok\/registry(\/|$)/ },
  // D42's three folders (and M3's templates, below them). The atoms are not here: the storefront's
  // pages use them already.
  { path: "packages/ui/src/primitives/", importedAs: /^@shopblok\/ui\/primitives(\/|$)/ },
  { path: "packages/ui/src/molecules/", importedAs: /^@shopblok\/ui\/molecules(\/|$)/ },
  { path: "packages/ui/src/organisms/", importedAs: /^@shopblok\/ui\/organisms(\/|$)/ },
  // M3's page templates (D57, D67): built for the DS page's Templates group first, so a change
  // there is DS-only until a market route imports one (the shell in T48, then the page tasks). The
  // import rule makes the area shared from that PR on, and the templates' molecules and organisms
  // with it.
  { path: "packages/ui/src/templates/", importedAs: /^@shopblok\/ui\/templates(\/|$)/ },
  // The sections, the blocks' components (D70, D87 item 1): DS-only on the templates' terms, until
  // a market route imports one. T63's `RenderBlocks` does (the test page `e2e-cms/[slug]`), so the
  // import rule counts the area as shared from T63 on.
  { path: "packages/ui/src/sections/", importedAs: /^@shopblok\/ui\/sections(\/|$)/ },
  // The DS page's stories, shell and routes (T22).
  { path: "apps/storefront/src/design-system/" },
  { path: "apps/storefront/src/app/design-system/" },
  // The DS checks (T24), the DS pages in `next dev` (T27) and, from T40, the thumbnails and the
  // baselines. `variants-ds.spec.ts` (T91) runs in the `design-system` project too (M9 T140 / LOG-09).
  { path: "apps/storefront/e2e/design-system.spec.ts" },
  { path: "apps/storefront/e2e/dev-console-ds.spec.ts" },
  { path: "apps/storefront/e2e/thumbnails.spec.ts" },
  { path: "apps/storefront/e2e/variants-ds.spec.ts" },
  { path: "apps/storefront/e2e/support/settle.ts" },
  { path: "apps/storefront/e2e/__screenshots__/" },
  // Not `apps/storefront/public/registry/` (D52's thumbnails) since T57 (D87 item 1): Payload's
  // variant picker (T61) and block drawer (T63) show them, so a change runs both jobs.
];

/**
 * Files the DS pages cannot reach (D53's second list). `design-system` is skipped only when every
 * changed file is docs or on this list; a file on no list runs it, so a new folder is checked until
 * someone adds it here. A string ending in `/` is a folder.
 */
const designSystemUnaffected: readonly (string | RegExp)[] = [
  // The backend, and the stack it runs on.
  "apps/backend/",
  "packages/medusa-markets/",
  "infra/",
  "compose.yaml",
  // The storefront's own routes: the market pages, Payload's admin and API, and `/next/*`.
  "apps/storefront/src/app/(storefront)/",
  "apps/storefront/src/app/(payload)/",
  "apps/storefront/src/app/next/",
  // Payload: its config, collections, generated types and migrations, and the bootstrap scripts.
  // Not the blocks and the fields they are made of, nor the language list (T63, D70): the DS's
  // "Payload block" panel reads them.
  /^apps\/storefront\/src\/payload\/(?!blocks\/|fields\/|locales\.ts$)/,
  "apps/storefront/src/payload.config.ts",
  "apps/storefront/src/payload-types.ts",
  "apps/storefront/src/migrations/",
  "apps/storefront/src/scripts/",
  "apps/storefront/scripts/locked-migrate.mjs",
  // The other suites' specs (including nested `e2e/integrations/*.spec.ts`, M9 T140 / LOG-09);
  // the DS's own specs are in `designSystemOnly` and run `design-system` before this list is checked.
  /^apps\/storefront\/e2e\/.+\.spec\.ts$/,
  // Unit tests and their helpers, which `check` runs; the DS's own are DS-only files.
  /\.test\.(?:ts|tsx|mts|js|mjs)$/,
  "apps/storefront/src/test-support/",
  "apps/storefront/vitest.config.ts",
  // `pnpm bootstrap` may copy it; no page reads it. (It runs `e2e-smoke`, which runs bootstrap.)
  "apps/storefront/.env.example",
  // The root scripts (bootstrap, doctor, the token export), but not this gate.
  /^scripts\/(?!ci-gate\.ts$|lib\/ci-gate\.)/,
];

/**
 * Files that only tools read: lint, format and the shadcn CLI, which `check` covers, and Renovate
 * and editors. Neither job's servers or build read them (`next build` has not run ESLint since
 * Next 16), so both rules skip them.
 */
const toolingOnly: readonly (string | RegExp)[] = [
  /(?:^|\/)eslint\.config\.mjs$/,
  "packages/config/eslint/",
  "packages/config/prettier.config.mjs",
  /(?:^|\/)components\.json$/,
  /(?:^|\/)\.gitignore$/,
  ".editorconfig",
  "renovate.json",
];

/**
 * What `deploy-config` (M7 T114) checks: Medusa's image (its Dockerfile, its entry point and what
 * it is built from, `.railway/railway.ts`'s watch patterns), the Railway and Vercel configs, the
 * compose stack `boot-test.sh` boots against, patches, Node version, and CI workflows/actions/scripts
 * (M9 T140 / LOG-09). A dependency file runs it too, through `isDependencyFile`.
 */
const deployConfigInputs: readonly (string | RegExp)[] = [
  "apps/backend/",
  ".dockerignore",
  ".nvmrc",
  ".railway/",
  "compose.yaml",
  "infra/",
  "patches/",
  "packages/config/",
  "packages/emails/",
  "packages/fixtures/",
  "packages/i18n/",
  "packages/integrations/",
  "packages/medusa-markets/",
  "packages/registry/",
  "packages/ui/",
  // doctor's backend half is bundled into the image from the root scripts.
  /^scripts\/[^/]+\.ts$/,
  "scripts/lib/",
  "scripts/tsconfig.json",
  "apps/storefront/vercel.json",
  "apps/storefront/scripts/vercel-build.sh",
  "apps/storefront/scripts/vercel-ignore.sh",
  "apps/storefront/scripts/locked-migrate.mjs",
  ".github/workflows/ci.yml",
  ".github/workflows/lighthouse.yml",
  ".github/actions/",
  ".github/scripts/",
];

/** GitHub REST `/pulls/{n}/files` returns at most 3,000 changed files (M9 T140 / LOG-09). */
export const MAX_PR_FILES = 3000;

/** Whether a changed file can change what `deploy-config` builds or checks. */
export function isDeployConfigInput(file: string): boolean {
  return !isDocs(file) && deployConfigInputs.some((area) => within(file, area));
}

/** Whether only tools read the file (`toolingOnly`). */
export function isToolingOnly(file: string): boolean {
  return toolingOnly.some((area) => within(file, area));
}

/** A dependency changed: every job runs, `windows-smoke` included (its rule since T16). */
export function isDependencyFile(file: string): boolean {
  return (
    path.posix.basename(file) === "package.json" ||
    file === "pnpm-lock.yaml" ||
    file === "pnpm-workspace.yaml"
  );
}

/** Text that no build, server or test reads: the docs folder, and Markdown anywhere. */
export function isDocs(file: string): boolean {
  return file.startsWith("docs/") || file.endsWith(".md");
}

function within(file: string, area: string | RegExp): boolean {
  if (typeof area !== "string") return area.test(file);
  return area.endsWith("/") ? file.startsWith(area) : file === area;
}

function areaOf(file: string): DesignSystemArea | undefined {
  return designSystemOnly.find((area) => within(file, area.path));
}

/** Whether a file is in one of the DS-only areas. */
export function inDesignSystemArea(file: string): boolean {
  return areaOf(file) !== undefined;
}

/** Resolves a workspace-local `@/...` alias to `<workspace>/src/...` (M9 T140 / LOG-09). */
function resolveWorkspaceAlias(importerFile: string, specifier: string): string | undefined {
  if (!specifier.startsWith("@/")) return undefined;
  const workspace = /^((?:apps|packages)\/[^/]+)\//.exec(importerFile)?.[1];
  if (workspace === undefined) return undefined;
  return path.posix.join(workspace, "src", specifier.slice(2));
}

/** Whether `importer` reaches into `area`, by package specifier, `@/` alias, or relative path. */
function imports(importer: Importer, area: DesignSystemArea): boolean {
  if (area.importedAs?.test(importer.specifier)) return true;
  const aliasTarget = resolveWorkspaceAlias(importer.file, importer.specifier);
  if (aliasTarget !== undefined) {
    return within(aliasTarget, area.path) || within(`${aliasTarget}/`, area.path);
  }
  if (!importer.specifier.startsWith(".")) return false;
  const target = path.posix.join(path.posix.dirname(importer.file), importer.specifier);
  return within(target, area.path) || within(`${target}/`, area.path);
}

/**
 * The DS-only areas that code outside them imports, so that a change in them can reach a page
 * `e2e-smoke` checks. An importer counts when it is outside every DS-only area, or inside one that
 * is already shared: a market page that imports an organism also reaches the molecules the organism
 * imports, so the pass repeats until nothing is added. The DS importing itself, with nothing outside
 * importing it, changes nothing.
 */
export function sharedAreas(importers: readonly Importer[]): string[] {
  const shared = new Set<DesignSystemArea>();
  const counts = (importer: Importer): boolean => {
    const area = areaOf(importer.file);
    return area === undefined || shared.has(area);
  };
  let added = true;
  while (added) {
    added = false;
    for (const area of designSystemOnly) {
      if (shared.has(area)) continue;
      if (importers.some((importer) => counts(importer) && imports(importer, area))) {
        shared.add(area);
        added = true;
      }
    }
  }
  return designSystemOnly.filter((area) => shared.has(area)).map((area) => area.path);
}

/**
 * The jobs a run needs. `files` are the PR's changed files (both names of a rename), relative to
 * the repo root; `importers` are the run-time imports of every source file and stylesheet in
 * `apps/` and `packages/` (`runtimeImports`). Both are ignored for any event but `pull_request`.
 */
export function decideJobs(input: {
  event: string;
  files: readonly string[];
  importers?: readonly Importer[];
  /** True when the PR files response hit GitHub's 3,000-file REST cap and may be truncated. */
  truncated?: boolean;
  /** A dispatch with `update-baselines` on (T40): its own job does the work. */
  updateBaselines?: boolean;
  /** A dispatch with `vercel-url` (M7 T118): `vercel-checks` runs alone, against that deployment. */
  vercelChecks?: boolean;
  /** `github.event.schedule` (the cron that fired) on a `schedule` event. */
  schedule?: string;
}): Decision {
  const { event, files } = input;
  if (input.updateBaselines === true) {
    // The update job builds, runs the whole DS suite and commits; the run after it, which the
    // session dispatches on the new commit, runs everything. Windows minutes cost double, and the
    // private repo's minutes ran out once (PR 63 review).
    return {
      e2e: false,
      designSystem: false,
      windows: false,
      integrations: false,
      deployConfig: false,
      reasons: [
        `${event} with update-baselines: e2e-smoke, design-system, windows-smoke and integrations-live are skipped (the update-baselines job runs instead)`,
        "deploy-config: skipped (update-baselines)",
      ],
    };
  }
  if (input.vercelChecks === true) {
    // The dispatch asks about a deployment, not about the commit: the commit's checks ran on its
    // pull request and on `main`.
    return {
      e2e: false,
      designSystem: false,
      windows: false,
      integrations: false,
      deployConfig: false,
      reasons: [
        `${event} with vercel-url: vercel-checks runs alone (e2e-smoke, e2e-remote, design-system, windows-smoke, integrations-live and deploy-config are skipped)`,
      ],
    };
  }
  if (event === "schedule" && input.schedule === NIGHTLY_SCHEDULE) {
    return {
      e2e: false,
      designSystem: false,
      windows: false,
      integrations: true,
      deployConfig: false,
      reasons: [
        `schedule ${NIGHTLY_SCHEDULE} (nightly): integrations-live runs alone (e2e-smoke, design-system and windows-smoke are skipped)`,
        "deploy-config: skipped (the nightly schedule)",
      ],
    };
  }
  if (event !== "pull_request") {
    // windows-smoke keeps T16's rule (D53): a push to `main` merged a PR, which ran it if it
    // changed a dependency file, and Windows minutes cost double. The schedule, a dispatch and any
    // event this file does not know run it.
    const windows = event !== "push";
    return {
      e2e: true,
      designSystem: true,
      windows,
      integrations: true,
      // A push to `main` too: Railway deploys `main` only once its checks pass (`checkSuites`).
      deployConfig: true,
      reasons: [
        `${event}: e2e-smoke, design-system and integrations-live run (only a pull request is gated)`,
        windows
          ? "windows-smoke: runs (every event but a push and a pull request)"
          : "windows-smoke: skipped (a push: the pull request ran it if it changed a dependency file)",
        `deploy-config: runs (${event})`,
      ],
    };
  }
  if (input.truncated === true) {
    // Fail closed (M9 T140 / LOG-09): GitHub REST `/pulls/{n}/files` truncates at 3,000 files, so
    // an unseen file could affect any job.
    return {
      e2e: true,
      designSystem: true,
      windows: true,
      integrations: true,
      deployConfig: true,
      reasons: [
        `pull_request: changed files list reached GitHub's ${MAX_PR_FILES}-file API cap (truncated), so every job runs`,
      ],
    };
  }
  if (files.length === 0) {
    // A PR the API lists no file for (none changed, or the list failed to arrive) is not proof
    // that nothing needs checking.
    return {
      e2e: true,
      designSystem: true,
      windows: true,
      integrations: true,
      deployConfig: true,
      reasons: ["pull_request: no changed files were listed, so every job runs"],
    };
  }
  const shared = sharedAreas(input.importers ?? []);
  const dsOnly = (file: string): boolean => {
    const area = areaOf(file);
    return area !== undefined && !shared.includes(area.path);
  };

  const dependency = files.find(isDependencyFile);
  // A dependency file runs everything, even one inside a DS-only folder (the registry's
  // package.json): a new version reaches every package that resolves it.
  const e2eFile =
    dependency ?? files.find((file) => !isDocs(file) && !isToolingOnly(file) && !dsOnly(file));
  const dsFile =
    dependency ??
    files.find(
      (file) =>
        !isToolingOnly(file) &&
        (areaOf(file) !== undefined ||
          (!isDocs(file) && !designSystemUnaffected.some((area) => within(file, area)))),
    );

  const reasons: string[] = [];
  if (shared.length > 0) {
    reasons.push(`shared, because code outside the DS imports them: ${shared.join(", ")}`);
  }
  reasons.push(
    e2eFile === undefined
      ? "e2e-smoke: skipped (every file is docs, tooling or the design system's own)"
      : e2eFile === dependency
        ? `e2e-smoke: runs (${e2eFile}, a dependency file)`
        : `e2e-smoke: runs (${e2eFile} is not docs, tooling or the design system's own)`,
    dsFile === undefined
      ? "design-system: skipped (every file is docs, tooling or one the DS pages cannot reach)"
      : `design-system: runs (${dsFile})`,
    dependency === undefined
      ? "windows-smoke: skipped (no dependency file)"
      : `windows-smoke: runs (${dependency})`,
    // M6 D114: e2e-smoke's rule. A change that can reach the pages, the servers or a dependency can
    // reach what the integrations send; docs, tooling and the DS's own files cannot.
    e2eFile === undefined
      ? "integrations-live: skipped (as e2e-smoke)"
      : `integrations-live: runs (as e2e-smoke: ${e2eFile})`,
  );
  const deployFile = dependency ?? files.find(isDeployConfigInput);
  reasons.push(
    deployFile === undefined
      ? "deploy-config: skipped (no file of Medusa's image or the deploy configs)"
      : `deploy-config: runs (${deployFile})`,
  );
  return {
    e2e: e2eFile !== undefined,
    designSystem: dsFile !== undefined,
    windows: dependency !== undefined,
    integrations: e2eFile !== undefined,
    deployConfig: deployFile !== undefined,
    reasons,
  };
}

// `import … from "x"`, `import "x"`, `export … from "x"`, `import("x")` and `require("x")`. A
// statement that starts `import type` or `export type` is left out: TypeScript erases it. Other
// mentions (a comment that quotes an import) count, which can only make the gate run more.
const staticImport = /\b(import|export)\s+(type\s+)?(?:[^'"`;]*?\bfrom\s*)?["']([^"']+)["']/g;
const dynamicImport = /\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g;
// `import(`./${name}`)`: the text before the first `${`, which still names the folder when the
// template starts with one (`../molecules/${name}`, `@shopblok/ui/molecules/${name}`). A template
// that starts with `${`, or names only the package (`@shopblok/ui/${folder}/x`), is not seen.
const templateImport = /\b(?:import|require)\s*\(\s*`([^`$]*)/g;
// A stylesheet's `@import "x"` and `@import url("x")`.
const cssImport = /@import\s+(?:url\(\s*)?["']([^"']+)["']/g;

/** The module specifiers a source file (script or stylesheet) imports at run time. */
export function runtimeImports(source: string): string[] {
  const found = new Set<string>();
  for (const match of source.matchAll(staticImport)) {
    if (match[2] === undefined && match[3] !== undefined) found.add(match[3]);
  }
  for (const pattern of [dynamicImport, templateImport, cssImport]) {
    for (const match of source.matchAll(pattern)) {
      if (match[1] !== undefined && match[1] !== "") found.add(match[1]);
    }
  }
  return [...found];
}

/** The workflow's outputs, as `$GITHUB_OUTPUT` lines. */
export function outputLines(jobs: Jobs): string[] {
  return [
    `e2e=${jobs.e2e}`,
    `design-system=${jobs.designSystem}`,
    `windows=${jobs.windows}`,
    `integrations=${jobs.integrations}`,
    `deploy-config=${jobs.deployConfig}`,
  ];
}
