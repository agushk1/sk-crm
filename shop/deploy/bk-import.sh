#!/bin/bash
# BK: докачати биті сторінки, розбір, імпорт у базу магазину (сайт bk, тестова адреса bk.45-67-217-218.sslip.io), картинки, перезапуск
D=/opt/shop-data/bk; cd /opt/shop/shop
python3 - <<'PY'
import gzip,hashlib,os
bad=[]
for l in open('/opt/shop-data/bk/urls.txt'):
    u=l.strip(); f='/opt/shop-data/bk/raw/'+hashlib.md5(u.encode()).hexdigest()+'.html.gz'
    try: h=gzip.open(f).read()
    except Exception: bad.append(u); continue
    if b'defaultHash' in h[:2000]: bad.append(u)
open('/opt/shop-data/bk/bad.txt','w').write('\n'.join(bad)+'\n'); print('BAD',len(bad),bad[:10])
PY
if [ -s $D/bad.txt ] && [ "$(wc -w < $D/bad.txt)" -gt 0 ]; then
  cp $D/raw/_log.tsv $D/raw/_log_main.tsv
  python3 -I tools/crawl2.py $D/bad.txt $D/raw
  python3 - <<'PY'
# зливаємо лог: нові статуси битих поверх основного
L='/opt/shop-data/bk/raw/'; m={}
for f in ['_log_main.tsv','_log.tsv']:
    for l in open(L+f):
        if l.strip(): m[l.split('\t')[0]]=l
open(L+'_log.tsv','w').write(''.join(m.values()))
PY
fi
cut -f2 $D/raw/_log.tsv | sort | uniq -c
python3 -I tools/parse.py $D/raw $D/parsed.json
timeout 1200 python3 -I tools/pag.py $D/parsed.json
python3 -I deploy/bk-summary.py
python3 -c "import json;json.dump({'https://buykey.com.ua/store-reviews/':json.load(open('$D/store-reviews.json'))},open('$D/reviews.json','w'),ensure_ascii=False)"
chown -R crm:crm $D
sudo -u crm SHOP_DATA=/opt/shop-data REVIEWS_FILE=$D/reviews.json node scripts/import-crawl.js bk buykey.com.ua $D/parsed.json sites/bk.json
sudo -u crm python3 -I tools/media.py /opt/shop-data/shop.sqlite bk buykey.com.ua /opt/shop-data/media | tail -5
systemctl restart sk-shop; sleep 3
for u in / /windows-11-professional/ /microsoft-windows/ /ru/ /blog/ /sitemap.xml; do curl -s -o /dev/null -w "$u %{http_code}\n" -H "Host: bk.45-67-217-218.sslip.io" http://127.0.0.1:3100$u; done
