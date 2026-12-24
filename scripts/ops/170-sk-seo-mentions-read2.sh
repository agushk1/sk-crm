#!/bin/bash
# Лише читання: перелік сторінок SK зі згадками прибраних брендів + повний текст /utylity/ і /vyvchennia-mov/.
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite",{readonly:true});
const re=/(ESET|NOD32|Avast|McAfee|Norton|Bitdefender|360 Total|VPN|Disney|AnyDesk|CapCut|Corel|EaseUS|Malwarebytes|Panda|Trend Micro|Webroot|F-Secure|1Password|Dashlane|NordPass|CCleaner|Acronis|Semrush|JetBrains|Evernote|Filmora|Lovable|Duolingo Max|Camtasia|Movavi|Nero|XSplit|Recuva|Stellar|WiseCare|IObit|Disk Drill|антивірус|антивирус)/gi;
const rows=D.prepare("SELECT path,type,title,description,body_html FROM pages WHERE site=? AND published=1 AND type NOT IN (?,?,?) AND lang=?").all("sk","article","product","blog","uk");
for(const p of rows){const t=[p.title,p.description,p.body_html].join(" ");const m=t.match(re);if(m)console.log(p.path,p.type,m.length,[...new Set(m.map(x=>x.toLowerCase()))].join(","));}
for(const x of ["/utylity/","/vyvchennia-mov/","/sweet-tv/","/netflix/"]){const p=D.prepare("SELECT title,h1,description,body_html FROM pages WHERE site=? AND path=?").get("sk",x);console.log("=====",x,JSON.stringify(p).slice(0,4000));}
'
