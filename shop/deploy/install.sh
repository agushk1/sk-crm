#!/bin/bash
# Встановлення магазину на сервер CRM (тестовий режим). Запускається з ops-скрипта від root.
# Код: /opt/shop (гілка магазину), дані: /opt/shop-data, сервіс sk-shop на 127.0.0.1:3100, Caddy проксує тестові адреси.
set -e
BR=${SHOP_BRANCH:-claude/project-thread-dlr6yz}
URL=$(git -C /opt/crm remote get-url origin)
if [ ! -d /opt/shop/.git ]; then
  git clone -q -b "$BR" "$URL" /opt/shop
else
  git -C /opt/shop fetch -q origin "$BR" && git -C /opt/shop reset -q --hard "origin/$BR"
fi
git config --global --add safe.directory /opt/shop
mkdir -p /opt/shop-data && chown -R crm:crm /opt/shop /opt/shop-data
cd /opt/shop/shop && sudo -u crm npm ci --omit=dev --silent
apt-get install -y -q python3-requests >/dev/null
# перший імпорт SK з краулу + картинки
if [ ! -f /opt/shop-data/shop.sqlite ]; then
  gunzip -c seed/sk-parsed.json.gz > /tmp/sk-parsed.json
  sudo -u crm SHOP_DATA=/opt/shop-data node scripts/import-crawl.js sk smart-keys.com.ua /tmp/sk-parsed.json sites/sk.json
fi
sudo -u crm python3 -I tools/media.py /opt/shop-data/shop.sqlite sk smart-keys.com.ua /opt/shop-data/media | tail -2
[ -f /opt/shop-data/.env ] || { echo "SHOP_PORT=3100" > /opt/shop-data/.env; chown crm:crm /opt/shop-data/.env; chmod 600 /opt/shop-data/.env; }
cat > /etc/systemd/system/sk-shop.service <<'UNIT'
[Unit]
Description=Smart Keys shop
After=network.target
[Service]
User=crm
WorkingDirectory=/opt/shop/shop
EnvironmentFile=/opt/shop-data/.env
Environment=SHOP_DATA=/opt/shop-data
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT
# оновлення коду магазину щохвилини (як у CRM)
cat > /usr/local/bin/shop-update <<'UPD'
#!/bin/bash
exec 9>/var/lock/shop-update.lock; flock -n 9 || exit 0
cd /opt/shop || exit 1
BR=$(git rev-parse --abbrev-ref HEAD)
OLD=$(git rev-parse HEAD)
git fetch -q origin "$BR" && git reset -q --hard "origin/$BR" || exit 1
NEW=$(git rev-parse HEAD)
[ "$OLD" = "$NEW" ] && exit 0
chown -R crm:crm /opt/shop
git diff --name-only "$OLD" "$NEW" | grep -q shop/package-lock.json && (cd shop && sudo -u crm npm ci --omit=dev --silent)
# конфіг сайту з репо -> база (меню, теги, тексти гарантії тощо)
for f in shop/sites/*.json; do id=$(basename "$f" .json); sudo -u crm SHOP_DATA=/opt/shop-data node shop/scripts/site-config.js "$id" "$f"; done
systemctl restart sk-shop
echo "$(date -Is) shop $NEW" >> /var/log/shop-update.log
UPD
chmod +x /usr/local/bin/shop-update
echo "* * * * * root /usr/local/bin/shop-update" > /etc/cron.d/shop-update
# Caddy: тестові адреси магазину (DNS не потрібен - sslip.io)
if ! grep -q 'sslip.io' /etc/caddy/Caddyfile; then
  cat >> /etc/caddy/Caddyfile <<'CADDY'

sk.45-67-217-218.sslip.io, bk.45-67-217-218.sslip.io {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3100
}
CADDY
fi
systemctl daemon-reload && systemctl enable --now sk-shop && systemctl restart sk-shop && systemctl reload caddy
sleep 3
systemctl is-active sk-shop caddy
curl -s -o /dev/null -w "local %{http_code}\n" -H "Host: sk.45-67-217-218.sslip.io" http://127.0.0.1:3100/windows-11-pro/
free -h | head -2
