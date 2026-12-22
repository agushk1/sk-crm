#!/bin/bash
# Лише читання: чи є на BK Office для Mac / з прив'язкою під іншими артикулами, і комплекти з такими товарами.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
console.log(D.prepare(\"SELECT site,sku,in_stock,substr(name_uk,1,70) n FROM products WHERE (name_uk LIKE '%Office%' OR name_uk LIKE '%Офіс%') AND (name_uk LIKE '%Mac%' OR name_uk LIKE '%прив%' OR sku LIKE '%bind%' OR sku LIKE '%mac%') ORDER BY site\").all());
const cols=D.prepare('PRAGMA table_info(products)').all().map(c=>c.name); console.log(cols.join(','));
"
