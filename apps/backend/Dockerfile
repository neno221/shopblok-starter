# syntax=docker/dockerfile:1
#
# Medusa's image (M7 D135): one image for Medusa's server, its worker and the one-off commands,
# built from the repo root (the backend uses workspace packages):
#
#   docker build -f apps/backend/Dockerfile -t shopblok-backend .
#
# Railway builds it from `.railway/railway.ts` (the services' `dockerfilePath`), CI's
# `deploy-config` job builds and boots it against the compose stack, and a PC with Docker builds
# it the same way. `MEDUSA_WORKER_MODE` picks the role at run time (`server`, `worker`, or
# `shared` when unset); the entry point (`docker/shopblok.sh`) takes `start` (the default),
# `predeploy`, `predeploy-worker`, `doctor`, `seed-staging` and `exec`. DEPLOY.md says which service runs which.
#
# Build stages: the workspace is installed for the backend and the packages it needs, the markets
# plugin, the e-mails and the backend are built (`medusa build`), `doctor` is bundled into one
# file, and `pnpm deploy --prod` copies the backend with its production dependencies, the
# workspace packages among them as plain copies, into `/out/app`. pnpm 12 does that from the
# shared lockfile with neither `inject-workspace-packages=true` nor `--legacy` (pnpm 10's
# requirement), so the repo needs no `.npmrc` for it (SETUP.md, "Deploy configuration (T114)").
#
# Only a build behind a TLS-inspecting proxy (a cloud session) passes the proxy's CA as the
# optional secret `proxy_ca`, with `--network host` and the proxy as build arguments; Railway and
# GitHub's runners fetch directly, without it. It never reaches the runtime image.

ARG NODE_IMAGE=node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

FROM ${NODE_IMAGE} AS build
ARG TARGETARCH
ARG PNPM_VERSION=12.10.1
ARG PNPM_SHA256_AMD64=636abc81221a03b94f0c362bebbf0007dfce977226ad5290afed1fdaa5320aa4
ARG PNPM_SHA256_ARM64=45026cc79a8c5d06c604a4a624198cf96fcad7d9ab960c9a92401a0c97c93388
ENV CI=true \
    MEDUSA_DISABLE_TELEMETRY=true
WORKDIR /repo
# M9 T140 (DEP-01): download and SHA-256-verify the standalone pnpm binary tarball before installing.
RUN --mount=type=secret,id=proxy_ca,required=false \
    if [ -s /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca SSL_CERT_FILE=/run/secrets/proxy_ca; fi; \
    arch="${TARGETARCH:-$(dpkg --print-architecture)}"; \
    case "$arch" in \
      amd64) pnpm_pkg="exe.linux-x64"; pnpm_sha="${PNPM_SHA256_AMD64}" ;; \
      arm64) pnpm_pkg="exe.linux-arm64"; pnpm_sha="${PNPM_SHA256_ARM64}" ;; \
      *) echo "Unsupported architecture: $arch" >&2; exit 1 ;; \
    esac; \
    PNPM_URL="https://registry.npmjs.org/@pnpm/${pnpm_pkg}/-/${pnpm_pkg}-${PNPM_VERSION}.tgz" \
    PNPM_SHA="${pnpm_sha}" \
    node -e 'const fs=require("node:fs"),c=require("node:crypto");(async()=>{const r=await fetch(process.env.PNPM_URL);if(!r.ok)throw new Error("HTTP "+r.status);const b=Buffer.from(await r.arrayBuffer());const actual=c.createHash("sha256").update(b).digest("hex");if(actual!==process.env.PNPM_SHA)throw new Error("pnpm SHA-256 mismatch: "+actual);fs.writeFileSync("/tmp/pnpm.tgz",b);})().catch(e=>{console.error(e);process.exit(1);});' \
 && tar -xzf /tmp/pnpm.tgz -C /usr/local/bin --strip-components=1 package/pnpm \
 && chmod 0755 /usr/local/bin/pnpm \
 && rm -f /tmp/pnpm.tgz \
 && pnpm --version
COPY . .
RUN --mount=type=secret,id=proxy_ca,required=false \
    if [ -s /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca SSL_CERT_FILE=/run/secrets/proxy_ca; fi; \
    pnpm install --frozen-lockfile \
      --filter "@shopblok/backend..." --filter "@shopblok/scripts..."
# Medusa writes STOREFRONT_URL into the admin's bundle (src/config/config.ts): Railway passes a
# service variable to the build only through an ARG.
ARG STOREFRONT_URL
RUN pnpm --filter @shopblok/emails build \
 && pnpm --filter @shopblok/medusa-markets build \
 && pnpm --filter @shopblok/backend build \
 && test -f apps/backend/.medusa/server/public/admin/index.html \
 && chmod -R a-w /repo/apps/backend/.medusa/server
# doctor's backend half (`--app=backend`, D135) with `@shopblok/integrations` in one file, run
# by plain Node in the runtime image (Node strips no types under node_modules).
RUN pnpm --filter @shopblok/scripts exec esbuild doctor.ts --bundle --platform=node \
      --format=esm --target=node22 --log-level=warning --outfile=/out/doctor/doctor.mjs \
 && chmod -R a-w /out/doctor
# `pnpm deploy` checks the pruned lockfile against pnpm's supply-chain policies, which may fetch
# packages' metadata again, so it takes the proxy's CA too.
RUN --mount=type=secret,id=proxy_ca,required=false \
    if [ -s /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca SSL_CERT_FILE=/run/secrets/proxy_ca; fi; \
    pnpm --filter @shopblok/backend deploy --prod /out/app \
 && rm -rf /out/app/src /out/app/integration-tests /out/app/.env.test /out/app/pnpm-lock.yaml \
      /out/app/pnpm-workspace.yaml \
 && chmod -R a-w /out/app \
 && chmod 0755 /out/app

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    MEDUSA_DISABLE_TELEMETRY=true \
    PORT=9000 \
    SHOPBLOK_IMAGE=backend \
    DOCTOR_MEDUSA_DIR=/app/.medusa/server
# M9 T140 (DEP-01 / MF-1): strip unused package-manager CLIs (npm/corepack/yarn) and apply Debian
# security updates so Trivy reports 0 fixed HIGH/CRITICAL CVEs in the runtime image.
RUN --mount=type=secret,id=proxy_ca,required=false \
    if [ -s /run/secrets/proxy_ca ]; then export SSL_CERT_FILE=/run/secrets/proxy_ca; fi; \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
 && apt-get update -qq \
 && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --no-install-recommends \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /out/app /app
COPY --from=build /repo/apps/backend/.medusa/server /app/.medusa/server
COPY --from=build /out/doctor /app/doctor
COPY --chmod=0755 apps/backend/docker/shopblok.sh /usr/local/bin/shopblok
COPY --chmod=0444 apps/backend/docker/schema-gate.mjs /app/docker/schema-gate.mjs
# M9 T140 (SEC-24): code under `/app` stays owned by `root:root` and read-only (`a-w`, applied in
# the build stage to avoid OverlayFS copy-up) to the non-root `node` user; only Medusa's local
# file-provider directory (`static/`) is writable by `node`.
RUN mkdir -p /app/.medusa/server/static \
 && chown node:node /app/.medusa/server/static \
 && chmod 0755 /app/.medusa/server/static \
 && chmod 0555 /app /app/docker
USER node
EXPOSE 9000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 9000) + '/health', { signal: AbortSignal.timeout(4000) }).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["/usr/local/bin/shopblok"]
CMD ["start"]
