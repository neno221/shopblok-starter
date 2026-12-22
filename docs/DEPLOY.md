# Deploying staging

**Not followed yet:** the deploy phase (T115, T116) is the first to follow this page, and it checks every step; until then this is the page as T114 wrote it.

Staging is M7's only deployment (D132): the storefront on Vercel, Medusa on Railway, files on Cloudflare R2. This page is how it is put together, what you set up once (G11), the order of the first deployment, and how to redeploy, roll back and rotate a secret. Names only, everywhere: no value of a secret is ever on this page, in a PR or in the chat. Production is not here; [`GO-LIVE.md`](GO-LIVE.md) walks through it.

## What it costs

An estimate from Railway's pricing page (2026-11-26) and the memory Medusa's image used in the boot test (T114), a minute after it started, and the compose stack's containers, before you create anything. Railway bills by the minute for what runs; a plan's fee counts towards that use.

| Piece                                            | At idle                                             | A month                                                                                     |
| ------------------------------------------------ | --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Medusa's server (`medusa`)                       | about 300 MB                                        | about $3.00                                                                                 |
| Medusa's worker (`medusa-worker`)                | about 270 MB                                        | about $2.70                                                                                 |
| Medusa's Postgres (`medusa-postgres`)            | about 80 to 100 MB                                  | about $0.80 to $1.00                                                                        |
| Redis                                            | about 12 MB                                         | about $0.10                                                                                 |
| Meilisearch, its 1 GB volume                     | about 30 to 100 MB                                  | about $0.30 to $1.00, and $0.15 for the volume                                              |
| CPU at idle, all services                        | a few hundredths of a vCPU                          | about $0.50 to $1.50                                                                        |
| Volumes (`medusa-postgres`, Meilisearch), egress | under 2 GB stored; staging's own traffic            | about $0.25 to $0.50                                                                        |
| **Railway, together**                            | **about 0.7 to 0.8 GB**                             | **about $8 to $10 of use, so $8 to $12 on the Hobby plan ($5 a month, $5 of use included)** |
| Neon Postgres (`aws-eu-central-1`, Payload)      | scales to zero on idle                              | $0 on Free (0.5 GB storage, built-in PgBouncer pooling + PITR; Launch for production)       |
| Vercel                                           |                                                     | $0 on Hobby (non-commercial use only; the live shop needs Pro, $20 a seat, `GO-LIVE.md`)    |
| Cloudflare R2                                    | well inside the free tier (10 GB, a million writes) | $0                                                                                          |

Railway's prices: RAM $10 per GB a month, CPU $20 per vCPU a month, egress $0.05 per GB, volumes $0.15 per GB a month. Under T116's checks (Lighthouse and Playwright against staging for a few hours a run), the services might use twice the memory and two vCPU for those hours: about 10 hours of that adds $0.70 or so (0.9 GB more at $0.014 a GB-hour, two vCPU at $0.027 a vCPU-hour), so a month with T116's runs stays inside $9 to $14. A large catalog raises the memory for good, and with it the cost; stopping staging's services when M7 does not need them stops the use (the volumes stay, and are billed). The figures come from the stack's own containers (`docker stats` in `apps/backend/docker/boot-test.sh`), so treat them as a floor until T115 reads Railway's own metrics.

## What runs where

```text
                       the internet
   ┌──────────────────────────┼────────────────────────────────────────────┐
   │ public                   │                                            │
   │   Vercel (fra1)                   Railway, EU West (Amsterdam)        │
   │   ┌─────────────────────┐         ┌──────────────────────────────┐    │
   │   │ storefront + Payload │──HTTPS─▶│ medusa (HTTP server, /health,│    │
   │   │ Production = staging │         │ store API, Admin, webhooks)  │    │
   │   │ previews (protected) │         └──────────────┬───────────────┘    │
   │   └──────────┬──────────┘                        │                     │
   │              │ TLS (sslmode=verify-full,         │                     │
   │              │ ISRG Root X1), PgBouncer          │                     │
   │   ┌──────────▼──────────┐   R2: shopblok-staging (public, r2.dev)      │
   │   │ Neon Postgres       │       shopblok-staging-private (signed only) │
   │   │ (aws-eu-central-1)  │                        │                     │
   │   └─────────────────────┘                        │                     │
   ├──────────────────────────────────────────────────┼─────────────────────┤
   │ private: Railway's network only (no public address, zero TCP proxies)  │
   │      medusa-worker (jobs, subscribers; no domain)                      │
   │      medusa-postgres     redis     meilisearch (+ volume)              │
   └─────────────────────────────────────────────────────────────────────────┘
```

