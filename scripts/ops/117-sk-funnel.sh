#!/bin/bash
# Лише читання: воронка SK після перемикання (Вадим 22.12: «щось по замовленнях сьогодні дуже тухло»).
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
const T=Date.parse('2026-12-22T12:12:00Z');
for (const o of D.prepare(\"SELECT number,status,amount,payment_method,created_at,paid_at,mono_invoice_id IS NOT NULL inv,utm,gclid IS NOT NULL g,items FROM orders WHERE site='sk' AND created_at>? ORDER BY number\").all(T)) console.log(o.number,o.status,o.amount,o.payment_method,new Date(o.created_at).toISOString().slice(11,19),o.paid_at?new Date(o.paid_at).toISOString().slice(11,19):'-',o.inv,o.g,o.utm.slice(0,60),o.items.slice(0,70));
console.log('carts', D.prepare(\"SELECT COUNT(*) n FROM carts WHERE site='sk' AND updated_at>?\").get(T));
console.log('rum by hour', D.prepare(\"SELECT strftime('%H',at/1000,'unixepoch') h, device, COUNT(*) n FROM rum WHERE site='sk' AND at>? AND metric='LCP' GROUP BY h,device\").all(T));
" 2>&1
journalctl -u sk-shop --since "2026-12-22 13:12" --no-pager | grep -v -E "Started|Stopping|Stopped|Deactivated|Consumed|shop on" | tail -40
grep -c "" /var/log/caddy/*.log 2>/dev/null | head
journalctl -u caddy --since "2026-12-22 13:12" --no-pager | grep -i -E "error|502|503" | tail -10
