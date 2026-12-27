# Project Status

- **Last Updated**: 2026-12-27
- **Active Goal**: **Option #1 — Pure shadcn/ui `base-nova` refactor (pixel-identical Nova visuals, zero ReUI code/registry/component attribution)** on `feat/reui-nova-design-system` (pushed to `origin` for fresh-session handoff; no PR opened). The ReUI Nova overhaul and 13-category eCommerce overhaul on `feat/reui-nova-design-system` (branched from `main` at `cac67e5`) are COMPLETE and verified, including the standalone comparison canvas artifact (`reui_nova_canvas.html`). **`main` remains at M9 Audit Remediation (`T129`–`T142`, `docs/plans/M9.md`) COMPLETE** — all 66 audit findings from `docs/AUDIT-2026-12-04.md` closed across Phases 1–4; G11 staging deploy / M7 deploy phase (`T115`, `T116`, `W9` part 1) and Windows PC checkpoints (`W8`, `W9` part 2, `W10`) remain paused awaiting owner direction.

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
- **Repository Audit & M9 Plan merged on `main` (PR `#178` `c6f9739`, PR `#179` `e295ef1`)**:
  - `docs/AUDIT-2026-12-04.md` (66 findings cross-verified post-M8) and `docs/plans/M9.md` (`T129`–`T142`, locked decisions `D172`–`D176`).
- **M9 Wave 1 / Phase 1 — Pre-G11 Staging Blockers (`T129`–`T131`, status PR `#183` `066cd02`)**:
  - `T129` (PR `#180`, `0d68365`): `predeploy` order (`db:migrate` → seed → `doctor --strict --online` → `schema-gate`), storefront `doctor` `pp_stripe_stripe` guard & Medusa/Stripe pagination, `schema-gate.mjs` `SCHEMA_WAIT_SECONDS` bounds & `verify-full`/`verify-ca` TLS, local Compose `127.0.0.1:` binding & non-superuser DB roles, dynamic `boot-test.sh` Compose network (`LOG-01`, `LOG-02`, `LOG-15`, `SEC-09`, `LOG-20`).
  - `T130` (PR `#181`, `7b4ffa1`): Cookie-stripping PostHog `/ingest/[...path]` proxy (`0 KB` client JS delta), timing-safe `E2E_ROUTES_SECRET` auth & `marker` sanitization on preview/remote E2E routes, `deployEnv()` production guards in backend `config.ts` & storefront `payload.config.ts` (`SEC-01`, `SEC-07`, `SEC-15`).
  - `T131` (PR `#182`, `371ffa5`): Removed Railway `payload-postgres` & public TCP proxy (all Railway stores 100% private on WireGuard), Neon `aws-eu-central-1` Payload Postgres with `sslmode=verify-full` & PgBouncer pool options (`D172`), paginated/atomic `staging-secrets.ts` across all Vercel targets & Railway services with final-step fingerprints and Stripe webhook rollback (`SEC-09`, `LOG-08`).
- **M9 Wave 2 / Phase 2 — Security, Payments & Checkout Hardening (`T132`–`T135`, status PR `#188` `d089635`)**:
  - `T135` (PR `#184`, `fdced7b`): R2/Payload media hardening, Resend/email injection safety, Meilisearch/authenticated fetches (`redirect: "manual"`), prototype guards (`Object.hasOwn`), DOM ID safety, and 10 bounded `Intl` LRU caches (`SEC-08`, `SEC-14`, `SEC-19`, `SEC-21`, `SEC-23`).
  - `T132` (PR `#185`, `3767fa6`): Closed transfer request, order read & transfer preview guards, verification isolation/casing, backend/M8 rate limits & Redis fail-closed/fallback, return country & currency rounding (`SEC-02`, `SEC-03`, `SEC-04`, `SEC-06`, `SEC-13`, `LOG-03`, `LOG-21`).
  - `T133` (PR `#186`, `c0ba8c1`): `.rsc` proxy & nonce CSP, **D174** self-hosted `monaco-editor@0.55.1` under `/admin-vendor/monaco/` & dropped `cdn.jsdelivr.net`, trusted IP attribution, storefront rate-limit fallbacks, HMAC preview tokens, secret tainting/scrubbing, `env` split, and masked CI log uploads (`SEC-05`, `SEC-06`, `SEC-12`, `SEC-16`, `SEC-17`, `SEC-18`, `SEC-19`, `SEC-20`, `ARCH-07`, `GAP-04`).
  - `T134` (PR `#187`, `34a3530`): Zero-total checkout, `/api/payment-return` & `COOKIE.flash`, express rollback, **D173** full capture on first shipment with BullMQ `event-bus-redis` retry, concurrent refund dedup, `logout()` express-cart cleanup, and atomic `<= 99` cart line quantity workflow hooks (`LOG-04`, `LOG-05`, `LOG-10`, `LOG-11`, `LOG-12`, `LOG-13`, `LOG-16`).
