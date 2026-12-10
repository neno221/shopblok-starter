# Project Status

- **Last Updated**: 2026-12-10
- **Active Goal**: **Execute M9 Audit Remediation — Wave 3 (Phase 3: Budget, Sync, CMS & Deps)** per `docs/plans/M9.md` (`T136` + `T137` in parallel → **HARD GATE**: `T136` MUST merge before `T139` → `T138` + `T139` in parallel), with Wave 1 / Phase 1 (`T129`–`T131`) and Wave 2 / Phase 2 (`T132`–`T135`) merged on `main` (`34a3530`).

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
- **M9 Wave 2 / Phase 2 — Security, Payments & Checkout Hardening (`T132`–`T135`) merged on `main` (`34a3530`)**:
  - `T135` (PR `#184`, `fdced7b`): R2/Payload media hardening, Resend/email injection safety, Meilisearch/authenticated fetches (`redirect: "manual"`), prototype guards (`Object.hasOwn`), DOM ID safety, and 10 bounded `Intl` LRU caches (`SEC-08`, `SEC-14`, `SEC-19`, `SEC-21`, `SEC-23`).
  - `T132` (PR `#185`, `3767fa6`): Closed transfer request, order read & transfer preview guards, verification isolation/casing, backend/M8 rate limits & Redis fail-closed/fallback, return country & currency rounding (`SEC-02`, `SEC-03`, `SEC-04`, `SEC-06`, `SEC-13`, `LOG-03`, `LOG-21`).
  - `T133` (PR `#186`, `c0ba8c1`): `.rsc` proxy & nonce CSP, **D174** self-hosted `monaco-editor@0.55.1` under `/admin-vendor/monaco/` & dropped `cdn.jsdelivr.net`, trusted IP attribution, storefront rate-limit fallbacks, HMAC preview tokens, secret tainting/scrubbing, `env` split, and masked CI log uploads (`SEC-05`, `SEC-06`, `SEC-12`, `SEC-16`, `SEC-17`, `SEC-18`, `SEC-19`, `SEC-20`, `ARCH-07`, `GAP-04`).
  - `T134` (PR `#187`, `34a3530`): Zero-total checkout, `/api/payment-return` & `COOKIE.flash`, express rollback, **D173** full capture on first shipment with BullMQ `event-bus-redis` retry, concurrent refund dedup, `logout()` express-cart cleanup, and atomic `<= 99` cart line quantity workflow hooks (`LOG-04`, `LOG-05`, `LOG-10`, `LOG-11`, `LOG-12`, `LOG-13`, `LOG-16`).

## Post-M8 / M9 Live Baselines & Guardrails

- **Keyed First-Load JS (`D168`, `>= 3.0 KB` floor)**: PDP **336.0 / 339 KB** (**3.0 KB** headroom, right at `D168` floor — **`T136` MUST merge before `T139`**); listings **335.5 / 340 KB** (**4.5 KB** headroom).
- **DS Screenshot History (`D51`, 200 MB cap)**: **187.24 / 200 MB** (**12.76 MB** left). M9 adds **0 MB** (**0** DS baseline redraws).
- **UI Strings Exact Count**: **931** (`e2e/ui-strings.spec.ts` & `payload/seed/ui-strings.test.ts`).
- **Zero DB Migrations in M9**: **0** DB migrations (all M9 tasks work on existing tables + Redis/`Modules.LOCKING`).

## In Progress & Paused Tracks

- **Current `main` state (`34a3530`)**: M9 Wave 1 / Phase 1 (`T129`–`T131`) and Wave 2 / Phase 2 (`T132`–`T135`) are complete on `main`; ready to branch **Wave 3 (`T136` + `T137` in parallel)** from fresh `origin/main`.
- **Paused — G11 staging deploy & M7 deploy phase (`T115`, `T116`, `W9` part 1)**: Unblocked by M9 Phase 1 (`T129`–`T131`), paused awaiting Steven to run G11.
- **Paused — Windows PC checkpoints (`W8`, `W9` part 2, `W10`)**: Run only on Steven's explicit word.

