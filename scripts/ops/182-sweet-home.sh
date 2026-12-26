#!/bin/bash
# Головна SK/BK: прибрати «Sweet TV» з тексту (Sweet TV видалено, ops 181). Старий текст - /opt/shop-data/sweet-home-2612.json
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite");const old=[];
for(const r of D.prepare("SELECT site,path,body_html,description FROM pages WHERE published=1 AND type IN (?,?,?) AND (body_html LIKE ? OR description LIKE ?)").all("home","page","category","%Sweet%","%Sweet%")){
 old.push(r);const f=(s)=>(s||"").replace(/,\s*(Sweet TV|SWEET\.TV|Sweet\.tv)(?=[\s.,<])/g,"").replace(/\s+(і|и)\s+(Sweet TV|SWEET\.TV|Sweet\.tv)(?=[\s.,<])/g,"");
 const b=f(r.body_html),d=f(r.description);D.prepare("UPDATE pages SET body_html=?,description=? WHERE site=? AND path=?").run(b,d,r.site,r.path);
 console.log(r.site,r.path,"left",((b+d).replace(/<a [^>]*>[\s\S]*?<\/a>/g,"").match(/sweet/gi)||[]).length);}
require("fs").writeFileSync("/opt/shop-data/sweet-home-2612.json",JSON.stringify(old));
'
