# Project Status

- **Last Updated**: 2026-12-05
- **Active Goal**: **Autonomous M8 implementation (`T119`–`T128`)** — Steven explicitly authorized continuous, unattended execution of all M8 tasks through `T128` using `docs/plans/M8.md` §0 defaults ("yes yes and yes. Dont stop and never ask me for anything again. Implement m8 with neon extra high orchestrator and high implementers"). **T119 is merged (`PR #168`, `e5c74012`). Next up immediately: paired tasks T120 + T121**, then T122 + T123, T124 + T125, T126, T127, T128 (stop before W10 and before M7 deploy `T115`+ per `M8.md`!).

## Completed
- Installed SHA-256-verified user-local Node `v22.23.5` at `C:\Users\fwtos\.local\node-v22.23.5` (no UAC/admin needed; matches `.nvmrc` + `pnpm 12.10.1`). Always prepend `C:\Users\fwtos\.local\node-v22.23.5` to `$env:PATH` and set `$env:SWC_NATIVE_BINDING_CACHE = "$env:USERPROFILE\.swc-native-cache"` in every PowerShell command.
- Docker Desktop Compose stack (`postgres`, `redis`, `meilisearch`, `mailpit`) started and healthy via `pnpm infra:up`.
- Reviewed & merged **PR #167** (`62c31109`, `chore/zero-rot-cloud-fixes`): fixed both confirmed optional findings (`a7912969`), passed full CI (`47498029166`), deleted remote branch. Review saved to `.agents/archive/reviews/pr-167-code-review.md`.
- Implemented, reviewed, fixed, and merged **PR #168** (`e5c74012`, **M8 T119**):
  - Bumped Next `16.4.6` → `16.5.0` (removed `patches/next@16.4.6.patch`, verified unpatched ADR 0004 expiry hang + mutation test), Medusa `2.23.0` → `2.23.2` + `@medusajs/ui` `4.3.0` → `4.3.2`, `@stripe/stripe-js` `10.2.1` → `10.5.0`.
  - Scoped `@medusajs/cloud@2.23.2>dompurify` (`^3.5.1`) and added `"@mapbox/node-pre-gyp@2.0.3>tar": "-"` (`pnpm audit --prod` = 0 advisories).
  - Added `site-settings` Shop features (`reviews`, `wishlist`, `compare` default `true`), `reviewsPolicy` link field, Payload migration `20261205_083256_shop_features_and_reviews_policy`, `features()` / `featuresFrom()` / `reviewsPolicyFrom()`, `getShellData()` wiring, and `COOKIE.expressCartId = "_shopblok_express_cart"` (1-hour `httpOnly, SameSite=Lax, Secure`).
  - Recorded pre-M8 baselines in `docs/SETUP.md`: keyed first-load JS PDP `330.2 KB` (`8.8 KB` left) / listings `331.0 KB` (`9.0 KB` left); pictures history `172.75 MB` (`27.25 MB` left, 795 PNGs / 98.93 MB, bare `size-pack` `156.12 MiB`); M8 added pictures so far = **0 MB** (limit 12 MB).
  - Independent code review (`ea4f0bf0`, saved to `.agents/archive/reviews/pr-168-code-review.md`): 0 must-fix, 4 confirmed optional findings all fixed (`71105957`).
  - Full GitHub Actions CI run `47509951907` 100% green (all jobs including `windows-smoke`, `e2e-smoke` 3/3, `e2e-remote` 2/2, `design-system` 3/3, `dev-console-ds`, `backend-integration`, `deploy-config`, `integrations-live`, `check` Node 22 & 24).
- Completed read-only pre-research blueprints for **T120** and **T121** saved locally in:
  - `.agents/archive/m8-blueprints/t120-blueprint.md`
  - `.agents/archive/m8-blueprints/t121-blueprint.md`

## In Progress & Modified Files
- Working tree is **clean** on `main` (`e5c74012` + this memory sync commit).
- Remaining M8 tasks: **T120 + T121** (pair 1) → **T122 + T123** (pair 2) → **T124 + T125** (pair 3) → **T126** → **T127** → **T128**.
- Running M8 picture budget added: **0.0 MB / 12.0 MB** (T121 estimates ~0.3 MB for `organisms/express-checkout`).

