#!/bin/bash
# Лише читання: розподіл LCP на ПК з 12:12Z (середнє 8-54 с - перевірити, чи це хвости фонових вкладок) + статус 3102.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
const t=Date.parse('2026-12-22T12:12:00Z');
for (const d of ['d','m']) { const v=D.prepare(\"SELECT value FROM rum WHERE metric='LCP' AND site='sk' AND device=? AND at>? ORDER BY value\").all(d,t).map(r=>r.value); console.log(d,'n',v.length,'p50',v[Math.floor(v.length/2)],'p75',v[Math.floor(v.length*.75)],'max',v[v.length-1],'over5s',v.filter(x=>x>5000).length); }
console.log(JSON.stringify(D.prepare(\"SELECT path,ROUND(value) v FROM rum WHERE metric='LCP' AND site='sk' AND device='d' AND value>5000 AND at>?\").all(t)));
console.log(JSON.stringify(D.prepare(\"SELECT number,status,amount,payment_method,created_at,paid_at FROM orders WHERE site='sk' AND number>=3102\").all()));
"