- **Public:** Vercel's deployments; Medusa's HTTP server, the one Railway service with a domain; Neon Postgres (`aws-eu-central-1`), reached only with `sslmode=verify-full` (`doctor`'s `payload-database-tls` check refuses anything weaker on a deployment); R2's public bucket.
- **Private:** **every** Railway data store (`medusa-postgres`, `redis`, `meilisearch`) and `medusa-worker` — zero public `tcpProxies`, zero public domains. The worker still listens on its port (Medusa starts an HTTP server in worker mode too) but has no domain, so nothing outside Railway's WireGuard network reaches it.
- **Who calls whom:** the shop's server calls Medusa (the browser never does, so CORS is a fence, D136, 5); Medusa calls Payload's API at the storefront's address (`PAYLOAD_SERVER_URL`); the worker calls Payload's job runner every minute with `CRON_SECRET` (D148, 1); Stripe calls Medusa's webhook.
- **The config is in the repo** (D135): `.railway/railway.ts` (Railway's services, their build, start, predeploy, health check, restart policy and variables), `apps/backend/Dockerfile` (one image for the server, the worker and the one-off commands), `apps/storefront/vercel.json` with `scripts/vercel-build.sh` and `scripts/vercel-ignore.sh`.

## Where the platforms differ from the plan

T114 read Railway's and Vercel's docs (2026-11-26) before building. Where they differ from D132 to D136 (updated by M9 D172 / T131), the platform wins, and this is what changed:

1. **Railway's config as code is retired.** D135 named `apps/backend/railway.json`; Railway deprecated Config as Code: new services cannot use it, and existing files stop being read on 2026-12-01. Its replacement, Infrastructure as Code, describes the whole environment in one TypeScript file, `.railway/railway.ts` (the `railway` package, 3.17.0), applied with `railway config plan` and `railway config apply`. The file supports `staging` (`main`) and `production` (`production` branch) and throws for any other environment, and every secret (and `*_PREVIOUS` rotation variable) in it is `preserve()`d: it keeps what `pnpm staging:secrets` set, and a plan never shows a value.
2. **pnpm 12 needs neither `inject-workspace-packages` nor `--legacy`** (D135 expected one of them, from pnpm 10): `pnpm deploy --prod` copies the backend with its workspace packages as plain files from the shared lockfile. No `.npmrc` was added.
3. **Railway's API cannot seal a variable.** D134 asked for sealed variables "if Railway has them": Railway has them, but only its dashboard seals (a variable's menu → Seal), and a sealed value can never be read back or un-sealed (GraphQL returns `null` for its value). `pnpm staging:secrets` writes the secrets through the API, treats sealed `null` keys as present on reruns, and you seal new variables once afterwards (G11, step 7). Vercel's sensitive type is now called **Secret** (write-only after saving, and allowed in Development too); the script writes Secrets, and the fingerprints and `NEXT_PUBLIC_*` values as readable Config variables (an earlier Secret of those is removed and written again).
4. **Payload's database runs on Neon Postgres (D172, `SEC-09`), not Railway.** Keeping a public Railway TCP proxy for `payload-postgres` meant Railway's self-signed certificates required `sslmode=require&uselibpqcompat=true`. Moving Payload Postgres to **Neon** (`aws-eu-central-1` Frankfurt, paired with Vercel `fra1`) keeps every Railway store 100% private on WireGuard, adds built-in PgBouncer pooling and PITR, and uses Let's Encrypt certificates verified against ISRG Root X1. `PAYLOAD_DATABASE_URL` therefore enforces `sslmode=verify-full` with zero `uselibpqcompat` and zero `sslrootcert` pinning; `doctor` errors on anything weaker. Because Neon's built-in PgBouncer rejects startup `options=-c jit=off`, `apps/storefront/src/payload.config.ts` (`payloadPoolOptions`) omits `options` on pooled URIs (`-pooler.` host, port `6432`/`6543`, or `pgbouncer=true`) — disable JIT on the Neon role once via `ALTER ROLE <role> SET jit = off;` — while keeping `options: "-c jit=off"` for local/direct connections.
5. **The worker answers HTTP.** D132's "no HTTP traffic" holds because the worker has no domain, not because it stops listening: Medusa starts its server in worker mode as well (which lets `.railway/railway.ts` guard deploys with `healthcheck: "/health"`). And it logs each job it registers only at the debug level, so CI's boot test runs the worker with `LOG_LEVEL=debug` to count them.
6. **The build goes through turbo for the packages only.** D135's "build command through turbo": turbo's strict env mode gives `next build` only the variables the `turbo.json` files list, and a deployment's prerender reads more (the secrets, the integrations' keys); and Vercel's remote cache could replay a build made with another deployment's data. So the workspace packages build through turbo, and `next build` runs on its own.
7. **Railway's start command replaces the image's entry point** (exec form), so `railway.ts` gives the full path, `/usr/local/bin/shopblok start` and `… predeploy`.
8. **Railway's region** is `europe-west4-drams3a` (EU West, Amsterdam). Vercel's functions run in `fra1` (Frankfurt), paired directly with Neon `aws-eu-central-1` (Frankfurt).
9. **Railway waits for CI** before it deploys `main` (`checkSuites`), so the `deploy-config` job's boot test gates Medusa's deployments.

## Railway

`.railway/railway.ts` describes both `staging` and `production` Railway environments, applied from a session or your PC with the Railway CLI linked to the target environment:

```bash
railway link            # the target project (staging or separate production project) and environment
railway config plan     # reads only: what would change
railway config apply    # after reading the plan
```

