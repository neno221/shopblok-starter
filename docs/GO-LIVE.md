# Going live

This is the runbook for going live from staging: the live shop on your own domain, with live keys, taking real payments. SPEC §16 is its outline; this page has each step's commands and its check. **Nobody has followed it yet.** It starts from a staging that passed the deploy phase (T115 and T116, `DEPLOY.md`), and it names what that phase still has to settle (below, "Before you start").

Names only, everywhere: no value of a key or a secret is ever on this page, in a PR, a log or the chat. **You enter every live key yourself**, in the platform's dashboard. A Claude session never reads one.

## The order

Each step's check is the next step's precondition. **Nothing is deployed before step 9.** Every production deployment runs `doctor --strict --online` (Railway's predeploy and `scripts/vercel-build.sh`, step 15), which fails on a missing domain, key or sender. So steps 1 to 8 set everything up first, and their checks that need a running shop come in step 9. Steps 10 and 11 take time (a week of reports; the preload list), so they come after the shop is open.

| Step | What                                       | Check                                                                              |
| ---- | ------------------------------------------ | ---------------------------------------------------------------------------------- |
| 0    | Production counterparts of four pieces     | implemented (M9 T141); tests pass in CI against stand-ins as staging's did         |
| 1    | Vercel Pro and the production environments | the services and the project exist, with their secrets; nothing deployed           |
| 2    | `DEPLOY_ENV=production`                    | set on Railway's `production` and on Vercel's Production only                      |
| 3    | Your domain and the market domains         | every domain and subdomain has its certificate                                     |
| 4    | Live keys, entered by you                  | nothing in `pnpm check:keys`; each key in the app `DEPLOY.md` names                |
| 5    | Resend's verified domain                   | Resend says "Verified"                                                             |
| 6    | Stripe live                                | the webhook endpoint exists, with its secret in Railway                            |
| 7    | R2's production buckets and custom domain  | `pnpm r2:cors` wrote both buckets' rules; object versioning enabled                |
| 8    | PostHog and Sentry                         | the keys are in                                                                    |
| 9    | The first deployment                       | both deploys green under `--strict --online`; the admins in; steps 3 to 8's checks |
| 10   | The CSP's report-only week                 | a week of reports read; the policy enforced                                        |
| 11   | HSTS with `preload`                        | the domain on the preload list                                                     |
| 12   | Robots open, Search Console, the sitemaps  | each market's sitemap read without errors                                          |
| 13   | MFA for every admin                        | every Medusa Admin user enrolled                                                   |
| 14   | The monitors                               | an alert e-mail from a test alert                                                  |
| 15   | `doctor --online --strict` on both apps    | green on every deploy, and in full from your shell                                 |

## Before you start

- **Staging passed the deploy phase.** T115 deployed it and T116 checked it on the deployment: ADR 0001's three checks on Vercel, ADR 0004's monitors, the CSP's reports, Lighthouse, the rate limits, the e-mails. Its results are in SETUP.md's T115 and T116 sections.
- **What the deploy phase settles first** (each is open at the end of M7, SETUP.md "The done-when's checks without a deployment (T118)"):
  - **ADR 0004's expiry check.** On `next start` with Next 16.4.6, a page past its `expire` during an outage never answered, until a restart. The cause was Next's and is fixed (ADR 0004, "The expiry hang"): backported with `patches/next@16.4.6.patch` on 16.4.6, and carried upstream in Next 16.5.0 with the patch removed (M8 T119). The page answers 500 once, then its last good page. T116 runs the check on Vercel, whose cache is what the shop runs on.
  - **The font on a device without Arial.** `/us/privacy`'s layout shift is Inter's swap from the fallback. `display: swap` stays until you choose (`optional`, a metric-matched fallback, or keeping `swap`); the choice is open on its decision card.
  - **`x-middleware-rewrite`.** `next start` sends it; whether Vercel strips it is T116's check (ADR 0001).
- **Vercel Pro.** Vercel's Hobby plan is for non-commercial use only, so the live shop needs Pro. Pro also brings Vercel Firewall's rules (`DEPLOY.md`, "Firewall").
- **About a day of your time**, spread over two weeks: steps 1 to 9 and 12 to 15 in a day, then the CSP's week (10) and the preload submission (11).

## 0. Production counterparts (implemented in M9 T141)

All four production counterparts are implemented and covered by unit tests against platform stand-ins (`ARCH-03`):

1. **Railway (`.railway/railway.ts`):** parameterized for `staging` (`main`) and `production` (`production` branch), throwing for any other environment. Production sets `DEPLOY_ENV=production`, `SENTRY_ENVIRONMENT=production`, builds `STORE_CORS` and `AUTH_CORS` from `${{shared.STOREFRONT_ORIGINS}}` (no `STOREFRONT_PREVIEW_ORIGINS`), omits `SEED_DEMO`, keeps health checks on `medusa`, `medusa-worker` (`/health`), and `meilisearch` (`/health` + `MEILI_UPGRADE_DB=true`), keeps every data store private with zero public `tcpProxies`, `preserve()`s every secret and `*_PREVIOUS` rotation variable, and adds the private daily `medusa-backup` cron service (`0 3 * * *` UTC).
2. **Secrets & Payload Postgres (`pnpm staging:secrets --env=production`):** targets Railway's `production` environment and Vercel's **Production** target only (no `preview`), requires `PRODUCTION_RAILWAY_PROJECT_ID` and `PRODUCTION_VERCEL_PROJECT_ID` (refusing any collision with `STAGING_*` project IDs or Neon URLs before its first write), generates fresh shared secrets with `SHOPBLOK_SECRET_FINGERPRINTS`, writes `PRODUCTION_PAYLOAD_DATABASE_URL` (and optional `PRODUCTION_PAYLOAD_DATABASE_URL_DIRECT`) with `sslmode=verify-full`, and copies **zero** integration keys and creates **zero** Stripe webhooks (live keys are entered directly by you in step 4).
3. **The seed (`SEED_ON_DEPLOY=medusa` / `shopblok seed-deploy` and `SEED_ON_BUILD=payload`):** both halves accept `DEPLOY_ENV=production` **without** `SEED_DEMO` (explicitly refusing `SEED_DEMO=true`, `@resend.dev`, and local SMTP/Mailpit on production). They create the markets, Stripe on the regions, Medusa Admin's invite, Payload's first admin with its reset e-mail, and the `integrations` user while skipping all demo/placeholder CMS content and demo catalog. The search index needs no seed step: a store's first products make each locale's index (`createProductsWorkflow` emits `product.created`), and the `search-locale-indexes` job rebuilds any incomplete locale index within five minutes (SPEC §6.1).
4. **The CSP's report-only week (`CSP_REPORT_ONLY_UNTIL`):** `doctor`'s `csp-mode` check accepts `CSP_MODE=report-only` on production as a note **only** when `CSP_REPORT_ONLY_UNTIL=YYYY-MM-DD` is set to a valid UTC date that is today or at most 30 days in the future. Missing, expired, or >30-day windows produce a non-`byHand` warning that fails `--strict` builds; malformed dates fail as errors immediately.

**The shape it builds:** **staging stays as it is**, deploying `main`, and **production is a separate Vercel project, a dedicated Neon production project, and a separate Railway project** (with a `production` environment) that deploy a `production` branch, which you fast-forward to a commit staging has passed. Staging then stays the gate in front of every release.

**Check:** `pnpm --filter @shopblok/scripts test` passes in CI against stand-ins for Vercel, Railway, and Stripe, and `railway config plan` against `production` shows the six Railway services/stores (`medusa`, `medusa-worker`, `medusa-postgres`, `redis`, `meilisearch`, `medusa-backup`) with zero public `tcpProxies`.

## 1. Vercel Pro and the production environments

Nothing is deployed in this step: leave the `production` branch where it is until step 9. A deployment Railway starts on its own when the services are made fails at its predeploy's `doctor` (no keys yet), which changes nothing.

1. **Vercel:** upgrade the team to Pro. Import the repository again as a second project, root directory `apps/storefront`, with **Production Branch** `production` (Settings → Git) and Git fork protection on. Its id goes into the cloud environment's variables as `PRODUCTION_VERCEL_PROJECT_ID`.
2. **Railway:** create a **separate Railway project** for production with an environment named `production` in **EU West (Amsterdam)**, deploying the `production` branch (keeping staging and production completely isolated so `PRODUCTION_RAILWAY_PROJECT_ID` never matches `STAGING_RAILWAY_PROJECT_ID`). Link it (`railway link`), read `railway config plan`, run `railway config apply`. Then, as for staging (`DEPLOY.md`, G11 step 1): generate `medusa`'s domain, check `medusa-postgres`, `redis`, `meilisearch`, `medusa-worker`, and `medusa-backup` have **no** public domain and **no** TCP proxy (zero public `tcpProxies` on Railway data stores), and set the shared variables `STOREFRONT_URL` (your main `https://` origin) and `STOREFRONT_ORIGINS` (comma-separated list of the main origin and every market origin, step 3, with no trailing comma). Put the new Railway project's id into `PRODUCTION_RAILWAY_PROJECT_ID` and a project token scoped to its `production` environment into `RAILWAY_TOKEN` for that session.
3. **Neon (Payload Postgres):** create a separate **production** Neon project in **`aws-eu-central-1` (Frankfurt)** (never share a project or branch with staging) with Launch-plan PITR history enabled. Run `ALTER ROLE <role> SET jit = off;` over its direct/unpooled connection string so PgBouncer connections keep JIT off cleanly. Use the **pooled** (`-pooler.`) URI with `sslmode=verify-full` (verified via ISRG Root X1; zero `uselibpqcompat` or `sslrootcert`) as `PRODUCTION_PAYLOAD_DATABASE_URL`, and optionally pass the **direct / unpooled** URI as `PRODUCTION_PAYLOAD_DATABASE_URL_DIRECT` so Vercel's locked migration runner (`apps/storefront/scripts/locked-migrate.mjs`) acquires session-level advisory locks directly outside PgBouncer. Keep the direct URI in your password manager for manual migrations or `pg_dump`.
4. **Secrets:** run `pnpm staging:secrets --env=production --dry-run` first, then `pnpm staging:secrets --env=production`; then **seal** each variable it set on Railway (a variable's menu → Seal), as on staging. Fresh values, never staging's.
5. **Backups key:** generate a 32-byte (64-hex) `BACKUP_ENCRYPTION_KEY` (`openssl rand -hex 32`), save it in your password manager (losing it makes encrypted dumps unrecoverable), and set it sealed on Railway's `medusa-backup` service along with the private R2 backup bucket credentials (step 7 and "Backups, PITR and disaster recovery" below).
6. **Migrations:** Payload's saved migrations deploy with the code (`node scripts/locked-migrate.mjs` in `apps/storefront/scripts/vercel-build.sh`, serialized via Postgres `pg_advisory_lock`); Medusa's run in the predeploy. Both only add (`DEPLOY.md`, "Redeploying and rolling back").

**Check:** `railway config plan` against `production` shows nothing to change; the Railway services/stores (zero `tcpProxies`), Neon production project, and Vercel project exist; the secrets are set and sealed.

## 2. `DEPLOY_ENV=production`

On Railway's `production` environment (`railway.ts` sets it) and on the new Vercel project's **Production** environment only. It opens robots (step 12), sends HSTS from the first response (step 3 says what that means for your subdomains), refuses the demo, refuses `E2E_TEST_ROUTES`, and turns Resend's accepted note and an unbounded CSP report-only mode into warnings or errors (D133).

**Check:** both dashboards show it, on Vercel for Production only. Step 9's deploy logs then print `apps/backend runs as production (DEPLOY_ENV production)` and the same for `apps/storefront`. A `DEPLOY_ENV=production` on a Vercel preview still runs as staging (D133's order), so a preview can never pass as the live shop.

## 3. Your domain and the market domains

1. **Vercel → the production project → Domains:** the main domain (`www.` and the apex, one redirecting to the other) and each country's own domain (§0, 3e), with the DNS records Vercel lists. Vercel issues their certificates.
2. **`NEXT_PUBLIC_BASE_URL`** on Vercel's Production: `https://` and the main domain. A build.
3. **Medusa Admin → Markets** (in step 9, once Medusa answers): each country with a domain of its own gets it there (`/store/markets` then sends it, and the storefront's proxy answers on it).
4. **Medusa's CORS:** `STORE_CORS` and `AUTH_CORS` list the main domain and every market domain, `ADMIN_CORS` Medusa's own address, in Medusa's syntax (`DEPLOY.md`, "Every variable"); `railway.ts`'s production environment builds them from the shared variable `STOREFRONT_ORIGINS` (comma-separated origins, e.g. `https://www.shop.example,https://ch.shop.example`, with no trailing comma).
5. **Every subdomain on HTTPS before step 9.** From the first production response the shop sends HSTS with `includeSubDomains` for two years (D137, step 2): a browser that has visited your domain then reaches every subdomain of it (`mail.`, `media.`, any other service) only over HTTPS. A subdomain still on plain HTTP moves to HTTPS first, or onto another domain.

**Check:** Vercel shows each domain's certificate issued, and every subdomain answers over HTTPS. Step 9 checks the rest: each domain answers with the market it belongs to, `doctor --app=backend --online`'s `cors` check is ok, and Medusa Admin's Markets panel shows each country's domain.

## 4. Live keys, entered by you

In each dashboard, as **Secrets** on Vercel (write-only) and **sealed** variables on Railway. Never in the chat, a file, a log or a PR; a session never sees them.

- The keys of steps 5 to 8, each in the app the table in `DEPLOY.md` ("Every variable") names. Set them before step 9: `doctor --strict` fails a deployment on a half-set integration or a missing sender.
- **Turnstile** (optional, D143): production's site key and secret, the widget on your domains.
- **Test keys never leave development, CI and staging**, and live keys never enter them: `doctor` refuses a live Stripe key anywhere but production (`stripe-live-key`), and `pnpm check:keys` refuses any key in the repository.

**Check:** `pnpm check:keys` passes on the commit you deploy. In step 9, `doctor --online`'s integration checks are ok for every key you set, and the fallbacks (SPEC §10) for any you leave out.

## 5. Resend's verified domain

Before the first deployment: registration needs its verification e-mail (`doctor`'s `email-verification` check, a warning without Resend, so `--strict` fails), Resend's test sender is an error on production, and both halves of step 9's seed refuse without `RESEND_API_KEY` and `RESEND_FROM_EMAIL`.

1. **Resend → Domains → Add domain:** your domain (or a subdomain such as `mail.`), with its SPF, DKIM and DMARC records, until it says "Verified".
2. **`RESEND_API_KEY`** with full access (so `doctor` can read the domain's state) and **`RESEND_FROM_EMAIL`** at that domain, in both apps; **`RESEND_NEWSLETTER_SEGMENT_ID`** for the newsletter's segment.

**Check:** Resend shows the domain "Verified". In step 9: `doctor --online`'s `resend-domain` check is ok for both apps, and a test e-mail arrives in every locale (registration's verification, the order confirmation, the password reset, the newsletter's opt-in, Medusa Admin's invite). `onboarding@resend.dev` is an error on production and fails `--strict`.

## 6. Stripe live

As built in M6 (SETUP.md, "Turning on Stripe"), with live keys:

1. **Keys from one account and one mode:** `STRIPE_API_KEY` (Railway) and `NEXT_PUBLIC_STRIPE_KEY` (Vercel).
2. **The live webhook endpoint:** Stripe → Developers → Webhooks → Add endpoint, `https://<medusa's domain>/hooks/payment/stripe_stripe`, with `payment_intent.amount_capturable_updated`, `payment_intent.succeeded`, `payment_intent.payment_failed` and `payment_intent.partially_funded` (SPEC §10.1). Its signing secret goes into Railway as `STRIPE_WEBHOOK_SECRET` (sealed on `medusa` and `medusa-worker`).
3. **Payment methods** in Stripe's Dashboard: cards, Apple Pay, Google Pay, **Revolut Pay**, and only the local methods that allow **manual capture**. The shop authorizes at the order and captures when it ships (D118), and saves cards and Revolut Pay for a signed-in customer (D119); a method without manual capture breaks that flow.

In step 9, once Medusa answers: its start runs `sync-stripe-regions`, which puts Stripe on each region; **payment method domains** with `pnpm stripe:domains --dry-run`, then without it, with the live `STRIPE_API_KEY` in your own shell and the production `NEXT_PUBLIC_BASE_URL` (it registers the main domain and each market's own, which Apple Pay needs across the checkout express rail, cart summary, and PDP buy now, D166); and **a live purchase**, refunded from Medusa Admin, paid with a saved card, once with Revolut Pay, and with an express wallet on the cart or PDP (staging did the same in test mode).

**Check:** the endpoint is listed with its four events, and `STRIPE_WEBHOOK_SECRET` is in Railway. In step 9: the live purchases show in Medusa Admin with their payment authorized; Stripe's webhook page lists 2xx answers; `doctor --online`'s Stripe checks (keys, mode, webhook, domains) are ok. Ship or capture within about seven days of an order (D118): an uncaptured authorization expires.

## 7. R2's production buckets and custom domain

1. **Two (or three) buckets:** the public media bucket (for example `shopblok-production`), a private bucket (`shopblok-production-private`, no public access), and optionally a dedicated private backup bucket (`shopblok-production-backups`, no public access) for `medusa-backup`.
2. **Object Versioning & retention lifecycle (DR checklist):** enable **Object Versioning** (or object retention/lifecycle rules) on **both** the public media bucket and the private/backup bucket, with a noncurrent-version expiration rule (30–90 days) so accidental overwrites or deletes can be rolled back without unbounded storage growth.
3. **Scoped tokens:** one Object Read & Write token limited to the public and private app buckets, into both apps as the `S3_*` keys (`DEPLOY.md`, "Every variable"); and a separate Object Read & Write token scoped only to the backup bucket for Railway's `medusa-backup` service (`BACKUP_S3_*`).
4. **A custom domain** for the public bucket on Cloudflare DNS (for example `media.` your domain), as `S3_PUBLIC_URL`. Staging's `r2.dev` address is rate-limited and not for a shop. Add a Cloudflare Response Header Transform Rule on that custom domain setting `X-Content-Type-Options: nosniff` (public R2 URLs bypass Payload's `/api/media/file/*` `nosniff` header).
5. **CORS:** `pnpm r2:cors` with an **Admin** token in your shell for that one command (`R2_ADMIN_ACCESS_KEY_ID`, `R2_ADMIN_SECRET_ACCESS_KEY`; never a file), for production's two admin origins: the storefront's (Payload's uploads) and Medusa's (product imports).
6. **The shop's media:** copy what the shop needs into the public bucket under `media/`.

**Check:** `pnpm r2:cors` reports both buckets' rules written (Cloudflare's dashboard shows them); Object Versioning + noncurrent lifecycle rules are active on the production buckets. In step 9: `doctor --online`'s `r2-*` checks are ok (R2's CORS rules stay a `byHand` warning, since the apps' token cannot read them); an upload in Payload's admin shows on a page; a product import in Medusa Admin finishes; a CSV export downloads through its five-minute link (D148).

## 8. PostHog and Sentry

1. **PostHog:** production's project, its `phc_` project key as `NEXT_PUBLIC_POSTHOG_KEY` (Vercel) and `POSTHOG_EVENTS_API_KEY` (Railway).
2. **Sentry:** production's projects and DSNs (`SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`), `SENTRY_ENVIRONMENT=production`, and for source maps `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` on Vercel.

**Check:** both keys are in both apps (a half-set integration fails `--strict`). In step 9: with consent declined, no request reaches PostHog (as `posthog.spec.ts` checks); after consent, events arrive; a test error reaches Sentry with its source map; `doctor --online`'s `posthog-*` and `sentry-*` checks are ok.

## 9. The first deployment

In staging's order (`DEPLOY.md`, "The first deployment"), with production's names:

1. **The seed's variables:** `SEED_ADMIN_EMAIL` at your verified domain (step 5) in both apps, `SEED_ON_DEPLOY=medusa` on `medusa`, `SEED_ON_BUILD=payload` on Vercel's Production, and **no `SEED_DEMO`** (production explicitly refuses `SEED_DEMO=true`). Set **`CSP_MODE=report-only`** and **`CSP_REPORT_ONLY_UNTIL=YYYY-MM-DD`** (7–14 days from today, max 30 days) on Vercel's Production for step 10's week.
2. **Medusa:** fast-forward the `production` branch to a commit staging has passed. Railway deploys `medusa`: its predeploy migrates, runs the seed's Medusa half while `SEED_ON_DEPLOY=medusa` is set (markets, Stripe regions, Medusa Admin invite — no demo catalog), runs `doctor --app=backend --strict --online` (Payload not answering yet is a note), and then marks the commit in `schema-gate.mjs`; the worker follows once marked and passes `/health`. The deploy log's result line names the store's publishable key, which is public: set it as `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` on Vercel's Production.
3. **Medusa Admin → Markets:** each country's own domain (step 3). Then `pnpm stripe:domains` (step 6).
4. **The storefront:** Vercel's first Production deployment of the `production` branch: `doctor --app=storefront --strict --online` (verifying Neon `PAYLOAD_DATABASE_URL` with `sslmode=verify-full` and bounded `CSP_REPORT_ONLY_UNTIL`), `node scripts/locked-migrate.mjs` (acquiring a Postgres `pg_advisory_lock` over `PAYLOAD_DATABASE_URL_DIRECT` / `DATABASE_URL_UNPOOLED` or `PAYLOAD_DATABASE_URL` to serialize concurrent builds before running `payload migrate`), and the seed's Payload half (first admin + reset e-mail and `integrations` user — skipping all demo/placeholder CMS content).
5. **Your two e-mails:** accept Medusa Admin's invite and set your Payload password from its reset link. Then **remove `SEED_ON_BUILD` and `SEED_ON_DEPLOY`**: the next deployments seed nothing (a repeat would change nothing either).
6. **Reviews policy and moderation (D160, before enabling `site-settings.features.reviews`):** because production skips demo/placeholder CMS content, create and publish your shop's four-language `"How we check reviews"` policy page in Payload Admin and link it in `site-settings.reviewsPolicy` before enabling reviews, and keep staff review moderation active in Medusa Admin (`Reviews`, every new review starts `pending`) so the Omnibus authenticity notice stays true.
7. **The checks of steps 3 to 8**, now that the shop answers: the domains and markets, the e-mails in every locale, the live purchases, R2's upload, import and export, PostHog after consent and a test error in Sentry.

**Check:** Railway's `medusa`, `medusa-worker`, and `meilisearch` are green and `/health` answers; Vercel's Production build is green; `/admin/login` signs you in, and so does Medusa Admin; each of steps 3 to 8's checks passes. The one report-only note these builds accept is `CSP_MODE=report-only` within `CSP_REPORT_ONLY_UNTIL`.

## 10. The CSP's report-only week

D140: report first, then enforce, per deployment.

1. **Production's first build with `CSP_MODE=report-only` and `CSP_REPORT_ONLY_UNTIL=YYYY-MM-DD`** (step 9). `doctor`'s `csp-mode` check accepts it as a note until that date (max 30 days ahead); once the date passes, `--strict` fails the next build so report-only cannot linger indefinitely (`ARCH-03`).
2. **A week of real traffic:** read the reports in Sentry (the security endpoint; `/next/csp-report` forwards them). Each blocked host is either a real need, added to `CSP_HOSTS` in `apps/storefront/src/lib/security/csp.ts` with its evidence (the report and where the host comes from), or noise (a browser extension, a translation tool), left out.
3. **Remove both `CSP_MODE` and `CSP_REPORT_ONLY_UNTIL`** (enforced), then trigger a Production build.

**Check:** the response's header is `Content-Security-Policy`, not `…-Report-Only`; `doctor` reports `csp-mode` ok with no leftover `CSP_REPORT_ONLY_UNTIL` note; Sentry's reports for the next day are only noise.

## 11. HSTS with `preload`

D137: two years with `includeSubDomains` from the first production response (step 3 moved every subdomain to HTTPS before it); `preload` adds your domain to the list browsers ship with.

1. **Check again that every subdomain** (mail, media, any other service on the domain) answers on HTTPS: with `preload`, every browser forces HTTPS on all of them, even one that never visited your domain.
2. **Add `preload`:** `HSTS` in `apps/storefront/src/lib/security/headers.ts` gains `; preload`, and `headers.test.ts`'s "no preload before go-live" assertion turns around. A PR, a deployment.
3. **Submit the domain** at hstspreload.org.

Hard to undo: leaving the list takes months, and every subdomain stays HTTPS-only meanwhile.

**Check:** hstspreload.org shows the domain as pending, then preloaded.

## 12. Robots open, Search Console, the sitemaps

1. **Robots open by `DEPLOY_ENV=production`** (step 2): `/robots.txt` allows the shop, closes the search, the nine nonce routes, Payload's, the API's, Next's and the design system's paths, and lists the sitemap of each market on that host. No response sends `X-Robots-Tag: noindex`.
2. **Search Console:** add the main domain and each market's own domain (a Domain property, verified by DNS).
3. **Submit each market's sitemap**, `/sitemap/{key}.xml`, on the host that serves that market.
4. **The hreflang report** in Search Console after the first crawl; **the Rich Results Test** on a product page (`Product`, `Offer`, `BreadcrumbList`).

**Check:** each sitemap reads without errors in Search Console; the Rich Results Test finds the product.

## 13. MFA for every admin

1. **Medusa Admin:** each user turns on two-factor sign-in under their profile (TOTP, then saves the recovery codes). Medusa 2.23 cannot require it, so ask each admin and check the user list (D146). `AUTH_MFA_ENCRYPTION_KEY` is set once for production by `pnpm staging:secrets --env=production` and never rotated without `--force`: a new key locks every enrolled admin out.
2. **Payload's admins:** strong passwords and Payload's lockout; Payload has no second factor (SPEC §9, "Later").

**Check:** every Medusa Admin user shows two-factor sign-in on; `doctor`'s `mfa-key` check is ok.

## 14. The monitors

D151: uptime checks on production's `/next/status` (it answers 503 when Medusa or Payload does not) and Medusa's `/health`, once a minute, alerting by e-mail: a Sentry uptime monitor if your Sentry plan includes them (T116 says), or a free external one. Railway's health checks guard `medusa`, `medusa-worker`, and `meilisearch` on every deploy; Payload's jobs tick (D148) runs from Medusa's worker every minute.

**Check:** point one monitor at a path that answers 404 for five minutes: the alert e-mail arrives; point it back, and the recovery e-mail arrives. No outage needed.

## 15. `doctor --online --strict`

Both deployments run it on every deploy: **`pnpm run doctor --app=backend --strict --online`** in Railway's predeploy and **`--app=storefront --strict --online`** in Vercel's Production build. `--strict` makes a warning fail the deploy; only a `byHand` warning stays a warning (R2's CORS rules, step 7, and restricted Resend keys or transient storefront Resend domain checks), and, until `CSP_REPORT_ONLY_UNTIL`, the CSP's report-only note (step 10). Run it in full from your shell too (`pnpm run doctor --online --strict` with production's variables, never a file of them): only the full run checks Stripe's payment method domains, which need both apps' variables.

**Check:** both deploys are green on the last deployment of the day, and the full run is green.

## Backups, PITR and disaster recovery (`GAP-01`, `D172`)

Every stateful store has a tested backup and recovery path. Target RPO/RTO for launch: Payload CMS Postgres **RPO < 1 min (Neon continuous WAL PITR)**, Medusa Postgres **RPO <= 24 h (daily encrypted `pg_dump` to private R2)**, Meilisearch **derived (rebuilt from Medusa Postgres)**, R2 media/private objects **object versioning + noncurrent retention**.

### 1. Payload Postgres (Neon built-in PITR, D172)

- **Protection:** Neon (`aws-eu-central-1`) keeps continuous WAL + point-in-time branch history (7 days on Launch, up to 30 days on Scale) automatically with zero custom cron jobs.
- **Point-in-time restore:**
  1. In Neon Console → Production project → **Branches** → **Create Branch**, choose **Time** and enter the exact UTC timestamp immediately before the incident.
  2. Over the new branch's **direct** URI (`sslmode=verify-full`), verify `SHOW jit;` is `off` (run `ALTER ROLE <role> SET jit = off;` if needed) and inspect `users`, `pages`, `media`, and `site_settings`.
  3. Update Vercel Production `PAYLOAD_DATABASE_URL` (and `PAYLOAD_DATABASE_URL_DIRECT` if set) to the restored branch's pooled/direct URIs with `sslmode=verify-full`, trigger a Production redeploy, and verify `/next/status` and `/admin/login`.
  4. Once verified, promote the branch in Neon (or archive the damaged branch).

### 2. Medusa Postgres (`medusa-postgres` scheduled encrypted `pg_dump` to private R2)

- **Automated daily job:** `.railway/railway.ts` defines the private `medusa-backup` cron service (`0 3 * * *` UTC) on the `production` environment, built from `infra/backup/Dockerfile` (pinned `postgres:17.11-alpine@sha256:...` + Node.js, non-root `backup` user, zero public domains or `tcpProxies`).
- **How it works (`scripts/backup-postgres.ts`, `scripts/lib/postgres-backup.ts`):**
  1. Connects to `${{medusa-postgres.DATABASE_URL}}` via `PGHOST`/`PGPORT`/`PGDATABASE`/`PGUSER`/`PGPASSWORD`/`PGSSLMODE` environment variables only (never passing credentials on `argv` or printing them in logs).
  2. Streams `pg_dump --format=custom --compress=6 --no-owner --no-privileges` into a `0o700` temporary directory, encrypts it with streaming **AES-256-GCM** using `BACKUP_ENCRYPTION_KEY` (64-hex / 32-byte key; required on production unless `--allow-unencrypted`), and computes the SHA-256 digest of the ciphertext.
  3. Uploads `backups/medusa-postgres/<env>/medusa-<timestamp>.dump.enc` (with `x-amz-server-side-encryption: AES256` and `x-amz-meta-sha256`) and its `.sha256` sidecar to the private R2 bucket (`BACKUP_S3_BUCKET`, defaulting to `S3_PRIVATE_BUCKET`, refusing if it matches public `S3_BUCKET`).
  4. **Only after** upload succeeds, prunes backups older than `BACKUP_RETENTION_DAYS` (default `30`), while **always** retaining at least `BACKUP_MIN_KEEP` (`7`) recent dumps so a stalled backup run never empties history. Removes temporary files in `finally`.
- **Variables on Railway's `medusa-backup` service (all sensitive values sealed):**
  - `DATABASE_URL` (auto-wired by `railway.ts` to `${{medusa-postgres.DATABASE_URL}}`)
  - `BACKUP_ENCRYPTION_KEY` (64-hex key; also stored in your offline/password-manager vault)
  - `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_S3_BUCKET` (falls back to `S3_PRIVATE_BUCKET`), optional `BACKUP_S3_REGION` (`auto`), `BACKUP_RETENTION_DAYS` (`30`).
- **Manual backup & restore commands (`scripts/backup-postgres.ts`, `scripts/restore-postgres.ts`):**
  - On-demand backup to R2 (or `--out=/tmp/medusa-backups` for a local encrypted dump without R2):
    ```bash
    node scripts/backup-postgres.ts
    ```
  - Verify integrity & TOC of the latest (or a specific) R2 backup without touching any database (downloads, verifies `.sha256` + `x-amz-meta-sha256`, decrypts AES-256-GCM, and runs `pg_restore --list`):
    ```bash
    node scripts/restore-postgres.ts --latest --verify-only
    ```
  - Restore into a target Postgres 17 database (`TARGET_DATABASE_URL` or `DATABASE_URL`; `--confirm-target=<db>` is required whenever `DEPLOY_ENV=production`):
    ```bash
    node scripts/restore-postgres.ts \
      --key=backups/medusa-postgres/production/<filename>.dump.enc \
      --confirm-target=<target_db_name>
    ```
    After restoring Medusa Postgres into a replacement instance, point Railway's `medusa` and `medusa-worker` at the restored database, verify `/health`, and run the Meilisearch rebuild below if catalog state changed.

### 3. Cloudflare R2 bucket versioning checklist

- [ ] **Public media bucket** (`shopblok-production`): Object Versioning enabled + lifecycle rule expiring noncurrent versions after 30–90 days.
- [ ] **Private app & backup bucket(s)** (`shopblok-production-private` / `shopblok-production-backups`): no public access, Object Versioning enabled + noncurrent version lifecycle rule, scoped R2 API token (`BACKUP_S3_*`) restricted to the backup bucket.
- [ ] **`BACKUP_ENCRYPTION_KEY`** stored in the owner's password manager / offline vault (separate from Railway and Cloudflare).

### 4. Meilisearch rebuild drill

Meilisearch holds derived search indices only (`medusa-postgres` is the source of truth; during an outage search falls back to Postgres).

- **Upgrades:** `.railway/railway.ts` sets `MEILI_UPGRADE_DB=true` and `healthcheck: "/health"`, so minor Meilisearch upgrades migrate the LMDB store automatically before Railway routes traffic.
- **Full rebuild after volume loss or corruption:**
  1. Detach and recreate the `meilisearch-data` volume in Railway (or delete all indices via Meilisearch API using `MEILI_MASTER_KEY`).
  2. Redeploy/restart `meilisearch` and wait until `/health` answers `{"status":"available"}`.
  3. Restart `medusa` and `medusa-worker` so Medusa's Search module initializes the `product` index cleanly; within five minutes `search-locale-indexes` (and every six hours `search-drift-catchup`) rebuilds every store locale's index via a zero-downtime swap reindex (`searchModule.reindex({ index: "product" })`). To force an immediate reindex without waiting, trigger a product index reindex from Medusa Admin or `shopblok exec`.
  4. Verify localized search queries across each market (`en`, `el`, `de`, `fr`) return expected counts and zero fallback warnings in Medusa logs.

### 5. Quarterly restore drill runbook

Run once every quarter (put on the calendar alongside token renewals) and log the observed RTO/RPO:

1. **Verify latest Medusa R2 dump:** run `restore-postgres.ts --key=<latest> --verify-only` against production's backup bucket; confirm SHA-256 verification, AES-256-GCM decryption, and non-empty `pg_restore --list` TOC.
2. **Full Medusa restore into scratch Postgres 17:** spin up an isolated scratch Postgres 17 database, run `restore-postgres.ts --key=<latest> --confirm-target=<scratch_db>`, check table row counts (`product`, `order`, `customer`, `region`), confirm schema matches current migrations, then drop the scratch database and delete any local temp files.
3. **Verify Neon PITR branch restore:** in Neon Console, branch production from 1 hour ago, query `users`, `pages`, and `media` over direct TLS (`sslmode=verify-full`), then delete the temporary branch.
4. **Verify Meilisearch rebuild on staging:** wipe staging's Meilisearch volume, restart, confirm `search-locale-indexes` repopulates all locales cleanly.
5. **Confirm R2 versioning & backup cron freshness:** check `medusa-backup` Railway cron logs for green daily runs and check R2 bucket versioning rules remain active.

## After go-live

- **Releases:** a commit reaches production only after staging: fast-forward `production` to a commit that staging deployed and T116's checks passed on. Roll back as on staging (`DEPLOY.md`, "Redeploying and rolling back"): across a Payload migration, a forward fix, never Instant Rollback (D153).
- **Zero-downtime secret rotation (`GAP-02`):**
  - Dual-key secrets (`REVALIDATE_SECRET`, `STOREFRONT_SIGNING_SECRET`): run `pnpm staging:secrets --env=production --rotate=<NAME>` (passing `PREVIOUS_<NAME>` in the shell because Railway variables are sealed) to write the new primary secret **and** stage the previous active value into `<NAME>_PREVIOUS` on every verifying app. Redeploy in verifier-first order (`DEPLOY.md`, "Rotating a secret") so both old and new secrets are accepted across the rollout, then run `pnpm staging:secrets --env=production --retire=<NAME>` and redeploy once more to stop accepting the old secret.
  - **Live Stripe webhook secret (`STRIPE_WEBHOOK_SECRET`):** live Stripe keys never enter a session, so rotate in the dashboards with zero dropped webhooks:
    1. In Stripe Dashboard → Webhooks, add a second endpoint for `https://<medusa's domain>/hooks/payment/stripe_stripe` with the same four events, and copy the new `whsec_…` secret.
    2. In Railway (`production`), copy the old active signing secret into `STRIPE_WEBHOOK_SECRET_PREVIOUS` (sealed) and update `STRIPE_WEBHOOK_SECRET` (sealed) to the new secret on both `medusa` and `medusa-worker`. Redeploy `medusa` and `medusa-worker` (Medusa's dual-secret Stripe provider accepts both secrets).
    3. Verify deliveries succeed on the new endpoint, delete the old endpoint in Stripe Dashboard, delete `STRIPE_WEBHOOK_SECRET_PREVIOUS` in Railway, and redeploy once more.
  - Other generated secrets: `pnpm staging:secrets --env=production --rotate=<NAME>` (following `DEPLOY.md`, "Rotating a secret"). Other live integration keys (Stripe API key, Resend, R2) are rotated in their own dashboards, then redeployed.
- **Tokens and drills to calendar when you go live:**
  - `VERCEL_TOKEN`, the cloud environment's account token, before the expiry date you gave it (90 days covered M7);
  - the Railway project tokens for `staging` and `production`, when anyone who saw one leaves;
  - R2's Object Read & Write tokens (app + backup) and any Admin token, which you can delete once `pnpm r2:cors` has run;
  - `SENTRY_AUTH_TOKEN` (source maps) and the PostHog and Resend keys, if their dashboards show an expiry;
  - `VERCEL_AUTOMATION_BYPASS_SECRET` in GitHub's `lighthouse` environment, whenever Vercel regenerates it;
  - **Quarterly DR restore drill** (above), verifying `medusa-backup` R2 dumps, Neon PITR, R2 versioning, and Meilisearch rebuild.
- **The Firewall's rules** (`DEPLOY.md`, "Firewall"): the `/next/*` rule in Log mode for production's first week, then deny.
