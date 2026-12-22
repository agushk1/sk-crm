#!/bin/bash
# Лише читання: усі товари Windows (крім Server) на SK і BK - ціна, наявність, і чи є ціна в SEO title/description.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
for (const p of D.prepare(\"SELECT site,sku,price,in_stock,name_uk FROM products WHERE (name_uk LIKE 'Windows%' OR sku LIKE 'win%') AND name_uk NOT LIKE '%Server%' AND sku NOT LIKE '%server%' ORDER BY site,price,sku\").all()) {
  const pg=D.prepare(\"SELECT title,description FROM pages WHERE site=? AND sku=? AND published=1\").all(p.site,p.sku);
  const seo=pg.some(g=>((g.title||'')+(g.description||'')).includes(String(p.price)));
  console.log([p.site,p.sku,p.price,p.in_stock,seo?'SEO':'',p.name_uk.slice(0,75)].join(' | '));
}"
