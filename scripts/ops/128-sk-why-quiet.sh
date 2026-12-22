#!/bin/bash
# Лише читання (Вадим 22.12 «точно все ок з замовленнями?»): лічильник кроків, рахунки, журнал сервера, виписка mono SK/BK.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
console.log('FN', JSON.stringify(D.prepare('SELECT site,step,device,ad,COUNT(DISTINCT s) n FROM fn GROUP BY site,step,device,ad ORDER BY site,step,device,ad').all()));
console.log('INV', JSON.stringify(D.prepare(\"SELECT site,step,x,device,COUNT(*) n FROM fn WHERE step IN ('inv','err') GROUP BY site,step,x,device\").all()));
console.log('FNRANGE', JSON.stringify(D.prepare('SELECT MIN(at) a, MAX(at) b FROM fn').get()));
for (const o of D.prepare(\"SELECT site,number,status,amount,created_at,paid_at FROM orders WHERE created_at>? ORDER BY created_at\").all(Date.parse('2026-12-22T12:12:00Z'))) console.log('ORD',o.site,o.number,o.status,o.amount,new Date(o.created_at).toISOString().slice(11,16));
"
echo '--- journal errors since 12:12Z'
journalctl -u sk-shop --since "2026-12-22 13:12" --no-pager 2>/dev/null | grep -iE "error|fail|exception|warn|mono|webhook" | tail -40
echo '--- journal tail'
journalctl -u sk-shop --since "2026-12-22 13:12" --no-pager 2>/dev/null | tail -15
git -C /opt/shop show 908b7f2de7aaf098bffa11a1723d08609e1f404e:shop/tools/mono-stmt.js > /tmp/mono-stmt.js
sudo -u crm SHOP_DATA=/opt/shop-data node /tmp/mono-stmt.js | head -8
