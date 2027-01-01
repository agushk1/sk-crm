#!/bin/bash
# Лише читання: які оплачені з gclid/gbraid/wbraid не йдуть у файл «Прибуток (сервер)» через невідому собівартість (за 60 днів).
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e '
const {db,J}=require("./src/db");const a=require("./src/adsconv");
const rows=db.prepare("SELECT number,amount,items,utm,gclid,status FROM orders WHERE site=? AND paid_at>? AND status IN (?,?) AND (gclid IS NOT NULL OR utm LIKE ?)").all("sk",Date.now()-60*864e5,"paid","issued","%braid%");
const miss={};let n=0,sum=0;
for(const o of rows){if(a.profit("sk",o).known)continue;n++;sum+=o.amount;for(const i of J(o.items,[])){const c=db.prepare("SELECT cost FROM products WHERE site=? AND sku=?").get("sk",i.article);if(!c||c.cost==null)miss[i.article]=(miss[i.article]||0)+1;}}
console.log("with click id",rows.length,"excluded (unknown cost)",n,"sum",sum);
console.log(JSON.stringify(Object.entries(miss).sort((a,b)=>b[1]-a[1])));
'
