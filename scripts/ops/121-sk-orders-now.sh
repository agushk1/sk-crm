#!/bin/bash
# Лише читання: замовлення SK після перемикання (усі статуси) - чому тихо (Вадим 22.12).
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
for (const o of D.prepare(\"SELECT site,number,status,amount,payment_method,created_at,paid_at,gclid IS NOT NULL g,utm,landing_page FROM orders WHERE site IN ('sk','sktest') AND created_at>? ORDER BY created_at\").all(Date.parse('2026-12-22T12:12:00Z'))) console.log(o.site,o.number,o.status,o.amount,o.payment_method,new Date(o.created_at).toISOString().slice(11,19),o.paid_at?new Date(o.paid_at).toISOString().slice(11,19):'-','gclid',o.g,o.utm.slice(0,80),(o.landing_page||'').slice(0,80));
console.log('carts', D.prepare(\"SELECT COUNT(*) n FROM carts WHERE site='sk' AND updated_at>?\").get(Date.parse('2026-12-22T12:12:00Z')));
console.log('rum', D.prepare(\"SELECT strftime('%H',at/1000,'unixepoch') h, device, COUNT(*) n FROM rum WHERE site='sk' AND metric='LCP' AND at>? GROUP BY h,device\").all(Date.parse('2026-12-22T12:12:00Z')));
"
