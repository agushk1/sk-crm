#!/bin/bash
# Вадим 24.12: «Прибирай есет в цілому / Всі ті що ти пропонуєш окрім дуолінго і паралелс / Енідески теж / Почистимо сайт».
# SK: ESET, Norton, McAfee, Bitdefender, Avast, 360 TS, усі VPN, Disney+, AnyDesk - немає в наявності, сторінки приховати (не видаляти), 302 на найближчий розділ.
# Розділи, що стають порожніми, теж приховати з 302. Знімок стану для повернення - /opt/shop-data/clean-2412-state.json. BK не міняємо, лише перелік.
set -e
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-clean2412-$(date +%H%M)
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite");
const M={"360totalsecurity": "/antyvirusy/", "anydeskadvanced": "/utylity/", "anydesksolo": "/utylity/", "anydeskstandard": "/utylity/", "avastantitrack": "/antyvirusy/", "avastcleanup": "/ochyshchennia-ta-optymizatsiia/", "avastcleanup-1y10": "/ochyshchennia-ta-optymizatsiia/", "avastdriver": "/ochyshchennia-ta-optymizatsiia/", "avastdriver-2y": "/ochyshchennia-ta-optymizatsiia/", "avastis": "/antyvirusy/", "avastmobile": "/antyvirusy/", "avastpremium-1y1pc": "/antyvirusy/", "avastpremium-1y3pc": "/antyvirusy/", "avastpremium-2y1pc": "/antyvirusy/", "avastpro": "/antyvirusy/", "avastpro-1y3pc": "/antyvirusy/", "avastvpn": "/antyvirusy/", "avastultimate": "/antyvirusy/", "avastultimate-1y10pc": "/antyvirusy/", "avastultimatebundle": "/antyvirusy/", "bitdefenderts": "/antyvirusy/", "disneyplus-12m": "/videoservisy-ta-stryminh/", "disneyplus": "/videoservisy-ta-stryminh/", "disneyplus-6m": "/videoservisy-ta-stryminh/", "esetessential": "/antyvirusy/", "esetessential-3d": "/antyvirusy/", "esetessential-5d": "/antyvirusy/", "esetessential-2y": "/antyvirusy/", "esetpremium-1y": "/antyvirusy/", "esetpremium-2y": "/antyvirusy/", "esetnod32-1y": "/antyvirusy/", "esetnod32-2y": "/antyvirusy/", "hideme": "/antyvirusy/", "hmavpn": "/antyvirusy/", "ipvanish": "/antyvirusy/", "mcafeeav": "/antyvirusy/", "mcafeeav-3y1": "/antyvirusy/", "mcafeeavplus": "/antyvirusy/", "mcafeeavplus-1y10": "/antyvirusy/", "mcafeeavplus-1y3": "/antyvirusy/", "mcafeeis": "/antyvirusy/", "mcafeeis-1y10": "/antyvirusy/", "mcafeeis-1y3": "/antyvirusy/", "mcafeelivesafe": "/antyvirusy/", "mcafeelivesafe-3y1": "/antyvirusy/", "mcafeetotal": "/antyvirusy/", "mcafeetotal-1y10": "/antyvirusy/", "mcafeetotal-1y3": "/antyvirusy/", "mcafeetotal-1y5": "/antyvirusy/", "nordvpn": "/antyvirusy/", "nordvpn-3m": "/antyvirusy/", "nordvpn-6m": "/antyvirusy/", "norton360": "/antyvirusy/", "okayfreedom": "/antyvirusy/", "purevpn": "/antyvirusy/"};
const CATS={"/eset/":"/antyvirusy/","/avast/":"/antyvirusy/","/mcafee/":"/antyvirusy/","/vpn/":"/antyvirusy/","/disney/":"/videoservisy-ta-stryminh/","/viddalenyi-dostup/":"/utylity/"};
const skus=Object.keys(M), site="sk";
const state={products:[],pages:[],redirects:[]};
for(const s of skus){const p=D.prepare("SELECT sku,in_stock FROM products WHERE site=? AND sku=?").get(site,s);if(p)state.products.push(p);
 for(const pg of D.prepare("SELECT path,lang,published FROM pages WHERE site=? AND sku=?").all(site,s))state.pages.push(pg);}