## Blockers & Standing Rules

- **Zero-Work Main Orchestrator**: Main chat orchestrator does zero direct work (no reads/edits/builds/tests/git/gh). Only subagents (`Model: "inherit"`, `Workspace: "inherit"`) execute tasks (`self` implementers/plan scribe, `research` independent code reviewers).
- **Red Vercel check**: Expected on every PR until G11 (`doctor --strict` fails without staging keys); merge on green GitHub Actions CI.
- **No Stripe test keys in CI/local `.env`**: Live Stripe specs skip cleanly via `skipWithoutKeys`. Never ask for or print secrets.

## Exact Next Steps

1. **Execute M9 Wave 3 (Phase 3 — Budget, Sync, CMS & Deps): `T136` + `T137` in parallel → (`T136` MUST merge before `T139`) → `T138` + `T139` in parallel** (per `docs/plans/M9.md` §5):
   - **Parallel start (`T136` + `T137`)**: Launch two `self` implementer subagents (`Model: "inherit"`, `Workspace: "inherit"`) from fresh `origin/main` (100% disjoint file sets):
     - `T136`: Reclaim client JS headroom (`ARCH-01`: eliminate all 55 non-test `@shopblok/i18n` root-barrel value imports in `packages/ui/src/` + `@shopblok/i18n/address` subpath + ESLint `no-restricted-imports`), `CountdownClock` `NaN` spin (`LOG-07`), shared UI/address/email logic (`LOG-19`), and 6 remaining UI/storefront `LOG-21` items (0 DS baseline diffs).
     - `T137`: Medusa-to-Payload sync locking (`Modules.LOCKING`), monotonicity, async `202` bulk sync & streaming (`LOG-06`, `LOG-18`, `ARCH-06`), `@shopblok/medusa-markets` concurrency & transactional rollback (`LOG-14`), and search `price-list.*` freshness + locale fallback (`LOG-17`) — 0 DB migrations.
   - **HARD GATE**: **`T136` MUST merge to `main` before `T139` starts** (PDP is at `336.0 / 339 KB`, right on the `3.0 KB` `D168` floor; `T136` reclaims headroom before `T139` adds `tailwind-merge`).
   - **Next parallel pair (`T138` + `T139`)**: Once `T136` merges (and from fresh `origin/main`):
     - `T138`: Payload CMS batched `consent-retention` & queue isolation, fine-grained document cache tags & `BLOCK_POPULATE` (incl. M8 `testimonials`), indexed slug queries & DB pool cap, `ui-strings` `PATCH` & `RESERVED_SEGMENTS` (incl. `compare`/`wishlist`), constrained Lexical editors, `EmailTemplates` `{{var}}` validation, `/robots.txt` count-only `sitemapIds`, and `/store/markets` caching (`LOG-18`, `ARCH-04`, `ARCH-09`, `GAP-04`) — 0 DB migrations.
     - `T139`: Consolidated dependency/manifest cleanup (`DEP-02`–`DEP-06`), `cn@0.4.0` → `clsx` + `tailwind-merge` (verifying `>= 3.0 KB` `D168` headroom & 0 DS diffs), `@shopblok/fixtures` decoupling & `apps/backend` `react`/`react-dom` runtime retention + `typecheck`, `packages/ui` `react-hooks`/`jsx-a11y` ESLint (`ARCH-02`, `ARCH-08`).
   - For every PR (assigned `neno221`, reviewer `stephanos221`): run an independent `research` code review, fix every must-fix and every confirmed optional finding, verify green GitHub Actions CI, and merge (`--merge --delete-branch`).
2. **Update `.agents/memory/STATUS.md` via Wave 3 Plan Scribe**, then execute **Wave 4 (Phase 4 — Ops, Prod & Release)**: `T140` → `T141` → `T142`.
