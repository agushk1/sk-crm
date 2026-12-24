#!/bin/bash
# Вадим 24.12 (хвиля 2): «Капкат прибирай»; решта пунктів 63-67 - так (ElevenLabs, Visio/Project, Sweet.tv, Prime/HBO лишаються).
# SK: CapCut, CorelDRAW, EaseUS, решта антивірусів, дрібний софт - немає в наявності, сторінки приховати, 302. Порожні розділи приховати з 302.
# Переспрямування, що вели на тепер приховані адреси, - одразу на нову ціль. Текст головної без прибраних груп. Знімок - /opt/shop-data/clean2-2412-state.json.
set -e
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-clean2-2412-$(date +%H%M)
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite");
const M={"1password": "/utylity/", "acronis": "/vidnovlennia-danykh-i-bekap/", "avgtuneup": "/utylity/", "camtasia": "/video-ta-montazh/", "capcutpro": "/video-ta-montazh/", "ccleaner": "/utylity/", "cleanmymac-1y": "/utylity/", "coreldraw-mac-2024": "/hrafichnyi-dyzain/", "coreldraw2025": "/hrafichnyi-dyzain/", "coreldrawtech2024": "/3d-ta-proiektuvannia/", "coreldrawtech2025": "/3d-ta-proiektuvannia/", "coreldrawtech2026": "/3d-ta-proiektuvannia/", "corelpdffusion": "/pdf-redaktory/", "dashlane": "/utylity/", "diskdrill": "/vidnovlennia-danykh-i-bekap/", "easeus-data-recovery-pro": "/vidnovlennia-danykh-i-bekap/", "easeus-disk-copy-pro-1y": "/vidnovlennia-danykh-i-bekap/", "easeus-disk-copy-pro-lifetime": "/vidnovlennia-danykh-i-bekap/", "easeus-drw-mac-1y": "/vidnovlennia-danykh-i-bekap/", "easeus-drw-pro-lifetime": "/vidnovlennia-danykh-i-bekap/", "easeus-partition-master-pro": "/vidnovlennia-danykh-i-bekap/", "easeus-recexperts-pro": "/video-ta-montazh/", "easeus-todo-backup-home": "/vidnovlennia-danykh-i-bekap/", "easeus-todo-backup-workstation": "/vidnovlennia-danykh-i-bekap/", "easeus-todo-pctrans-pro": "/vidnovlennia-danykh-i-bekap/", "evernote-starter-1y": "/ofisni-prohramy/", "filmora-1y": "/video-ta-montazh/", "fsecuresafe": "/", "iobitasc": "/utylity/", "jetbrains-all-products-1y": "/servery-ta-rozrobka/", "malwarebytes": "/", "malwarebytes-lifetime": "/", "movavigecata": "/video-ta-montazh/", "nerovideo": "/video-ta-montazh/", "nordpass-premium-1y": "/utylity/", "oodiskrecovery": "/vidnovlennia-danykh-i-bekap/", "pandadome": "/", "recuva": "/vidnovlennia-danykh-i-bekap/", "semrushguru": "/", "semrushgurutrends": "/", "semrushgurutrends-14d": "/", "stellar": "/vidnovlennia-danykh-i-bekap/", "trendmicro": "/", "webroot": "/", "wisecare": "/utylity/", "xsplit": "/video-ta-montazh/"};
const CATS={"/antyvirusy/":"/","/inshi-antyvirusy/":"/","/menedzhery-paroliv/":"/utylity/","/ochyshchennia-ta-optymizatsiia/":"/utylity/","/marketynh-i-seo/":"/"};
const skus=Object.keys(M), site="sk";
const state={products:[],pages:[],redirects:D.prepare("SELECT * FROM redirects WHERE site=?").all(site),home:D.prepare("SELECT path,body_html FROM pages WHERE site=? AND path IN (?,?)").all(site,"/","/ru/")};
for(const s of skus){const p=D.prepare("SELECT sku,in_stock FROM products WHERE site=? AND sku=?").get(site,s);if(p)state.products.push(p);
 for(const pg of D.prepare("SELECT path,lang,published FROM pages WHERE site=? AND sku=?").all(site,s))state.pages.push(pg);}
