# Project Status

- **Last Updated**: 2026-12-05
- **Active Goal**: **Autonomous M8 implementation (`T119`–`T128`)** — Steven explicitly authorized continuous, unattended execution of all M8 tasks through `T128` using `docs/plans/M8.md` §0 defaults ("Dont stop and never ask me for anything again. Implement m8 with neon extra high orchestrator and high implementers"). Currently completing **T120 + T121** (pair 1), then **T122 + T123** (pair 2) → **T124 + T125** (pair 3) → **T126** → **T127** → **T128** (stop before W10 and before M7 deploy `T115`+ per `M8.md`!).

## Completed
- Installed SHA-256-verified user-local Node `v22.23.5` at `C:\Users\fwtos\.local\node-v22.23.5` (no UAC/admin needed; matches `.nvmrc` + `pnpm 12.10.1`). Always prepend `C:\Users\fwtos\.local\node-v22.23.5` to `$env:PATH` and set `$env:SWC_NATIVE_BINDING_CACHE = "$env:USERPROFILE\.swc-native-cache"` in every PowerShell command.
- Docker Desktop Compose stack (`postgres`, `redis`, `meilisearch`, `mailpit`) verified up and healthy.
- **PR #167** (`62c31109`) & **PR #168 / M8 T119** (`e5c74012`) merged on `main`.
- **M8 T120 (Reviews in Medusa) — PR #169 open & review-clean (`m8/t120-medusa-reviews`, HEAD `6f56813a`)**:
  - Built `apps/backend/src/modules/reviews` (`rev_` IDs, rating 1–5 CHECK constraint, partial unique `(product_id, customer_id) WHERE deleted_at IS NULL`, composite `(product_id, status) WHERE deleted_at IS NULL`, Knex SQL `summary`/`ratings`/`featured`), read-only product link, workflows, 6 store routes + 3 admin routes, `review-write` rate limit, `storefront-revalidate.ts`, Medusa Admin `ReviewsPage` + `ProductReviewsWidget`, `SEED_DEMO` demo reviewers + orders + 26 reviews, `doctor --online` check, `reviews.spec.ts`.
  - Independent code review (`868206df`, saved to `.agents/archive/reviews/pr-169-code-review.md`) clean after fixing all 3 confirmed optional findings in `6f56813a`.
  - **GitHub Actions CI on `6f56813a` nearly done**: `workflow_dispatch` run `47522290208` has passed 18/19 jobs (`gate`, `check (Node 22/24)`, `backend-integration`, `deploy-config`, `integrations-live`, `dev-console-ds`, `e2e-smoke` parts 1/3, 2/3, 3/3, `e2e-remote` parts-2-3, `design-system` shards 1–3, `windows-smoke`) with only `e2e-remote (part-1-outage)` finishing (`pull_request` run `47522285641` also running in parallel).
- **M8 T121 (Express Checkout on Cart & Product Page) — Phase 1 committed & pushed (`m8/t121-express-checkout`, HEAD `b04ea25a`)**:
  - All 46-file implementation + non-DB checks (`pnpm typecheck`, `pnpm lint`, `pnpm check:keys`, `turbo run test`, return-route mutation test) complete and awaiting PR #169 merge before rebase + Phase 2.
- **Completed read-only pre-research blueprints for ALL remaining M8 tasks (T122–T128)** saved locally under `.agents/archive/m8-blueprints/`:
  - `t122-blueprint.md`, `t123-blueprint.md`, `t124-blueprint.md`, `t125-blueprint.md`, `t126-blueprint.md`, `t127-blueprint.md`, `t128-blueprint.md`.

