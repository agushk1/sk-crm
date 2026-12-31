#!/bin/bash
# Тест листа «Усе запрацювало?» Вадиму (картка 31.12 «Так, викладай і шли тест»): спершу імітація листа бота з ключем
# по тестовому замовленню SK 5001, потім сам лист відгуку - CRM має поставити його в той самий ланцюжок (Re:).
set -e
TO="halkin.vadym@gmail.com"
KEY=$(grep -E '^CRM_SHOP_KEY=' /opt/shop-data/.env | cut -d= -f2- | tr -d '"'"'"' \r')
DB=$(ls /opt/shop-data/*.sqlite 2>/dev/null | grep -v bak | head -1)
TOKEN=$(python3 -c "import sqlite3,sys;r=sqlite3.connect(sys.argv[1]).execute(\"select token from orders where site='sk' and number=5001\").fetchone();print(r[0] if r else 'preview')" "$DB")
echo "db=$DB token=${TOKEN:0:4}..."
H=/opt/crm/scripts/ops/196-review-test.html
[ -f "$H" ] || H=$(dirname "$0")/196-review-test.html
python3 - "$H" "$TOKEN" > /tmp/196.json <<'PY'
import json,sys,re
h=open(sys.argv[1]).read().replace('review/3143/preview/','review/5001/%s/'%sys.argv[2]).replace('№3143','№5001')
h=re.sub(r'href="https://smart-keys\.com\.ua/u/[^"]*"','href="https://smart-keys.com.ua/"',h)
print(json.dumps({"shop":"SK","to":"halkin.vadym@gmail.com","kind":"review","ref":"5001","subject":"Усе запрацювало? Замовлення №5001","html":h}))
PY
curl -s -X POST https://crm.smart-keys.com.ua/api/shop/mail -H "X-Shop-Key: $KEY" -H 'Content-Type: application/json' \
  -d "{\"shop\":\"SK\",\"to\":\"$TO\",\"kind\":\"order\",\"ref\":\"5001\",\"subject\":\"Замовлення №5001 | Ваш ключ (ТЕСТ)\",\"text\":\"Тестовий лист: так виглядає лист бота з ключем. Наступний лист має прийти в цій самій розмові.\"}"; echo
sleep 20
curl -s -X POST https://crm.smart-keys.com.ua/api/shop/mail -H "X-Shop-Key: $KEY" -H 'Content-Type: application/json' -d @/tmp/196.json; echo
journalctl -u crm --since "-2 min" --no-pager | grep -E "shop-mail|thread" | tail -5