- **M9 Wave 3 / Phase 3 — Budget, Sync, CMS & Deps (`T136`–`T139`, status PR `#193` `f1361d7`)**:
  - `T137` (PR `#189`, `68bf24e`): Payload sync locking/monotonicity/handle re-attach/async `202` + Redis status + streamed diffing, `medusa-markets` workflow-spanning lock & compensation, search `price-list.*` events + catch-up jobs + negative-cached `activeProviders` (`LOG-06`, `LOG-14`, `LOG-17`, `LOG-18`, `ARCH-06`).
  - `T136` (PR `#190`, `5fd44a7`): `ARCH-01` 53 UI + 4 storefront `@shopblok/i18n` subpath imports + ESLint rule, `MarketSwitcher` & `VisitorCookieConsent` lazy-overlay reclamation (`-15.5 KB` keyed PDP), `LOG-07`/`LOG-19`/6 `LOG-21` UI/email/address fixes, 0 DS pixel diffs.
  - `T139` (PR `#191`, `6798bce`): Consolidated deps/overrides (`@medusajs/telemetry: false`, `yalc` stripped, `@smithy/core ^3.39.0`), `clsx@2.1.1` + `tailwind-merge@3.7.3` (`extendTailwindMerge`), `@shopblok/fixtures` decoupling & `DEP-06` backend `react`/`react-dom`, lazy `QuickView`, `workUnitAsyncStorage` isolation, `packages/ui` `react-hooks`+`jsx-a11y` ESLint, `@shopblok/backend` `typecheck` (13/13), 0 DS pixel diffs, `windows-smoke` green (`DEP-02`–`DEP-06`, `ARCH-02`, `ARCH-08`).
  - `T138` (PR `#192`, `2a58118`): Batched `"maintenance"` `consent-retention` (`waitUntil`-safe dedupe, `?queue=maintenance&limit=1`), `vercel.json` `maxDuration`, fine-grained `cms:{page,post}:<id>` tags, `BLOCK_POPULATE`/`POST_POPULATE`, indexed `validatePostSlug`, bounded `PAYLOAD_DB_POOL_MAX`, paginated `uncapturedPayments`, cached `GET /store/markets` with sync invalidation, `ui-strings` `PATCH` & `RESERVED_SEGMENTS`, constrained Lexical editors + `form-emails.ts`, `EmailTemplates` `{{var}}` validation, cached count-only `/robots.txt` `sitemapIds` (`LOG-18`, `ARCH-04`, `ARCH-09`, `GAP-04`).
- **M9 Wave 4 / Phase 4 — Supply Chain, Prod & Release (`T140`–`T142`)**:
  - `T140` (PR `#194`, `3a6ac89`): Pinned all GitHub Actions to 40-char SHAs & `persist-credentials: false`, pinned all container images to `@sha256:` digests + read-only `/app` + SHA-256 `pnpm`, added `.github/workflows/codeql.yml`, blocking `pnpm audit --prod --audit-level=high`, Trivy image scan + SBOM, root `SECURITY.md`, Turbo `inputs`/`env`, hardened `ci-gate.ts`/scripts/`.gitignore`/`payload.auth` DS session revocation, and hardened `.agents` plugin hooks (`SEC-10`, `SEC-11`, `SEC-22`, `SEC-24`, `DEP-01`, `LOG-09`, `LOG-20`, `GAP-03`).
  - `T141` (PR `#195`, `ca39ccd`): Added `pg_advisory_lock` `locked-migrate.mjs`, Meilisearch & `medusa-worker` healthchecks, `GO-LIVE.md` Step 0 production counterparts (`--env=staging|production`, `CSP_REPORT_ONLY_UNTIL`), zero-downtime `*_PREVIOUS` secret rotation (`STOREFRONT_SIGNING_SECRET`, `REVALIDATE_SECRET`, `STRIPE_WEBHOOK_SECRET`), encrypted `pg_dump` to R2 + restore CLI, and Neon PITR / DR runbooks (`ARCH-03`, `GAP-01`, `GAP-02`).
  - `T142` (PR `#196`): Closed remaining `GAP-05` security/concurrency & UI utility test gaps, updated stale ADR 0004 status in `docs/plans/M7.md` (`GAP-06`), added **D175** root MIT `LICENSE` + `"license": "MIT"` on all 11 missing `package.json` files (13/13 MIT) + root `NOTICE.md` (`libaddressinput` Apache-2.0 & vendored `monaco-editor@0.55.1` MIT), marked `docs/plans/M9.md` complete, and scrubbed `.agents/memory/{PROJECT,STATUS}.md` for public template release (`ARCH-05`).

