# Project Status

- **Last Updated**: 2026-12-11
- **Active Goal**: **Execute M9 Audit Remediation — Wave 4 (Phase 4: Supply Chain, Prod & Release, strictly sequential: `T140` → `T141` → `T142`)** per `docs/plans/M9.md`, with Wave 1 / Phase 1 (`T129`–`T131`), Wave 2 / Phase 2 (`T132`–`T135`), and Wave 3 / Phase 3 (`T136`–`T139`) merged on `main` (`2a58118`).

## Completed

- **M8 (`T119`–`T128`) fully built and merged on `main` (PRs `#168`–`#177`, final T128 merge `92f8e3b`; preceded by PR `#167` `chore/zero-rot-cloud-fixes`)**:
  - `T119` (`#168`, `e5c7401`): Next `16.5.0` unpatched (ADR 0004 expiry hang closed), Medusa `2.23.2`, `@stripe/stripe-js@10.5.0`, `site-settings.features` + `reviewsPolicy`, `COOKIE.expressCartId`.
  - `T120` (`#169`, `a9c9d5a`): `modules/reviews` + Medusa Admin Reviews page & product widget + demo reviews.
  - `T121` (`#170`, `f0fc02d`): Express Checkout on cart & PDP (`_shopblok_express_cart`).
  - `T122` (`#171`, `f65b7c4`): PDP static reviews, `/reviews/[page]`, `cards` family, card stars, `AggregateRating`/`Review[]` JSON-LD, Omnibus policy line & 4-language `"How we check reviews"` page.
  - `T123` (`#172`, `8eb4812`): Shopper comparison toggles, lazy `CompareTray` stacked above cookie banner (`--bottom-stack`), `/compare`.
  - `T124` (`#173`, `efe4cea`): 5-state `/review` write page & `testimonials` `source: "reviews"`.
  - `T125` (`#174`, `9329af9`) & `T126` (`#175`, `57182f8`): `modules/wishlist`, guest merge on sign-in, hearts, `/wishlist` (`grid`/`list`), `/account/wishlist`, header wishlist count.
  - `T127` (`#176`, `8937d55`): `e2e/m8-done-when.spec.ts`, `e2e/integrations/stripe-m8-done-when.spec.ts`, `routes-a11y` (38 route types × 4 markets, 0 axe violations).
  - `T128` (`#177`, `92f8e3b`): `docs/SPEC.md` v0.15 + M8 documentation closeout.
- **Repository Audit merged on `main` (PR `#178`, `c6f9739`)**:
  - `docs/AUDIT-2026-12-04.md` (66 findings, cross-verified post-M8 at `c6f9739`: 0 fully resolved, 3 partially resolved, 10 open & expanded by M8, 53 still open + `create_handoff.py` & `form-emails.ts` catches).
- **M9 Audit Remediation Plan merged on `main` (PR `#179`, `e295ef1`, `docs/plans/M9.md`, `T129`–`T142`) with all 5 decisions locked**:
  - **D172**: Move Payload CMS Postgres off Railway's public TCP proxy to **Neon** (`aws-eu-central-1` Frankfurt, paired with Vercel `fra1`, `sslmode=verify-full` via Let's Encrypt ISRG Root X1, zero cert pinning, PgBouncer + PITR; all Railway data stores stay 100% private on WireGuard).
  - **D173**: Keep D118 full payment capture on first shipment (`LOG-13`), re-throw transient Stripe errors so Medusa's Redis event bus retries before auth expiry.
  - **D174**: Self-host pinned `monaco-editor@0.55.1` under `/admin-vendor/monaco/` and remove `cdn.jsdelivr.net` from `adminPolicy` (`SEC-16`).
  - **D175**: Add root MIT `LICENSE` + `"license": "MIT"` on all 11 missing workspace `package.json` files; keep `packages/i18n/src/address-formats.json` with verified Google `libaddressinput` (Apache-2.0) attribution in root `NOTICE.md` (`ARCH-05`).
  - **D176**: Save plan as `docs/plans/M9.md` and execute `T129`–`T142` in a fresh session.
- **M9 Wave 1 / Phase 1 — Pre-G11 Staging Blockers (`T129`–`T131`) merged on `main` (unblocks G11 staging deploy when Steven runs G11; status PR `#183`, `066cd02`)**:
  - `T129` (PR `#180`, `0d68365`): `predeploy` order (`db:migrate` → seed → `doctor --strict --online` → `schema-gate`), storefront `doctor` `pp_stripe_stripe` guard & Medusa/Stripe pagination, `schema-gate.mjs` `SCHEMA_WAIT_SECONDS` bounds & `verify-full`/`verify-ca` TLS, local Compose `127.0.0.1:` binding & non-superuser DB roles, dynamic `boot-test.sh` Compose network (`LOG-01`, `LOG-02`, `LOG-15`, `SEC-09`, `LOG-20`).
  - `T130` (PR `#181`, `7b4ffa1`): Cookie-stripping PostHog `/ingest/[...path]` proxy (`0 KB` client JS delta), timing-safe `E2E_ROUTES_SECRET` auth & `marker` sanitization on preview/remote E2E routes, `deployEnv()` production guards in backend `config.ts` & storefront `payload.config.ts` (`SEC-01`, `SEC-07`, `SEC-15`).
  - `T131` (PR `#182`, `371ffa5`): Removed Railway `payload-postgres` & public TCP proxy (all Railway stores 100% private on WireGuard), Neon `aws-eu-central-1` Payload Postgres with `sslmode=verify-full` & PgBouncer pool options (`D172`), paginated/atomic `staging-secrets.ts` across all Vercel targets & Railway services with final-step fingerprints and Stripe webhook rollback (`SEC-09`, `LOG-08`).
