#!/bin/bash
# Другий тест листа «Усе запрацювало?» Вадиму (картка 31.12 «Так, викладай і шли тест»; лист з усіма правками):
# лише лист відгуку по SK 5001 - лист «Замовлення №5001 | Ваш ключ (ТЕСТ)» уже в «Надісланих», CRM має поставити відгук у його ланцюжок.
set -e
KEY=$(grep -E '^CRM_SHOP_KEY=' /opt/shop-data/.env | cut -d= -f2- | tr -d '"'"'"' \r')
TOKEN=$(python3 -c "import sqlite3;r=sqlite3.connect('/opt/shop-data/shop.sqlite').execute(\"select token from orders where site='sk' and number=5001\").fetchone();print(r[0] if r else 'preview')")
H=$(dirname "$(readlink -f "$0")")/199-review-test.html
[ -f "$H" ] || H=/opt/crm/scripts/ops/199-review-test.html
echo "html=$H $(wc -c < "$H")"
python3 - "$H" "$TOKEN" > /tmp/199.json <<'PY'
import json,sys,re
h=open(sys.argv[1]).read().replace('review/3143/preview/','review/5001/%s/'%sys.argv[2]).replace('№3143','№5001')
h=re.sub(r'href="https://smart-keys\.com\.ua/u/[^"]*"','href="https://smart-keys.com.ua/"',h)
print(json.dumps({"shop":"SK","to":"halkin.vadym@gmail.com","kind":"review","ref":"5001","subject":"Усе запрацювало? Замовлення №5001","html":h}))
PY
curl -s -w "\nHTTP %{http_code}\n" -X POST https://crm.smart-keys.com.ua/api/shop/mail -H "X-Shop-Key: $KEY" -H 'Content-Type: application/json' -d @/tmp/199.json
sleep 3
journalctl -u crm --since "-3 min" --no-pager | grep -E "shop-mail|thread" | tail -5
