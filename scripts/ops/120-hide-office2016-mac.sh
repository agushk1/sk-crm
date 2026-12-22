#!/bin/bash
# Вадим 22.12: «я взагалі не хочу цей товар» - Office 2016 H&B для Mac з прив'язкою: немає в наявності + сторінки приховати (не видаляти), SK і BK.
set -e
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-o16mac-$(date +%H%M)
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
const rows=D.prepare(\"SELECT site,sku,price,in_stock FROM products WHERE sku LIKE '%2016%mac%' OR sku LIKE 'office2016hb-mac%'\").all(); console.log('found',rows);
for (const r of rows) {
  D.prepare('UPDATE products SET in_stock=0 WHERE site=? AND sku=?').run(r.site,r.sku);
  console.log('pages hidden', r.site, r.sku, D.prepare('UPDATE pages SET published=0 WHERE site=? AND sku=?').run(r.site,r.sku).changes);
}
"
for p in /office-2016-home-business-mac/ ; do curl -s -o /dev/null -w "\$p %{http_code}\n" --resolve smart-keys.com.ua:443:127.0.0.1 "https://smart-keys.com.ua$p"; done
curl -s --resolve smart-keys.com.ua:443:127.0.0.1 https://smart-keys.com.ua/feeds/google.xml | grep -c "2016.*Mac\|mac-bind" || true
