#!/bin/bash
# Вадим 22.12: Office для Mac лишаємо лише 365 («залишай лише офіс 365»), Office з прив'язкою для Windows теж знімаємо (картка «Так, зняти й ці»).
# SK і BK: немає в наявності + сторінки приховати (не видаляти), старі адреси -> 302 на звичайний Office / M365. Visio/Project з прив'язкою НЕ чіпаємо.
set -e
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-officebind-$(date +%H%M)
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
const pathOf=(site,sku,lang)=>(D.prepare(\"SELECT path FROM pages WHERE site=? AND sku=? AND lang=? AND type='product' AND published=1 ORDER BY length(path) LIMIT 1\").get(site,sku,lang)||{}).path;
const rows=D.prepare(\"SELECT site,sku,name_uk,in_stock FROM products WHERE sku LIKE 'office%' AND (sku LIKE '%bind%' OR sku LIKE '%mac%') ORDER BY site,sku\").all();
const skus=rows.map(r=>r.sku);
// неоплачені/невидані замовлення на нашій платформі
for (const o of D.prepare(\"SELECT site,number,status,items FROM orders WHERE status IN ('new','awaiting_payment','paid') AND created_at>?\").all(Date.now()-14*864e5)) if (skus.some(s=>o.items.includes('\"'+s+'\"'))) console.log('ORDER',o.site,o.number,o.status,o.items.slice(0,120));
const ins=D.prepare('INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)');
for (const r of rows) {
  const tgt=/mac/.test(r.sku)?'m365personal':/2019/.test(r.sku)?'office2019proplus':'office2024proplus';
  const pages=D.prepare(\"SELECT path,lang FROM pages WHERE site=? AND sku=?\").all(r.site,r.sku);
  const red=[];
  for (const p of pages) { const d=pathOf(r.site,tgt,p.lang)||pathOf(r.site,'office2024proplus',p.lang)||(p.lang==='ru'?'/ru/':'/'); ins.run(r.site,p.path,d); red.push(p.path+' -> '+d); }
  D.prepare('UPDATE products SET in_stock=0 WHERE site=? AND sku=?').run(r.site,r.sku);
  D.prepare('UPDATE pages SET published=0 WHERE site=? AND sku=?').run(r.site,r.sku);
  console.log('OFF',r.site,r.sku,'|',r.name_uk.slice(0,70),'|',red.join(', '));
}
console.log('KEEP', D.prepare(\"SELECT site,sku,in_stock FROM products WHERE (sku LIKE 'visio%bind%' OR sku LIKE 'project%bind%' OR sku LIKE 'm365%') ORDER BY site,sku\").all().map(x=>x.site+':'+x.sku+'='+x.in_stock).join(' '));
"
