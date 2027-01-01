#!/usr/bin/env bash
set -euo pipefail

# Root-owned script placed at /opt/pulse-ota/deploy.sh (chmod 750).
# Invoked by GitHub Actions via: sudo /opt/pulse-ota/deploy.sh <git-sha>

TAG="${1:-}"
if [[ ! "$TAG" =~ ^[a-f0-9]{7,40}$ ]]; then
  echo "Invalid image tag: $TAG" >&2
  exit 1
fi

APP_DIR="/opt/pulse-ota"
cd "$APP_DIR"

export IMAGE_TAG="$TAG"
docker compose pull pulse-ota

# Persist the active tag for future restarts
if grep -q '^IMAGE_TAG=' .env; then
  sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$TAG/" .env
else
  echo "IMAGE_TAG=$TAG" >> .env
fi

docker compose up -d --remove-orphans

# Verify container health
for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:4101/health >/dev/null; then
    echo "pulse-ota healthy on tag $TAG"
    docker image prune -f >/dev/null 2>&1 || true
    exit 0
  fi
  sleep 2
done

echo "Health check failed for tag $TAG" >&2
docker compose logs --tail=30 pulse-ota >&2
exit 1