const catPaths=Object.keys(CATS).flatMap(c=>[c,"/ru"+c]);
for(const c of catPaths){const pg=D.prepare("SELECT path,lang,published FROM pages WHERE site=? AND path=?").get(site,c);if(pg)state.pages.push(pg);}
const allSrc=state.pages.map(p=>p.path);
for(const r of D.prepare("SELECT * FROM redirects WHERE site=?").all(site)) if(allSrc.includes(r.src)||allSrc.includes(r.dst)) state.redirects.push(r);
require("fs").writeFileSync("/opt/shop-data/clean-2412-state.json",JSON.stringify(state));
console.log("state saved: products",state.products.length,"pages",state.pages.length,"redirects",state.redirects.length);
for (const o of D.prepare("SELECT number,status,items FROM orders WHERE site=? AND status IN (?,?,?) AND created_at>?").all(site,"new","awaiting_payment","paid",Date.now()-7*864e5)) if (skus.some(s=>o.items.includes("\""+s+"\""))) console.log("OPEN ORDER",o.number,o.status);
const ins=D.prepare("INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)");
const tx=D.transaction(()=>{let n=0,pgs=0;
 for(const s of skus){const pages=D.prepare("SELECT path,lang FROM pages WHERE site=? AND sku=?").all(site,s);
  for(const p of pages){const pre=p.lang==="ru"?"/ru":"";ins.run(site,p.path,pre+M[s]);pgs++;}
  n+=D.prepare("UPDATE products SET in_stock=0 WHERE site=? AND sku=?").run(site,s).changes;
  D.prepare("UPDATE pages SET published=0 WHERE site=? AND sku=?").run(site,s);}
 for(const [c,t] of Object.entries(CATS)) for(const pre of ["","/ru"]){ D.prepare("UPDATE pages SET published=0 WHERE site=? AND path=?").run(site,pre+c); ins.run(site,pre+c,pre+t); }
 // старі переспрямування, що вели на прибрані адреси - одразу на нову ціль (без ланцюжка)
 const map={};for(const s of skus)for(const p of D.prepare("SELECT path FROM pages WHERE site=? AND sku=?").all(site,s))map[p.path]=(p.path.startsWith("/ru/")?"/ru":"")+M[s];
 for(const [c,t] of Object.entries(CATS)){map[c]=t;map["/ru"+c]="/ru"+t;}
 let ch=0;for(const r of D.prepare("SELECT src,dst FROM redirects WHERE site=?").all(site)) if(map[r.dst]&&!map[r.src]){D.prepare("UPDATE redirects SET dst=? WHERE site=? AND src=?").run(map[r.dst],site,r.src);ch++;}
 console.log("products off",n,"product pages hidden+302",pgs,"categories hidden",Object.keys(CATS).length*2,"old redirects retargeted",ch);});
tx();
console.log("left in stock SK",D.prepare("SELECT count(*) n FROM products p WHERE site=? AND in_stock=1 AND EXISTS(SELECT 1 FROM pages pg WHERE pg.site=p.site AND pg.sku=p.sku AND pg.published=1)").get(site).n);
const bk=D.prepare("SELECT sku,in_stock FROM products p WHERE site=? AND EXISTS(SELECT 1 FROM pages pg WHERE pg.site=p.site AND pg.sku=p.sku AND pg.published=1) AND sku IN ("+skus.map(()=>"?").join(",")+")").all("bk",...skus);
console.log("BK has",bk.length,":",bk.map(x=>x.sku+(x.in_stock?"":"(0)")).join(" "));
'
