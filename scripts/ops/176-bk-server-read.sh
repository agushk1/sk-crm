#!/bin/bash
# Лише читання: що з Server/Office/CAL є на BK, і як виглядає картка BK (шаблон).
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite",{readonly:true});
for(const r of D.prepare("SELECT sku,price,in_stock,category_path,delivery,images FROM products WHERE site=? AND (sku LIKE ? OR sku LIKE ? OR sku LIKE ? OR name_uk LIKE ?)").all("bk","%server%","%cal%","%office2024%","%Server%"))console.log(JSON.stringify(r));
const p=D.prepare("SELECT path,title,description,canonical,og,alternates,breadcrumbs,data,substr(body_html,1,300) b, substr(body_html,-500) e FROM pages WHERE site=? AND type=? AND sku IN (SELECT sku FROM products WHERE site=? AND sku LIKE ?) AND lang=? LIMIT 1").get("bk","product","bk","%server%","uk");console.log(JSON.stringify(p));
console.log(D.prepare("SELECT path,title FROM pages WHERE site=? AND type=? AND (path LIKE ? OR path LIKE ?)").all("bk","category","%server%","%office%").map(x=>x.path+" "+x.title).join("\n"));
'
