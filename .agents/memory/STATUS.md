# Project Status

- **Last Updated**: 2026-12-05
- **Active Goal**: **Autonomous M8 implementation (`T119`–`T128`)** — Steven explicitly authorized continuous, unattended execution of all M8 tasks through `T128` using `docs/plans/M8.md` §0 defaults ("Dont stop and never ask me for anything again. Implement m8 with neon extra high orchestrator and high implementers"). Currently completing **T120 + T121** (pair 1), then **T122 + T123** (pair 2) → **T124 + T125** (pair 3) → **T126** → **T127** → **T128** (stop before W10 and before M7 deploy `T115`+ per `M8.md`!).

## Completed
- Installed SHA-256-verified user-local Node `v22.23.5` at `C:\Users\fwtos\.local\node-v22.23.5` (no UAC/admin needed; matches `.nvmrc` + `pnpm 12.10.1`). Always prepend `C:\Users\fwtos\.local\node-v22.23.5` to `$env:PATH` and set `$env:SWC_NATIVE_BINDING_CACHE = "$env:USERPROFILE\.swc-native-cache"` in every PowerShell command.
- Docker Desktop Compose stack (`postgres`, `redis`, `meilisearch`, `mailpit`) started and healthy via `pnpm infra:up`.
- **PR #167** (`62c31109`) & **PR #168 / M8 T119** (`e5c74012`) merged on `main`.
- **M8 T120 (Reviews in Medusa) — PR #169 open & review-clean (`m8/t120-medusa-reviews`, HEAD `6f56813a`)**:
  - Built `apps/backend/src/modules/reviews` (`rev_` IDs, rating 1–5 CHECK constraint, partial unique `(product_id, customer_id) WHERE deleted_at IS NULL`, composite `(product_id, status) WHERE deleted_at IS NULL`, Knex SQL `summary`/`ratings`/`featured`), read-only product link, workflows (buyers-only via `order` query excluding draft/canceled, 403/409, `"First L."`, moderation `shopblok.review.changed`, `customer.deleted` & `product.deleted` cascades), 6 store routes (PII stripped) + 3 admin routes, `review-write` rate limit, `storefront-revalidate.ts` + `ALLOWED_TAG` `reviews`, Medusa Admin `ReviewsPage` + `ProductReviewsWidget` (`en/el/de/fr`), `SEED_DEMO` demo reviewers + real `metadata.demo` orders + 26 reviews (`demo-heritage-hoodie`: 8 approved / 1 pending / 1 rejected; `demo-dotted-notebook`: 0), `doctor --online` check, `reviews.spec.ts`.
  - Ratings SQL spike (`reviews.module.spec.ts`): 5,000 reviews / 100 products median **6.52 ms** (< 50 ms target). All 3 required mutations verified and reverted.
  - Independent code review (`868206df`, saved to `.agents/archive/reviews/pr-169-code-review.md`): **0 must-fix**, **3 confirmed optional** (locked `StoreListProductReviews` fields, paginated `query.graph` lookups in `apps/backend/src/lib/reviews.ts`, `ProductReviewsWidget` `key={product.id}` reset) — **all 3 fixed in `6f56813a`** and re-verified (`pnpm typecheck` 12/12, `pnpm lint` 13/13, admin `tsc`, `pnpm -C apps/backend test` 40/40 suites 424/424 tests, `reviews.spec.ts` 5/5).
  - **GitHub Actions CI running on `6f56813a`**: `pull_request` run `47522285641` + `workflow_dispatch` run `47522290208` (awaiting green completion to merge PR #169!).
- **M8 T121 (Express Checkout on Cart & Product Page) — Phase 1 committed & pushed (`m8/t121-express-checkout`, HEAD `b04ea25a`)**:
  - Implemented all code across 46 files (`+1887/-203`): express cart cookie helpers, `"express-cart"` rate limit, parameterized `cart.ts` + `createExpressCart` (express completion clears ONLY express cookie), `expressStartAction` / `expressCancelAction`, `/api/payment-return` two-cart selection + `express=<handle>` PDP failure redirect (never `/checkout/*` or `/cart`), deferred PDP `express.tsx` + `stripe-client.ts` (`elements.update`, `click` synchronous `lineItems`, `IntersectionObserver`), `CartTemplateProps` `slots.express` across 4 layouts, `BuyBox` `onQuantityChange` + `express`/`expressError`, `templates` global `express` switches (`productPage` + `cart`), DS `organisms/express-checkout`, i18n 4 catalogs (`828 -> 836` in `ui-strings.spec.ts` & `ui-strings.test.ts`), expanded `e2e/integrations/stripe-express.spec.ts`, return-route mutation test.
  - Phase 1 non-DB checks **all passed**: `pnpm typecheck` 12/12, `pnpm lint` 13/13, `pnpm check:keys`, `turbo run test` 12/12 packages, mutation test.
- Completed read-only pre-research blueprints for next pair (**T122** and **T123**):
  - `.agents/archive/m8-blueprints/t122-blueprint.md`
  - `.agents/archive/m8-blueprints/t123-blueprint.md`

## In Progress & Modified Files
- Local `main` is clean (`e9575350` + this memory update commit).
- Remote branches active:
  - `origin/m8/t120-medusa-reviews` (`6f56813a`, PR #169 — awaiting green CI runs `47522285641`/`47522290208` -> merge).
  - `origin/m8/t121-express-checkout` (`b04ea25a` — awaiting PR #169 merge, then rebase on `main` & run Phase 2).
- Running M8 picture budget added: **0.0 MB / 12.0 MB** (T121 estimates ~0.3 MB; T122 ~2.35 MB; T123 ~1.35 MB).

## Blockers & Open Questions
- **No Stripe test keys in local `.env` or GitHub secrets**: T121/T127 live Stripe specs use `skipWithoutKeys(test, "stripe")` and document live verification pending Stripe test keys in `docs/SETUP.md`. Never ask Steven for keys or print secrets.
- **Model tier**: Keep main orchestrator lean (`invoke_subagent` with `Model: "inherit"`, `"self"` for implementers, `"research"` for pre-research & independent code reviews). Do NOT call `swarm` unprompted.

## Exact Next Steps
1. **Finish & merge PR #169 (T120)**:
   - Check CI runs `47522285641` / `47522290208` on `m8/t120-medusa-reviews` (`6f56813a`). Once GitHub Actions CI is green (ignore expected red Vercel check), merge PR #169 with a merge commit (`gh pr merge 169 --merge --delete-branch`), pull `main`, and run `pnpm -C apps/backend medusa db:migrate` + `pnpm bootstrap` if needed so local DB has `reviews` tables/demo data.
2. **Complete T121 Phase 2 (`m8/t121-express-checkout`, starting from `b04ea25a`)** via a `self` subagent (`Workspace: "branch"`):
   - Fetch `origin` and rebase/merge `origin/main` onto `m8/t121-express-checkout` (settle shared `apps/backend/src/lib/rate-limit/rules.ts` keeping both `review-write` and `express-cart`, update `docs/NEXT-SESSION.md` header, and check T123 prompt against T121's `BuyBox` changes).
   - Generate Payload migration LAST on the rebased branch (`payload migrate:create` + `generate:types`, never Prettier on migrations), and remove any temporary type assertion in `apps/storefront/src/lib/cms/templates.ts`.
   - Run `pnpm bootstrap` (or Payload migrate), keyless `pnpm build`, and **keyed `check:first-load`** (set placeholder `NEXT_PUBLIC_POSTHOG_KEY` + `NEXT_PUBLIC_SENTRY_DSN` for build measurement per T119 `docs/SETUP.md` — verify PDP keeps `>= 3 KB` headroom under 339 KB), plus `e2e/integrations/stripe-express.spec.ts` (keyless parts pass, live parts skip cleanly) & CSP fixture check.
   - Update `docs/SETUP.md` (`## Express checkout on the cart and the product page (T121)`, Spike 1 & 2 findings, first-load before/after, mutation result) and `docs/plans/M8.md` status line.
   - Push `m8/t121-express-checkout`, open PR assigned to `neno221` with reviewer `stephanos221`, **dispatch `update-baselines` on the PR branch** to generate `organisms/express-checkout` PNGs (verify added bytes vs 12 MB M8 cap and 0 redrawn cart/PDP/buy-box PNGs), run an independent `research` code review (save to `.agents/archive/reviews/pr-170-code-review.md`), fix EVERY must-fix and confirmed optional finding, run `ci.yml` on final commit, merge on green CI with a merge commit, and delete branch.
3. **Immediately start paired M8 tasks T122 + T123** once T120 & T121 are both merged on `main`, using `.agents/archive/m8-blueprints/t122-blueprint.md` and `.agents/archive/m8-blueprints/t123-blueprint.md`, chaining fresh Zero-Rot handoffs after each milestone pair through **T128** (stopping only before W10 and M7 deploy `T115`+).

## Handoff Reference
- Previous thread: `conversation://d4b3169d-a5d3-49d9-aee2-2353009a62f5`
