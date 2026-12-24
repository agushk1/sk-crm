#!/bin/bash
# Чистка SK 24.12 (Вадим «Почистимо сайт»): з банерів і хітів головної прибрати ті, що ведуть на приховані розділи/товари.
set -e
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-banners2412-$(date +%H%M)
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite");const site="sk";
const hidden=p=>{const x=String(p||"").split("?")[0];const pg=D.prepare("SELECT published FROM pages WHERE site=? AND path=?").get(site,x);const r=D.prepare("SELECT 1 FROM redirects WHERE site=? AND src=?").get(site,x);return (pg&&!pg.published)||(!pg&&r);};
for(const path of ["/","/ru/"]){const r=D.prepare("SELECT data FROM pages WHERE site=? AND path=?").get(site,path);if(!r)continue;const d=JSON.parse(r.data||"{}");
 const b0=(d.banners||[]).length,h0=(d.hits||[]).length;
 const gone=(d.banners||[]).filter(b=>hidden(b.href)).map(b=>b.href);
 d.banners=(d.banners||[]).filter(b=>!hidden(b.href));
 d.hits=(d.hits||[]).filter(s=>{const p=D.prepare("SELECT in_stock FROM products WHERE site=? AND sku=?").get(site,s);return p&&p.in_stock;});
 D.prepare("UPDATE pages SET data=? WHERE site=? AND path=?").run(JSON.stringify(d),site,path);
 console.log(path,"banners",b0,"->",d.banners.length,gone.join(","),"hits",h0,"->",d.hits.length);}
'