- **M9 Wave 2 / Phase 2 — Security, Payments & Checkout Hardening (`T132`–`T135`) merged on `main` (`34a3530`; status PR `#188`, `d089635`)**:
  - `T135` (PR `#184`, `fdced7b`): R2/Payload media hardening, Resend/email injection safety, Meilisearch/authenticated fetches (`redirect: "manual"`), prototype guards (`Object.hasOwn`), DOM ID safety, and 10 bounded `Intl` LRU caches (`SEC-08`, `SEC-14`, `SEC-19`, `SEC-21`, `SEC-23`).
  - `T132` (PR `#185`, `3767fa6`): Closed transfer request, order read & transfer preview guards, verification isolation/casing, backend/M8 rate limits & Redis fail-closed/fallback, return country & currency rounding (`SEC-02`, `SEC-03`, `SEC-04`, `SEC-06`, `SEC-13`, `LOG-03`, `LOG-21`).
  - `T133` (PR `#186`, `c0ba8c1`): `.rsc` proxy & nonce CSP, **D174** self-hosted `monaco-editor@0.55.1` under `/admin-vendor/monaco/` & dropped `cdn.jsdelivr.net`, trusted IP attribution, storefront rate-limit fallbacks, HMAC preview tokens, secret tainting/scrubbing, `env` split, and masked CI log uploads (`SEC-05`, `SEC-06`, `SEC-12`, `SEC-16`, `SEC-17`, `SEC-18`, `SEC-19`, `SEC-20`, `ARCH-07`, `GAP-04`).
  - `T134` (PR `#187`, `34a3530`): Zero-total checkout, `/api/payment-return` & `COOKIE.flash`, express rollback, **D173** full capture on first shipment with BullMQ `event-bus-redis` retry, concurrent refund dedup, `logout()` express-cart cleanup, and atomic `<= 99` cart line quantity workflow hooks (`LOG-04`, `LOG-05`, `LOG-10`, `LOG-11`, `LOG-12`, `LOG-13`, `LOG-16`).
- **M9 Wave 3 / Phase 3 — Budget, Sync, CMS & Deps (`T136`–`T139`) merged on `main` (`2a58118`)**:
  - `T137` (PR `#189`, `68bf24e`): Payload sync locking/monotonicity/handle re-attach/async `202` + Redis status + streamed diffing, `medusa-markets` workflow-spanning lock & compensation, search `price-list.*` events + catch-up jobs + negative-cached `activeProviders` (`LOG-06`, `LOG-14`, `LOG-17`, `LOG-18`, `ARCH-06`).
  - `T136` (PR `#190`, `5fd44a7`): `ARCH-01` 53 UI + 4 storefront `@shopblok/i18n` subpath imports + ESLint rule, `MarketSwitcher` & `VisitorCookieConsent` lazy-overlay reclamation (`-15.5 KB` keyed PDP), `LOG-07`/`LOG-19`/6 `LOG-21` UI/email/address fixes, 0 DS pixel diffs.
  - `T139` (PR `#191`, `6798bce`): Consolidated deps/overrides (`@medusajs/telemetry: false`, `yalc` stripped, `@smithy/core ^3.39.0`), `clsx@2.1.1` + `tailwind-merge@3.7.3` (`extendTailwindMerge`), `@shopblok/fixtures` decoupling & `DEP-06` backend `react`/`react-dom`, lazy `QuickView`, `workUnitAsyncStorage` isolation, `packages/ui` `react-hooks`+`jsx-a11y` ESLint, `@shopblok/backend` `typecheck` (13/13), 0 DS pixel diffs, `windows-smoke` green (`DEP-02`–`DEP-06`, `ARCH-02`, `ARCH-08`).
  - `T138` (PR `#192`, `2a58118`): Batched `"maintenance"` `consent-retention` (`waitUntil`-safe dedupe, `?queue=maintenance&limit=1`), `vercel.json` `maxDuration`, fine-grained `cms:{page,post}:<id>` tags, `BLOCK_POPULATE`/`POST_POPULATE`, indexed `validatePostSlug`, bounded `PAYLOAD_DB_POOL_MAX`, paginated `uncapturedPayments`, cached `GET /store/markets` with sync invalidation, `ui-strings` `PATCH` & `RESERVED_SEGMENTS`, constrained Lexical editors + `form-emails.ts`, `EmailTemplates` `{{var}}` validation, cached count-only `/robots.txt` `sitemapIds` (`LOG-18`, `ARCH-04`, `ARCH-09`, `GAP-04`).