## Blockers & Open Questions
- **No Stripe test keys in local `.env` or GitHub secrets**: `STRIPE_API_KEY` and `NEXT_PUBLIC_STRIPE_KEY` are unset locally (and in CI). Per T119/M8 docs, T121 and T127 write full live specs (`e2e/integrations/stripe-express.spec.ts`, `m8-done-when.spec.ts`) using `skipWithoutKeys(test, "stripe")` so they skip cleanly without keys and pass all unit/component/route/mutation tests locally & in CI, while transparently documenting in `docs/SETUP.md` that live Stripe execution awaits Stripe test keys. Never ask Steven for keys or print secrets.
- **Model tier**: Keep the main orchestrator lean (`invoke_subagent` with `Model: "inherit"`, using `"self"` for implementers and `"research"` for pre-research & independent code reviews). Do NOT call `swarm` unprompted.
- **Single local Docker stack**: When implementing paired tasks in parallel (`T120 + T121`, `T122 + T123`, `T124 + T125`), use isolated git worktrees or `Workspace: "share"` for concurrent coding/unit tests, and serialize any commands that mutate the shared Docker Postgres/Redis DB or bind ports 8000/9000 (or run one DB-touching step at a time). Remember the second PR of each pair to merge must rebase/merge `origin/main` first and settle shared files (and re-create its Payload migration if both touched Payload schema!).
- **Zero-Rot autonomous chaining**: After completing and merging each milestone pair (e.g., after T120 + T121 merge), commit updated `.agents/memory/STATUS.md` (with `[skip ci]`) and run `create_handoff.py` (`ConversationService/CreateConversation` is verified reachable on this PC!) so the fresh continuation thread starts immediately with zero context rot and continues autonomously until T128 merges!

## Exact Next Steps
1. **Start paired M8 tasks T120 (Reviews in Medusa) and T121 (Express checkout on cart & PDP) immediately** from `main` (read `.agents/archive/m8-blueprints/t120-blueprint.md` and `.agents/archive/m8-blueprints/t121-blueprint.md`, plus `docs/plans/M8.md` and `docs/NEXT-SESSION.md`):
   - **T120** (`m8/t120-medusa-reviews`): Build `apps/backend/src/modules/reviews`, read-only link, workflows, store & admin routes, Medusa Admin Reviews page + product widget + i18n (`en/el/de/fr`), `shopblok.review.changed` revalidation rule (+ add `reviews` to `ALLOWED_TAG` in `apps/storefront/src/lib/revalidate/revalidate.ts`), `review-write` rate limit in `rules.ts`, demo reviews seed (`SEED_DEMO` only, real orders + `metadata.demo`), `doctor --online` check, ratings 5,000-review speed spike (<50 ms), `integration-tests/http/reviews.spec.ts`, and all 3 mutations.
   - **T121** (`m8/t121-express-checkout`): Build express cart cookie helpers & parameterized `cart.ts` (clearing ONLY express cookie on express completion!), `expressStartAction` + `express-cart` rate limit, `/api/payment-return` two-cart selection & `express=<handle>` failure redirect to PDP (never checkout/cart), `stripe-client.ts` & `express.tsx` deferred/in-view PDP buy-now + cart page `slots.express` across all 4 layouts, `BuyBox` `express` slot + `onQuantityChange`, `templates` global `express` switches (`TEMPLATE_PICKERS` + Payload migration created last on rebased branch), DS `organisms/express-checkout` (~0.3 MB, dispatch `update-baselines` on PR branch, zero template redraws), i18n catalogs + update `828` hardcoded count in both `ui-strings.spec.ts:372` and `ui-strings.test.ts:42`, keyed `check:first-load` check (keep >=3 KB headroom), unit/component/mutation tests + expanded `e2e/integrations/stripe-express.spec.ts`.
   - Shared file between T120 and T121: `apps/backend/src/lib/rate-limit/rules.ts` (second PR to merge merges/rebases `main` and resolves cleanly).
2. For **each** PR (`T120`, `T121`): open PR assigned to `neno221` with reviewer `stephanos221`, dispatch `update-baselines` for T121 (and re-run CI after baseline commit), run an independent code review subagent (save report to `.agents/archive/reviews/pr-N-code-review.md`), fix EVERY must-fix and EVERY confirmed optional finding, wait for green GitHub Actions CI (ignoring expected red Vercel check), merge with a merge commit, and delete branches.
3. Once **both T120 and T121 are merged on `main`**, update `.agents/memory/STATUS.md` (commit `[skip ci]`) and spawn a fresh Zero-Rot continuation thread via `create_handoff.py` to immediately run **T122 + T123**, then **T124 + T125**, then **T126**, **T127**, **T128** — never stopping or asking Steven until T128 merges on `main`.

## Handoff Reference
- Previous thread: `conversation://3da29d33-35ab-4d56-98b8-8a27307a1d75` (merged PR #167 + PR #168/T119, prepared local Node `v22.23.5` + Docker stack + T120/T121 blueprints).
