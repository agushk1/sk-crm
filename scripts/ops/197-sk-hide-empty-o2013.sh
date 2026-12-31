#!/bin/bash
# Вадим 31.12 «так» (дочистка SK): сховати порожні розділи Xbox Game Pass, Discord Nitro, Spotify і Office 2013 з комплектами (published=0 + 302, НЕ видаляти).
# /ihry/ і /roblox/ не чіпаємо - Вадим вирішує щодо Robux. /pdf-redaktory/ не чіпаємо - Acrobat «поки» без наявності.
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-clean3112-$(date +%H%M)
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e '
const {db,J}=require("./src/db");const fs=require("fs");
const has=(p)=>db.prepare("SELECT path,published FROM pages WHERE site=? AND path=?").get("sk",p);
const W=[["/xbox-game-pass/","/"],["/discord-nitro/","/"],["/spotify/","/videoservisy-ta-stryminh/"],
 ["/microsoft-office-2013-professional-plus/","/microsoft-office-2021-pro-plus/"]];
for (const k of ["windows-10-home","windows-10-pro","windows-11-home"]) { const t="/"+k+"-office-2021/"; W.push(["/"+k+"-office-2013/", has(t)&&has(t).published ? t : "/windows/"]); }
const st={pages:[],redirects:[]};
const up=db.prepare("UPDATE pages SET published=0 WHERE site=? AND path=?"), r302=db.prepare("INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)");
for (const [src,dst] of W) for (const [s,d] of [[src,dst],["/ru"+src,dst==="/"?"/ru/":"/ru"+dst]]) {
  const pg=has(s); if(!pg){console.log("no page",s);continue;}
  st.pages.push(pg); st.redirects.push(db.prepare("SELECT * FROM redirects WHERE site=? AND src=?").get("sk",s)||{src:s,none:true});
  up.run("sk",s); r302.run("sk",s,d); db.prepare("UPDATE redirects SET dst=? WHERE site=? AND dst=?").run(d,"sk",s);
  console.log("hidden",s,"->",d);
}
fs.writeFileSync("/opt/shop-data/clean-3112-state.json",JSON.stringify(st,null,1));
// де ще посилаються на сховані/перенаправлені сторінки (тексти, статті) - лише список
const R=new Map(db.prepare("SELECT src,dst FROM redirects WHERE site=?").all("sk").map(x=>[x.src,x.dst]));
const hidden=new Set(db.prepare("SELECT path FROM pages WHERE site=? AND published=0").all("sk").map(x=>x.path));
const links={};
for (const p of db.prepare("SELECT path,type,body_html,data FROM pages WHERE site=? AND published=1").all("sk")) {
  const t=(p.body_html||"")+(p.data||""); for (const m of t.matchAll(/href=\\?"(\/[^"#?\\]*)/g)) { const h=m[1]; if (R.has(h)||hidden.has(h)) (links[p.path]=links[p.path]||new Set()).add(h); }
}
const L=Object.entries(links).map(([k,v])=>[k,[...v]]); fs.writeFileSync("/opt/shop-data/clean-3112-links.json",JSON.stringify(L,null,1));
console.log("pages with dead links",L.length, "links",L.reduce((a,b)=>a+b[1].length,0));
for (const [k,v] of L.slice(0,200)) console.log(k,"|",v.join(" "));
'
