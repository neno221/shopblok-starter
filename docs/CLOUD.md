# Cloud environment

From C0 on, the M0 plan runs in a Claude Code cloud session (decision D16 in [plans/M0.md](plans/M0.md)). This page says how to set up the cloud environment once, what every cloud session does first, and how the cloud differs from your PC. The work that still has to happen on your PC is in the plan, §4a.

The facts about cloud environments come from the Claude Code docs, checked on 2026-10-08 (sources at the end). Where the docs say nothing (whether Docker is running when a session starts, whether the session runs as root, the exact Node 22 patch version, whether the cloud can push workflow files), task C0 checked on 2026-10-08 and recorded the answers in [SETUP.md](SETUP.md#cloud-preflight-c0): Docker is **not** running at session start (start it as in "What every cloud session does first", step 3), the session is root, Node is 22.22.0, and workflow files push fine. C0 also found that a running session can't download other GitHub repos, which is why the setup script fetches dtc-starter and Payload's templates (script step 6).

## Set up once (you)

1. **Give the cloud access to the repo.** `stephanos221/shopblok-starter` is private, so a cloud session can only clone it if one of these is done:
   - the Claude GitHub App is installed on the repo (claude.ai/code asks for it the first time you pick the repo), or
   - you run `/web-setup` once in a local `claude` terminal. It hands your local `gh` token to the cloud. That token has the `workflow` scope, which T16 needs to push `.github/workflows/ci.yml`. C0 checked the route this environment uses (a token with no OAuth scopes that expires about two hours after the session starts) and a push of `.github/workflows/c0-probe.yml` was accepted, so `/web-setup` is only a fallback if a later push of a workflow file is refused.
2. **Create the environment.** On claude.ai/code, click the cloud icon with the environment name, in the row above the message box, then **Add cloud environment**. In the desktop app's Code tab, use the environment dropdown in the prompt box. Fill in the four fields as below.
3. **Start each session** in that environment, on the repo `stephanos221/shopblok-starter` and the branch `main`, and paste the prompt from [NEXT-SESSION.md](NEXT-SESSION.md) (after T17 there is none until W2 has run; the next cloud task is M1's plan).

### Name

`shopblok-starter`

### Network access

Choose **Custom**, tick **Also include default list of common package managers**, and paste this into **Allowed domains**:

```text
docs.medusajs.com
nextjs.org
payloadcms.com
pnpm.io
turborepo.dev
osv.dev
api.osv.dev
next-intl.dev
react.dev
tailwindcss.com
vitest.dev
playwright.dev
eslint.org
typescript-eslint.io
www.typescriptlang.org
docs.docker.com
www.meilisearch.com
www.postgresql.org
docs.github.com
docs.renovatebot.com
cdn.playwright.dev
playwright.download.prss.microsoft.com
playwright.azureedge.net
ui.shadcn.com
reui.io
base-ui.com
fonts.googleapis.com
fonts.gstatic.com
```

Why Custom: the default **Trusted** list already covers npm, GitHub, Docker Hub, nodejs.org and Ubuntu's package mirrors, which is everything M0's installs and builds need. It doesn't cover the documentation sites the plan checks versions and APIs against, or the hosts Playwright downloads its browser from (`cdn.playwright.dev` and the two after it). **Full** would also work, since M0 holds no secrets, but it lets a session reach any site. If a session reports a blocked domain it needs, add it here; running sessions pick up the change within about a minute.

The last five lines are M1's (its plan, step G5; added to the environment by the owner on 2026-10-14): the shadcn CLI reads `ui.shadcn.com` and `reui.io` (the two component registries), `base-ui.com` is Base UI's documentation, and `next/font/google` downloads Inter from `fonts.googleapis.com` and `fonts.gstatic.com` at build time and in `next dev`, failing the build when it can't.

### Environment variables

These values are visible to anyone who uses the environment, so never put a key here. M0 needs none: `pnpm bootstrap` generates the dev secrets inside the VM.

```text
NEXT_TELEMETRY_DISABLED=1
TURBO_TELEMETRY_DISABLED=1
MEDUSA_DISABLE_TELEMETRY=true
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
BASH_DEFAULT_TIMEOUT_MS=300000
BASH_MAX_TIMEOUT_MS=600000
```

- **Telemetry off:** the telemetry hosts aren't on the allowlist, so those calls would only fail and clutter the logs.
- **`PLAYWRIGHT_BROWSERS_PATH`:** the setup script installs Chromium there, so it's found whichever user the session runs as.
- **Bash timeouts:** installs and builds often take longer than the 2-minute default. 10 minutes is the most Claude Code allows.

### Setup script

The setup script runs as root on Ubuntu 24.04, before Claude starts, the first time a session starts in the environment. If it finishes in about five minutes, the filesystem is saved, and later sessions start from that copy and skip the script. It runs again when you change the script or the allowed domains, and after about seven days. If it exits with an error, the session doesn't start. That's why every step below is allowed to fail: C0, and the first checks of each session, catch anything that didn't work. The log is `/var/log/shopblok-setup.log`. Sessions saw different things, so don't count on the saved copy either way. T02's session saw the script run again at the start of the session although it took 25 s (SETUP.md, "Follow-up checks (T02)"). T04's session found the copy reused: the log held one run, from 03:03, 5234 s before the session's `date -u`, and the VM had booted at 04:30:10 after that log was written ("Follow-up checks (T04)"). T05's session, 56 min later on another VM, found the same log again: the same `setup start`, 8581 s before its `date -u`, with a birth time and last-write time identical to the nanosecond, so it is the same file and not a second run ("Follow-up checks (T05)"). T06's session, 57 min after that on a third VM, found it a third time: 12040 s after the `setup start`, the same birth and last-write times ("Follow-up checks (T06)"). T07's session, 81 min after that on a fourth VM, found it a fourth time: 16923 s after the `setup start`, the same birth and last-write times ("Follow-up checks (T07)"). T08's session, 105 min after that on a fifth VM, found it a fifth time: 23193 s (6 h 27 min) after the `setup start`, the same birth and last-write times ("Follow-up checks (T08)"). T09's session, 134 min after that on a sixth VM, found it a sixth time: 31249 s (8 h 41 min) after the `setup start`, the same birth and last-write times ("Follow-up checks (T09)"); the prompts no longer ask for the measurement, because nothing new can show before the seven days are up (about 2026-10-16) or the owner changes the script. To see which case a session is in, compare `date -u` with `grep -E 'setup (start|end)' /var/log/shopblok-setup.log`: a `setup start` more than a few minutes old points to a reused copy, and one from the last few minutes means the script ran for this session. It is evidence, not proof: T04's log differed by 1 to 2 s from the run T03's own session recorded (SETUP.md, "Follow-up checks (T04)"), which fits a copy the platform built itself after a script change as well as a saved session. So after changing the script or domain list, don't read the next session's log as a verdict either way. C0 measured the script (steps 1 to 5) at 34 seconds, because the image already has Node 22.22.0 and Playwright's system libraries.

Paste this into **Setup script**:

```bash
#!/bin/bash
# shopblok-starter cloud setup. Source of truth: docs/CLOUD.md in the repo.
# Every step may fail without blocking the session; C0 checks the results.
exec > >(tee -a /var/log/shopblok-setup.log) 2>&1
echo "setup start $(date -u +%FT%TZ)"
set -x

# 1. Node 22.23.5 or newer on the 22 line (.nvmrc, engines; Payload 3.94 needs it, M7 T105).
#    Upgrade /opt/node22 only if it's older.
#    Remove the old npm and Corepack first: unpacking over them leaves stale files that break npm.
if ! /opt/node22/bin/node -e 'const [a,b,c]=process.versions.node.split(".").map(Number);process.exit(a===22&&(b>23||(b===23&&c>=5))?0:1)'; then
  mkdir -p /opt/node22
  rm -rf /opt/node22/lib/node_modules/npm /opt/node22/lib/node_modules/corepack
  tarball=$(curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt | grep -o 'node-v22\.[0-9.]*-linux-x64\.tar\.xz' | head -n1)
  curl -fsSL "https://nodejs.org/dist/latest-v22.x/$tarball" | tar -xJ -C /opt/node22 --strip-components=1
fi
export PATH=/opt/node22/bin:$PATH

# 2. pnpm 12.10.1 from npm, with Corepack off: Corepack can't run pnpm 12 (D1).
corepack disable
npm install -g pnpm@12.10.1
ln -sf /opt/node22/bin/pnpm /usr/local/bin/pnpm

# 3. Pull the compose images (T04) so they're saved with the environment.
#    Containers don't survive; each session starts them.
dockerd_pid=
if ! docker info >/dev/null 2>&1; then
  dockerd >/var/log/dockerd-setup.log 2>&1 &
  dockerd_pid=$!
  for _ in $(seq 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
fi
pids=()
for image in postgres:17.11-alpine redis:7.4-alpine getmeili/meilisearch:v1.56.2 axllent/mailpit:v1.31.6; do
  docker pull -q "$image" & pids+=($!)
done

# 4. Playwright's Chromium and its system libraries, at the plan's Playwright pin (M0 §2).
( PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npx -y playwright@1.64.1 install --with-deps chromium \
  && chmod -R a+rX /opt/ms-playwright ) & pids+=($!)

# 5. The Medusa agent skills at the commit the plan cites (M0 §3). Plugins don't install in cloud sessions.
( mkdir -p /opt/medusa-agent-skills \
  && curl -fsSL https://codeload.github.com/medusajs/medusa-agent-skills/tar.gz/066132d1c20550cc36c0122e83970eaefe9a2bfd \
     | tar -xz -C /opt/medusa-agent-skills --strip-components=1 \
  && chmod -R a+rX /opt/medusa-agent-skills ) & pids+=($!)

# 6. dtc-starter at the commit the plan cites, and Payload's templates at the v3.92.1 tag (T05, T09, T57).
#    A running session can't download other repos from GitHub: its proxy serves only the
#    session's own repo (C0). This script runs before that limit applies, so it fetches them now.
#    A failed fetch logs "step 6 FAILED" and removes the folder, so a folder is complete or absent.
fetch_tar() {  # fetch_tar <dir> <url> [tar options and patterns]
  local dir=$1 url=$2; shift 2
  ( set -o pipefail
    rm -rf "$dir" && mkdir -p "$dir" \
      && curl -fsSL "$url" | tar -xz -C "$dir" "$@" \
      && chmod -R a+rX "$dir" ) \
    && echo "step 6 ok: $dir" || { echo "step 6 FAILED: $dir"; rm -rf "$dir"; }
}
fetch_tar /opt/dtc-starter \
  https://codeload.github.com/medusajs/dtc-starter/tar.gz/15ef93da7d155ad990d8cc6db0296446fecbdfe6 \
  --strip-components=1 & pids+=($!)
# --no-wildcards-match-slash: `*` stops at `/`, so only the top-level templates/ folders match,
# not a nested */templates/blank in packages/ or examples/.
fetch_tar /opt/payload-templates \
  https://codeload.github.com/payloadcms/payload/tar.gz/refs/tags/v3.92.1 \
  --strip-components=2 --wildcards --no-wildcards-match-slash \
  '*/templates/blank' '*/templates/with-postgres' '*/templates/ecommerce' & pids+=($!)

wait "${pids[@]}"
if [ -n "$dockerd_pid" ]; then kill "$dockerd_pid"; wait "$dockerd_pid"; fi
echo "setup end $(date -u +%FT%TZ)"
exit 0
```

When C0 or a later task changes this script, it updates this page in its PR, and you paste the new version into the environment (gear icon on the environment, then **Setup script**).

**Step 6 was added by C0 and first ran in T03's session (2026-10-09).** Both folders were there, `/opt/payload-templates` held exactly `blank`, `ecommerce` and `with-postgres`, the log had no `step 6 FAILED`, and the whole script took 40 s (SETUP.md, "Follow-up checks (T03)"). T04's session found both folders still there, from the saved copy ("Follow-up checks (T04)"). Step 6 can't be tested from inside a session, because a session can't download the two repos; it was only ever checked by running the setup script. T05 needs `/opt/dtc-starter`; T09 needs `/opt/payload-templates`.

## Keys and hosts for M6

M6 (plan §4a, G10; D115) is the first milestone with keys. **You enter every key yourself, and only test keys.** Nobody asks for one in a chat, a PR or a file, and no session sets one (it can read names, never values).

**The names** (both apps read them from their environment over their `.env` file; `.env.example` lists each with what it turns on):

| Where                               | Secrets (values hidden)                                                                  | Variables (not secret)                                                                                      |
| ----------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Needed** (T100 to T102, T98, T99) | `STRIPE_API_KEY` (`sk_test_…`), `NEXT_PUBLIC_STRIPE_KEY` (`pk_test_…`), `RESEND_API_KEY` | `RESEND_FROM_EMAIL` (`onboarding@resend.dev` until your domain is verified), `RESEND_NEWSLETTER_SEGMENT_ID` |
| Optional: R2 (T95)                  | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`                                               | `S3_ENDPOINT`, `S3_BUCKET`, `S3_PRIVATE_BUCKET`, `S3_PUBLIC_URL`                                            |
| Optional: Sentry (T96)              | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`                                                   |                                                                                                             |
| Optional: PostHog (T97)             | `POSTHOG_EVENTS_API_KEY`, `NEXT_PUBLIC_POSTHOG_KEY`                                      | `POSTHOG_HOST` (`https://eu.i.posthog.com`)                                                                 |

`STRIPE_WEBHOOK_SECRET` is **not** one of yours: CI and the cloud sessions use a fixed stand-in that does not look like a Stripe secret (`ci-stand-in-webhook-secret`; D115), and a PC uses `stripe listen` (SETUP.md).

**Where you put them, twice:**

1. **GitHub**, for CI's `integrations-live` job: repository → Settings → Secrets and variables → Actions. The left column under **Secrets**, the right one under **Variables**. An empty or missing secret is an unset key: the job's specs skip themselves and name what is missing.
2. **The cloud environment**, for the sessions that build Stripe and Resend: [Project settings](#project-settings/environment), the environment's gear. Measured in T93 (2026-11-11): this environment has **no** variables or secrets but the six telemetry and timeout values above, and a session sees its environment's variables as ordinary environment variables (`env` lists their names). The environment's variables are visible to anyone who uses the environment (see "Environment variables" above), so a key there is readable by every session of it; that is acceptable for **test** keys only, which is why D115 allows nothing else. A task that needs a key leaves it where it is: the servers it starts inherit the session's environment, and both apps read their environment over their `.env` file, so the key never goes into a file (D131), a command line or a log. T93 also found `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` already set in a session by the platform (names only were read): the AWS SDK's default credential chain would pick them up, so T95's R2 code must pass `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` explicitly and never rely on the default chain.

**Hosts.** The environment's network is a list (see "Network access"). M6's tasks need these. T93 asked for them on a card and you approved it (2026-11-12), so they are on the `shopblok-starter` environment's list now:

```text
api.stripe.com
js.stripe.com
m.stripe.network
b.stripecdn.com
hooks.stripe.com
pm-redirects.stripe.com
r.stripe.com
docs.stripe.com
merchant-ui-api.stripe.com
testmode-acs.stripe.com
m.stripe.com
payments.stripe.com
hcaptcha.com
api.hcaptcha.com
newassets.hcaptcha.com
api.resend.com
resend.com
eu.i.posthog.com
eu-assets.i.posthog.com
posthog.com
docs.sentry.io
developers.cloudflare.com
react.email
```

- **Stripe** (T100 to T102): the API (`api`), Stripe.js and the Elements (`js`, `b.stripecdn.com`, `m.stripe.network`), the test 3-D Secure and redirect pages (`hooks`, `pm-redirects`), Stripe.js's telemetry (`r`), and the docs. T100 added seven, approved on 2026-11-25: the Element's wallet and Link calls (`merchant-ui-api`), the test 3-D Secure challenge (`testmode-acs`, `m.stripe.com`, and hCaptcha's `hcaptcha.com`, `api.hcaptcha.com`, `newassets.hcaptcha.com`, which Stripe's test pages load) and Revolut Pay's test page (`payments.stripe.com`). Still blocked and not needed: `*.w.hcaptcha.com` and `sentry.hcaptcha.com`.
- **Resend** (T98, T99): the API and the docs (`resend.com/docs`).
- **PostHog** (T97): the EU ingestion and assets hosts the `/ingest` rewrite forwards to, and the docs.
- **Sentry** (T96), **R2** (T95), **React Email** (T98): the docs. Their service hosts depend on your accounts: Sentry's ingest is `o<org>.ingest.de.sentry.io`, R2's endpoint `<account>.r2.cloudflarestorage.com` and its public URL `pub-<id>.r2.dev`. The task that needs one asks for that exact host once your key is in (the list takes exact names, not `*.sentry.io`).
- **Meilisearch** (T94): `www.meilisearch.com` is on the list already.

CI has internet access and needs none of this.

## Hosts and names for M7

M7 (plan §4a, G11; D132 to D136) is the first milestone that deploys. The same rules as M6's: **you enter every key and token yourself, test keys only**, and no session sets or prints one (it can read names, never values).

**Hosts.** T105 asked for these on a card (`update_environment`) and you approved it (2026-11-26), with no secret set; they are on the `shopblok-starter` environment's list now:

```text
docs.railway.com
railway.com
backboard.railway.com
vercel.com
api.vercel.com
challenges.cloudflare.com
```

- **Railway** (T114, T115): its docs (`docs.railway.com`; the plan could not read them, so T114 checks environments, config as code, the TCP proxy and volumes there), its pricing page (`railway.com/pricing`, for `DEPLOY.md`'s estimate) and its public API (`backboard.railway.com`, GraphQL, which the Railway CLI also calls).
- **Vercel** (T114 to T116): its docs (`vercel.com/docs`) and its REST API (`api.vercel.com`), for `pnpm staging:secrets` and the deployments' logs. The Vercel connector reaches the same API without this list; the scripts use the token.
- **Turnstile** (T108): Cloudflare's server-side check (`challenges.cloudflare.com/turnstile/v0/siteverify`), only once its keys are in.
- **Sentry's docs** (`docs.sentry.io`, the CSP's report endpoint, T106) are on the list since M6.
- **Not on the list yet, on purpose:** staging's own addresses. The list takes exact names only, and they exist only after G11: the Vercel project's `<project>.vercel.app` (and the Swiss alias, D132), Medusa's `<service>.up.railway.app`, and Payload's Neon Postgres (`<endpoint>-pooler.eu-central-1.aws.neon.tech`, `sslmode=verify-full`, M9 D172 / T131). T115 asks for those exact hosts on a card once you have made them.

**The cloud environment's names** (G11; [Project settings](#project-settings/environment), the environment's gear). Names only here, never a value, and never in an `.env.example`:

| Kind     | Name                                                                                                                            | What reads it                                                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Secret   | `VERCEL_TOKEN`                                                                                                                  | An account token scoped to your team, with an expiry date. `pnpm staging:secrets` (T114) and T115/T116 act with it on `STAGING_VERCEL_PROJECT_ID` only and refuse any other project (D134), since the token also reaches `shopbloks-next`. |
| Secret   | `RAILWAY_TOKEN`                                                                                                                 | A project token for the `staging` environment (T114 to T116).                                                                                                                                                                              |
| Variable | `STAGING_VERCEL_PROJECT_ID`                                                                                                     | The staging project's id (`prj_…`), the only project the scripts touch.                                                                                                                                                                    |
| Variable | `STAGING_RAILWAY_PROJECT_ID`                                                                                                    | The Railway project's id, the only one the scripts touch.                                                                                                                                                                                  |
| Secret   | `STAGING_PAYLOAD_DATABASE_URL`                                                                                                  | Neon Postgres (`aws-eu-central-1`) pooled URI for Payload on Vercel (`sslmode=verify-full`, copied by `pnpm staging:secrets`; M9 D172 / T131).                                                                                             |
| Secret   | `STAGING_S3_ACCESS_KEY_ID`, `STAGING_S3_SECRET_ACCESS_KEY`                                                                      | The Object Read & Write token for staging's two R2 buckets (G11).                                                                                                                                                                          |
| Variable | `STAGING_S3_ENDPOINT`, `STAGING_S3_BUCKET`, `STAGING_S3_PRIVATE_BUCKET`, `STAGING_S3_PUBLIC_URL` (optional `STAGING_S3_REGION`) | Staging's buckets (`shopblok-staging`, `shopblok-staging-private`) and the public bucket's `r2.dev` URL.                                                                                                                                   |

`pnpm staging:secrets` (T114, updated T131) copies the `STAGING_S3_*` values into staging's own variables under the apps' names (`S3_*`) and copies `STAGING_PAYLOAD_DATABASE_URL` (with `sslmode=verify-full`) to Vercel's `PAYLOAD_DATABASE_URL`; the session never sees them. In GitHub (repository → Settings → Secrets and variables → Actions) M7 adds one secret, `VERCEL_AUTOMATION_BYPASS_SECRET` (D136). **As at T105 (2026-11-26) none of these is set**: this environment has `STRIPE_API_KEY` and `NEXT_PUBLIC_STRIPE_KEY` (test keys) beside the telemetry and timeout values, and nothing of M7's.

## What every cloud session does first

Each prompt in NEXT-SESSION.md says this, and C0 checks that it works.

1. `node -v` prints `.nvmrc`'s version (22.23.5 since M7's T105; 22.23.4 from T57) or newer on the 22 line, and `pnpm -v` prints `12.10.1`. **If Node is older** (the image has 22.22.0, and the setup script upgraded only below 22.22 until you pasted T57's version), install `.nvmrc`'s version into `/opt/node22` the setup script's way, about ten seconds, before `pnpm install`; pnpm 12.10.1 stays, since it lives beside npm:
   ```bash
   want=$(sed 's/^v//' .nvmrc)
   if [ "$(node -v)" != "v$want" ] && node -e "const p=v=>v.replace(/^v/,'').split('.').map(Number);const [a,b]=[p(process.version),p('$want')];process.exit(a[0]===b[0]&&(a[1]<b[1]||(a[1]===b[1]&&a[2]<b[2]))?0:1)"; then
     rm -rf /opt/node22/lib/node_modules/npm /opt/node22/lib/node_modules/corepack
     curl -fsSL "https://nodejs.org/dist/v$want/node-v$want-linux-x64.tar.xz" | tar -xJ -C /opt/node22 --strip-components=1
   fi
   node -v
   ```
   If pnpm is wrong, run `npm install -g pnpm@12.10.1`. **If npm fails** (S4's session, 2026-10-16, SETUP.md "Backend outage (S4)"): `curl -sS "$HTTPS_PROXY/__agentproxy/status"` shows why. A `connect_rejected` for `registry.npmjs.org` means the environment's network policy lacks the package managers: the owner ticks that box under **Network access** (below). `getaddrinfo ENOTFOUND registry.npmjs.org` means npm went direct, because the proxy's no-proxy list names `registry.npmjs.org`, `jsr.io` and `npm.jsr.io`, and the VM had no direct DNS: run npm and pnpm with those three removed from `NO_PROXY`, `no_proxy` and `npm_config_noproxy`, so they go through the proxy (auto mode asks the owner first). Run project tools through `pnpm exec`, never as a bare command: the image has its own global `eslint` 10.1.0, `prettier` 3.8.1, `tsc` and `playwright` 1.56.1 on PATH, which are not the plan's pins. But `pnpm exec` falls through to the global copy of a tool that the package you run it from doesn't depend on. The root depends on `prettier` and `typescript`, so `pnpm exec prettier` and `pnpm exec tsc` are the pinned ones there; it doesn't depend on `eslint` or `playwright`, so run those as `pnpm --filter <package> exec …` from a package that does. Check `--version` against the plan's pin the first time.
2. `pnpm install --frozen-lockfile`.
3. **From T04 on:** run `docker info`. At session start it fails (`failed to connect to the docker API at unix:///var/run/docker.sock`), because the daemon isn't running. The session is root, so no `sudo`. Start it and wait for it (C0 measured about 1 s):
   ```bash
   docker info >/dev/null 2>&1 || (setsid nohup dockerd >> /var/log/dockerd-session.log 2>&1 &)
   for _ in $(seq 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
   docker info >/dev/null 2>&1 || { echo "dockerd did not start:"; tail -n 20 /var/log/dockerd-session.log; }
   ```
   It does nothing if the daemon is already up, so it is safe to repeat. If it prints "dockerd did not start", stop and report the log lines.
   The four pinned images are already there from the setup script (`docker image ls`). Then `pnpm infra:up`. If one is missing (the setup script's run had no network, as S4's session found), `docker pull` it; if Docker Hub answers `429 Too Many Requests`, pull the same image from Google's Docker Hub mirror and give it the pinned name (`docker pull mirror.gcr.io/library/postgres:17.11-alpine && docker tag mirror.gcr.io/library/postgres:17.11-alpine postgres:17.11-alpine`). If `/opt/ms-playwright` is empty, `pnpm --filter @shopblok/storefront exec playwright install chromium` fills it.
4. **From T13 on:** `pnpm bootstrap`. It's idempotent, so it's safe to run every time (about 40 s on empty volumes, 35 s when nothing is left to do). It writes `apps/backend/.env` and `apps/storefront/.env` the first time and keeps them, so after a paused session or a `docker compose down -v` it rebuilds the databases from them and writes the new publishable key; the storefront has to be built again after that, because `next build` writes the key into it. `--no-demo` skips the demo catalog; `--ci` is the same run for a machine with nobody at it. From T14 on, its last step runs `pnpm run doctor`: warnings (Medusa and the storefront not running yet, no Resend key) are normal there, and an error fails the run. Payload's CLI exits 0 without doing anything in about 1 run in 20; bootstrap and doctor repeat such a run, so a bare `pnpm --filter @shopblok/storefront exec payload …` that prints nothing should simply be run again.
5. **Skills:** the plan's BWM, BS, SBP and CMD references are files under `/opt/medusa-agent-skills/plugins/` (`medusa-dev/skills/…` and `ecommerce-storefront/skills/…`). Read them from there.
6. **Upstream sources (T05, T09):** dtc-starter at `15ef93d` is in `/opt/dtc-starter`, and Payload's `blank`, `with-postgres` and `ecommerce` templates at `v3.92.1` are in `/opt/payload-templates/<name>` (`v3.90.2` until you paste T57's setup script). If a folder is missing, run `grep 'step 6' /var/log/shopblok-setup.log`: no output means the environment still has the old setup script (see the note under "Setup script"), and `step 6 FAILED: <dir>` means the download failed. Report which; don't try to download them.
7. **Push early.** The GitHub credential a session pushes with expires about two hours after the session starts, and C0 didn't test whether it is refreshed (SETUP.md, C0 item 7). Commit and push the branch after each finished step of the task, not only at the end. If a push is refused with an authentication error, stop and tell the owner: unpushed work is lost when the VM is reclaimed.

A paused session's VM can be reclaimed. The conversation comes back, but running processes don't: containers, database contents, dev servers. After a pause, repeat steps 3 and 4.

## How the cloud differs from your PC

|                                | On your PC                                                       | In the cloud                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------ | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OS and path                    | Windows 11, `E:\shopblok-starter`                                | Ubuntu 24.04 (x86_64), wherever the session clones the repo. The plan's paths are relative to the repo root                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| pnpm                           | Needs `corepack disable` or a PATH fix (T00)                     | The setup script installs 12.10.1 and turns Corepack off                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Ports                          | 5432, 5433, 6379 and 7700 are taken by other services, hence D15 | Nothing listens on them (C0 probed 5432, 5433, 6379, 6380, 7700, 7701, 1025, 8025, 8000, 9000 and 15432). The image's PostgreSQL 16 and Redis 7.0 are installed but stopped; leave them stopped, except for T04's port-clash test. The D15 ports work the same, and ports published by containers answer on the VM's `localhost`. `ss` isn't installed: use `lsof -i :PORT`, which listed the Medusa dev server's port 9000 but not `next dev`'s or `next start`'s 8000 in T08's session (the server answered; `/proc/net/tcp` showed `0.0.0.0:8000`), so find a Next server's PID with `ps -eo pid,ppid,cmd \| grep next-server`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Docker                         | Docker Desktop is always running                                 | The daemon is off at session start; start it as in "What every cloud session does first", step 3. Containers can't reach the proxy at `127.0.0.1` or trust its CA, which matters only for a container that must call out                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Claude's memory                | Auto memory in your user folder                                  | Doesn't carry over in either direction. Anything a later session needs goes into SETUP.md, the plan or the PR                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Medusa plugins and docs server | Installed with `/plugin install`                                 | Not installed. Skills come from `/opt/medusa-agent-skills`; Medusa docs come from `docs.medusajs.com` pages                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| GitHub CLI                     | `gh pr create` works                                             | `gh pr …` and `gh issue …` fail with `HTTP 403: GitHub GraphQL is not available from Claude Code sessions`. Use REST: `gh api repos/stephanos221/shopblok-starter/pulls -f title=… -f head=… -f base=main -f body=…`, or the **Create PR** button. The 403 message also names routes for what GraphQL would do: review threads (`GET /repos/{owner}/{repo}/pulls/{n}/ccr/review_threads`, `POST …/ccr/comments/{id}/resolve`), auto-merge (`PUT`/`DELETE …/ccr/auto_merge`), `…/ccr/ready_for_review` and `…/ccr/convert_to_draft`. `gh auth status` says the token is invalid, but `gh api` and `git push` work; ignore that line. Actions (checked in T16): listing workflows, runs, jobs with their steps and timings, and artifacts works; **`gh api -X POST repos/stephanos221/shopblok-starter/actions/workflows/ci.yml/dispatches -f ref=<branch>` starts a workflow** (exit 0, the run appears in seconds); `…/actions/permissions`, `…/secret-scanning/alerts` and `GET /repos/…`'s `security_and_analysis` (it is `null`) are blocked. **A job's log is not readable through `gh api …/actions/jobs/<id>/logs`:** it redirects to `productionresultssa11.blob.core.windows.net`, which the proxy refuses (`Forbidden`). Use the GitHub MCP tool `get_job_logs` (`owner`, `repo`, `job_id`, `return_content: true`, `tail_lines`), which returns the end of the log, so the failure and not the start. A push to a PR branch cancels that PR's run in progress (`ci.yml`'s `concurrency`), so wait for a run you want a result from before pushing again |
| Other GitHub repos             | You can clone or download anything public                        | A session can reach only the repo it was started on. `codeload.github.com` for any other repo answers `403 GitHub access to this repository is not enabled for this session`. The `add_repo` tool is the official way to attach one, but the permission check refused it in C0's session, so plan on it being unavailable. Anything from another repo that a task needs is fetched by the setup script (step 6 and step 5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Network                        | Your own connection                                              | Every domain on the allowlist answered in C0. A domain that isn't allowed fails at once with `CONNECT tunnel failed, response 403`. The first request to a host after a quiet spell sometimes resets or times out (`payloadcms.com` and `next-intl.dev` did, then answered 20 of 20 times); retry once before calling a domain blocked. `https://api.osv.dev/` itself returns 404; query `/v1/query`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Dev servers                    | You open them in your browser, and `^C` stops `pnpm dev`         | They run inside the VM. Claude checks them with `curl` and Playwright. Looking at them yourself happens in W2. A session has no terminal to press `^C` in: stop `pnpm dev` with `kill -INT <pid>` of the turbo process (`ps -eo pid,cmd \| grep '[l]inux-64/bin/turbo run dev'`), which ends all 12 or so processes in about 1 s (T15). A signal to `pnpm dev` itself did nothing in T15, where it had been started with `setsid nohup … &`, which leaves SIGINT ignored (`SigIgn 0x1007`); that may depend on how it is launched, so signal turbo. Servers started without turbo (`medusa develop`, `next start`) are stopped by PID (`lsof` misses Next's socket: see the Ports row): take the `next-server` line of `ps -eo pid,ppid,cmd \| grep -E 'next\|pnpm exec'`, stop it by PID, then stop whatever is left the same way. Never use `pkill -f` or `pgrep -f` with a pattern that your own command line contains (hence the `[l]inux` in the `grep` above)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Long commands                  | No limit                                                         | 2 minutes by default, 10 at most (the environment variables above set 5 and 10). Longer runs go to the background. A command or script that contains `rm -rf` is refused by a safety check that cannot read it (T16 hit this with a rehearsal script): delete with a plain `rm` command of explicit paths, or avoid the deletion (`turbo --force` for a cold cache)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## Moving a session between the cloud and your PC

- **Cloud to PC:** in `E:\shopblok-starter`, run `claude --teleport` and pick the session. The repo needs a clean git state and the session's branch must be pushed. In claude.ai/code, the session menu also has **Open in → Terminal**.
- **PC to cloud:** in the desktop app, use the session menu, **Open in → Cloud**, or run `claude --cloud "<task>"` in a terminal. Commit and push first: only committed work is guaranteed to arrive.

## Sources (checked 2026-10-08)

- Cloud environments (setup script, caching, network levels, allowlist, installed tools, what carries over): https://code.claude.com/docs/en/cloud-environments
- Cloud sessions (GitHub access, `--cloud`, `--teleport`, time limits): https://code.claude.com/docs/en/claude-code-on-the-web
- Quickstart (connecting GitHub, `/web-setup`): https://code.claude.com/docs/en/web-quickstart
- Memory (auto memory is machine-local): https://code.claude.com/docs/en/memory