## In Progress & Modified Files
- Local `main` is clean (only `.agents/memory/STATUS.md` updated for handoff).
- Remote branches active:
  - `origin/m8/t120-medusa-reviews` (`6f56813a`, PR #169 — awaiting `e2e-remote (part-1-outage)` on `47522290208` -> merge).
  - `origin/m8/t121-express-checkout` (`b04ea25a` — awaiting PR #169 merge, then rebase on `main` & run Phase 2).
- Running M8 picture budget added: **0.0 MB / 12.0 MB** (T121 ~0.3 MB; T122 ~2.35 MB; T123 ~1.35 MB; T124 ~1.45 MB; T125 ~0.1 MB; T126 ~3.8 MB).

## Blockers & Open Questions
- **No Stripe test keys in local `.env` or GitHub secrets**: T121/T127 live Stripe specs use `skipWithoutKeys(test, "stripe")` and document live verification pending Stripe test keys in `docs/SETUP.md`. Never ask Steven for keys or print secrets.
- **Model tier**: Keep main orchestrator lean (`invoke_subagent` with `Model: "inherit"`, `"self"` for implementers, `"research"` for independent code reviews). Do NOT call `swarm` unprompted.

## Exact Next Steps
1. **Check & merge PR #169 (T120)**:
   - Check CI runs `47522290208` and `47522285641` on `6f56813a`. Once green (ignore expected red Vercel check), merge PR #169 with a merge commit (`gh pr merge 169 --merge --delete-branch`), pull `main`, and run `pnpm -C apps/backend medusa db:migrate` + `pnpm bootstrap` if needed so local DB has `reviews` tables/demo data.
2. **Complete T121 Phase 2 (`m8/t121-express-checkout`, starting from `b04ea25a`)** via a `self` subagent (`Workspace: "branch"`):
   - Fetch `origin` and rebase/merge `origin/main` onto `m8/t121-express-checkout` (settle shared `apps/backend/src/lib/rate-limit/rules.ts` keeping both `review-write` and `express-cart`, update `docs/NEXT-SESSION.md` header, verify `BuyBox` compatibility with T123 blueprint).
   - Generate Payload migration LAST on the rebased branch (`payload migrate:create` + `generate:types` + `generate:importmap`, never Prettier on migrations), and remove any temporary type assertion in `apps/storefront/src/lib/cms/templates.ts`.
   - Run `pnpm bootstrap` (or Payload migrate), keyless `pnpm build`, and **keyed `check:first-load`** (set placeholder `NEXT_PUBLIC_POSTHOG_KEY` + `NEXT_PUBLIC_SENTRY_DSN` for build measurement per T119 `docs/SETUP.md` — verify PDP keeps `>= 3 KB` headroom under 339 KB), plus `e2e/integrations/stripe-express.spec.ts` (keyless parts pass, live parts skip cleanly) & CSP fixture check.
   - Update `docs/SETUP.md` (`## Express checkout on the cart and the product page (T121)`, Spike 1 & 2 findings, first-load before/after, mutation result) and `docs/plans/M8.md` status line.
   - Push `m8/t121-express-checkout`, open PR assigned to `neno221` with reviewer `stephanos221`, **dispatch `update-baselines` on the PR branch** to generate `organisms/express-checkout` PNGs (verify added bytes vs 12 MB M8 cap and 0 redrawn cart/PDP/buy-box PNGs), run an independent `research` code review (save to `.agents/archive/reviews/pr-170-code-review.md`), fix EVERY must-fix and confirmed optional finding, dispatch `ci.yml` on final commit, merge on green CI with a merge commit, and delete branch.
3. **Immediately execute remaining M8 tasks in order without stopping** using `.agents/archive/m8-blueprints/t122-blueprint.md` through `t128-blueprint.md` (with `self` branch subagents + `research` independent code reviews + `update-baselines` where needed + merge on green CI):
   - **Pair 2: T122 + T123** (reconcile shared files when the second merges) → **Pair 3: T124 + T125** → **T126** → **T127** → **T128** (stop before W10 and before M7 deploy `T115`+ per `M8.md`!).

## Handoff Reference
- Previous threads: `conversation://d4b3169d-a5d3-49d9-aee2-2353009a62f5`, `conversation://364d42ad-018d-489d-98b5-1a4cbfa3f8e2`
