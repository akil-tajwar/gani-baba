#!/usr/bin/env bash
# Nightly database backup, kept 14 days. Copy these off the server as well.
set -euo pipefail
umask 077
dir=/var/backups/gani-baba
mkdir -p "$dir"
cd /opt/gani-baba
out="$dir/$(date +%F-%H%M%S).dump"
trap 'rm -f "$out.part"' EXIT
TAG=none docker compose exec -T db pg_dump -U ganibaba -d ganibaba -Fc > "$out.part"
mv "$out.part" "$out"
find "$dir" -name '*.dump' -mtime +14 -delete
echo "$out"
