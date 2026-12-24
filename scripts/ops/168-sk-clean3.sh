#!/bin/bash
# Вадим 24.12 «Так» на п.69: сховати Lovable (усі строки) і Duolingo Max на SK; Duolingo Super лишається.
set -e
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-clean3-2412-$(date +%H%M)
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite");const site="sk";
const pathOf=(sku,lang)=>(D.prepare("SELECT path FROM pages WHERE site=? AND sku=? AND lang=? AND type=? AND published=1 ORDER BY length(path) LIMIT 1").get(site,sku,lang,"product")||{}).path;
const M={"lovable":null,"lovable-12m":null,"duolingomax":"duolingosuper"};
const ins=D.prepare("INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)");
D.transaction(()=>{const map={};
 for(const [s,t] of Object.entries(M)){
  for(const p of D.prepare("SELECT path,lang FROM pages WHERE site=? AND sku=?").all(site,s)){const pre=p.lang==="ru"?"/ru":"";
   const d=(t&&pathOf(t,p.lang))||(D.prepare("SELECT 1 FROM pages WHERE site=? AND path=? AND published=1").get(site,pre+"/ai-servisy/")?pre+"/ai-servisy/":pre+"/");
   ins.run(site,p.path,d);map[p.path]=d;console.log("OFF",s,p.path,"->",d);}
  D.prepare("UPDATE products SET in_stock=0 WHERE site=? AND sku=?").run(site,s);D.prepare("UPDATE pages SET published=0 WHERE site=? AND sku=?").run(site,s);}
 let ch=0;for(const r of D.prepare("SELECT src,dst FROM redirects WHERE site=?").all(site)) if(map[r.dst]&&r.src!==r.dst){D.prepare("UPDATE redirects SET dst=? WHERE site=? AND src=?").run(map[r.dst],site,r.src);ch++;}
 let h=0;for(const path of ["/","/ru/"]){const p=D.prepare("SELECT body_html,data FROM pages WHERE site=? AND path=?").get(site,path);if(!p)continue;const b=(p.body_html||"").replace(/, Lovable/g,"");const d=JSON.parse(p.data||"{}");d.hits=(d.hits||[]).filter(x=>!(x in M));D.prepare("UPDATE pages SET body_html=?,data=? WHERE site=? AND path=?").run(b,JSON.stringify(d),site,path);h++;}
 console.log("retargeted",ch,"home",h);})();
console.log("left in stock SK",D.prepare("SELECT count(*) n FROM products p WHERE site=? AND in_stock=1 AND EXISTS(SELECT 1 FROM pages pg WHERE pg.site=p.site AND pg.sku=p.sku AND pg.published=1)").get(site).n);
console.log("BK has",D.prepare("SELECT sku FROM products p WHERE site=? AND sku IN (?,?,?) AND EXISTS(SELECT 1 FROM pages pg WHERE pg.site=p.site AND pg.sku=p.sku AND pg.published=1)").all("bk","lovable","lovable-12m","duolingomax").map(x=>x.sku).join(" "));
'
