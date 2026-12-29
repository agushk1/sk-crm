#!/bin/bash
# Знімок порядку товарів у /office/ і /windows/ (uk, ru) перед сідом sk-cat-top.json (хіти першими, Вадим 29.12).
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite",{readonly:true});const out=[];
for(const p of ["/office/","/ru/office/","/windows/","/ru/windows/"]){const r=D.prepare("SELECT path,data FROM pages WHERE site=? AND path=?").get("sk",p);if(r){out.push(r);console.log(p,(JSON.parse(r.data).products||[]).slice(0,4).join(","));}}
require("fs").writeFileSync("/opt/shop-data/cat-order-2912-state.json",JSON.stringify(out));console.log("saved",out.length);
'