## Post-M9 Live Baselines & Guardrails

- **Keyed First-Load JS (`D168`, `>= 3.0 KB` floor)**: PDP **319.1 / 339 KB** (**19.9 KB** headroom); listings **319.1 / 340 KB** (**20.9 KB** headroom).
- **DS Screenshot History (`D51`, 200 MB cap)**: **187.24 / 200 MB** (**12.76 MB** left). M9 added **0 MB** (**0 unintended baseline diffs** across `T136`/`T139`/`T142`).
- **UI Strings Exact Count**: **934** (`e2e/ui-strings.spec.ts` & `payload/seed/ui-strings.test.ts`).
- **Zero DB Migrations in M9**: **0** DB migrations across `T129`–`T142`.
- **`pnpm audit --prod --audit-level=high`**: **0** (blocking CI gate).
- **Supply Chain & Licensing**: Root MIT `LICENSE`, 13/13 `"license": "MIT"` manifests, root `NOTICE.md` (`libaddressinput` Apache-2.0, `monaco-editor@0.55.1` MIT), root `SECURITY.md`, Neon `aws-eu-central-1` Payload Postgres (`sslmode=verify-full`), CodeQL + Trivy + SBOM.

## Active Feature Branch — ReUI Nova Design System (`feat/reui-nova-design-system`)

- **Branch**: `feat/reui-nova-design-system` (branched from `main` at `cac67e5`, **pushed to `origin` for new-session handoff / no PR opened**).
- **Scope (`4737796`..`5d5a0fb`)**:
  - Nova light design tokens + 7 documented `novaExempt` structural contrast pairs (`4737796`).
  - 6 new server-component primitives (`Card`, `Frame`, `Item`, `Alert`, `ButtonGroup`, `Empty`) and 20 atoms / 20 primitives overhauled with `::after` 44×44px hit areas + `MIN_VOID_INPUT_HEIGHT = 32` void inputs (`5ed71a8`).
  - All 13 eCommerce block families + headers/footers/shell/supporting surfaces overhauled across Waves 3–7 (`3a91b81`, `c890cc3`, `8395e81`, `fc73bee`, `2d01b83`).
  - `@shopblok/emails` theme sync, optical `PaymentIcon` viewBoxes, compare table header & card alignment (`52628c8`), test alignment (`bd4d7f3`), code-review contrast/hit-box fixes (`77fdcdb`), and Chromium 131+ `<details>` `hidden group-open:*` + Playwright audit fixes (`5d5a0fb`).
  - **IP / Paywall compliance**: All 87 ReUI eCommerce blocks are Pro-gated on the `Code` tab — **zero paywalls bypassed**; implementation is original code grounded in public `.style-nova` tokens, MIT ReUI primitives, and public live previews.
