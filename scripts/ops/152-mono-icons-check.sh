#!/bin/bash
# Перевірка після викладки (Вадим 23.12: «Та відразу виклади й ці»): SEO-правки і картинки в кошику mono.
# Один тестовий рахунок на SK і один на BK через createInvoice сайту, без оплати і без замовлення в базі (номер TEST).
for i in $(seq 1 30); do git -C /opt/shop merge-base --is-ancestor c6f00c0 HEAD 2>/dev/null && break; sleep 10; done
git -C /opt/shop log --oneline -1; sleep 5
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "
const {db}=require('./src/db');const pay=require('./src/pay');
(async()=>{for(const [id,dom,sku] of [['sk','smart-keys.com.ua','win11pro'],['bk','buykey.com.ua','win11pro']]){
 const site=db.prepare('SELECT * FROM sites WHERE id=?').get(id);site.domain=site.domain||dom;
 const p=db.prepare('SELECT name_uk,price FROM products WHERE site=? AND sku=?').get(id,sku);
 const o={number:'TEST'+id.toUpperCase()+'2312',amount:p.price,token:'test',items:JSON.stringify([{article:sku,title:p.name_uk,qty:1,price:p.price}])};
 try{const j=await pay.createInvoice(site,o,'https://'+dom);console.log(id,'invoice',j.pageUrl);}catch(e){console.log(id,'ERR',e.message);}
}})();
" 2>&1 | tail -5
for h in smart-keys.com.ua buykey.com.ua; do for u in / /cart/ /store-reviews/; do curl -s -o /dev/null -w "$h $u %{http_code}\n" -H "Host: $h" "http://127.0.0.1:3100$u"; done
 curl -s -w " %{http_code}\n" -H "Host: $h" -H 'Content-Type: application/json' -X POST http://127.0.0.1:3100/api/checkout -d '{"email":"bad","items":[{"sku":"win11pro","qty":1}]}'; done
curl -s -H "Host: smart-keys.com.ua" http://127.0.0.1:3100/windows-11-pro/ | grep -o '<link itemprop="item"[^>]*>'
curl -s -H "Host: smart-keys.com.ua" http://127.0.0.1:3100/ru/store-reviews/ | grep -c 'schema.org/Review"'
journalctl -u sk-shop --since "-10 min" --no-pager | grep -i "error\|fail" | tail -5
systemctl is-active sk-shop
