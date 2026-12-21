#!/bin/bash
# BK бойовий режим (Вадим 21.12: «Повністю бк переноси»):
# 1) новий ключ магазин->CRM: відкритий - лише в /opt/shop-data/.env, у CRM - лише sha256 (cfg SHOP_KEY_SHA256)
# 2) SHOP_LIVE=1 (замовлення в бот і CRM, конверсії); листи лишаються чернетками (SHOP_MAIL_LIVE не ставимо)
# 3) Caddy: buykey.com.ua -> магазин, www -> 301 на без www
set -e
E=/opt/shop-data/.env
KEY=$(openssl rand -hex 32); H=$(printf %s "$KEY" | sha256sum | cut -d' ' -f1)
sed -i '/^CRM_SHOP_KEY=/d;/^SHOP_LIVE=/d' $E
printf 'CRM_SHOP_KEY=%s\nSHOP_LIVE=1\n' "$KEY" >> $E
DBP=$(grep -E '^DB_PATH=' /opt/crm/.env | cut -d= -f2-); DBP=${DBP:-/opt/crm/data/crm.db}
sudo -u crm node -e "const D=require('/opt/crm/node_modules/better-sqlite3')(process.argv[1]);D.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run('cfg:SHOP_KEY_SHA256',process.argv[2]);console.log('crm hash set')" "$DBP" "$H"
if ! grep -q '^buykey.com.ua' /etc/caddy/Caddyfile; then
  cat >> /etc/caddy/Caddyfile <<'CADDY'

buykey.com.ua {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3100
}
www.buykey.com.ua {
	redir https://buykey.com.ua{uri} 301
}
CADDY
fi
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -1
systemctl reload caddy; systemctl restart sk-shop; sleep 4
systemctl is-active sk-shop caddy
grep -E '^[A-Z_]+=' $E | sed -E 's/=.*/=***/'
curl -s -o /dev/null -w "local bk %{http_code}\n" -H "Host: buykey.com.ua" http://127.0.0.1:3100/
curl -s -X POST -H "X-Shop-Key: $KEY" -H 'Content-Type: application/json' -d '{}' -o /dev/null -w "crm shop-key check %{http_code} (400 = ключ прийнято)\n" https://crm.smart-keys.com.ua/api/shop/orders
dig +short A buykey.com.ua @a.ns.services
