#!/bin/bash
# Тест оплати переказом ФОП на BK (живий сайт, тестова пошта), перевірка сторінки «Дякую», потім скасування тестових SK 3344 і BK-тесту (магазин + CRM).
P=${SHOP_PORT:-3100}
R=$(curl -s -H "Host: buykey.com.ua" -H "Content-Type: application/json" -d '{"email":"support+test-fop@buykey.com.ua","name":"ТЕСТ ФОП","comment":"ТЕСТ - не оплачувати, скасувати","pay":"fop","items":[{"sku":"win11pro","qty":1}],"lang":"uk"}' http://127.0.0.1:$P/api/checkout)
echo "$R" | sed 's/"token":"[^"]*"/"token":"…"/'
N=$(echo "$R" | sed -n 's/.*"number":\([0-9]*\).*/\1/p'); T=$(echo "$R" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
curl -s -H "Host: buykey.com.ua" http://127.0.0.1:$P/order/$N/$T/ > /tmp/bkty.html
grep -o 'tys-fop[^>]*>' /tmp/bkty.html | head -1; grep -c "5408 8100 4250 4851" /tmp/bkty.html; grep -o "Замовлення №$N" /tmp/bkty.html | head -1; grep -o 'data-copy-key' /tmp/bkty.html | wc -l
curl -s -H "Host: buykey.com.ua" http://127.0.0.1:$P/cart/ | grep -o "Переказом на картку ФОП</b><small>[^<]*"
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data BKN=$N node -e '
const fs=require("fs");for(const l of fs.readFileSync("/opt/shop-data/.env","utf8").split("\n")){const m=l.match(/^\s*(CRM_SHOP_KEY|CRM_URL)\s*=\s*"?([^"]*)"?\s*$/);if(m)process.env[m[1]]=m[2];}
const {db}=require("./src/db");const pay=require("./src/pay");
(async()=>{for(const [s,n] of [["sk",3344],["bk",+process.env.BKN]]){const o=db.prepare("SELECT * FROM orders WHERE site=? AND number=?").get(s,n);
 if(!o||!/test-fop/.test(o.email)){console.log("skip",s,n);continue;}
 db.prepare("UPDATE orders SET status=? WHERE site=? AND number=?").run("cancelled",s,n);
 const r=await pay.syncStatus({id:s},{...o,status:"cancelled"});console.log("cancelled",s,n,o.payment_method,o.amount,"crm",JSON.stringify(r));}})();
'
