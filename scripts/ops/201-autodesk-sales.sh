#!/bin/bash
# Лише читання: товари Autodesk на SK і скільки разів купували (замовлення магазину + CRM). Для списку Вадиму (31.12).
ls /opt/crm/data/*.sqlite* /opt/crm/data/*.db 2>/dev/null
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e '
const {db,J}=require("./src/db");const fs=require("fs");
const P=db.prepare("SELECT p.sku,p.name_uk,p.price,p.in_stock,p.grp,p.brand,p.category_path,pg.path FROM products p LEFT JOIN pages pg ON pg.site=p.site AND pg.sku=p.sku AND pg.lang=? AND pg.published=1 WHERE p.site=? ").all("uk","sk")
 .filter(p=>/autodesk/i.test((p.brand||"")+" "+(p.name_uk||"")+" "+(p.category_path||"")));
const cols=db.prepare("PRAGMA table_info(orders)").all().map(c=>c.name);console.log("order cols",cols.join(","));
const O=db.prepare("SELECT * FROM orders WHERE site=?").all("sk");
const sold={};for(const o of O){if(!/paid|issued/.test(o.status||""))continue;for(const it of J(o.items,[])){const s=it.sku||it.article;sold[s]=(sold[s]||0)+(it.qty||1)}}
const out=P.map(p=>({...p,sold_shop:sold[p.sku]||0}));
fs.writeFileSync("/opt/shop-data/autodesk-3112.json",JSON.stringify(out));
console.log("autodesk products",P.length,"published pages",P.filter(p=>p.path).length,"in stock",P.filter(p=>p.in_stock).length,"sold since 22.12",Object.entries(sold).filter(([s])=>P.some(p=>p.sku===s)).map(e=>e.join(":")).join(" "));
'
for f in /opt/crm/data/*.sqlite /opt/crm/data/*.db; do [ -f "$f" ] || continue; echo "== $f"; cd /opt/crm && node -e '
const D=require("better-sqlite3")(process.argv[1],{readonly:true});
for(const t of D.prepare("SELECT name FROM sqlite_master WHERE type=?").all("table")){const n=D.prepare("SELECT count(*) c FROM \""+t.name+"\"").get().c;if(/order|sale|item/i.test(t.name))console.log(t.name,n,D.prepare("PRAGMA table_info(\""+t.name+"\")").all().map(c=>c.name).join(","))}
' "$f" 2>&1 | head -20; done
