# Project Memory — shopblok-starter

## Overview
- **Purpose**: Brand-neutral, multi-market e-commerce starter template (`neno221/shopblok-starter`, public repo, no LICENSE yet). Goal: a starter template, not a deployed project (deploy deliberately last, D154).
- **Stack**: Medusa v2.23.2 (`apps/backend`, `@medusajs/ui@4.3.2`) + Next.js 16.5.0 with Payload CMS 3.94.2 embedded (`apps/storefront`, React 19.3.1, `@stripe/stripe-js@10.5.0`) + shadcn/Tailwind v4 (`packages/ui`) in a `pnpm@12.10.1` / `turbo@2.11.7` monorepo. Node `>=22.23.5 <23 || >=24.22.3 <25` (`.nvmrc`: `v22.23.5`). Local Windows PC has SHA-256-verified user-local Node `v22.23.5` at `C:\Users\fwtos\.local\node-v22.23.5` — always prepend it to `$env:PATH` and set `$env:SWC_NATIVE_BINDING_CACHE = "$env:USERPROFILE\.swc-native-cache"` before Medusa/turbo commands.
- **Owner**: Steven (GitHub `neno221`, older login `stephanos221`).

## Key Paths
- `apps/backend`: Medusa v2 commerce backend (`Dockerfile`, integration tests).
- `apps/storefront`: Next.js 16 + Payload CMS 3 storefront + Playwright e2e tests.
- `packages/{ui,registry,i18n,fixtures,emails,config,integrations,medusa-markets}`: Shared workspace packages & Medusa markets admin plugin.
- `pnpm-workspace.yaml`: Workspace globs, `allowBuilds`, `packageExtensions`, version-scoped `overrides` (with drop conditions; includes `@medusajs/cloud@2.23.2>dompurify` and `@mapbox/node-pre-gyp@2.0.3>tar: "-"`). `patches/next@16.4.6.patch` was removed in M8 T119 (Next `16.5.0` carries the fix upstream).
- `docs/SPEC.md` (v0.14), `docs/plans/M0.md`–`M8.md`, `docs/NEXT-SESSION.md` (task prompts), `docs/SETUP.md` (runbook/log — **never run Prettier on it**), `docs/CLOUD.md`, `docs/DEPLOY.md`, `docs/GO-LIVE.md`, `docs/adr/`.
- `.agents/plugins/zero-rot-projects/` & `.agents/memory/`: Vendored Zero-Rot Projects Antigravity plugin and tracked project memory (`PROJECT.md`, `STATUS.md`) for local and Remote Agent sessions.
- `.agents/archive/` (locally excluded via `.git/info/exclude`, never commit): Imported Claude project library (`handoff/HANDOFF.md`, 60 legacy memory pages in `handoff/memory/`, PR #39–#165 code reviews in `reviews/`, staging owner steps in `deploy/g11-your-steps.md`).

## Commands
- **Install / Check**: `pnpm install --frozen-lockfile`, `pnpm check:workspace`, `pnpm check:keys`, `pnpm audit`, `pnpm audit --prod`
- **Build / Verify**: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` (via Turborepo)
- **Format**: `pnpm prettier --config packages/config/prettier.config.mjs ...` (no root config; **never** format Payload migrations, `migrations/index.ts`, or `docs/SETUP.md`)
- **Infra / Dev**: `pnpm infra:up`, `pnpm bootstrap`, `pnpm dev`, `pnpm doctor`

## Standing Rules & Workflow Conventions
- **Auto-continue within a milestone**: Once a task's PR merges, start the next task in the same milestone without asking. **Exception**: Do NOT start building a new milestone after its plan merges (M8 `T119`–`T128` waits for Steven's explicit go), and do NOT auto-start the deploy phase (`T115`+) until Steven finishes G11.
- **PC work**: Ask Steven before local PC changes/steps when uncertain; PC checkpoints (`W8`–`W10`) run only when he says.
- **One task = one branch from fresh `origin/main` = one PR**: Assign PR and request review (`stephanos221` when authored by `neno221`, or vice versa).
- **Code review rule**: Run an independent code review (subagent / separate thread), write review notes to `.agents/archive/reviews/pr-N-code-review.md` if desired, fix **every must-fix** and **every confirmed optional finding** (skip only unconfirmed ones), then merge with a merge commit on green GitHub Actions CI.
- **Red Vercel check**: Expected on every PR until G11 (`doctor --strict` fails without staging keys). Merge on GitHub Actions CI, not Vercel.
- **CI triggers**: `pull_request` runs occasionally don't start; `workflow_dispatch` of `ci.yml` on the branch covers it (and is required for `windows-smoke`). Dependency file edits (`pnpm-workspace.yaml`, `pnpm-lock.yaml`) trigger the full CI matrix (~26–28 min wall clock).
- **Secrets**: Never put keys/tokens in chat, PRs, or repo files.

## Technical Gotchas & Budgets
- **Turborepo**: Always check installed `turbo` bundled `docs/README.md` before changing `turbo.json` or turbo commands (see root `AGENTS.md`).
- **Payload generated files**: Running tests (`config-outside-next.test.ts`), Payload CLI, or `next start` can rewrite `payload-types.ts` unformatted; `git checkout` it before committing (CI checks `generate:types` + `generate:importmap`).
- **After version bumps**: `rm -rf node_modules/.pnpm && pnpm install --frozen-lockfile` avoids stale folders breaking `check:workspace`.
- **pnpm 12**: Default 1-day `minimumReleaseAge` (newer releases need temporary `minimumReleaseAgeExclude`, removed before merge); `"-"` overrides remove a dependency; `pnpm dedupe --check` already fails on `main` (`tslib` under AWS SDK).
- **Audit override pattern (PR #163)**: Prefer in-range `pnpm update -r --lockfile-only <pkg>` first; for exact pins, use parent-version-scoped overrides in `pnpm-workspace.yaml` with `#` comment stating advisory GHSA, parent declared range, runtime safety check, and exact `"Drop it once ..."` condition. Log details in `docs/SETUP.md` (matching `## Audit of 2026-12-02`) and brief note in `docs/NEXT-SESSION.md`.
- **Budgets & accepted exceptions**: First-load JS PDP 339 KB / listings 340 KB (M8 T119 keyed baseline on Next 16.5.0: **330.2 KB** / **8.8 KB** headroom and **331.0 KB** / **9.0 KB** headroom; M8 must keep >=3 KB headroom); screenshot history 200 MB (T119 baseline: **172.75 MB**, **27.25 MB left**, bare `size-pack` 156.12 MiB; M8 stops past 12 MB added); storefront Vitest `testTimeout` 20 s; Next 16 Cache Components `redirect()`/`notFound()` after shell stream is 200; auth/account pages need `await connection()`; DS cell check D32 (`inline-flex min-h-11`); `e2e/ui-strings.spec.ts:372` and `payload/seed/ui-strings.test.ts:42` hardcode exact string count (828 before T121).

## Key Decisions
- 2026-12-01 (D154): Deploy last; production counterparts task still needed before GO-LIVE.
- 2026-12-02 (PR #162/#163/#164): CI split (~21 min longest job); `pnpm audit` to 0 via PR #163 pattern; Next 16.4.6 cache-expiry hang patched via `patches/next@16.4.6.patch`.
- 2026-12-03 (PR #165): M8 plan (`D155`–`D171`, `T119`–`T128`, `W10`) merged; buyers-only verified reviews (staff-approved). Empty Railway (`0d94fcb4-3a3f-44ac-a395-930d5ccac6f4`) and Vercel (`prj_2JeqzXbVjAGQYIyyXKOiH8OKo32q`) projects exist — never recreate.
- 2026-12-04: Onboarded to Antigravity; vendored `.agents/plugins/zero-rot-projects/` and tracked `.agents/memory/` in Git for Antigravity Remote Agents (`.agents/archive/` remains locally excluded via `.git/info/exclude`).
- 2026-12-05 (PR #167, #168): Merged Zero-Rot cloud fixes (`62c31109`) and **M8 T119** (`e5c74012`): Next `16.5.0` (patch removed, ADR 0004 expiry hang & mutation verified unpatched), Medusa `2.23.2` + `@medusajs/ui@4.3.2`, `@stripe/stripe-js@10.5.0`, `site-settings` Shop features switches (`reviews`, `wishlist`, `compare` default `true`) + `reviewsPolicy` migration (`20261205_083256_shop_features_and_reviews_policy`), `COOKIE.expressCartId = "_shopblok_express_cart"`, and pre-M8 baselines. Steven authorized full autonomous execution of all M8 tasks (`T119`–`T128`) with default §0 choices ("Dont stop and never ask me for anything again").
