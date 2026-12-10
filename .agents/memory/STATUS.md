# Project Status

- **Last Updated**: 2026-12-10
- **Active Goal**: **Ready to execute M9 Audit Remediation (`T129`–`T142`)** per `docs/plans/M9.md` (all 5 decisions `D172`–`D176` locked). Start Wave 1 (**`T129` + `T130` in parallel**) in a fresh session under the standing **Zero-Work Main Orchestrator** rule.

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
- **M9 Audit Remediation Plan created (`docs/plans/M9.md`, `T129`–`T142`) with all 5 decisions locked**:
  - **D172**: Move Payload CMS Postgres off Railway's public TCP proxy to **Neon** (`aws-eu-central-1` Frankfurt, paired with Vercel `fra1`, `sslmode=verify-full` via Let's Encrypt ISRG Root X1, zero cert pinning, PgBouncer + PITR; all Railway data stores stay 100% private on WireGuard).
  - **D173**: Keep D118 full payment capture on first shipment (`LOG-13`), re-throw transient Stripe errors so Medusa's Redis event bus retries before auth expiry.
  - **D174**: Self-host pinned `monaco-editor@0.55.1` under `/admin-vendor/monaco/` and remove `cdn.jsdelivr.net` from `adminPolicy` (`SEC-16`).
  - **D175**: Add root MIT `LICENSE` + `"license": "MIT"` on all 11 missing workspace `package.json` files; keep `packages/i18n/src/address-formats.json` with verified Google `libaddressinput` (Apache-2.0) attribution in root `NOTICE.md` (`ARCH-05`).
  - **D176**: Save plan as `docs/plans/M9.md` and execute `T129`–`T142` in a fresh session.

## Post-M8 Baselines & Guardrails
- **Keyed First-Load JS (`D168`, `>= 3.0 KB` floor)**: PDP **335.9 / 339 KB** (**3.1 KB** headroom); listings **335.4 / 340 KB** (**4.6 KB** headroom). **Hard sequencing rule**: **`T136` (`ARCH-01`) MUST merge before `T139` (`DEP-03` `tailwind-merge`)**.
- **DS Screenshot History (`D51`, 200 MB cap)**: **187.24 / 200 MB** (**12.76 MB** left). M9 adds **0 MB** (no baseline redraws).
- **UI Strings Exact Count**: **931** (`e2e/ui-strings.spec.ts` & `payload/seed/ui-strings.test.ts`).
- **Zero DB Migrations in M9**: All M9 tasks work on existing tables + Redis/`Modules.LOCKING`.

## In Progress & Paused Tracks
- **Active branch**: `docs/m9-audit-remediation-plan` (`docs/plans/M9.md` + `.agents/memory/{PROJECT,STATUS}.md` — PR pending review & merge).
- **Paused — M7 deploy phase (`G11`, `T115`, `T116`, `W9` part 1)**: Waits for Steven to complete G11 (unblocked once M9 Phase 1 `T129`–`T131` merges).
- **Paused — Windows PC checkpoints (`W8`, `W9` part 2, `W10`)**: Run only on Steven's explicit word.

## Blockers & Standing Rules
- **Zero-Work Main Orchestrator**: Main chat orchestrator does zero direct work (no reads/edits/builds/tests/git/gh). Only subagents (`Model: "inherit"`, `Workspace: "inherit"`) execute tasks (`self` implementers/plan scribe, `research` independent code reviewers).
- **Red Vercel check**: Expected on every PR until G11 (`doctor --strict` fails without staging keys); merge on green GitHub Actions CI.
- **No Stripe test keys in CI/local `.env`**: Live Stripe specs skip cleanly via `skipWithoutKeys`. Never ask for or print secrets.

## Exact Next Steps
1. **Start M9 Wave 1 (`T129` + `T130` in parallel)** in a fresh session using the kick-off prompt in `docs/plans/M9.md` §0:
   - Launch two `self` implementer subagents (`Model: "inherit"`, `Workspace: "inherit"`) from fresh `origin/main` — zero overlapping files between `T129` and `T130`.
   - For each PR (assigned `neno221`, reviewer `stephanos221`): run an independent `research` code review, fix every must-fix and every confirmed optional finding, verify green GitHub Actions CI, and merge (`--merge --delete-branch`).
2. **Run `T131`** (Neon `aws-eu-central-1` Payload Postgres `verify-full`, remove `payload-postgres` from `.railway/railway.ts`, `staging-secrets.ts` atomicity) once `T129` merges — **completes Phase 1 and unblocks G11 staging deploy**.
3. **Continue sequentially through remaining M9 waves** (updating `.agents/memory/STATUS.md` at each wave boundary via a `self` Plan Scribe subagent):
   - **Wave 2 (Phase 2)**: `T132` + `T135` → `T133` + `T134`
   - **Wave 3 (Phase 3)**: `T136` + `T137` → `T138` + `T139` (**`T136` MUST merge before `T139`**)
   - **Wave 4 (Phase 4)**: `T140` → `T141` → `T142`
