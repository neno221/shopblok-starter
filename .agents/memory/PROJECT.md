# Project Memory — shopblok-starter

## Overview

- **Purpose**: Brand-neutral, multi-market e-commerce starter template (`neno221/shopblok-starter`, public MIT-licensed template with root `LICENSE`, `NOTICE.md`, and `SECURITY.md`). Goal: a starter template, not a deployed project (deploy deliberately last, D154).
- **Stack**: Medusa v2.23.2 (`apps/backend`, `@medusajs/ui@4.3.2`) + Next.js 16.5.0 with Payload CMS 3.94.2 embedded (`apps/storefront`, React 19.3.1, `@stripe/stripe-js@10.5.0`) + shadcn/Tailwind v4 (`packages/ui`, `clsx@2.1.1` + `tailwind-merge@3.7.3`) in a `pnpm@12.10.1` / `turbo@2.11.7` monorepo. Node `>=22.23.5 <23 || >=24.22.3 <25` (`.nvmrc`: `v22.23.5`). On Windows with a user-local Node install (for example `$env:USERPROFILE\.local\node-v22.23.5`), prepend it to `$env:PATH` and set `$env:SWC_NATIVE_BINDING_CACHE = "$env:USERPROFILE\.swc-native-cache"` before Medusa/turbo commands.
- **Maintainer**: Repository owner (`neno221`, secondary review handle `stephanos221`).

## Key Paths

- `LICENSE`, `NOTICE.md`, `SECURITY.md`: Root MIT license (`D175`), third-party attribution (Google `libaddressinput` Apache-2.0 for `packages/i18n/src/address-formats.json`, vendored `monaco-editor@0.55.1` MIT under `apps/storefront/public/admin-vendor/monaco/`), and vulnerability disclosure policy.
- `apps/backend`: Medusa v2 commerce backend (`Dockerfile`, `docker/schema-gate.mjs`, `docker/shopblok.sh`, HTTP integration tests).
- `apps/storefront`: Next.js 16 + Payload CMS 3 storefront (`scripts/locked-migrate.mjs`, self-hosted Monaco under `public/admin-vendor/monaco/vs/`, Playwright e2e tests).
- `packages/{ui,registry,i18n,fixtures,emails,config,integrations,medusa-markets}`: Shared workspace packages & Medusa markets admin plugin (all 13 workspace/root manifests declare `"license": "MIT"`).
- `pnpm-workspace.yaml`: Workspace globs, explicit supply-chain policy (`minimumReleaseAge`, `trustPolicy: no-downgrade`, `blockExoticSubdeps`), `allowBuilds` (`@medusajs/telemetry: false`), version-scoped `packageExtensions` and `overrides` (with drop conditions). `patches/next@16.4.6.patch` was removed in M8 T119 (Next `16.5.0` carries the fix upstream).
- `docs/SPEC.md` (v0.15), `docs/plans/M0.md`–`M9.md`, `docs/AUDIT-2026-12-04.md`, `docs/NEXT-SESSION.md` (task prompts), `docs/SETUP.md` (runbook/log — **never run Prettier on it**), `docs/CLOUD.md`, `docs/DEPLOY.md`, `docs/GO-LIVE.md`, `docs/adr/`.
- `.agents/plugins/zero-rot-projects/` & `.agents/memory/`: Vendored Zero-Rot Projects Antigravity plugin and tracked project memory (`PROJECT.md`, `STATUS.md`) for local and Remote Agent sessions.
- `.agents/archive/` (locally excluded via `.git/info/exclude`, never commit): Optional local archive directory for offline notes/reviews.

## Commands

- **Install / Check**: `pnpm install --frozen-lockfile`, `pnpm check:workspace`, `pnpm check:keys`, `pnpm audit --prod --audit-level=high`
- **Build / Verify**: `pnpm typecheck` (13/13), `pnpm lint` (13/13), `pnpm test`, `pnpm build` (4/4), `MEDUSA_FF_CACHING=true pnpm -C apps/backend test:integration:http`
- **Format**: `pnpm prettier --config packages/config/prettier.config.mjs ...` (no root config; **never** format Payload migrations, `migrations/index.ts`, or `docs/SETUP.md`)
- **Infra / Dev**: `pnpm infra:up`, `pnpm bootstrap`, `pnpm dev`, `pnpm run doctor`

## Standing Rules & Workflow Conventions

- **Zero-Work Main Orchestrator**: Main chat orchestrator does zero direct work (no file edits, builds, tests, or `git`/`gh` commands). Only subagents (`Model: "inherit"`, `Workspace: "inherit"`) perform research, edits, verification, PRs, independent `research` code reviews, CI checks, merges, and memory updates.
- **Auto-continue within a milestone**: Once a task's PR merges, start the next task in the same milestone without asking. **Exception**: Do NOT start building a new milestone after its plan merges without explicit go, and do NOT auto-start the deploy phase (`T115`+) until the owner completes G11.
- **Local Windows checkpoints**: Ask the owner before local PC steps; Windows checkpoints (`W8`–`W10`) run only on explicit request.
- **One task = one branch from fresh `origin/main` = one PR**: Assign PR and request review (`stephanos221` when authored by `neno221`, or vice versa).
- **Code review rule**: Run an independent code review (`research` subagent), fix **every must-fix** and **every confirmed optional finding** (skip only unconfirmed ones), then merge with a merge commit on green GitHub Actions CI.
- **Red Vercel check**: Expected on every PR until G11 (`doctor --strict` fails without staging keys). Merge on GitHub Actions CI, not Vercel.
- **CI triggers**: `pull_request` runs occasionally don't start; `workflow_dispatch` of `ci.yml` on the branch covers it (and runs `windows-smoke`). Dependency file edits (`package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`) trigger the full CI matrix (~26–28 min wall clock).
- **Secrets**: Never put keys, tokens, project IDs, or personal machine paths in chat, PRs, or repo files.

