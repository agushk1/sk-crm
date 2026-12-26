#!/bin/bash
# Лише читання: Sweet TV на SK і BK - товари, сторінки, згадки.
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite",{readonly:true});
for(const s of ["sk","bk"]){console.log("=== "+s);
for(const r of D.prepare("SELECT sku,price,in_stock,category_path FROM products WHERE site=? AND (lower(sku) LIKE ? OR lower(name_uk) LIKE ?)").all(s,"%sweet%","%sweet%"))console.log("P",JSON.stringify(r));
for(const r of D.prepare("SELECT path,type,published FROM pages WHERE site=? AND (lower(path) LIKE ?)").all(s,"%sweet%"))console.log("PG",r.path,r.type,r.published);
for(const r of D.prepare("SELECT path,type FROM pages WHERE site=? AND published=1 AND type NOT IN (?,?) AND (lower(title||description||body_html||coalesce(data,?)) LIKE ?)").all(s,"article","product","","%sweet%"))console.log("M",r.path,r.type);
for(const r of D.prepare("SELECT src,dst FROM redirects WHERE site=? AND (src LIKE ? OR dst LIKE ?)").all(s,"%sweet%","%sweet%"))console.log("R",r.src,r.dst);}
'