| Service           | What                                                                                                                                                                                                                                                                                                            | Network                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `medusa`          | Medusa's HTTP server, from `apps/backend/Dockerfile`; predeploy `shopblok predeploy` (migrations, then the seed's Medusa half while `SEED_ON_DEPLOY=medusa`, then `doctor --app=backend --strict --online`, then the commit's mark in `schema-gate.mjs`); health check `/health`; restart on failure (10 tries) | public domain (generate one, G11) |
| `medusa-worker`   | the same image, `MEDUSA_WORKER_MODE=worker`, `DISABLE_MEDUSA_ADMIN=true`; predeploy `shopblok predeploy-worker` (waits for the server's migrations of the same commit); health check `/health`                                                                                                                  | private                           |
| `medusa-postgres` | Postgres 17 with TLS, Medusa's data                                                                                                                                                                                                                                                                             | private: **no TCP proxy**         |
| `redis`           | Redis                                                                                                                                                                                                                                                                                                           | private: **no TCP proxy**         |
| `meilisearch`     | Meilisearch v1.56.2, `/meili_data` on the `meilisearch-data` volume (1 GB); health check `/health`; `MEILI_UPGRADE_DB=true` for automatic DB upgrades                                                                                                                                                           | private: **no TCP proxy**         |
| `medusa-backup`   | (`production` only) daily cron (`0 3 * * *` UTC) from `infra/backup/Dockerfile`, running encrypted `pg_dump` to private R2 (`GO-LIVE.md`, "Backups, PITR and disaster recovery")                                                                                                                                | private: **no TCP proxy**         |

Builds watch the files the image is built from (`WATCH_PATTERNS` in `railway.ts`, the same list as `.dockerignore`): a storefront-only push builds nothing on Railway.

### Medusa's database

Medusa reaches `medusa-postgres` over Railway's private network (`${{medusa-postgres.DATABASE_URL}}`). Medusa turns TLS on for every database address that is not `localhost` unless it says `sslmode=disable`, with the certificate not verified; Railway's Postgres serves TLS, so that works as it is. (The compose stack's Postgres has no TLS, which is why CI's boot test adds `sslmode=disable`.) The template may give a new Postgres a TCP proxy: check `medusa-postgres`'s Settings → Networking, and remove any proxy there (G11, step 1).

### Payload's database (Neon)

Payload's Postgres lives in **Neon** (`aws-eu-central-1` Frankfurt, paired with Vercel `fra1`), with built-in PgBouncer pooling and PITR enabled. Neon provides two connection strings per branch:

- **Pooled URI (`-pooler.eu-central-1.aws.neon.tech`):** used for `STAGING_PAYLOAD_DATABASE_URL` / `PAYLOAD_DATABASE_URL` on Vercel (build and serverless function instances). `pnpm staging:secrets` reads `STAGING_PAYLOAD_DATABASE_URL` (or `DATABASE_URI` on staging; `PRODUCTION_PAYLOAD_DATABASE_URL` on production), refuses local hosts, sets `sslmode=verify-full` (stripping `uselibpqcompat` and `sslrootcert`), and writes it to Vercel as a Secret.
- **Direct / unpooled URI (no `-pooler.`):** optionally set `STAGING_PAYLOAD_DATABASE_URL_DIRECT` / `PRODUCTION_PAYLOAD_DATABASE_URL_DIRECT` (written as `PAYLOAD_DATABASE_URL_DIRECT` on Vercel) so `apps/storefront/scripts/locked-migrate.mjs` acquires its session-level `pg_advisory_lock` directly outside PgBouncer. Also keep it in your password manager for manual `psql`, `pg_dump`, or `ALTER ROLE <role> SET jit = off;`.

On Vercel the pool holds at most 3 connections with a 5-second idle timeout, and `attachDatabasePool` keeps a function alive until its idle connections close (D136, 4).

## Vercel

`apps/storefront/vercel.json`: the framework (Next.js), the region (`fra1`), the install (`pnpm install --frozen-lockfile` for the storefront, the scripts and what they use, about half the workspace, never Medusa), the ignored build step and the build command.

- **Ignored build step** (`scripts/vercel-ignore.sh`): a commit is built when it changes the storefront, a workspace package it uses or `@shopblok/scripts`, by turbo's package graph (`turbo query affected`, the lockfile and the root's files included), against the last deployment of the branch. A docs-only or Medusa-only push builds nothing; any doubt (no earlier deployment, a commit the shallow clone lacks, turbo failing) builds.
- **Build** (`scripts/vercel-build.sh`): `doctor --app=storefront --strict` (with `--online` on Production), the workspace packages through turbo, then on Production only `node scripts/locked-migrate.mjs` (which acquires a Postgres `pg_advisory_lock` via `PAYLOAD_DATABASE_URL_DIRECT` / `DATABASE_URL_UNPOOLED` or `PAYLOAD_DATABASE_URL` with `sslmode=verify-full` so simultaneous Vercel builds serialize instead of racing `payload migrate`, releasing cleanly on exit or failing fast on lock timeout) and, while `SEED_ON_BUILD=payload`, the seed's Payload half, then `next build`. The packages build before the migration, so a build that cannot make them stops with the schema unchanged. A preview never migrates staging's database (D136, 2): a branch with a new migration is checked in CI, not on a preview.
- **Addresses:** without `NEXT_PUBLIC_BASE_URL`, the base address (and Payload's `serverURL`, its CSRF origin) is `https://$VERCEL_PROJECT_PRODUCTION_URL` on Production and `https://$VERCEL_BRANCH_URL` on a preview. Set `NEXT_PUBLIC_BASE_URL` once staging or the shop has a domain of its own.
- **Deployment protection:** previews stay protected. The proxy's own fetches to its origin (`/next/markets`, `/next/redirects`) send `x-vercel-protection-bypass` with `VERCEL_AUTOMATION_BYPASS_SECRET`, which Vercel puts into the deployments once "Protection Bypass for Automation" is generated; never to another origin.
- **No first-user form:** with `DEPLOY_ENV` or `VERCEL_ENV` set, `/admin/create-first-user` and `/api/users/first-register` answer 403, and Payload refuses a first user made any other way; the deploy seed makes the first admin (D136, 6).

## G11: what you set up once

About an hour, before T115. The thread asks for nothing that only you can give, apart from these.

1. **Railway.** Sign up and add a payment method. Create a project, and an environment named `staging` in **EU West (Amsterdam)**. Link it from a session or your PC (`railway link`), read `railway config plan` and run `railway config apply`: that makes the five resources above. Then:
   - `medusa`: Settings → Networking → **Generate Domain** (its `*.up.railway.app` address); this is Medusa's public address.
   - `medusa-postgres`, `redis`, `meilisearch`, `medusa-worker`: check each has **no** public domain and **no** TCP proxy (`.railway/railway.ts` defines zero `tcpProxies`); remove any a template added.
   - **Shared variables** (the environment's Settings → Shared Variables): `STOREFRONT_URL`, the storefront's Production address (`https://<project>.vercel.app`, from step 3), and `STOREFRONT_PREVIEW_ORIGINS`, one pattern in Medusa's CORS syntax (a JavaScript regular expression between slashes, no comma in it) for the previews and the Swiss alias, for example `/^https:\/\/(<project>-ch|<project>-[a-z0-9-]+-<team>)\.vercel\.app$/`, with your project's name and your team's slug.
   - Project Settings → Tokens: a **project token for `staging`**, into the cloud environment's secrets as `RAILWAY_TOKEN`; the project's id into its variables as `STAGING_RAILWAY_PROJECT_ID`.
2. **Neon.** Create a Neon project in **`aws-eu-central-1` (Frankfurt)** with PITR / branch history enabled. In Neon's SQL Editor (or `psql` over the **direct / unpooled** connection string), run `ALTER ROLE <role> SET jit = off;` so JIT stays disabled on pooled queries without startup options. Copy the **pooled** (`-pooler.`) URI with `sslmode=verify-full` into the cloud environment's secrets as `STAGING_PAYLOAD_DATABASE_URL` (for `pnpm staging:secrets`), and keep the direct URI in your password manager for manual migrations or `pg_dump`.
3. **Vercel.** Install Vercel's GitHub app on `neno221/shopblok-starter` and import it as a new project with the root directory **`apps/storefront`** (leave "Include files outside the root directory" on: the build runs `scripts/doctor.ts` from the repo root). Keep **Git fork protection** on (Settings → Git). The project's id goes into the cloud environment's variables as `STAGING_VERCEL_PROJECT_ID`. An **account token** scoped to your team, with an expiry date (90 days covers M7), goes into its secrets as `VERCEL_TOKEN`. Under Deployment Protection, generate **Protection Bypass for Automation** and copy it into a GitHub **environment** named `lighthouse` (Settings → Environments → New environment, with yourself as a **required reviewer**), as its secret `VERCEL_AUTOMATION_BYPASS_SECRET`, not a repository secret: on a deployment's status GitHub runs the deployed commit's workflow files with the repository's secrets, and a fork's pull request writes those, so the reviewer's click is what lets a run read it (T113, PR 157 review, item 3). Each Lighthouse run then waits for that click. Add the repository variable `LHCI_BYPASS_PATTERN` (Settings → Variables), a regular expression for this project's preview hosts, such as `shopblok-starter-[a-z0-9]+-<team>\.vercel\.app`, and `LHCI_BYPASS_HOSTS` with staging's own `*.vercel.app` host, so a dispatch sends the secret to no other host. When you authorize a fork's pull request in Vercel (fork protection asks you), check first that it changes nothing under `.github/` and neither `lighthouserc.cjs` nor `lighthouse-bypass.cjs`: authorizing it runs that commit's workflows with the repository's secrets. Add the Swiss alias as a second domain (`<project>-ch.vercel.app`, §0, 3e).
4. **Cloudflare R2.** The buckets `shopblok-staging` (its `r2.dev` URL on) and `shopblok-staging-private` (no public access), and one Object Read & Write token for both, into the cloud environment as `STAGING_S3_ACCESS_KEY_ID` and `STAGING_S3_SECRET_ACCESS_KEY` (secrets) and `STAGING_S3_ENDPOINT`, `STAGING_S3_BUCKET`, `STAGING_S3_PRIVATE_BUCKET`, `STAGING_S3_PUBLIC_URL` (variables; optionally `STAGING_S3_REGION`). Then `pnpm r2:cors` with an Admin token in the shell, for staging's two origins (SETUP's "Turning on R2"). (For production custom domains, [`GO-LIVE.md`](GO-LIVE.md) step 7 adds `X-Content-Type-Options: nosniff` via a Cloudflare Response Header Transform Rule.)
5. **Stripe, Sentry, PostHog:** nothing new. `pnpm staging:secrets` copies the keys the cloud environment holds (including optional keys when present) and creates Stripe's webhook endpoint for Medusa's address.
6. **The plain variables**, on each platform (the table below, "yours"): on Vercel, `DEPLOY_ENV=staging` (Production and Preview), `SENTRY_ENVIRONMENT=staging`, `CSP_MODE=report-only`, `DESIGN_SYSTEM_ENABLED=true`, `MEDUSA_BACKEND_URL` (Medusa's public address), `E2E_TEST_ROUTES=true` on Preview only (plus `E2E_ROUTES_SECRET` if E2E routes are enabled); and the seed's (the first deployment, below).
7. **After `pnpm staging:secrets` has run once:** in Railway's dashboard, **seal** each secret/integration variable it set on `medusa`, `medusa-worker` and `meilisearch` (a variable's menu → Seal): the generated secrets, the integrations' keys and `STRIPE_WEBHOOK_SECRET`. A sealed value reaches builds and deployments (`null` in Railway's API, which reruns treat as present) but never the dashboard or the API again. (Leave `SHOPBLOK_SECRET_FINGERPRINTS` unsealed; it is no secret.) Rotate before sealing or verify rotation updates the sealed value when needed.