for(const c of Object.keys(CATS))for(const pre of ["","/ru"]){const pg=D.prepare("SELECT path,lang,published FROM pages WHERE site=? AND path=?").get(site,pre+c);if(pg)state.pages.push(pg);}
require("fs").writeFileSync("/opt/shop-data/clean2-2412-state.json",JSON.stringify(state));
console.log("state saved: products",state.products.length,"pages",state.pages.length);
for (const o of D.prepare("SELECT number,status,items FROM orders WHERE site=? AND status IN (?,?,?) AND created_at>?").all(site,"new","awaiting_payment","paid",Date.now()-7*864e5)) if (skus.some(s=>o.items.includes("\""+s+"\""))) console.log("OPEN ORDER",o.number,o.status);
const ins=D.prepare("INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)");
D.transaction(()=>{let n=0,pgs=0;const map={};
 for(const s of skus){for(const p of D.prepare("SELECT path,lang FROM pages WHERE site=? AND sku=?").all(site,s)){const d=(p.lang==="ru"?"/ru":"")+M[s];const dd=d==="/ru/"?"/ru/":d;ins.run(site,p.path,dd);map[p.path]=dd;pgs++;}
  n+=D.prepare("UPDATE products SET in_stock=0 WHERE site=? AND sku=?").run(site,s).changes;
  D.prepare("UPDATE pages SET published=0 WHERE site=? AND sku=?").run(site,s);}
 for(const [c,t] of Object.entries(CATS)) for(const pre of ["","/ru"]){const d=pre+t;D.prepare("UPDATE pages SET published=0 WHERE site=? AND path=?").run(site,pre+c);ins.run(site,pre+c,d);map[pre+c]=d;}
 let ch=0;for(const r of D.prepare("SELECT src,dst FROM redirects WHERE site=?").all(site)) if(map[r.dst]&&r.src!==r.dst){D.prepare("UPDATE redirects SET dst=? WHERE site=? AND src=?").run(map[r.dst],site,r.src);ch++;}
 // текст головної: без антивірусів, VPN, Disney+, CorelDRAW, CapCut, Semrush
 let h=0;for(const p of state.home){let b=p.body_html||"";const o=b;
  b=b.replace(/• <a href="(\/ru)?\/(antyvirusy|vpn)\/">[^\n]*?<br\/>\n/g,"").replace(/, Disney\+/g,"").replace(/, CorelDRAW, CapCut Pro/g,"")
   .replace(/антивірусів, VPN, /g,"").replace(/антивирусов, VPN, /g,"")
   .replace(/ (і|и) <a href="(\/ru)?\/marketynh-i-seo\/">[^<]*<\/a> – Duolingo (та|и) Semrush\./," – Duolingo.")
   .replace(/(<a href="\/utylity\/">[^<]*<\/a> – )[^<]*/,"$1Parallels Desktop і відновлення даних.").replace(/(<a href="\/ru\/utylity\/">[^<]*<\/a> – )[^<]*/,"$1Parallels Desktop и восстановление данных.");
  if(b!==o){D.prepare("UPDATE pages SET body_html=? WHERE site=? AND path=?").run(b,site,p.path);h++;}}
 console.log("products off",n,"product pages hidden+302",pgs,"categories hidden",Object.keys(CATS).length*2,"redirects retargeted",ch,"home texts",h);})();
const left=D.prepare("SELECT dst,count(*) n FROM redirects r WHERE site=? AND EXISTS(SELECT 1 FROM pages pg WHERE pg.site=r.site AND pg.path=r.dst AND pg.published=0) GROUP BY dst").all(site);
console.log("redirects into hidden pages left",JSON.stringify(left));
console.log("left in stock SK",D.prepare("SELECT count(*) n FROM products p WHERE site=? AND in_stock=1 AND EXISTS(SELECT 1 FROM pages pg WHERE pg.site=p.site AND pg.sku=p.sku AND pg.published=1)").get(site).n);
for(const p of D.prepare("SELECT path,body_html FROM pages WHERE site=? AND path IN (?,?)").all(site,"/","/ru/")) console.log("home",p.path,/antyvirusy|\/vpn\/|Semrush|CapCut|Disney/.test(p.body_html||"")?"STILL MENTIONS":"clean");
'
