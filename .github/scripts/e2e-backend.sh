#!/bin/bash
# M7 T118 (D154; ADR 0004): the one step that starts and stops the backend the remote mode's suites
# run against. Here it is Medusa's deployment image in the compose stack (`medusa`, profile
# `backend`, infra/docker-compose.yml); T116 adds `E2E_BACKEND=railway`, which stops and redeploys
# staging's Medusa through Railway's API, and nothing else changes: `e2e/support/backend-control.ts`
# (the outage spec) and the workflows call this script only.
#
#   .github/scripts/e2e-backend.sh up <storefront origin>   build the env file, migrate, start, wait
#   .github/scripts/e2e-backend.sh stop                     stop it; exits once /health refuses
#   .github/scripts/e2e-backend.sh start                    start it again; exits once /health is 200
#   .github/scripts/e2e-backend.sh down                     remove the container (the job's end)
#
# `up` writes apps/backend/.env.compose from what `pnpm bootstrap` wrote into apps/backend/.env (the
# same database, keys and secrets), with the stack's addresses as the container sees them and the
# storefront at <storefront origin> on the host. The file is ignored by git, like every `.env.*`.
# MEDUSA_PORT (9000) is the host port; MEDUSA_IMAGE (shopblok-backend:dev) the image, built first.
set -euo pipefail

BACKEND="${E2E_BACKEND:-compose}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PORT="${MEDUSA_PORT:-9000}"
HEALTH="http://127.0.0.1:$PORT/health"
ENV_FILE="$ROOT/apps/backend/.env.compose"
export MEDUSA_ENV_FILE="$ENV_FILE"
compose() { docker compose -f "$ROOT/compose.yaml" --profile backend "$@"; }

case "$BACKEND" in
  compose) ;;
  railway)
    echo "e2e-backend: E2E_BACKEND=railway is T116's (Railway's API), not built yet." >&2
    exit 2
    ;;
  *)
    echo "e2e-backend: E2E_BACKEND must be compose (or railway, T116), not '$BACKEND'." >&2
    exit 2
    ;;
esac

health() { curl -s -o /dev/null --max-time 2 -w '%{http_code}' "$HEALTH" || true; }

wait_for() {
  local want="$1" seconds="$2" code
  for _ in $(seq 1 "$seconds"); do
    code="$(health)"
    if [ "$want" = up ] && [ "$code" = 200 ]; then return 0; fi
    # A refused connection prints 000: nothing holds the port.
    if [ "$want" = down ] && [ "$code" = 000 ]; then return 0; fi
    sleep 1
  done
  echo "e2e-backend: /health still answers '$(health)' after $seconds s (wanted $want)." >&2
  compose logs --no-color --tail 60 medusa >&2 || true
  return 1
}

command="${1:-}"
case "$command" in
  up)
    storefront="${2:?e2e-backend: up needs the storefront origin, such as http://127.0.0.1:8100}"
    [ -f "$ROOT/apps/backend/.env" ] || { echo "e2e-backend: apps/backend/.env is missing; run pnpm bootstrap first." >&2; exit 1; }
    # The container's view: the stack by service name and its own ports, the host's storefront
    # through host.docker.internal. Medusa refuses TLS-less database addresses that are not
    # localhost unless they say `sslmode=disable` (boot-test.sh).
    host_storefront="$(sed -E 's#//(localhost|127\.0\.0\.1)([:/]|$)#//host.docker.internal\2#' <<<"$storefront")"
    umask 077
    sed -E \
      -e 's#^DATABASE_URL=postgres://([^@]*)@localhost:[0-9]+/([^?]*).*#DATABASE_URL=postgres://\1@postgres:5432/\2?sslmode=disable#' \
      -e 's#^REDIS_URL=redis://localhost:[0-9]+#REDIS_URL=redis://redis:6379#' \
      -e 's#^MEILISEARCH_HOST=http://localhost:[0-9]+#MEILISEARCH_HOST=http://meilisearch:7700#' \
      -e "s#^STOREFRONT_URL=.*#STOREFRONT_URL=$host_storefront#" \
      -e "s#^PAYLOAD_SERVER_URL=.*#PAYLOAD_SERVER_URL=$host_storefront#" \
      -e "s#^STORE_CORS=.*#STORE_CORS=$storefront#" \
      -e "s#^AUTH_CORS=.*#AUTH_CORS=$storefront,http://localhost:$PORT#" \
      "$ROOT/apps/backend/.env" >"$ENV_FILE"
    # The schema gate marks a revision (schema-gate.mjs); the boot test's way of naming one.
    echo "SHOPBLOK_REVISION=e2e-$(date +%s)" >>"$ENV_FILE"
    # NODE_ENV=production is the image's; the rest is development's (no DEPLOY_ENV), as e2e-smoke's
    # Medusa, so the suites' signed visitor addresses still count apart (D142).
    echo "e2e-backend: migrations (shopblok migrate marks the image's revision)"
    compose run --rm --no-deps medusa migrate >/dev/null
    compose up -d --wait --wait-timeout 180 medusa
    wait_for up 60
    echo "e2e-backend: Medusa's image answers $HEALTH."
    ;;
  stop)
    compose stop medusa
    wait_for down 30
    echo "e2e-backend: Medusa stopped; $HEALTH refuses."
    ;;
  start)
    compose start medusa
    wait_for up 180
    echo "e2e-backend: Medusa started again; $HEALTH answers 200."
    ;;
  down)
    compose rm -sf medusa >/dev/null 2>&1 || true
    rm -f "$ENV_FILE"
    ;;
  *)
    echo "e2e-backend: up <storefront origin> | stop | start | down" >&2
    exit 2
    ;;
esac
