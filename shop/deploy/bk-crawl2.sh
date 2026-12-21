#!/bin/bash
# BK: повторний краул з обходом JS-перевірки (лише читання сайту) + показ сирої головної для налаштування розбору
D=/opt/shop-data/bk; cd /opt/shop/shop
python3 - <<'PY'
import gzip,hashlib
u='https://buykey.com.ua/windows-11-professional/'
h=gzip.open('/opt/shop-data/bk/raw/'+hashlib.md5(u.encode()).hexdigest()+'.html.gz').read().decode('utf8','replace')
print('OLD RAW LEN',len(h)); print(h[:2500])
PY
timeout 2400 python3 -I tools/crawl2.py $D/urls.txt $D/raw
cut -f2 $D/raw/_log.tsv | sort | uniq -c
python3 -I tools/parse.py $D/raw $D/parsed.json
timeout 1200 python3 -I tools/pag.py $D/parsed.json
chown -R crm:crm $D
python3 -I deploy/bk-summary.py