- **Verification**:
  - `pnpm tokens`: 0 drift, 56 colors, 18 primitives, 37 contrast pairs (0 kit overrides; 7 `novaExempt`).
  - `typecheck`: 11/11; `lint`: 11/11 (0 errors).
  - Unit/story tests: `@shopblok/ui` 208/208 (6,452 tests), `@shopblok/registry` 14/14 (243), `@shopblok/scripts` 39/39 (811), `@shopblok/storefront` 288/288 (incl. `stories.test.tsx` 1,019 & `ui-strings.test.ts` 934 exact), `@shopblok/emails` 5/5 (51).
  - Production build (`DESIGN_SYSTEM_ENABLED=true`): 3,350/3,350 static pages, exit 0.
  - `D168` First-Load JS (`check:first-load`): listings `324.8 / 340 KB gz` (15.2 KB headroom), PDP `323.8 / 339 KB gz` (15.2 KB headroom), 50/50 `keptOut` lazy-island chunks clean.
  - Playwright 711-cell structural/a11y/D32 audit (`237 × [375, 768, 1440]`): 711/711 HTTP 200, 0 overflow, 0 clipped, 0 sideways, 0 `nestedInteractive`, 0 `undersizedControls`, 0 intercepted hit-boxes (`hitTop=A`), 0 console/page/request errors, 0 non-contrast WCAG 2.2 AA violations, 0 non-exempt contrast bugs (remaining 138 cells are the intentional `novaExempt` `#737373` on `#f5f5f5`/`#f3f3f3` pairs; 9 `hitTop=none` drawer/2px cart-line notes).
  - Browser visual sign-off: 22/22 PASS on live production build (`5d5a0fb`).
  - Standalone side-by-side comparison canvas artifact delivered & verified via Playwright Chromium (`reui_nova_canvas.html`).
- **Cleanliness / Deferred**: 0 modified PNGs under `apps/storefront/e2e/__screenshots__/design-system/` or `apps/storefront/public/registry/`, 0 diffs in `apps/storefront/src/payload-types.ts` or `packages/i18n/`. **`D51` CI baseline PNG regeneration (`update-baselines: true`) remains deferred pending owner visual sign-off.**

## In Progress & Paused Tracks

- **Paused — G11 staging deploy & M7 deploy phase (`T115`, `T116`, `W9` part 1)**: Unblocked by M9 Phase 1 (`T129`–`T131`), paused awaiting owner to run G11 (including creating the Neon `aws-eu-central-1` project per `D172`).
- **Paused — Windows PC checkpoints (`W8`, `W9` part 2, `W10`)**: Run only on the owner's explicit word.

## Blockers & Standing Rules

- **Zero-Work Main Orchestrator**: Main chat orchestrator does zero direct work (no reads/edits/builds/tests/git/gh). Only subagents execute tasks (`self` implementers/plan scribe, `research` independent code reviewers).
- **Subagent Model Preference**: Owner requested `"use neon extra subagents"` — pass `Model: "pro"` and `Workspace: "inherit"` on `invoke_subagent` calls.
- **VM `turbo 2.11.7` Gotcha**: `turbo` fails in this VM with `Exec format error (os error 8)` spawning `/opt/nvm/current/bin/pnpm` (lacks `#!` shebang). Run `pnpm -r --sort --if-present run typecheck` and `pnpm -r --if-present run lint` directly instead of `turbo`.
- **Red Vercel check**: Expected on every PR until G11 (`doctor --strict` fails without staging keys); merge on green GitHub Actions CI.
- **No Stripe test keys in CI/local `.env`**: Live Stripe specs skip cleanly via `skipWithoutKeys`. Never ask for or print secrets.
- **Pre-existing unstaged file**: Leave `apps/storefront/AGENTS.md` untouched and uncommitted if modified in the working tree.
- **Handoff Reference**: `v1/default/jetski_remote_agents_3p_devbox/b1529978-f24c-4044-98f1-ec40520fa632` (optional lookup only).

## Exact Next Steps

1. **Checkout branch**: `git fetch origin && git checkout feat/reui-nova-design-system` (confirm HEAD includes the handoff memory commit; leave pre-existing unstaged `apps/storefront/AGENTS.md` untouched if present).
2. **Remove `@reui` registry & update package metadata**:
   - Delete `"registries": { "@reui": "https://reui.io/r/{style}/{name}.json" }` from `packages/ui/components.json` (keep `"style": "base-nova"`, `"baseColor": "neutral"`, `"iconLibrary": "lucide"`).
   - Remove `"ReUI"` from `description` in `packages/ui/package.json`.