## Post-M8 / M9 Live Baselines & Guardrails

- **Keyed First-Load JS (`D168`, `>= 3.0 KB` floor)**: PDP **319.1 / 339 KB** (**19.9 KB** headroom); listings **319.1 / 340 KB** (**20.9 KB** headroom).
- **DS Screenshot History (`D51`, 200 MB cap)**: **187.24 / 200 MB** (**12.76 MB** left). M9 adds **0 MB** (**0 unintended baseline diffs** across `T136`/`T139`).
- **UI Strings Exact Count**: **931** (`e2e/ui-strings.spec.ts` & `payload/seed/ui-strings.test.ts`).
- **Zero DB Migrations in M9**: **0** DB migrations (all M9 tasks work on existing tables + Redis/`Modules.LOCKING`).
- **`pnpm audit --prod`**: **0**.

## In Progress & Paused Tracks

- **Current `main` state (`2a58118`)**: M9 Wave 1 / Phase 1 (`T129`–`T131`), Wave 2 / Phase 2 (`T132`–`T135`), and Wave 3 / Phase 3 (`T136`–`T139`) are complete on `main`; ready to branch **Wave 4 (Phase 4 — Supply Chain, Prod & Release, strictly sequential: `T140` → `T141` → `T142`)** from fresh `origin/main`.
- **Paused — G11 staging deploy & M7 deploy phase (`T115`, `T116`, `W9` part 1)**: Unblocked by M9 Phase 1 (`T129`–`T131`), paused awaiting Steven to run G11.
- **Paused — Windows PC checkpoints (`W8`, `W9` part 2, `W10`)**: Run only on Steven's explicit word.

## Blockers & Standing Rules

- **Zero-Work Main Orchestrator**: Main chat orchestrator does zero direct work (no reads/edits/builds/tests/git/gh). Only subagents (`Model: "inherit"`, `Workspace: "inherit"`) execute tasks (`self` implementers/plan scribe, `research` independent code reviewers).
- **Red Vercel check**: Expected on every PR until G11 (`doctor --strict` fails without staging keys); merge on green GitHub Actions CI.
- **No Stripe test keys in CI/local `.env`**: Live Stripe specs skip cleanly via `skipWithoutKeys`. Never ask for or print secrets.

## Exact Next Steps

1. **Execute M9 Wave 4 (Phase 4 — Supply Chain, Prod & Release, strictly sequential): `T140` → `T141` → `T142`** (per `docs/plans/M9.md` §5; 1 task = 1 branch from fresh `origin/main` = 1 PR):
   - **`T140` (Supply Chain, CI Pinning, Containers, Turbo & `.agents`)**: Pin all GitHub Actions to 40-char SHAs & `persist-credentials: false`, pin container `@sha256:` digests + read-only `/app` + SHA-256 `pnpm`, add `codeql.yml` + blocking `pnpm audit --prod --audit-level=high` + Trivy/SBOM + `SECURITY.md`, update Turbo `inputs`/`env` (read installed `turbo` bundled docs first per `AGENTS.md`), harden `ci-gate.ts`/scripts/`.gitignore` (keep `!infra/postgres/init/*.sql`)/DS revocation check, and harden `.agents` plugin hooks (`SEC-10`, `SEC-11`, `SEC-22`, `SEC-24`, `DEP-01`, `LOG-09`, `LOG-20`, `GAP-03`).
   - **`T141` (Deploy Locks, Prod Step 0, DR & Rotation)**: Add `pg_advisory_lock` `locked-migrate.mjs`, Meilisearch & `medusa-worker` healthchecks, `GO-LIVE.md` Step 0 production counterparts (`--env=staging|production`, `CSP_REPORT_ONLY_UNTIL`), zero-downtime `*_PREVIOUS` secret rotation, and Neon PITR + Railway `pg_dump` to R2 / DR runbooks (`ARCH-03`, `GAP-01`, `GAP-02`).
   - **`T142` (Security Tests, M7 Docs & Public Template Licensing)**: Close remaining `GAP-05` security/concurrency test gaps, update stale ADR 0004 notes in `docs/plans/M7.md` (`GAP-06`), add **D175** root MIT `LICENSE` + 11 workspace `"license": "MIT"` fields + root `NOTICE.md` (`libaddressinput` Apache-2.0), mark `docs/plans/M9.md` complete, and scrub `.agents/memory/{PROJECT,STATUS}.md` for public template release (`ARCH-05`).
   - For every PR (assigned `neno221`, reviewer `stephanos221`): run an independent `research` code review, fix every must-fix and every confirmed optional finding, verify green GitHub Actions CI, and merge (`--merge --delete-branch`).
2. **Post-M9**: Await Steven for G11 staging deploy / M7 deploy (`T115`, `T116`, `W9` part 1) and Windows PC checkpoints (`W8`, `W9` part 2, `W10`).
