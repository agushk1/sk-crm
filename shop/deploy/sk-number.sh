#!/bin/bash
# SK: нумерація продовжує Хорошоп (Вадим 22.12: «лише айді головне щоб збігалось далі ... як вчора було на байкі з 7001»).
# Аргумент - останній номер, який може видати новий сайт ПЕРЕД першим (перше нове замовлення = $1 + 1).
# Тестові замовлення SK (5000+) переносяться в site='sktest' (не видаляються), інакше MAX(number) їх підхопить.
set -e
N=${1:?last number}
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-num-$(date +%Y%m%d-%H%M)
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');const N=+process.argv[1];
D.transaction(()=>{
 console.log('moved test orders', D.prepare(\"UPDATE orders SET site='sktest' WHERE site='sk' AND number>?\").run(N).changes);
 D.prepare(\"INSERT INTO kv(k,v) VALUES('order_seq_sk',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v\").run(String(N));
})();
console.log('seq', D.prepare(\"SELECT v FROM kv WHERE k='order_seq_sk'\").get().v, 'max sk', D.prepare(\"SELECT MAX(number) m FROM orders WHERE site='sk'\").get().m);
" "$N"
