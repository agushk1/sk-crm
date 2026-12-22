#!/bin/bash
# Лише читання: BK - усе з Mac/Office у назві чи артикулі; SK - M365 Family і комплекти з 365.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
console.log('sites', D.prepare('SELECT site,COUNT(*) n FROM products GROUP BY site').all());
for (const r of D.prepare(\"SELECT site,sku,in_stock,price,substr(name_uk,1,80) n FROM products WHERE site='bk' AND (lower(sku) LIKE '%mac%' OR name_uk LIKE '%Mac%' OR lower(sku) LIKE '%office%' OR name_uk LIKE '%Office%' OR name_uk LIKE '%прив%')\").all()) console.log(JSON.stringify(r));
for (const r of D.prepare(\"SELECT site,sku,in_stock,price,substr(name_uk,1,80) n FROM products WHERE site='sk' AND (sku LIKE '%365%' OR name_uk LIKE '%365%')\").all()) console.log(JSON.stringify(r));
"
