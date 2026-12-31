#!/bin/bash
# Вадим 31.12: «поки став товар "нема в наявності"» (Adobe Acrobat Pro 2020). SK зроблено через адмінку; тут BK - лише in_stock=0, сторінки не ховаємо. Повтор 192 з правильною базою (SHOP_DATA).
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e '
const {db}=require("./src/db");
const rows=db.prepare("SELECT site,sku,in_stock,price FROM products WHERE lower(sku) LIKE ? ").all("%acrobat%");
console.log("before",JSON.stringify(rows));
const r=db.prepare("UPDATE products SET in_stock=0, updated_at=? WHERE site=? AND sku=?");
for (const p of rows) if (p.site==="bk" && p.sku==="adobeacrobatprodc") console.log("bk updated", r.run(Date.now(),"bk",p.sku).changes);
console.log("after",JSON.stringify(db.prepare("SELECT site,sku,in_stock FROM products WHERE lower(sku) LIKE ?").all("%acrobat%")));
'
for h in buykey.com.ua; do curl -s -H "Host: $h" "http://127.0.0.1:3100/marketplace-integration/google-feed/b573742161465e3a2deba881f9129298?langId=3" | grep -o "<g:id>adobeacrobat[^<]*</g:id>.\{0,1500\}" | grep -o "<g:availability>[^<]*" | head -2; done
# 192 без SHOP_DATA відкрив порожню базу в /opt/shop/shop/data - лише показати, що там
ls -la /opt/shop/shop/data/ 2>&1 | head
