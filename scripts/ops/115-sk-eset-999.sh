#!/bin/bash
# Вадим 22.12: «нод не чіпай, все інше ок» - ESET Home Security Essential 12 міс 1 ПК на SK 849 -> 999 (лише sku esetessential).
set -e
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-eset-$(date +%H%M)
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
console.log('before',D.prepare(\"SELECT sku,price,old_price FROM products WHERE site='sk' AND sku='esetessential'\").get());
D.prepare(\"UPDATE products SET price=999 WHERE site='sk' AND sku='esetessential' AND price=849\").run();
console.log('after',D.prepare(\"SELECT sku,price,old_price FROM products WHERE site='sk' AND sku='esetessential'\").get());
const n=D.prepare(\"SELECT path FROM pages WHERE site='sk' AND (title LIKE '%849%' OR description LIKE '%849%') AND path LIKE '%eset%'\").all(); console.log('seo with 849',n);
"
systemctl restart sk-shop; sleep 4
for p in /eset-home-security-essential/ /ru/eset-home-security-essential/ /eset/; do curl -s --resolve smart-keys.com.ua:443:127.0.0.1 "https://smart-keys.com.ua$p" | grep -o -E 'itemprop="price" content="[0-9]+"|"price":"?[0-9]+' | sort | uniq -c | head -4; echo "$p"; done
curl -s --resolve smart-keys.com.ua:443:127.0.0.1 "https://smart-keys.com.ua/marketplace-integration/google-feed/b573742161465e3a2deba881f9129298?langId=3" | grep -A8 "<g:id>esetessential</g:id>" | grep -E "price"
