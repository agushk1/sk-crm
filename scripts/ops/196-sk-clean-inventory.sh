#!/bin/bash
# Лише читання: інвентар для дочистки SK (Вадим 31.12 «так»). Результат - /opt/shop-data/clean-3112-inv.json + короткий звіт у лог.
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e '
const {db,J}=require("./src/db");const fs=require("fs");
const P=db.prepare("SELECT sku,name_uk,price,in_stock,category_path,grp,delivery FROM products WHERE site=?").all("sk");
const bySku=Object.fromEntries(P.map(p=>[p.sku,p]));
const pages=db.prepare("SELECT path,lang,type,h1,published,sku,data,body_html FROM pages WHERE site=?").all("sk");
const cats=pages.filter(p=>p.type==="category"&&p.lang==="uk"&&p.published);
const out={empty:[],o2013:[],arts:[],menu:null};
for(const c of cats){const d=J(c.data,{});const list=(d.products||[]);const live=list.filter(s=>bySku[s]&&bySku[s].in_stock);
 const viaCat=P.filter(p=>p.in_stock&&(p.category_path===c.path));
 if(!live.length&&!viaCat.length) out.empty.push({path:c.path,h1:c.h1,listed:list.length});}
for(const p of P) if(/2013/.test(p.name_uk||"")&&/office/i.test(p.name_uk||"")) out.o2013.push({sku:p.sku,name:p.name_uk,in_stock:p.in_stock,grp:p.grp});
const pubPages=pages.filter(p=>p.sku&&p.lang==="uk"&&p.published);
out.o2013pages=pubPages.filter(p=>out.o2013.some(o=>o.sku===p.sku)).map(p=>p.path);
const re=/eset|nod32|norton|nordvpn|surfshark|expressvpn|protonvpn|\bvpn\b|disney|capcut|corel|avast|mcafee|bitdefender|kaspersky|касперськ|360 total|malwarebytes|easeus|ccleaner|acronis|1password|dashlane|nordpass|semrush|jetbrains|evernote|filmora|lovable|duolingo max|sweet\.?tv|xbox|anydesk solo|anydesk advanced|game pass|discord|spotify/ig;
for(const a of pages.filter(p=>p.type==="article"&&p.lang==="uk"&&p.published)){const t=(a.h1||"")+" "+(a.body_html||"");const m=t.match(re);if(m){const c={};for(const x of m){const k=x.toLowerCase();c[k]=(c[k]||0)+1}out.arts.push({path:a.path,h1:a.h1,hits:c})}}
fs.writeFileSync("/opt/shop-data/clean-3112-inv.json",JSON.stringify(out,null,1));
console.log("EMPTY",JSON.stringify(out.empty));console.log("O2013",JSON.stringify(out.o2013),JSON.stringify(out.o2013pages));
console.log("ARTS",out.arts.length);for(const a of out.arts)console.log(a.path,"|",a.h1.slice(0,70),"|",JSON.stringify(a.hits));
'
