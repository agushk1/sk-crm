#!/bin/bash
# GirlHour на тестову адресу (PR 2, db42019) + перевірка SK і BK. Вадим 22.12: «Так, сьогодні». Лише читання SK/BK, замовлень не створює.
for i in $(seq 1 30); do git -C /opt/shop merge-base --is-ancestor db42019 HEAD 2>/dev/null && [ -f /opt/shop/shop/src/goods/index.js ] && break; sleep 10; done
git -C /opt/shop log --oneline -1
sleep 5
bash /opt/shop/shop/deploy/gh-test.sh 2>&1 | tail -20
sleep 3
for h in smart-keys.com.ua buykey.com.ua; do
  for u in / /windows-11-pro/ /cart/ "/marketplace-integration/google-feed/b573742161465e3a2deba881f9129298?langId=3"; do curl -s -o /tmp/c.out -w "$h $u %{http_code} %{size_download}\n" -H "Host: $h" "http://127.0.0.1:3100$u"; done
  curl -s -H "Host: $h" -H 'Content-Type: application/json' -X POST http://127.0.0.1:3100/api/cart -d '{"items":[{"sku":"win11pro","qty":1}],"promo":"SMART10"}' | head -c 300; echo
  curl -s -w " %{http_code}\n" -H "Host: $h" -H 'Content-Type: application/json' -X POST http://127.0.0.1:3100/api/checkout -d '{"email":"bad","items":[{"sku":"win11pro","qty":1}]}'
done
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "const s=require('./src/settings');console.log('mono token sk',!!s.monoToken('sk'),'bk',!!s.monoToken('bk'),'gh',!!s.monoToken('gh'))"
journalctl -u sk-shop --since "-10 min" --no-pager | grep -iv "fn\b" | grep -i "error\|fail\|503\|goods" | tail -15
systemctl is-active sk-shop
