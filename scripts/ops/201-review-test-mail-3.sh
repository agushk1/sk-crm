#!/bin/bash
# Третій тест (повтор 200 - html не потрапив у коміт) листа «Усе запрацювало?» (картка Вадима 31.12 «Так, викладай і шли тест»; зірка тепер відкриває відповідь у пошті).
# На halkin сьогодні вже ліміт CRM (3 листи на адресу), тому тест - на другу пошту Вадима i.am (лише подивитись вигляд і mailto).
set -e
KEY=$(grep -E '^CRM_SHOP_KEY=' /opt/shop-data/.env | cut -d= -f2- | tr -d '"'"'"' \r')
TOKEN=$(python3 -c "import sqlite3;r=sqlite3.connect('/opt/shop-data/shop.sqlite').execute(\"select token from orders where site='sk' and number=5001\").fetchone();print(r[0] if r else 'preview')")
H=/opt/crm/scripts/ops/201-review-test.html
python3 - "$H" "$TOKEN" > /tmp/201.json <<'PY'
import json,sys,re
h=open(sys.argv[1]).read().replace('review/3143/preview/','review/5001/%s/'%sys.argv[2]).replace('3143','5001')
h=re.sub(r'href="https://smart-keys\.com\.ua/u/[^"]*"','href="https://smart-keys.com.ua/"',h)
print(json.dumps({"shop":"SK","to":"i.am.vadym.halkin@gmail.com","kind":"review","ref":"5001","subject":"Усе запрацювало? Замовлення №5001","html":h}))
PY
curl -s -w "\nHTTP %{http_code}\n" -X POST https://crm.smart-keys.com.ua/api/shop/mail -H "X-Shop-Key: $KEY" -H 'Content-Type: application/json' -d @/tmp/201.json
