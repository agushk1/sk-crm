#!/bin/bash
# Встановлення CRM на чистий Ubuntu 24.04. Код має лежати в /opt/crm (git clone):
#   git clone git@github.com:OWNER/REPO.git /opt/crm && bash /opt/crm/scripts/install-ubuntu.sh crm.домен.ua
set -e
cd /opt/crm
DOMAIN="$1"
apt-get update && apt-get install -y curl git build-essential debian-keyring debian-archive-keyring apt-transport-https ufw
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt-get update && apt-get install -y caddy
id crm >/dev/null 2>&1 || useradd -m -s /bin/bash crm
chown -R crm:crm /opt/crm
git config --global --add safe.directory /opt/crm
sudo -u crm npm ci --omit=dev
if [ ! -f .env ]; then
  R() { openssl rand -hex 24; }
  PASS=$(openssl rand -base64 12 | tr -d '/+=')
  cat > .env <<ENV
PORT=3000
HOST=127.0.0.1
CRM_USERS={"Вадим":"$PASS"}
API_KEY=$(R)
AGENT_KEY=$(R)
HOOK_KEY=$(R)
ENV
  chown crm:crm .env && chmod 600 .env
  echo "=============================================="
  echo " Пароль входу в CRM: $PASS"
  echo " (запиши собі, у чат не пиши)"
  echo "=============================================="
fi
cat > /etc/systemd/system/crm.service <<UNIT
[Unit]
Description=CRM Smart Keys
After=network-online.target
[Service]
User=crm
WorkingDirectory=/opt/crm
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT
# HTTPS автоматично (Let's Encrypt)
echo "$DOMAIN {
  reverse_proxy 127.0.0.1:3000
}" > /etc/caddy/Caddyfile
systemctl daemon-reload && systemctl enable --now crm && systemctl restart caddy
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
# щоденний бекап бази, 14 днів
echo "0 4 * * * crm sqlite3 /opt/crm/data/crm.db \".backup /opt/crm/data/backup-\$(date +\%F).db\" && find /opt/crm/data -name 'backup-*.db' -mtime +14 -delete" > /etc/cron.d/crm-backup
apt-get install -y sqlite3
# автооновлення: кожні 5 хв забирає нові зміни з GitHub і перезапускає CRM
cat > /usr/local/bin/crm-update <<'UPD'
#!/bin/bash
cd /opt/crm || exit 1
OLD=$(git rev-parse HEAD)
git pull -q --ff-only || exit 1
NEW=$(git rev-parse HEAD)
[ "$OLD" = "$NEW" ] && exit 0
chown -R crm:crm /opt/crm
git diff --name-only "$OLD" "$NEW" | grep -q package-lock.json && sudo -u crm npm ci --omit=dev
systemctl restart crm
echo "$(date) оновлено до $NEW" >> /var/log/crm-update.log
UPD
chmod +x /usr/local/bin/crm-update
echo "*/5 * * * * root /usr/local/bin/crm-update" > /etc/cron.d/crm-update
echo "Готово: https://$DOMAIN"
