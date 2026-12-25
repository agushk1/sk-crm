#!/bin/bash
# Повтор 174 (помилка імпорту). SK 3221 - неоплачений дубль 3222 -> «Скасовано» (у магазині й CRM). Клієнту нічого не шлемо, не видаляємо.
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e '
const fs=require("fs");for(const l of fs.readFileSync("/opt/shop-data/.env","utf8").split("\n")){const m=l.match(/^\s*(CRM_SHOP_KEY|CRM_URL)\s*=\s*"?([^"]*)"?\s*$/);if(m)process.env[m[1]]=m[2];}
const {db}=require("./src/db");const pay=require("./src/pay");
const o=db.prepare("SELECT * FROM orders WHERE site=? AND number=?").get("sk",3221);
console.log("before",o.status,o.amount);
if(o.status!=="awaiting_payment"&&o.status!=="new"){console.log("skip: status",o.status);process.exit(0);}
db.prepare("UPDATE orders SET status=? WHERE site=? AND number=?").run("cancelled","sk",3221);
const n=db.prepare("SELECT * FROM orders WHERE site=? AND number=?").get("sk",3221);
pay.syncStatus({id:"sk"},n).then(r=>console.log("after",n.status,"crm",JSON.stringify(r)));
'
