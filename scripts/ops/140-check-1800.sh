#!/bin/bash
# Лише читання: замовлення SK/BK з 12:12Z, лічильник, журнал звірки.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
for (const o of D.prepare(\"SELECT site,number,status,amount,created_at,paid_at FROM orders WHERE site IN ('sk','bk') AND created_at>? ORDER BY created_at\").all(Date.parse('2026-12-22T12:12:00Z'))) console.log('ORD',o.site,o.number,o.status,o.amount,new Date(o.created_at+72e5).toISOString().slice(11,16),o.paid_at?new Date(o.paid_at+72e5).toISOString().slice(11,16):'-');
console.log('FN', JSON.stringify(D.prepare('SELECT site,step,COUNT(DISTINCT s) n FROM fn GROUP BY site,step ORDER BY site,step').all()));
console.log('INV', JSON.stringify(D.prepare(\"SELECT site,step,x,COUNT(*) n FROM fn WHERE step IN ('inv','err') GROUP BY site,step,x\").all()));
"
journalctl -u sk-shop --since "2026-12-22 15:15" --no-pager | grep -iE "reconcile|error|mono" | tail -10
