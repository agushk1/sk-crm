#!/bin/bash
# Тест оформлення до сторінки mono на тестовій адресі (без оплати) зайняв номер 3101. Переносимо тестове в sktest, лічильник = останній справжній (Вадим: номери без пропусків).
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
D.transaction(()=>{
 console.log('moved', D.prepare(\"UPDATE orders SET site='sktest' WHERE site='sk' AND name='Test Claude' AND email='support@buykey.com.ua' AND status!='paid'\").run().changes);
 const m=D.prepare(\"SELECT MAX(number) m FROM orders WHERE site='sk' AND number<5000\").get().m||3100;
 D.prepare(\"UPDATE kv SET v=? WHERE k='order_seq_sk'\").run(String(Math.max(3100,m)));
})();
console.log(D.prepare(\"SELECT v FROM kv WHERE k='order_seq_sk'\").get(), D.prepare(\"SELECT number,status,name FROM orders WHERE site='sk' ORDER BY number\").all());
"
