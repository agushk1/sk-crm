#!/bin/bash
# BK: DNS, краул buykey.com.ua з сервера, розбір, відгуки магазину. Результат: /opt/shop-data/bk/ (лише читання сайту)
apt-get install -y -q dnsutils python3-bs4 python3-lxml >/dev/null 2>&1
for t in A AAAA MX TXT NS CAA; do echo "DNS $t: $(dig +short $t buykey.com.ua | tr '\n' ' ')"; done
echo "DNS www: $(dig +short www.buykey.com.ua | tr '\n' ' ')"
D=/opt/shop-data/bk; mkdir -p $D/raw; cd /opt/shop/shop
curl -sI https://buykey.com.ua/ | head -15
python3 -I tools/sitemap.py buykey.com.ua > $D/urls.txt; wc -l $D/urls.txt
sed 's/time.sleep(2)/time.sleep(0.4)/' tools/crawl.py > /tmp/crawl-fast.py
timeout 2400 python3 -I /tmp/crawl-fast.py $D/urls.txt $D/raw
cut -f2 $D/raw/_log.tsv | sort | uniq -c
python3 -I tools/parse.py $D/raw $D/parsed.json
timeout 1200 python3 -I tools/pag.py $D/parsed.json
timeout 600 python3 -I tools/store_reviews.py buykey.com.ua $D/store-reviews.json
chown -R crm:crm $D
python3 -I deploy/bk-summary.py
