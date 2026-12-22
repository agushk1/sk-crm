#!/bin/bash
# SK: перше замовлення стало 5001 замість 3101 (orderStart 5000 у sk.json). Вадим 22.12: «лише айді головне щоб збігалось далі».
# Чекаємо деплой виправлення, ставимо лічильник 3100 -> наступне 3101. 5001 не чіпаємо.
until [ "$(git -C /opt/shop rev-parse HEAD)" = "1df16b749b27dc65464febce584a5fec04014201" ]; do sleep 10; done
sleep 15; systemctl is-active sk-shop
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
D.prepare(\"UPDATE kv SET v='3100' WHERE k='order_seq_sk'\").run();
console.log('seq',D.prepare(\"SELECT v FROM kv WHERE k='order_seq_sk'\").get());
for (const o of D.prepare(\"SELECT number,status,amount,payment_method,created_at,paid_at,mono_invoice_id IS NOT NULL inv,items,mailed FROM orders WHERE site='sk' ORDER BY number\").all()) console.log(o.number,o.status,o.amount,o.payment_method,new Date(o.created_at).toISOString(),o.paid_at&&new Date(o.paid_at).toISOString(),o.inv,o.items.slice(0,80),o.mailed);
for (const m of D.prepare(\"SELECT * FROM mail_log WHERE site='sk' ORDER BY rowid DESC LIMIT 5\").all()) console.log('mail',JSON.stringify(m).slice(0,200));
"
journalctl -u sk-shop --since "-20 min" --no-pager | grep -v -i "GET \|static" | tail -20
