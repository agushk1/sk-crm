#!/bin/bash
# Лише читання: воронка лічильника о 17:00 + замовлення з 12:12Z.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
console.log('FN', JSON.stringify(D.prepare('SELECT site,step,device,COUNT(DISTINCT s) n FROM fn GROUP BY site,step,device ORDER BY site,step,device').all()));
console.log('FNAD', JSON.stringify(D.prepare('SELECT site,step,ad,COUNT(DISTINCT s) n FROM fn GROUP BY site,step,ad').all()));
console.log('INV', JSON.stringify(D.prepare(\"SELECT site,step,x,device,COUNT(*) n FROM fn WHERE step IN ('inv','err') GROUP BY site,step,x,device\").all()));
for (const o of D.prepare(\"SELECT site,number,status,amount,created_at,paid_at FROM orders WHERE site IN ('sk','bk') AND created_at>? ORDER BY created_at\").all(Date.parse('2026-12-22T12:12:00Z'))) console.log('ORD',o.site,o.number,o.status,o.amount,new Date(o.created_at+72e5).toISOString().slice(11,16),o.paid_at?new Date(o.paid_at+72e5).toISOString().slice(11,16):'-');
"
