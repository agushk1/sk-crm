#!/bin/bash
# SK: свіжий знімок Хорошопу (seed/sk-parsed.json.gz + seed/sk-reviews.json, краул з контейнера Claude) -> база тестового SK,
# потім усі картинки SK на диск (поки домен ще веде на Хорошоп). Лише тестова адреса sk.45-67-217-218.sslip.io, живий сайт не чіпає.
set -e
cd /opt/shop/shop
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-$(date +%Y%m%d-%H%M)
gunzip -c seed/sk-parsed.json.gz > /tmp/sk-parsed.json
sudo -u crm SHOP_DATA=/opt/shop-data node scripts/import-crawl.js sk smart-keys.com.ua /tmp/sk-parsed.json sites/sk.json
sudo -u crm SHOP_DATA=/opt/shop-data node scripts/site-config.js sk sites/sk.json
# товари/сторінки, яких уже нема на Хорошопі (приховані там), ховаємо і тут
sudo -u crm node -e "const D=require('better-sqlite3')('/opt/shop-data/shop.sqlite');const P=new Set(JSON.parse(require('fs').readFileSync('/tmp/sk-parsed.json','utf8')).filter(p=>p.status==='200').map(p=>p.path));const rows=D.prepare(\"SELECT path FROM pages WHERE site='sk' AND type IN ('product','article','category') AND published=1\").all().filter(r=>!P.has(r.path));for(const r of rows)D.prepare(\"UPDATE pages SET published=0 WHERE site='sk' AND path=?\").run(r.path);console.log('hidden',rows.length,rows.slice(0,10).map(r=>r.path).join(' '))"
sudo -u crm python3 -I tools/media.py /opt/shop-data/shop.sqlite sk smart-keys.com.ua /opt/shop-data/media | tail -3
systemctl restart sk-shop; sleep 3
for u in / /windows-11-pro/ /windows/ /ru/ /blog/ /store-reviews/ /sitemap.xml /feeds/google.xml; do curl -s -o /dev/null -w "$u %{http_code}\n" -H "Host: sk.45-67-217-218.sslip.io" http://127.0.0.1:3100$u; done
sudo -u crm node -e "const D=require('better-sqlite3')('/opt/shop-data/shop.sqlite');for(const q of [\"SELECT type,COUNT(*) n FROM pages WHERE site='sk' GROUP BY type\",\"SELECT COUNT(*) n, SUM(in_stock) s FROM products WHERE site='sk'\",\"SELECT COUNT(*) n FROM reviews WHERE site='sk'\"]) console.log(JSON.stringify(D.prepare(q).all()))"
du -sh /opt/shop-data/media/sk
