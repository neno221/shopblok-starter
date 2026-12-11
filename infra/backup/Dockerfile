# syntax=docker/dockerfile:1
#
# Private Postgres 17 backup runner for Railway `medusa-postgres` (M9 T141, GAP-01).
# Runs on a Railway cron schedule inside Railway's private WireGuard network (zero public domain,
# zero public TCP proxy) and streams a compressed, AES-256-GCM encrypted `pg_dump` into the
# private R2 bucket (`scripts/backup-postgres.ts`).
#
# Uses the same pinned Postgres 17.11 Alpine base digest as `infra/docker-compose.yml` so
# `pg_dump` / `pg_restore` always match `medusa-postgres` major version 17, plus Alpine's Node.js
# runtime to execute the zero-dependency TypeScript backup script.
FROM postgres:17.11-alpine@sha256:e5d2edd28b1f8d40a0a6c0c9cdc545b19b56a0d5d88f94bc11a97d970d4700d0

RUN apk add --no-cache nodejs \
 && addgroup -S backup \
 && adduser -S -G backup backup

WORKDIR /app
COPY --chmod=0444 scripts/backup-postgres.ts /app/scripts/backup-postgres.ts
COPY --chmod=0444 scripts/restore-postgres.ts /app/scripts/restore-postgres.ts
COPY --chmod=0444 scripts/lib/postgres-backup.ts /app/scripts/lib/postgres-backup.ts
COPY --chmod=0444 scripts/lib/s3.ts /app/scripts/lib/s3.ts
COPY --chmod=0444 scripts/lib/no-keys.ts /app/scripts/lib/no-keys.ts

RUN printf '{"type":"module"}\n' > /app/package.json \
 && chmod 0444 /app/package.json \
 && chmod 0555 /app /app/scripts /app/scripts/lib

USER backup
ENTRYPOINT ["node", "/app/scripts/backup-postgres.ts"]
