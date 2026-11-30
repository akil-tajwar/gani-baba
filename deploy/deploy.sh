#!/usr/bin/env bash
# Forced command for the CI key: the key can run this and nothing else.
# Input: commit SHA as the SSH command; registry user and token on stdin.
set -euo pipefail
cd /opt/gani-baba
exec 9>/var/lib/gani-baba/deploy.lock
flock -n 9 || { echo "Another deploy is running" >&2; exit 1; }

tag="${SSH_ORIGINAL_COMMAND:-}"
[[ "$tag" =~ ^[0-9a-f]{40}$ ]] || { echo "Expected a full commit SHA" >&2; exit 2; }
IFS= read -r user
IFS= read -r token

# Throwaway login, so no registry token stays on the server
DOCKER_CONFIG="$(mktemp -d)"
export DOCKER_CONFIG
trap 'rm -rf "$DOCKER_CONFIG"' EXIT
printf '%s' "$token" | docker login ghcr.io -u "$user" --password-stdin >/dev/null 2>&1
unset token

state=/var/lib/gani-baba/current
previous="$(cat "$state" 2>/dev/null || true)"
up() { TAG="$1" docker compose up -d --wait --wait-timeout 180 </dev/null; }

TAG="$tag" docker compose pull --quiet </dev/null
if up "$tag"; then
  echo "$tag" > "$state"
  echo "Deployed $tag"
  # Remove this project's old images, keeping the new and previous versions
  for image in backend frontend; do
    repo="ghcr.io/akil-tajwar/gani-baba-$image"
    docker image ls "$repo" --format '{{.Tag}}' | while read -r old; do
      [[ "$old" == "$tag" || "$old" == "$previous" ]] || docker image rm "$repo:$old" >/dev/null || true
    done
  done
else
  echo "Health check failed for $tag" >&2
  if [[ -n "$previous" ]]; then
    up "$previous" && echo "Rolled back to $previous" >&2
  fi
  exit 1
fi
