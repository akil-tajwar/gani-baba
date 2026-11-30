#!/usr/bin/env bash
# Loads a pg_dump custom-format file into the empty database:
#   sudo /opt/gani-baba/restore-db.sh file.dump
# Then points product images saved with a localhost address at the live site.
set -euo pipefail
[[ -f "${1:-}" ]] || { echo "Usage: $0 file.dump" >&2; exit 2; }
file="$(realpath "$1")"
cd /opt/gani-baba
export TAG=none
sql() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -U ganibaba -d ganibaba "$@"; }

count="$(sql -Atc "select count(*) from information_schema.tables where table_schema = 'public'" </dev/null)"
[[ "$count" == 0 ]] || { echo "The database already has tables; refusing to overwrite it" >&2; exit 1; }

docker compose exec -T db pg_restore -U ganibaba -d ganibaba -n public --no-owner --no-privileges \
  --single-transaction --exit-on-error < "$file"
sql -c "update products set photo_url = regexp_replace(photo_url, '^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?/', 'https://ganibaba.com/') where photo_url ~ '^https?://(localhost|127\.0\.0\.1)[:/]'" </dev/null
sql -c "alter table otp_verification add column if not exists verified_at timestamp, add column if not exists attempts integer not null default 0" </dev/null
echo "Restored"