## Every variable

By name only, never a value. "generated" and "copied" are `pnpm staging:secrets`'s, "config" is `railway.ts`'s or Vercel's own, "yours" are set once in G11, and "first deployment" are removed after it. `pnpm bootstrap --deployment` prints the same list; its source is `scripts/lib/deploy-variables.ts`, which a test holds to `railway.ts`.

| Railway (`medusa`, `medusa-worker`)  | Set by           | What it holds                                                                                                                |
| ------------------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                           | config           | production                                                                                                                   |
| `DEPLOY_ENV`                         | config           | staging (D133)                                                                                                               |
| `PORT`                               | config           | 9000                                                                                                                         |
| `DATABASE_URL`                       | config           | a reference to Medusa's Postgres, private                                                                                    |
| `REDIS_URL`                          | config           | a reference to Redis, private                                                                                                |
| `MEDUSA_FF_CACHING`                  | config           | true: Medusa's caching module on that Redis (D149, T112)                                                                     |
| `MEILISEARCH_HOST`                   | config           | Meilisearch's private address                                                                                                |
| `MEDUSA_BACKEND_URL`                 | config           | the server's public address                                                                                                  |
| `STOREFRONT_URL`                     | config           | from the shared variable of the same name                                                                                    |
| `STORE_CORS`                         | config           | the storefront's address and its previews' pattern                                                                           |
| `ADMIN_CORS`                         | config           | the server's public address                                                                                                  |
| `AUTH_CORS`                          | config           | the storefront's, its previews' and the server's                                                                             |
| `PAYLOAD_SERVER_URL`                 | config           | the storefront's address (Payload lives there)                                                                               |
| `PAYLOAD_USER_COLLECTION`            | config           | integrations                                                                                                                 |
| `SENTRY_ENVIRONMENT`                 | config           | staging                                                                                                                      |
| `MEDUSA_WORKER_MODE`                 | config           | server on `medusa`, worker on `medusa-worker` (D132)                                                                         |
| `DISABLE_MEDUSA_ADMIN`               | config           | true on the worker only                                                                                                      |
| `STOREFRONT_URL`                     | yours (G11)      | shared variable: the storefront's Production address                                                                         |
| `STOREFRONT_PREVIEW_ORIGINS`         | yours (G11)      | shared variable: the previews' addresses as a Medusa pattern, `/regex/` (staging only; production uses `STOREFRONT_ORIGINS`) |
| `JWT_SECRET`                         | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                         |
| `COOKIE_SECRET`                      | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                         |
| `PAYLOAD_API_KEY`                    | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                         |
| `REVALIDATE_SECRET`                  | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                         |
| `STOREFRONT_SIGNING_SECRET`          | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                         |
| `STOREFRONT_SIGNING_SECRET_PREVIOUS` | generated (opt.) | temporary previous active signing secret during zero-downtime `--rotate` until `--retire`                                    |
| `CRON_SECRET`                        | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                         |
| `AUTH_MFA_ENCRYPTION_KEY`            | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                         |
| `MEILISEARCH_API_KEY`                | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                         |
| `SHOPBLOK_SECRET_FINGERPRINTS`       | generated        | the secrets' fingerprints, which doctor compares (D134)                                                                      |
| `STRIPE_API_KEY`                     | copied           | the integration's test key, from the session                                                                                 |
| `STRIPE_WEBHOOK_SECRET`              | copied           | the webhook's signing secret, from Stripe (`pnpm staging:secrets` finds the webhook by URL)                                  |
| `STRIPE_WEBHOOK_SECRET_PREVIOUS`     | copied (opt.)    | temporary previous Stripe webhook secret during zero-downtime rotation until `--retire`                                      |
| `RESEND_API_KEY`                     | copied           | the integration's test key, from the session                                                                                 |
| `RESEND_FROM_EMAIL`                  | copied           | the integration's test key, from the session                                                                                 |
| `POSTHOG_EVENTS_API_KEY`             | copied           | the integration's key or optional setting, from the session                                                                  |
| `POSTHOG_HOST`                       | copied (opt.)    | the integration's key or optional setting, from the session                                                                  |
| `SENTRY_DSN`                         | copied           | the integration's key or optional setting, from the session                                                                  |
| `SENTRY_TRACES_SAMPLE_RATE`          | copied (opt.)    | the integration's key or optional setting, from the session                                                                  |
| `SENTRY_RELEASE`                     | copied (opt.)    | the integration's key or optional setting, from the session                                                                  |
| `S3_ENDPOINT`                        | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                           |
| `S3_ACCESS_KEY_ID`                   | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                           |
| `S3_SECRET_ACCESS_KEY`               | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                           |
| `S3_BUCKET`                          | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                           |
| `S3_PUBLIC_URL`                      | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                           |
| `S3_PRIVATE_BUCKET`                  | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                           |
| `S3_REGION`                          | copied (opt.)    | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                           |
| `SEED_ON_DEPLOY`                     | first deployment | `medusa` on the server for the first deployment, then removed                                                                |
| `SEED_DEMO`                          | first deployment | `true`: the demo catalog with the Medusa half (staging only; refused on production)                                          |
| `SEED_ADMIN_EMAIL`                   | first deployment | who gets Medusa Admin's invite                                                                                               |

