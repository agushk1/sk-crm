#!/bin/bash
# Лише читання: опубліковані сторінки SK (не статті й не товари), де текст згадує прибрані 24.12 бренди.
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite",{readonly:true});
const re=/(ESET|NOD32|Avast|McAfee|Norton|Bitdefender|360 Total|VPN|Disney|AnyDesk|CapCut|Corel|EaseUS|Malwarebytes|Panda|Trend Micro|Webroot|F-Secure|1Password|Dashlane|NordPass|CCleaner|Acronis|Semrush|JetBrains|Evernote|Filmora|Lovable|Duolingo Max|Camtasia|Movavi|Nero|XSplit|Recuva|Stellar|WiseCare|IObit|Disk Drill|антивірус|антивирус)/gi;
for(const p of D.prepare("SELECT path,type,title,h1,description,body_html FROM pages WHERE site=? AND published=1 AND type NOT IN (?,?)").all("sk","article","product")){
 const t=[p.title,p.h1,p.description,p.body_html].join(" | ");const m=t.match(re);if(!m)continue;
 console.log("##",p.path,p.type,"hits",m.length,[...new Set(m.map(x=>x.toLowerCase()))].join(","));
 for(const f of ["title","h1","description"]) if((p[f]||"").match(re)) console.log("  ",f,":",p[f]);
 const b=p.body_html||"";let k=0;for(const x of b.matchAll(re)){if(k++>6)break;console.log("   …",b.slice(Math.max(0,x.index-90),x.index+90).replace(/\n/g," "));}
}'
