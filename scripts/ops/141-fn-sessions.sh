#!/bin/bash
# Лише читання: шлях кожної вкладки, що додала в кошик (кроки з часом), - де губляться між «додав» і формою.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
const ss=D.prepare(\"SELECT DISTINCT s FROM fn WHERE site='sk' AND step IN ('add','q')\").all().map(r=>r.s);
for (const s of ss) console.log(s, D.prepare('SELECT step,x,device,ad,at FROM fn WHERE s=? ORDER BY at').all(s).map(r=>new Date(r.at+72e5).toISOString().slice(11,19)+' '+r.step+(r.x?':'+r.x:'')+' '+r.device+(r.ad?'A':'')).join(' > '));
console.log('RUMcart', JSON.stringify(D.prepare(\"SELECT path,device,COUNT(*) n FROM rum WHERE site='sk' AND path LIKE '%cart%' AND at>? GROUP BY path,device\").all(Date.parse('2026-12-22T13:50:00Z'))));
"
