#!/bin/bash
# Вадим 24.12: «Так» / «Це до видалення ск». Перед видаленням SK на Хорошопі копіюємо собі 139 картинок, яких немає на диску
# (мобільні банери головної, мініатюри статей). Лише додаємо файли в /opt/shop-data/media/sk, нічого не видаляємо.
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "
const {db}=require('./src/db');const fs=require('fs');const path=require('path');const B='/opt/shop-data/media/sk';
const miss=new Set();const chk=(s)=>{for(const m of String(s||'').matchAll(/(\/content\/[^\"'\s)<>?#]+)/g)){const r=decodeURI(m[1]);if(!fs.existsSync(path.join(B,r)))miss.add(r);}};
for(const p of db.prepare(\"SELECT images FROM products WHERE site='sk'\").all()) chk(p.images);
for(const p of db.prepare(\"SELECT body_html,data,og FROM pages WHERE site='sk'\").all()){chk(p.body_html);chk(p.data);chk(p.og);}
fs.writeFileSync('/tmp/miss159.txt',[...miss].join('\n')+'\n');console.log('missing',miss.size);
"
ok=0; bad=0
while read -r u; do [ -z "$u" ] && continue
  f="/opt/shop-data/media/sk$u"; d=$(dirname "$f"); sudo -u crm mkdir -p "$d"
  if curl -sf --max-time 30 --resolve smart-keys.com.ua:443:51.68.97.214 "https://smart-keys.com.ua$u" -o /tmp/m159.tmp && file -b --mime-type /tmp/m159.tmp | grep -q '^image/' && [ -s /tmp/m159.tmp ]; then
    sudo -u crm cp /tmp/m159.tmp "$f"; ok=$((ok+1)); else bad=$((bad+1)); echo "FAIL $u"; fi
done < /tmp/miss159.txt
echo "copied $ok failed $bad"
# 1) усі відкриваються з нашого сервера
n=0; e=0; while read -r u; do [ -z "$u" ] && continue; n=$((n+1)); r=$(curl -s -o /tmp/c159 -w "%{http_code} %{size_download} %{content_type}" -H "Host: smart-keys.com.ua" "http://127.0.0.1:3100$u"); set -- $r; if [ "$1" != 200 ] || [ "$2" -lt 200 ]; then e=$((e+1)); echo "BAD $r $u"; fi; done < /tmp/miss159.txt; echo "served $n bad $e"
# 3) обхід усіх опублікованих сторінок SK і BK: картинки/файли /content/ з 404
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "
const {db}=require('./src/db');
(async()=>{for(const [id,host] of [['sk','smart-keys.com.ua'],['bk','buykey.com.ua']]){
 const pages=db.prepare('SELECT path FROM pages WHERE site=? AND published=1').all(id).map(r=>r.path).concat(['/store-reviews/','/ru/store-reviews/','/cart/']);
 const refs=new Map();let perr=0;
 for(let i=0;i<pages.length;i+=8){await Promise.all(pages.slice(i,i+8).map(async p=>{try{const r=await fetch('http://127.0.0.1:3100'+encodeURI(p),{headers:{Host:host},redirect:'manual'});if(r.status>=400){perr++;return;}const t=await r.text();for(const m of t.matchAll(/(?:src|href|srcset|content)=\"([^\"]+)\"/g)){for(const part of m[1].split(',')){const u=part.trim().split(' ')[0];if(/^\/content\//.test(u)||/^https?:\/\/(www\.)?(smart-keys|buykey)\.com\.ua\/content\//.test(u)){const k=u.replace(/^https?:\/\/[^/]+/,'');if(!refs.has(k))refs.set(k,p);}}}}catch(e){perr++;}}));}
 const bad=[];const ks=[...refs.keys()];
 for(let i=0;i<ks.length;i+=16){await Promise.all(ks.slice(i,i+16).map(async k=>{const r=await fetch('http://127.0.0.1:3100'+k,{method:'GET',headers:{Host:host}});if(r.status!==200)bad.push(r.status+' '+k+' <- '+refs.get(k));await r.arrayBuffer().catch(()=>{});}));}
 console.log(id,'pages',pages.length,'page errors',perr,'content refs',ks.length,'broken',bad.length);bad.slice(0,15).forEach(b=>console.log('  ',b));
}})();
"
