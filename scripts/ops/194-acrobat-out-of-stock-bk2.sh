#!/bin/bash
# Вадим 31.12: «поки став товар "нема в наявності"» - на BK Acrobat Pro 2020 продається під артикулом acrobat-pro-2020. Лише in_stock=0, сторінку не ховаємо.
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e '
const {db}=require("./src/db");
console.log("bk updated", db.prepare("UPDATE products SET in_stock=0, updated_at=? WHERE site=? AND sku=?").run(Date.now(),"bk","acrobat-pro-2020").changes);
console.log(JSON.stringify(db.prepare("SELECT p.site,p.sku,p.in_stock,pg.path,pg.published FROM products p LEFT JOIN pages pg ON pg.site=p.site AND pg.sku=p.sku WHERE lower(p.sku) LIKE ?").all("%acrobat%")));
'
F="/marketplace-integration/google-feed/b573742161465e3a2deba881f9129298?langId=3"
curl -s -H "Host: buykey.com.ua" "http://127.0.0.1:3100$F" > /tmp/bkf.xml; python3 - <<'P'
import re;s=open('/tmp/bkf.xml').read()
for m in re.finditer(r'<item>(.*?)</item>',s,re.S):
  if 'acrobat' in m.group(1).lower(): print(re.search(r'<g:id>([^<]*)',m.group(1)).group(1), re.search(r'<g:availability>([^<]*)',m.group(1)).group(1))
P
