#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/writer-expert-market"
DATA_DIR="/var/lib/writer-expert-market"
BACKUP_DIR="/var/lib/writer-expert-market/backups"
ENV_DIR="/etc/writer-expert-market"
ENV_FILE="${ENV_DIR}/server.env"

export DEBIAN_FRONTEND=noninteractive

if ! command -v nginx >/dev/null 2>&1 || ! command -v sqlite3 >/dev/null 2>&1; then
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg nginx sqlite3 ufw
fi

NEED_NODE=0
if ! command -v node >/dev/null 2>&1; then
  NEED_NODE=1
else
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
  if [ "${NODE_MAJOR}" -lt 24 ]; then
    NEED_NODE=1
  fi
fi

if [ "${NEED_NODE}" -eq 1 ]; then
  mkdir -p /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
    | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" \
    > /etc/apt/sources.list.d/nodesource.list
  apt-get update -y
  apt-get install -y nodejs
fi

if ! id -u writer-market >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin writer-market
fi

mkdir -p "${APP_DIR}/dist/web" "${APP_DIR}/dist/server" "${DATA_DIR}" "${BACKUP_DIR}" "${ENV_DIR}" /var/www/writer-downloads
chown -R writer-market:writer-market "${DATA_DIR}"
chmod 750 "${DATA_DIR}" "${BACKUP_DIR}"
chmod 755 /var/www/writer-downloads
chmod 640 "${DATA_DIR}"/expert-market.db* 2>/dev/null || true

if [ ! -f "${ENV_FILE}" ]; then
  MASTER_KEY="$(openssl rand -hex 32)"
  ADMIN_PASS="$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 16)"
  cat > "${ENV_FILE}" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=4318
EXPERT_MARKET_DB_PATH=${DATA_DIR}/expert-market.db
EXPERT_MARKET_WEB_DIST=${APP_DIR}/dist/web
EXPERT_MASTER_KEY=${MASTER_KEY}
WEBMASTER_USERNAME=webmaster
WEBMASTER_PASSWORD=${ADMIN_PASS}
EOF
  cat > "${ENV_DIR}/webmaster-credentials.txt" <<EOF
Webmaster Portal Path: /webmaster
Username: webmaster
Initial Password: ${ADMIN_PASS}
EOF
  chmod 600 "${ENV_DIR}/webmaster-credentials.txt"
  chmod 600 "${ENV_FILE}"
  chown root:writer-market "${ENV_FILE}"
  chmod 640 "${ENV_FILE}"
fi

cp "${APP_DIR}/deploy/writer-expert-market.service" /etc/systemd/system/writer-expert-market.service
systemctl daemon-reload
systemctl enable writer-expert-market.service
systemctl restart writer-expert-market.service

cp "${APP_DIR}/deploy/nginx-expert-market.conf" /etc/nginx/sites-available/writer-expert-market
ln -sf /etc/nginx/sites-available/writer-expert-market /etc/nginx/sites-enabled/writer-expert-market
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx
systemctl reload nginx

cat > /etc/cron.daily/writer-expert-market-backup <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
DB="/var/lib/writer-expert-market/expert-market.db"
OUT="/var/lib/writer-expert-market/backups/expert-market-$(date +%Y%m%d).db"
if [ -f "${DB}" ]; then
  sqlite3 "${DB}" ".backup '${OUT}'"
  chown writer-market:writer-market "${OUT}"
  chmod 640 "${OUT}"
  find /var/lib/writer-expert-market/backups -type f -name "*.db" -mtime +14 -delete
fi
EOF
chmod +x /etc/cron.daily/writer-expert-market-backup

ufw allow 22/tcp >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true
ufw --force enable >/dev/null 2>&1 || true

for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1/api/health >/dev/null 2>&1; then
    echo "Writer Expert Marketplace is live and healthy!"
    exit 0
  fi
  sleep 1
done

systemctl status writer-expert-market.service --no-pager
exit 1
