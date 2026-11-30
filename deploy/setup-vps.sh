#!/usr/bin/env bash
# One-time server setup (Ubuntu or Debian). Run as root from a checkout of this repo:
#   sudo bash deploy/setup-vps.sh
# Safe to re-run: existing secrets, keys and nginx sites are kept.
set -euo pipefail
DOMAIN=ganibaba.com
APP=/opt/gani-baba
STATE=/var/lib/gani-baba
src="$(cd "$(dirname "$0")/.." && pwd)"

[[ $EUID -eq 0 ]] || { echo "Run as root" >&2; exit 1; }
. /etc/os-release
[[ "$ID" == ubuntu || "$ID" == debian ]] || { echo "Only Ubuntu and Debian are supported" >&2; exit 1; }

# Stop rather than fight with something already running here
if [[ ! -f "$APP/docker-compose.yml" ]]; then
  for port in 6050 6060; do
    [[ -z "$(ss -Hltn "sport = :$port")" ]] || { echo "Port $port is already in use" >&2; exit 1; }
  done
  if [[ -n "$(ss -Hltn 'sport = :5432')" && "${IGNORE_EXISTING_POSTGRES:-}" != 1 ]]; then
    echo "Postgres is already running on this server. If it holds the shop's data, stop and ask first." >&2
    echo "Otherwise re-run with IGNORE_EXISTING_POSTGRES=1 (it will not be touched)." >&2
    exit 1
  fi
  web="$(ss -Hltnp 'sport = :80' || true)"
  [[ -z "$web" || "$web" == *nginx* ]] || { echo "Port 80 is used by something other than nginx" >&2; exit 1; }
fi

echo "== Packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq ca-certificates curl openssl nginx certbot python3-certbot-nginx
if ! docker compose version >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$ID $VERSION_CODENAME stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker nginx

echo "== Deploy user and files"
id gbdeploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash gbdeploy
usermod -aG docker gbdeploy
install -d -o root -g gbdeploy -m 0750 "$APP"
install -d -o gbdeploy -g gbdeploy -m 0750 "$STATE"
install -o root -g gbdeploy -m 0640 "$src/docker-compose.yml" "$APP/docker-compose.yml"
install -o root -g gbdeploy -m 0750 "$src/deploy/deploy.sh" "$APP/deploy.sh"
install -o root -g root -m 0700 "$src/deploy/backup-db.sh" "$APP/backup-db.sh"
install -o root -g root -m 0700 "$src/deploy/restore-db.sh" "$APP/restore-db.sh"

if [[ ! -f "$APP/backend.env" ]]; then
  read -rsp "sms.net.bd API key (hidden, Enter to add later): " sms; echo
  dbpass="$(openssl rand -hex 24)"
  umask 077
  cat > "$APP/db.env" <<EOF
POSTGRES_USER=ganibaba
POSTGRES_DB=ganibaba
POSTGRES_PASSWORD=$dbpass
EOF
  cat > "$APP/backend.env" <<EOF
DATABASE_URL=postgresql://ganibaba:$dbpass@db:5432/ganibaba
DATABASE_SSL=false
JWT_SECRET=$(openssl rand -hex 48)
ACCESS_TOKEN_EXPIRES_IN=24h
OTP_SECRET=$(openssl rand -hex 32)
SMS_API_KEY=$sms
API_BASE_URL=https://$DOMAIN
CORS_ORIGINS=https://$DOMAIN
EOF
  unset sms dbpass
  chown root:gbdeploy "$APP/db.env" "$APP/backend.env"
  chmod 0640 "$APP/db.env" "$APP/backend.env"
  umask 022
fi

echo "== Database"
(cd "$APP" && TAG=none docker compose up -d --wait db)
cat > /etc/cron.d/gani-baba-backup <<EOF
15 3 * * * root $APP/backup-db.sh >/dev/null
EOF

echo "== Website"
site=/etc/nginx/sites-available/gani-baba
if [[ ! -f "$site" ]]; then
  install -m 0644 "$src/deploy/nginx.conf" "$site"
  ln -sf "$site" /etc/nginx/sites-enabled/gani-baba
fi
nginx -t
systemctl reload nginx
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then
  ufw allow 80/tcp
  ufw allow 443/tcp
fi
if [[ ! -d "/etc/letsencrypt/live/$DOMAIN" ]]; then
  certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --redirect --agree-tos --register-unsafely-without-email -n \
    || echo "HTTPS not ready: point $DOMAIN and www.$DOMAIN at this server, then re-run this script" >&2
fi

echo "== CI key"
auth=/home/gbdeploy/.ssh/authorized_keys
if [[ ! -s "$auth" ]]; then
  tmp="$(mktemp -d -p /dev/shm)"
  trap 'rm -rf "$tmp"' EXIT
  ssh-keygen -q -t ed25519 -N '' -C gani-baba-ci -f "$tmp/key"
  install -d -o gbdeploy -g gbdeploy -m 0700 /home/gbdeploy/.ssh
  echo "restrict,command=\"$APP/deploy.sh\" $(cat "$tmp/key.pub")" > "$auth"
  chown gbdeploy:gbdeploy "$auth"
  chmod 0600 "$auth"
  port="$(awk '{print $4}' <<<"${SSH_CONNECTION:-}")"
  port="${port:-22}"
  host="$DOMAIN"
  [[ "$port" == 22 ]] || host="[$DOMAIN]:$port"
  echo
  echo "Add these to the GitHub 'production' environment. The private key is shown only once."
  echo "--- VPS_HOST: $DOMAIN   VPS_PORT: $port   VPS_USER: gbdeploy"
  echo "--- VPS_KNOWN_HOSTS:"
  echo "$host $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
  echo "--- VPS_SSH_KEY:"
  cat "$tmp/key"
fi
echo "Setup finished. Next: restore the database with $APP/restore-db.sh, then enable deploys."
