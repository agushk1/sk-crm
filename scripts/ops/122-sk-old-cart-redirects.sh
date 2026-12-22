#!/bin/bash
# Координатор 22.12 (Вадим «що змінилось?»): старі адреси оформлення Хорошопу віддавали 404 - перенаправити в кошик. Плюс повторна звірка виписки mono (оплачено в mono, але не на сайті?).
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
const s=D.prepare('INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)');
for (const site of ['sk','bk']) for (const [a,b] of [['/checkout/','/cart/'],['/ru/checkout/','/ru/cart/'],['/checkout/success/','/cart/'],['/ru/checkout/success/','/ru/cart/'],['/basket/','/cart/'],['/ru/basket/','/ru/cart/'],['/profile/','/'],['/profile/orders/','/'],['/ru/profile/','/ru/'],['/ru/profile/orders/','/ru/']]) s.run(site,a,b);
console.log(D.prepare(\"SELECT site,src,dst FROM redirects WHERE dst LIKE '%cart/' OR src LIKE '/profile%' OR src LIKE '/ru/profile%'\").all().length,'redirects');
"
git -C /opt/shop show 908b7f2de7aaf098bffa11a1723d08609e1f404e:shop/tools/mono-stmt.js > /tmp/mono-stmt.js
sudo -u crm SHOP_DATA=/opt/shop-data node /tmp/mono-stmt.js