## Technical Gotchas & Budgets

- **Turborepo**: Always check installed `turbo` bundled `docs/README.md` before changing `turbo.json` or turbo commands (see root `AGENTS.md`).
- **Payload generated files**: Running tests (`config-outside-next.test.ts`), Payload CLI, or `next start` can rewrite `payload-types.ts` unformatted; verify zero unintended diff (`git checkout` if dirtied) before committing (CI checks `generate:types` + `generate:importmap`).
- **After version bumps**: `rm -rf node_modules/.pnpm && pnpm install --frozen-lockfile` avoids stale folders breaking `check:workspace`.
- **pnpm 12**: Default 1-day `minimumReleaseAge` (1440 min, explicit in `pnpm-workspace.yaml`); `"-"` overrides remove a dependency; `pnpm dedupe --check` already fails on `main` (`tslib` under AWS SDK).
- **Audit override pattern (PR #163)**: Prefer in-range `pnpm update -r --lockfile-only <pkg>` first; for exact pins, use parent-version-scoped overrides in `pnpm-workspace.yaml` with `#` comment stating advisory GHSA, parent declared range, runtime safety check, and exact `"Drop it once ..."` condition. Log details in `docs/SETUP.md`.
- **Budgets & accepted exceptions**:
  - **Keyed First-Load JS (`D168`, `>= 3.0 KB` floor)**: Post-M9 keyed baseline PDP **319.1 / 339 KB** (**19.9 KB** headroom), listings **319.1 / 340 KB** (**20.9 KB** headroom).
  - **DS Screenshot History (`D51`, 200 MB cap)**: **187.24 / 200 MB** (**12.76 MB** left; M9 added **0 MB** with **0 unintended diffs**).
  - **UI Strings Exact Count**: **931** (`e2e/ui-strings.spec.ts` and `payload/seed/ui-strings.test.ts`).
  - **Zero DB Migrations in M9**: **0** DB migrations (all M9 work runs on existing schemas + Redis/`Modules.LOCKING`).
  - **`pnpm audit --prod --audit-level=high`**: **0** (blocking CI gate).
  - **Runtime notes**: Storefront Vitest `testTimeout` 20 s; Next 16 Cache Components `redirect()`/`notFound()` after shell stream is 200; auth/account pages need `await connection()`; DS cell check D32 (`inline-flex min-h-11`).

## Key Decisions

- 2026-12-01 (D154): Deploy last; `GO-LIVE.md` Step 0 production counterparts completed in M9 `T141`.
- 2026-12-02 (PR #162/#163/#164): CI split (~21 min longest job); `pnpm audit` to 0 via PR #163 pattern; Next 16.4.6 cache-expiry hang patched temporarily via `patches/next@16.4.6.patch`.
- 2026-12-03 (PR #165): M8 plan (`D155`–`D171`, `T119`–`T128`, `W10`) merged; buyers-only verified reviews (staff-approved). Existing empty staging Railway and Vercel projects are referenced via `STAGING_RAILWAY_PROJECT_ID` / `STAGING_VERCEL_PROJECT_ID` env secrets — never recreate.
- 2026-12-04: Onboarded to Antigravity; vendored `.agents/plugins/zero-rot-projects/` and tracked `.agents/memory/` in Git for Antigravity Remote Agents (`.agents/archive/` stays locally excluded via `.git/info/exclude`).
- 2026-12-05–2026-12-09 (PR `#167`; M8 PRs `#168`–`#177`): Completed and merged all 10 **M8 tasks (`T119`–`T128`)** on `main` (final PR `#177`, `92f8e3b`): Next `16.5.0` unpatched (ADR 0004 expiry hang resolved), Medusa `2.23.2`, `@stripe/stripe-js@10.5.0`, `reviews` & `wishlist` modules, cart/PDP express checkout, reviews/ratings/Omnibus/JSON-LD/`testimonials`, comparison tray & `/compare`, wishlist & `/wishlist`, feature switches, `m8-done-when.spec.ts`, `SPEC.md` v0.15.
- 2026-12-10–2026-12-11 (PRs `#178`–`#195` + `T142`): Completed full repository audit (`docs/AUDIT-2026-12-04.md`, 66 findings) and executed all 14 **M9 Audit Remediation tasks (`T129`–`T142`)** under locked decisions `D172`–`D176`: `D172` Payload Postgres on **Neon** (`aws-eu-central-1` Frankfurt, paired with Vercel `fra1`, `sslmode=verify-full`, PgBouncer + PITR; Railway stores 100% private on WireGuard), `D173` full capture on first shipment + event-bus retry on transient Stripe errors, `D174` self-hosted `monaco-editor@0.55.1` under `/admin-vendor/monaco/` & dropped `cdn.jsdelivr.net`, `D175` root MIT `LICENSE` + `"license": "MIT"` on all 13 manifests + root `NOTICE.md` (`libaddressinput` Apache-2.0) + `.agents/memory/` release scrub, `D176` zero-work main orchestrator execution with CodeQL + Trivy + SBOM + `SECURITY.md` + `GO-LIVE.md` Step 0 + DR/rotation.
