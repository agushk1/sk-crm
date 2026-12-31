#!/bin/bash
# Лише читання (повтор 202 зі статусом «видано»): продажі Autodesk за всю історію з CRM (orders), зведення з товарами SK (autodesk-3112.json). Особистих даних у лог не пишемо.
cd /opt/crm && node -e '
const D=require("better-sqlite3")("/opt/crm/data/crm.db",{readonly:true});const fs=require("fs");
const P=JSON.parse(fs.readFileSync("/opt/shop-data/autodesk-3112.json","utf8"));
const O=D.prepare("SELECT shop,number,product,items,status,amount,created_at,source FROM orders").all();
console.log("orders",O.length,"statuses",JSON.stringify(O.reduce((a,o)=>(a[o.status]=(a[o.status]||0)+1,a),{})));
const ad=O.filter(o=>/autodesk|autocad|revit|3ds|maya|inventor|fusion|civil|navisworks|arnold|vred|alias|flame|golaem|mudbox|motionbuilder|recap|infraworks|advance steel|robot|plant 3d|map 3d|smoke|moldflow|netfabb|powermill|featurecam|vault|shotgrid|bifrost|eagle|configurator/i.test((o.product||"")+" "+(o.items||"")));
console.log("autodesk orders",ad.length);
for(const o of ad.slice(0,3))console.log("sample",o.shop,o.status,(o.product||"").slice(0,80),"|",(o.items||"").slice(0,200));
const paid=ad.filter(o=>/^(paid|issued|видано|оплачено)$/i.test(o.status||""));
const cnt={};for(const o of paid){const t=((o.product||"")+" "+(o.items||"")).toLowerCase();for(const p of P){const n=(p.name_uk||"").toLowerCase().split(" - ")[0].trim();if((o.items||"").includes("\""+p.sku+"\"")||(n.length>6&&t.includes(n))){cnt[p.sku]=(cnt[p.sku]||0)+1}}}
const res=P.map(p=>({sku:p.sku,name:(p.name_uk||"").split(" - ")[0],price:p.price,path:p.path,sold:cnt[p.sku]||0,shop:p.sold_shop}));
fs.writeFileSync("/opt/shop-data/autodesk-3112-sales.json",JSON.stringify(res));
console.log("paid autodesk orders",paid.length,"products with >=1 sale",res.filter(r=>r.sold||r.shop).length);
for(const r of res.filter(r=>r.sold||r.shop).sort((a,b)=>b.sold-a.sold))console.log("SOLD",r.sold,r.shop,r.sku,r.price,r.name);
console.log("UNSOLD");for(const r of res.filter(r=>!r.sold&&!r.shop))console.log("U",r.sku,r.price,r.path,r.name);
'