| Vercel (Production, Preview)         | Set by           | What it holds                                                                                                                           |
| ------------------------------------ | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `VERCEL_ENV`                         | config           | Vercel's: production or preview                                                                                                         |
| `VERCEL_PROJECT_PRODUCTION_URL`      | config           | Vercel's: the base address on Production (D136)                                                                                         |
| `VERCEL_BRANCH_URL`                  | config           | Vercel's: a preview's base address                                                                                                      |
| `VERCEL_URL`                         | config           | Vercel's: the deployment's own address                                                                                                  |
| `VERCEL_AUTOMATION_BYPASS_SECRET`    | config           | Vercel's, once Protection Bypass for Automation is on: the proxy's self-fetch                                                           |
| `DEPLOY_ENV`                         | yours (G11)      | staging, on Production and Preview (D133)                                                                                               |
| `SENTRY_ENVIRONMENT`                 | yours (G11)      | staging                                                                                                                                 |
| `MEDUSA_BACKEND_URL`                 | yours (G11)      | Medusa's public address on Railway                                                                                                      |
| `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` | yours (G11)      | from the Medusa seed's result line (public)                                                                                             |
| `CSP_MODE`                           | yours (G11)      | report-only on staging for its first week (D140)                                                                                        |
| `CSP_REPORT_ONLY_UNTIL`              | yours (opt.)     | `YYYY-MM-DD` UTC expiry required on production while `CSP_MODE=report-only` (max 30 days ahead; `GO-LIVE.md` step 10)                   |
| `DESIGN_SYSTEM_ENABLED`              | yours (G11)      | true on staging, behind the staff gate (D148, 4)                                                                                        |
| `E2E_TEST_ROUTES`                    | yours (G11)      | true on Preview only (T116), never on Production                                                                                        |
| `PAYLOAD_SECRET`                     | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                                    |
| `PAYLOAD_API_KEY`                    | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                                    |
| `REVALIDATE_SECRET`                  | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                                    |
| `REVALIDATE_SECRET_PREVIOUS`         | generated (opt.) | temporary previous active revalidate secret during zero-downtime `--rotate` until `--retire`                                            |
| `STOREFRONT_SIGNING_SECRET`          | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                                    |
| `STOREFRONT_SIGNING_SECRET_PREVIOUS` | generated (opt.) | temporary previous active signing secret during zero-downtime `--rotate` until `--retire`                                               |
| `PREVIEW_SECRET`                     | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                                    |
| `CRON_SECRET`                        | generated        | generated and fingerprinted (`pnpm staging:secrets`)                                                                                    |
| `SHOPBLOK_SECRET_FINGERPRINTS`       | generated        | the secrets' fingerprints, which doctor compares (D134)                                                                                 |
| `PAYLOAD_DATABASE_URL`               | copied           | Neon Payload Postgres (`aws-eu-central-1`, pooled, `sslmode=verify-full`), from `STAGING_PAYLOAD_DATABASE_URL` (`pnpm staging:secrets`) |
| `PAYLOAD_DATABASE_URL_DIRECT`        | copied (opt.)    | Neon Payload Postgres direct/unpooled URI (`sslmode=verify-full`) preferred by `locked-migrate.mjs` for `pg_advisory_lock`              |
| `NEXT_PUBLIC_STRIPE_KEY`             | copied           | the integration's key or optional setting, from the session                                                                             |
| `RESEND_API_KEY`                     | copied           | the integration's key or optional setting, from the session                                                                             |
| `RESEND_FROM_EMAIL`                  | copied           | the integration's key or optional setting, from the session                                                                             |
| `RESEND_NEWSLETTER_SEGMENT_ID`       | copied (opt.)    | the integration's key or optional setting, from the session                                                                             |
| `NEXT_PUBLIC_POSTHOG_KEY`            | copied           | the integration's key or optional setting, from the session                                                                             |
| `NEXT_PUBLIC_POSTHOG_HOST`           | copied (opt.)    | the integration's key or optional setting, from the session                                                                             |
| `NEXT_PUBLIC_SENTRY_DSN`             | copied           | the integration's key or optional setting, from the session                                                                             |
| `SENTRY_TRACES_SAMPLE_RATE`          | copied (opt.)    | the integration's key or optional setting, from the session                                                                             |
| `SENTRY_RELEASE`                     | copied (opt.)    | the integration's key or optional setting, from the session                                                                             |
| `SENTRY_AUTH_TOKEN`                  | copied (opt.)    | the integration's key or optional setting, from the session                                                                             |
| `SENTRY_ORG`                         | copied (opt.)    | the integration's key or optional setting, from the session                                                                             |
| `SENTRY_PROJECT`                     | copied (opt.)    | the integration's key or optional setting, from the session                                                                             |
| `S3_ENDPOINT`                        | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                                      |
| `S3_ACCESS_KEY_ID`                   | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                                      |
| `S3_SECRET_ACCESS_KEY`               | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                                      |
| `S3_BUCKET`                          | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                                      |
| `S3_PUBLIC_URL`                      | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                                      |
| `S3_PRIVATE_BUCKET`                  | copied           | staging's R2 buckets and region, from the session's `STAGING_S3_*` (Payload's CSV files, D148)                                          |
| `S3_REGION`                          | copied (opt.)    | staging's R2 buckets and region, from the session's `STAGING_S3_*`                                                                      |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`     | copied           | the integration's key or optional setting, from the session                                                                             |
| `TURNSTILE_SECRET_KEY`               | copied           | the integration's key or optional setting, from the session                                                                             |
| `SEED_ON_BUILD`                      | first deployment | `payload` on Production for the first deployment, then removed                                                                          |
| `SEED_ADMIN_EMAIL`                   | first deployment | who gets Payload's first admin and its reset e-mail                                                                                     |

`MEILI_MASTER_KEY` (the `meilisearch` service) is generated with Medusa's `MEILISEARCH_API_KEY`: one value, two names. The integrations' keys a session lacks are reported as missing, and that integration stays on its fallback (SPEC §10). **CORS, in Medusa's syntax:** a comma-separated list of origins, where an entry between slashes is a regular expression: on staging `STORE_CORS` is `${{shared.STOREFRONT_URL}},${{shared.STOREFRONT_PREVIEW_ORIGINS}}`, `AUTH_CORS` the same plus Medusa's own address, `ADMIN_CORS` Medusa's own address only (on production `STORE_CORS` and `AUTH_CORS` use `${{shared.STOREFRONT_ORIGINS}}` without previews). Each entry is an exact `https` origin as a browser sends it (no path, no trailing slash) or a pattern that holds the whole origin (`^` first, `$` last, no `|` outside a group); on a deployment `doctor --app=backend` reads the three lists as Medusa 2.23 does and fails on anything else, or on a list that lets in a foreign origin (T109, `scripts/lib/cors-check.ts`). Express's `trust proxy` is Medusa's own, one hop, which is Railway's proxy: Medusa sets it itself and offers no option (T109's test pins it). **Medusa Admin's two-factor sign-in:** each admin turns it on under their profile in Medusa Admin (TOTP, then recovery codes); Medusa 2.23 cannot require it for every admin, so the first admin does it before staging is shared. `AUTH_MFA_ENCRYPTION_KEY` is set once by `pnpm staging:secrets` and never rotated without `--force`: a new key locks every admin out of their codes.

## The first deployment

In this order; each step's check is the next step's precondition.

1. **`pnpm staging:secrets`** in a cloud session with G11's names (`--dry-run` first: it prints what it would set, by name). It refuses any project but the two named, any Railway environment other than `staging`, and any local Postgres host in `STAGING_PAYLOAD_DATABASE_URL`, before its first write. Then seal new Railway variables (G11, step 7).
2. **The seed's variables:** `SEED_ADMIN_EMAIL` in both apps (your Resend account's own address while staging has no verified domain: Resend delivers only to it), `SEED_ON_DEPLOY=medusa` and `SEED_DEMO=true` on `medusa`, `SEED_ON_BUILD=payload` on Vercel's Production.
3. **Medusa's server and worker:** deploy `medusa` (Railway's dashboard, or a push to `main`). Its predeploy migrates, runs the seed's Medusa half while `SEED_ON_DEPLOY=medusa` is set (the markets, Stripe on the regions, the demo catalog and the search index, and Medusa Admin's invite for `SEED_ADMIN_EMAIL` — the e-mail carries the only copy of its token; the deploy log ends with `{"seedStaging":{…,"publishableKey":"pk_…"}}`, the store's public publishable key), runs `doctor --app=backend --strict --online` (Payload not answering yet, or Vercel's 404 before its first deployment, is a note, not an error), and marks the commit in `schema-gate.mjs` only once those pass. The worker's predeploy waits for that mark, then starts.
4. **`NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`** on Vercel (Production and Preview), from that line.
5. **Vercel's first Production deployment** (a push to `main`, or Redeploy): `doctor --app=storefront --strict --online`, the workspace packages, `node scripts/locked-migrate.mjs` (`payload migrate` under Postgres `pg_advisory_lock`), and the seed's Payload half: on an empty `users` table only, the first admin for `SEED_ADMIN_EMAIL` with a random password nobody sees, and Payload's reset e-mail to that address (the link lasts 72 hours; Payload's "Forgot password?" on `/admin/login` sends another); the `integrations` user with `PAYLOAD_API_KEY`; the demo's content. If the e-mail cannot be sent, the admin is removed again and the build fails, so no deployment answers with a `users` table only a lost e-mail could open.
6. **Your two e-mails:** set your Payload password from the reset link and accept Medusa Admin's invite. Note: the Payload seed (`SEED_ON_BUILD=payload`) also creates the four-language `"How we check reviews"` policy page (`site-settings.reviewsPolicy`, D160), and `SEED_DEMO=true` adds 12 demo reviewers, 12 `metadata.demo` orders, and 26 product reviews (D158). Then **remove `SEED_ON_BUILD`, `SEED_ON_DEPLOY` and `SEED_DEMO`**; the next deployments seed nothing (a repeat would change nothing either: every step is idempotent).
7. **R2's CORS** (`pnpm r2:cors`, G11 step 4), **Stripe's domains** (`pnpm stripe:domains` for the two addresses — which covers the checkout express rail, cart-page summary, and PDP buy now domains, D166 — T115), and the **search index**: the demo seed reindexed it, and the worker's `search-locale-indexes` job builds each locale's index within five minutes.

## Redeploying and rolling back

- **Railway:** a push to `main` that changes the image's files redeploys both Medusa services once CI's checks pass; the dashboard's Redeploy reruns the last build; a variable change is staged and deploys with the next deployment. Roll back from a service's Deployments tab (a previous deployment → Rollback). A rollback across a **Medusa migration** runs old code on the migrated schema: Medusa's migrations are additive, so it usually works, but check the release notes, and prefer a forward fix.
- **Vercel:** every push to `main` is a Production deployment (unless the ignored build step skips it); Instant Rollback promotes an earlier one. **A rollback across a Payload migration is a forward fix** (D153): Instant Rollback runs the old code on the migrated schema and never runs a down migration, so revert the change on `main` instead and let the next build go forward.
- **Migrations must suit the code before them.** Both platforms migrate before the new code answers, and the old code keeps answering until then: Vercel's previous Production deployment while `next build` runs (and for good if it fails after `payload migrate`), Medusa's previous server while its predeploy runs. So a migration on `main` only adds (a new column nullable or with a default, a new table); a rename or a removal goes in two pushes: first the code stops using it, then a later migration removes it (expand, then contract).
- **Medusa's worker follows the server's migrations.** Its predeploy (`shopblok predeploy-worker`) waits until the server's predeploy has finished migrating, seeding (when set), and passing `doctor` for the same commit (`apps/backend/docker/schema-gate.mjs` marks each one in Medusa's database at the end of `predeploy`), for up to 14 minutes; if the server's predeploy fails, the worker's fails too and the running worker stays. A rollback to an earlier commit passes at once, since that commit was marked when it deployed.
- **Both apps together** when a change spans them (a shared secret, an API both use): deploy Medusa first, then Vercel (or verifier first during zero-downtime dual-key rotation, below).

## Rotating a secret

`pnpm staging:secrets [--env=staging|production] --rotate=<NAME>` rotates one secret and updates `SHOPBLOK_SECRET_FINGERPRINTS` without triggering a redeploy; then redeploy in the order printed.

### Zero-downtime dual-key rotation (`GAP-02`)

Three high-traffic secrets support secondary `<NAME>_PREVIOUS` verifiers so neither app drops signed requests or webhooks while the other redeploys:

| Secret                      | Secondary verifier(s)                                                                | Redeploy order before `--retire`                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `REVALIDATE_SECRET`         | Vercel (`REVALIDATE_SECRET_PREVIOUS`)                                                | Vercel's Production first (verifier), then Medusa's server and worker (sender)                                                                                        |
| `STOREFRONT_SIGNING_SECRET` | Railway `medusa` + `medusa-worker` and Vercel (`STOREFRONT_SIGNING_SECRET_PREVIOUS`) | Medusa's server and worker first (verifier), then Vercel's Production (signer)                                                                                        |
| `STRIPE_WEBHOOK_SECRET`     | Railway `medusa` + `medusa-worker` (`STRIPE_WEBHOOK_SECRET_PREVIOUS`)                | Medusa's server and worker (staging: `--rotate=STRIPE_WEBHOOK_SECRET` keeps the old endpoint alive until `--retire`; production: dashboard procedure in `GO-LIVE.md`) |

1. **Stage rotation:** run `pnpm staging:secrets [--env=production] --rotate=<NAME>`. If `<NAME>` is sealed on Railway (`null` in GraphQL), pass the currently active value via `PREVIOUS_<NAME>` in the shell (never a file) so the script verifies its active fingerprint and writes `<NAME>_PREVIOUS` cleanly; pass `--force` only if you explicitly want an in-place cutover without `<NAME>_PREVIOUS`.
2. **Redeploy:** redeploy the apps in the verifier-first order above (every verifier accepts both primary and `*_PREVIOUS` via constant-time `timingSafeEqual`). Seal any newly written Railway variable afterwards.
3. **Retire old secret:** once both apps run on the new primary secret, run `pnpm staging:secrets [--env=production] --retire=<NAME>` (supports `--dry-run`) to delete `<NAME>_PREVIOUS`, drop its fingerprint, and (for staging `STRIPE_WEBHOOK_SECRET`) remove the older Stripe webhook endpoint; then redeploy once more to stop accepting the old secret.

### Other secrets (D134)

| Rule                | Secrets                             | What happens                                                                                                                                         |
| ------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| alone               | `PREVIEW_SECRET`, `CRON_SECRET`     | nothing else; a job run between the two writes is refused and runs a minute later                                                                    |
| both apps           | `MEILI_MASTER_KEY`                  | redeploy Meilisearch, then Medusa; search falls back to Postgres meanwhile                                                                           |
| everyone signed out | `JWT_SECRET`, `COOKIE_SECRET`       | every customer and admin signs in again                                                                                                              |
| re-keyed            | `PAYLOAD_SECRET`, `PAYLOAD_API_KEY` | the `integrations` user takes the new key on the Payload seed's next run (set `SEED_ON_BUILD=payload` for one build); Medusa's sync fails until then |
| locked out          | `AUTH_MFA_ENCRYPTION_KEY`           | every admin enrolled in two-factor sign-in enrols again; only with `--force`                                                                         |

A plain run (no `--rotate` or `--retire`) keeps every secret that has its fingerprint, covers the environment's Vercel targets (`production` and `preview` on staging; `production` only on production), and exists on its Railway services (`medusa`, `medusa-worker`, `meilisearch` — sealed `null` values count as present), sets any missing secret, copies `STAGING_PAYLOAD_DATABASE_URL` / `PRODUCTION_PAYLOAD_DATABASE_URL` (and optional `*_DIRECT`), commits `SHOPBLOK_SECRET_FINGERPRINTS` last only after all Railway/Vercel mutations succeed, and (on staging only) copies integration keys and maintains Stripe's test webhook (rolling back any newly created endpoint on failure). If `doctor` stops a deployment with "not set, but fingerprinted", run `pnpm staging:secrets` (or `--rotate=<NAME>`) to repair the missing home.

## Backups and disaster recovery (`GAP-01`, `D172`)

Full production setup, R2 versioning checklist, Meilisearch rebuild steps, and the quarterly restore drill live in [`GO-LIVE.md`](GO-LIVE.md) ("Backups, PITR and disaster recovery"):

- **Payload Postgres (Neon `aws-eu-central-1`):** Neon built-in continuous WAL PITR (branch from UTC timestamp in Neon Console, verify `jit = off` and `sslmode=verify-full`, swap Vercel `PAYLOAD_DATABASE_URL`).
- **Medusa Postgres (`medusa-postgres`):** daily encrypted `pg_dump` via Railway's private `medusa-backup` cron (`infra/backup/Dockerfile`, `0 3 * * *` UTC on `production`) using `scripts/backup-postgres.ts` (AES-256-GCM + `.sha256` sidecar to private R2, 30-day retention with a 7-backup floor) and verified/restored with `scripts/restore-postgres.ts` (`--verify-only` or `--confirm-target=<db>`).
- **Cloudflare R2 & Meilisearch:** enable R2 Object Versioning + noncurrent-version lifecycle on production buckets; Meilisearch is derived (`MEILI_UPGRADE_DB=true` on upgrades; rebuild from Medusa Postgres via `search-locale-indexes` / `search-drift-catchup`).

## Previews

A preview runs the branch's code with **staging's secrets and databases** (D132): it can read and write staging's Medusa (through its API) and Payload's database, and it signs requests with staging's signing secret. So:

- **Git fork protection stays on** (Vercel → Settings → Git): a pull request from a fork never gets a deployment with staging's secrets.
- Previews are behind Vercel's Standard Protection; CI reaches them with the bypass secret, set as a cookie on the first request and never sent to another origin (D136, 3; T116).
- A preview never migrates (see Vercel, above), and `E2E_TEST_ROUTES=true` is on Preview only.

## Firewall

On Vercel Pro (§0, 3a), Vercel Firewall's rules go in front of the shop's routes (T108, D142): rate limits on `POST /api/users/login`, the account's sign-in and sign-up pages, the forms and the newsletter, and the cart and checkout endpoints, beside the app's own rate limits; a deny rule for `/admin/create-first-user` and `/api/users/first-register` as a second fence (the app answers 403 already); and Attack Challenge Mode, which you turn on only during an attack. On Hobby, the app's own limits (D142) and Turnstile (D143, optional) are what there is.

**The `/next/*` rule** (T108, step 8): the routes the islands read (`/next/…`, PR 124's review, item 7: a forged id there costs a cached Payload read) get a rate limit of their own. In the project's Firewall tab, add a custom rule: **If** Request Path starts with `/next/`, **then** Rate Limit, fixed window, **300 requests per 60 seconds**, keyed by **IP**, action **Too Many Requests (429)**. A page's islands make a few of these calls per view, and the uptime monitor reads `/next/status` once a minute (D151), far below it; `/next/csp-report` keeps its own limit in the app as well (30 a minute per address). Start the rule in **Log** mode for staging's first week, read what it would have refused, then switch it to deny. The app's limits (SETUP "Rate limits and Turnstile (T108)") stay the guard on Hobby and in CI, where no Firewall runs.

## What changes at go-live

Production gets a separate Railway project (with a `production` environment and `medusa-backup`), a separate Neon production project, its own Vercel Pro project, live keys entered directly by you, and your custom domains. `pnpm staging:secrets --env=production` handles production's generated secrets and Neon URI while copying **zero** integration keys and refusing any collision with staging IDs or URLs. [`GO-LIVE.md`](GO-LIVE.md) walks through every step, the first production admin, DR drills, and token renewals.
