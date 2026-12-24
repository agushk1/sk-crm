#!/bin/bash
# Вадим 24.12: «Ок» на питання 37 - Adobe CC Pro 3 місяці прибрати з Google-фіду (на сайті лишається).
set -e
for i in $(seq 1 30); do git -C /opt/shop merge-base --is-ancestor e0e721b HEAD 2>/dev/null && break; sleep 10; done
git -C /opt/shop log --oneline -1; sleep 5
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
for(const r of D.prepare(\"SELECT path,data FROM pages WHERE site='sk' AND sku='adobe-creative-cloud-pro-3m'\").all()){const d=JSON.parse(r.data||'{}');d.feed={...(d.feed||{}),off:1};D.prepare('UPDATE pages SET data=? WHERE site=? AND path=?').run(JSON.stringify(d),'sk',r.path);console.log('feed off',r.path);}
"
for l in 3 1; do curl -s -H "Host: smart-keys.com.ua" "http://127.0.0.1:3100/marketplace-integration/google-feed/b573742161465e3a2deba881f9129298?langId=$l" > /tmp/f.xml; echo "lang$l items $(grep -c '<item>' /tmp/f.xml) 3m $(grep -c 'adobe-creative-cloud-pro-3m</g:id>' /tmp/f.xml) cc $(grep -c '>adobecc</g:id>' /tmp/f.xml)"; done
grep -o '<item><g:id>adobecc</g:id><g:title>[^<]*</g:title><g:description>[^<]*' /tmp/f.xml
for u in / /adobe-creative-cloud-pro/ /adobe-creative-cloud-pro-3m/ /cart/; do curl -s -o /dev/null -w "sk $u %{http_code}\n" -H "Host: smart-keys.com.ua" "http://127.0.0.1:3100$u"; done
curl -s -o /dev/null -w "bk / %{http_code}\n" -H "Host: buykey.com.ua" http://127.0.0.1:3100/
systemctl is-active sk-shop
