#!/bin/bash
# Сухий прогін (нічого не пише в базу): чистка текстів SK від прибраних товарів (Вадим 31.12 «так»).
TX=/opt/crm/scripts/ops/data/clean-3112-tx.js; [ -f "$TX" ] || TX=$(dirname "$0")/data/clean-3112-tx.js
cp "$TX" /tmp/clean-3112-tx.js; chmod 644 /tmp/clean-3112-tx.js
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data APPLY=${APPLY:-0} node -e '
const {db}=require("./src/db");const fs=require("fs");const tx=require("/tmp/clean-3112-tx.js");
const pub=new Set(db.prepare("SELECT path FROM pages WHERE site=? AND published=1").all("sk").map(x=>x.path));
const dead=new Set([...db.prepare("SELECT src FROM redirects WHERE site=?").all("sk").map(x=>x.src),...db.prepare("SELECT path FROM pages WHERE site=? AND published=0").all("sk").map(x=>x.path)].filter(p=>!pub.has(p)));
const live=new Set(db.prepare("SELECT path FROM pages WHERE site=? AND published=1 AND type=?").all("sk","product").map(x=>x.path));
const rows=db.prepare("SELECT path,body_html FROM pages WHERE site=? AND published=1 AND body_html IS NOT NULL").all("sk");
const st=[];let n=0;const up=db.prepare("UPDATE pages SET body_html=?, updated_at=? WHERE site=? AND path=?");
const cnt={};
for(const r of rows){const o=tx(r.body_html,dead,live);if(o.html===r.body_html)continue;n++;st.push({path:r.path,old:r.body_html});
 for(const c of o.changed){const k=c.split(":")[0];cnt[k]=(cnt[k]||0)+1}
 if(!r.path.startsWith("/ru/")) console.log(r.path,"|",o.changed.filter(c=>!c.startsWith("unlink")).join(" ; ").slice(0,400), "| unlinks", o.changed.filter(c=>c.startsWith("unlink")).length);
 if(process.env.APPLY==="1") up.run(o.html,Date.now(),"sk",r.path);}
console.log("pages",n,JSON.stringify(cnt),"apply",process.env.APPLY);
if(process.env.APPLY==="1") fs.writeFileSync("/opt/shop-data/blog-clean-3112-state.json",JSON.stringify(st));
'
