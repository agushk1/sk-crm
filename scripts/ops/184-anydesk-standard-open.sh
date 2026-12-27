#!/bin/bash
# SK: відкрити лише AnyDesk Standard (4 999, вручну) під клієнта (Вадим 27.12 «Відкрий товар»), без Google-фіду. Solo/Advanced лишаються схованими.
set -e; cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-anydesk2712-$(date +%H%M)
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite");
D.transaction(()=>{
D.prepare("UPDATE products SET in_stock=1,price=4999,delivery=?,updated_at=? WHERE site=? AND sku=?").run("manual",Date.now(),"sk","anydeskstandard");
for(const p of D.prepare("SELECT path,data FROM pages WHERE site=? AND sku=? AND type=?").all("sk","anydeskstandard","product")){
 const d=JSON.parse(p.data||"{}");d.feed=Object.assign({},d.feed,{off:true});
 D.prepare("UPDATE pages SET published=1,data=? WHERE site=? AND path=?").run(JSON.stringify(d),"sk",p.path);
 const r=D.prepare("DELETE FROM redirects WHERE site=? AND src=?").run("sk",p.path);console.log(p.path,"published, redirect removed",r.changes);}
})();
console.log(JSON.stringify(D.prepare("SELECT sku,price,in_stock,delivery FROM products WHERE site=? AND sku LIKE ?").all("sk","anydesk%")));
'
curl -s -o /tmp/ad.html -w "page %{http_code}\n" -H "Host: smart-keys.com.ua" http://127.0.0.1:${SHOP_PORT:-3100}/anydesk-standard/; grep -o "<h1[^>]*>[^<]*" /tmp/ad.html | head -1