3. **Clean-room replace the 4 `@reui/*`-vendored files with pure shadcn / `@base-ui/react` implementations** (preserving 100% of exported symbols, props, `data-slot` attributes, DOM/keyboard/a11y/RTL behavior, 44×44 px hit areas, and pixel-identical visuals):
   - `packages/ui/src/atoms/quantity-stepper.tsx`: clean-room directly on `@base-ui/react/number-field` + `lucide-react` (`MinusIcon`, `PlusIcon`); keep `h-8`, `ring-1 ring-border`, `size` (`default`/`sm`), outward `::after` 44×44 px hit boxes; line-1 header `// Ours ...`.
   - `packages/ui/src/atoms/rating.tsx`: clean-room RSC star display on `class-variance-authority` + `lucide-react` `StarIcon`; keep `role="img"`, half-star rounding, `label`/`valueText`, inline-start partial fill; line-1 header `// Ours ...`.
   - `packages/ui/src/primitives/stepper.tsx`: clean-room multi-step primitive directly on `@base-ui/react/{direction-provider,merge-props,use-render}` + React Context; preserve DOM-order keyboard nav (RTL-aware arrows, Home/End, Enter/Space), unique `useId()` tab/tabpanel ids, `role` override & `render` prop for `molecules/stepper.tsx`; line-1 header `// Ours ...`.
   - `packages/ui/src/primitives/timeline.tsx`: clean-room timeline primitive directly on `@base-ui/react/{merge-props,use-render}` + React Context; preserve logical RTL positioning and `data-active`/`data-completed` styling; line-1 header `// Ours ...`.
   - Keep `packages/ui/src/primitives/frame.tsx` (our own ~60-line Tailwind muted tray) and extended semantic status tokens (`--success`, `--warning`, `--info`, `--invert` + `*-light`/`*-outline` badge/alert variants) so the visual appearance remains pixel-identical.
4. **Scrub remaining ReUI naming/attribution (zero visual/hex changes)**:
   - Rename the 4 `primitive.reui-*` keys in `packages/ui/tokens/shopblok.tokens.json` to `primitive.nova-*` (exact same hex values `#e40014`, `#00bb7f`, `#004e3b`, `#edb200`), run `pnpm tokens` to regenerate `packages/ui/src/styles/tokens.css` & `packages/ui/src/tokens.ts`, and update `scripts/lib/tokens/committed.test.ts` + `scripts/lib/tokens/model.ts`.
   - Update `packages/ui/NOTICE.md`: remove the `## ReUI — MIT` section once the 4 vendored files are clean-room replaced. Keep `## The design kit — CC BY 4.0` as long as `packages/ui/tokens/figma.tokens.json` (`D24`/`D25`) remains the Style Dictionary base (or clarify with owner if they also want to replace `figma.tokens.json` later).
   - Update remaining `"ReUI"` comments/test names/DS story copy across `packages/ui/src/**`, `packages/emails/src/theme.ts`, and `apps/storefront/src/design-system/**` to refer to **shadcn/ui `base-nova`** (preserving `// Vendored from shadcn/ui` headers on the 37 shadcn files and keeping `packages/i18n/` untouched at exact `934` UI strings).
5. **Verify all gates (zero regressions, pixel-identical visuals)**:
   - `pnpm tokens` (0 drift), `pnpm -r --sort --if-present run typecheck` (11/11), `pnpm -r --if-present run lint` (11/11).
   - Unit tests for `@shopblok/ui`, `@shopblok/registry`, `@shopblok/scripts`, `@shopblok/emails`, `@shopblok/storefront` (including `quantity-stepper.test.tsx`, `rating.test.tsx`, `stepper.test.tsx`, `timeline.test.tsx`, `stories.test.tsx`, `ui-strings.test.ts`).
   - Production build (`DESIGN_SYSTEM_ENABLED=true`) + `check:first-load` (`D168`).
   - Browser/Playwright spot-check of `quantity-stepper`, `rating`, `stepper`, `timeline`, `checkout`, `order-confirmation`, and `product-card` stories confirming pixel-identical layout and 0 console/axe errors.
   - Confirm zero modified PNGs under `apps/storefront/e2e/__screenshots__/design-system/` (defer `D51` CI baseline PNG regeneration `update-baselines: true` until owner sign-off) and zero diffs in `packages/i18n/` or `payload-types.ts`.
6. **Commit on `feat/reui-nova-design-system`**, update `.agents/memory/STATUS.md`, and await owner direction on opening a PR / running `D51` CI baseline regeneration (plus paused G11 staging deploy & Windows PC checkpoints).
