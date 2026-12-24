#!/bin/bash
# Лише читання: де згадуються 139 картинок SK, яких немає на диску, і чи старий сервер Хорошопу ще їх віддає (HEAD).
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "
const {db}=require('./src/db');const fs=require('fs');const path=require('path');
const miss=new Map();
const chk=(where,s)=>{for(const m of String(s||'').matchAll(/(\/content\/[^\"'\s)<>?#]+)/g)){const r=decodeURI(m[1]);if(!fs.existsSync(path.join('/opt/shop-data/media/sk',r))){if(!miss.has(r))miss.set(r,new Set());miss.get(r).add(where);}}};
for(const p of db.prepare(\"SELECT sku,images FROM products WHERE site='sk'\").all()) chk('product:'+p.sku,p.images);
for(const p of db.prepare(\"SELECT path,type,published,body_html,data,og FROM pages WHERE site='sk'\").all()){chk(p.type+(p.published?'':'(hidden)')+':'+p.path+':body',p.body_html);chk(p.type+(p.published?'':'(hidden)')+':'+p.path+':data',p.data);chk(p.type+':'+p.path+':og',p.og);}
const kinds={};for(const [r,w] of miss){for(const x of w){const k=x.split(':')[0]+':'+x.split(':').pop();kinds[k]=(kinds[k]||0)+1;}}
console.log(JSON.stringify(kinds));
fs.writeFileSync('/tmp/miss.txt',[...miss.keys()].join('\n'));
console.log([...miss].slice(0,6).map(([r,w])=>r+' <- '+[...w].slice(0,2).join(',')).join('\n'));
"
n=0; ok=0; for u in $(head -20 /tmp/miss.txt); do n=$((n+1)); c=$(curl -s -o /dev/null -w "%{http_code}" -I --resolve smart-keys.com.ua:443:51.68.97.214 "https://smart-keys.com.ua$u" --max-time 15); [ "$c" = "200" ] && ok=$((ok+1)); echo "$c $u"; done | tail -5; echo "checked"
for u in / /windows-11-pro/; do curl -s -o /dev/null -w "horoshop-old $u %{http_code}\n" --resolve smart-keys.com.ua:443:51.68.97.214 "https://smart-keys.com.ua$u" --max-time 15; done
