#!/bin/bash
# Лише читання: лічильник кроків і RUM (усі сторінки) по пристроях з 12:12Z.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
const t=Date.parse('2026-12-22T12:12:00Z');
console.log('FN', JSON.stringify(D.prepare('SELECT site,step,device,ad,COUNT(DISTINCT s) n FROM fn GROUP BY site,step,device,ad ORDER BY site,step,device,ad').all()));
console.log('RUM-TTFB', JSON.stringify(D.prepare(\"SELECT site,strftime('%H',at/1000,'unixepoch','+2 hours') h,device,COUNT(*) n,ROUND(AVG(value)) avg FROM rum WHERE metric='TTFB' AND at>? GROUP BY site,h,device\").all(t)));
console.log('RUM-LCP', JSON.stringify(D.prepare(\"SELECT site,strftime('%H',at/1000,'unixepoch','+2 hours') h,device,COUNT(*) n,ROUND(AVG(value)) avg FROM rum WHERE metric='LCP' AND at>? GROUP BY site,h,device\").all(t)));
console.log('RUM-paths-m', JSON.stringify(D.prepare(\"SELECT path,COUNT(*) n FROM rum WHERE metric='LCP' AND device='m' AND at>? GROUP BY path ORDER BY n DESC LIMIT 15\").all(t)));
"
