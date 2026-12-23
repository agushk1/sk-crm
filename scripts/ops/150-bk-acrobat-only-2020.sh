#!/bin/bash
# Вадим 23.12: «8 так» - Acrobat лише 2020. BK: картку Acrobat Pro DC 12 міс приховати (не видаляти), адреси -> 302 на Acrobat Pro 2020.
# SK змінено через адмінку (назва й тексти 2020, артикул той самий).
set -e
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-acrobat-$(date +%H%M)
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
const tgt={uk:(D.prepare(\"SELECT path FROM pages WHERE site='bk' AND sku='acrobat-pro-2020' AND lang='uk' AND published=1\").get()||{}).path,ru:(D.prepare(\"SELECT path FROM pages WHERE site='bk' AND sku='acrobat-pro-2020' AND lang='ru' AND published=1\").get()||{}).path};
if(!tgt.uk||!tgt.ru) throw new Error('немає сторінок 2020 на BK');
const ins=D.prepare('INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)');
for(const p of D.prepare(\"SELECT path,lang FROM pages WHERE site='bk' AND sku='adobeacrobatprodc'\").all()){ins.run('bk',p.path,tgt[p.lang]);console.log('302',p.path,'->',tgt[p.lang]);}
D.prepare(\"UPDATE products SET in_stock=0 WHERE site='bk' AND sku='adobeacrobatprodc'\").run();
D.prepare(\"UPDATE pages SET published=0 WHERE site='bk' AND sku='adobeacrobatprodc'\").run();
console.log(D.prepare(\"SELECT site,sku,name_uk,price,in_stock FROM products WHERE sku IN ('adobeacrobatprodc','acrobat-pro-2020')\").all());
"
for u in /adobe-acrobat-pro-dc-1-rik/ /ru/adobe-acrobat-pro-dc-1-rik/ /adobe-acrobat-pro-2020/ /adobe/ /dyzain-i-hrafika/; do curl -s -o /dev/null -w "bk $u %{http_code} %{redirect_url}\n" -H "Host: buykey.com.ua" "http://127.0.0.1:3100$u"; done
curl -s -H "Host: buykey.com.ua" "http://127.0.0.1:3100/adobe/" | grep -c "acrobat-pro-dc" || true
for u in /adobe-acrobat-pro/ /ru/adobe-acrobat-pro/; do curl -s -o /dev/null -w "sk $u %{http_code}\n" -H "Host: smart-keys.com.ua" "http://127.0.0.1:3100$u"; done
