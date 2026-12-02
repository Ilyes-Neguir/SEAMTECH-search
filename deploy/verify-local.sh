#!/usr/bin/env bash
# Non-destructive Docker Desktop smoke check for the local Compose stack.
# Run from the repository root; it leaves containers and named volumes running.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
export MSYS_NO_PATHCONV=1

if [[ ! -f .env ]]; then
  echo "Missing .env. Copy .env.example to .env and set unique local secrets first." >&2
  exit 2
fi
command -v docker >/dev/null || { echo "Docker Desktop CLI not found." >&2; exit 2; }
docker info >/dev/null

echo "[1/5] Build local MinIO image from pinned source-build bases"
bash scripts/construire_image_minio.sh

echo "[2/5] Validate Compose configuration"
docker compose config --quiet

echo "[3/5] Start PostgreSQL, Redis, and MinIO"
docker compose up -d postgres redis minio

wait_healthy() {
  local service="$1" id status
  for _ in $(seq 1 90); do
    id="$(docker compose ps -q "$service")"
    if [[ -n "$id" ]]; then
      status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || true)"
      [[ "$status" == healthy ]] && return 0
    fi
    sleep 2
  done
  docker compose ps
  docker compose logs --tail 80 "$service" || true
  echo "Timed out waiting for service '$service' to become healthy." >&2
  return 1
}

for service in postgres redis minio; do wait_healthy "$service"; done

echo "[4/5] Provision restricted local object-store identities"
bash scripts/provisionner_stockage.sh

echo "[5/5] Build/start the application and verify healthchecks"
docker compose up -d --build
for service in postgres redis minio web worker sauvegarde frontend; do wait_healthy "$service"; done

if command -v curl >/dev/null; then
  curl --fail --silent --show-error http://127.0.0.1:3000/api/health
  printf '\n'
else
  echo "curl is missing; use a browser to verify http://127.0.0.1:3000/api/health." >&2
fi

echo "Local verification passed. Stack is left running; inspect it with: docker compose ps"
