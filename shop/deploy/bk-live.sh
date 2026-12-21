#!/bin/bash
# BK бойовий режим (Вадим 21.12: «Повністю бк переноси»):
# 1) новий ключ магазин->CRM: відкритий - лише в /opt/shop-data/.env, у CRM - лише sha256 (cfg SHOP_KEY_SHA256)
# 2) SHOP_LIVE=1 (замовлення в бот і CRM, конверсії); листи лишаються чернетками (SHOP_MAIL_LIVE не ставимо)
# 3) ще раз докачати картинки BK, поки домен веде на Хорошоп
set -e
E=/opt/shop-data/.env
KEY=$(openssl rand -hex 32); H=$(printf %s "$KEY" | sha256sum | cut -d' ' -f1)
sed -i '/^CRM_SHOP_KEY=/d;/^SHOP_LIVE=/d' $E
printf 'CRM_SHOP_KEY=%s\nSHOP_LIVE=1\n' "$KEY" >> $E
DBP=$(grep -E '^DB_PATH=' /opt/crm/.env | cut -d= -f2-); DBP=${DBP:-/opt/crm/data/crm.db}
sudo -u crm node -e "const D=require('/opt/crm/node_modules/better-sqlite3')(process.argv[1]);D.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run('cfg:SHOP_KEY_SHA256',process.argv[2]);console.log('crm hash set')" "$DBP" "$H"
cd /opt/shop/shop && sudo -u crm python3 -I tools/media.py /opt/shop-data/shop.sqlite bk buykey.com.ua /opt/shop-data/media | tail -3
systemctl restart sk-shop; sleep 4
systemctl is-active sk-shop caddy
grep -E '^[A-Z_]+=' $E | sed -E 's/=.*/=***/'
curl -s -o /dev/null -w "local bk %{http_code}\n" -H "Host: buykey.com.ua" http://127.0.0.1:3100/
curl -s -X POST -H "X-Shop-Key: $KEY" -H 'Content-Type: application/json' -d '{}' -o /dev/null -w "crm shop-key check %{http_code} (400 = ключ прийнято)\n" https://crm.smart-keys.com.ua/api/shop/orders
dig +short A buykey.com.ua @a.ns.services
