#!/bin/bash
# SK 3476 (Win 11 Pro, 405, неоплачене): клієнт листом попросив скасувати (гілка підтримки вже відповіла). Перевірити рахунок mono; якщо не оплачено - «Скасовано» в магазині й CRM. Не видаляти, клієнту нічого не слати.
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e '
const fs=require("fs");for(const l of fs.readFileSync("/opt/shop-data/.env","utf8").split("\n")){const m=l.match(/^\s*(CRM_SHOP_KEY|CRM_URL)\s*=\s*"?([^"]*)"?\s*$/);if(m)process.env[m[1]]=m[2];}
const {db}=require("./src/db");const pay=require("./src/pay");const settings=require("./src/settings");
(async()=>{
const o=db.prepare("SELECT * FROM orders WHERE site=? AND number=?").get("sk",3476);
console.log("before",o.status,o.amount,o.payment_method,"paid_at",o.paid_at);
if(o.status!=="awaiting_payment"&&o.status!=="new"){console.log("skip: status",o.status);return;}
if(o.mono_invoice_id){const r=await fetch("https://api.monobank.ua/api/merchant/invoice/status?invoiceId="+encodeURIComponent(o.mono_invoice_id),{headers:{"X-Token":settings.monoToken("sk")}});const j=await r.json();console.log("mono",j.status);
 if(["success","processing","hold"].includes(j.status)){console.log("skip: mono",j.status);return;}}
db.prepare("UPDATE orders SET status=? WHERE site=? AND number=?").run("cancelled","sk",3476);
const n=db.prepare("SELECT * FROM orders WHERE site=? AND number=?").get("sk",3476);
const r=await pay.syncStatus({id:"sk"},n);console.log("after",n.status,"crm",JSON.stringify(r));
})();'
