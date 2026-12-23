#!/bin/bash
# 1) Один тестовий рахунок mono на SK БЕЗ оплати, з картинкою товару в кошику (Вадим 23.12: «5 ок»).
#    Без webHookUrl, призначення «Тестовий рахунок», строк 2 год - бот і сайт його не бачать. Токен не друкується.
# 2) Лише читання: картки й тексти Acrobat на SK і BK (Вадим 23.12: «треба лише 2020 продавати»).
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "
const s=require('./src/settings');const {db,J}=require('./src/db');
(async()=>{
 const p=db.prepare('SELECT name_uk,price,images FROM products WHERE site=? AND sku=?').get('sk','win11pro');
 const icon='https://smart-keys.com.ua'+J(p.images,[])[0];
 const body={amount:p.price*100,ccy:980,validity:7200,merchantPaymInfo:{reference:'sk-test-icon-2312',destination:'smart-keys.com.ua Тестовий рахунок (не оплачувати)',basketOrder:[{name:p.name_uk.slice(0,128),qty:1,sum:p.price*100,code:'win11pro',unit:'шт.',icon}]},redirectUrl:'https://smart-keys.com.ua/'};
 const r=await fetch('https://api.monobank.ua/api/merchant/invoice/create',{method:'POST',headers:{'X-Token':s.monoToken('sk'),'Content-Type':'application/json'},body:JSON.stringify(body)});
 const j=await r.json().catch(()=>({}));console.log('TEST invoice',r.status,j.pageUrl||JSON.stringify(j).slice(0,200));console.log('icon',icon);
 const o=db.prepare('SELECT number,mono_invoice_id FROM orders WHERE site=? AND number=?').get('sk',3114);console.log('OLD 3114 page https://pay.mbnk.biz/'+(o&&o.mono_invoice_id));
 for(const site of ['sk','bk']){
  for(const x of db.prepare(\"SELECT sku,name_uk,name_ru,price,in_stock FROM products WHERE site=? AND (lower(sku) LIKE '%acrobat%' OR lower(name_uk) LIKE '%acrobat%')\").all(site)) console.log('PROD',site,JSON.stringify(x));
  for(const x of db.prepare(\"SELECT path,sku,published,title,h1,description,body_html,data FROM pages WHERE site=? AND (lower(title) LIKE '%acrobat%' OR lower(h1) LIKE '%acrobat%' OR lower(body_html) LIKE '%acrobat%')\").all(site)){
   const t=[x.title,x.h1,x.description,x.body_html,x.data].join(' ').replace(/<[^>]+>/g,' ');
   const m=[...new Set((t.match(/.{0,50}(Acrobat|Adobe)[^.]{0,40}20(19|20|17|24)[^.]{0,30}/gi)||[]).map(v=>v.replace(/\s+/g,' ')))];
   console.log('PAGE',site,x.path,x.sku||'',x.published,'|',x.h1,'|',m.slice(0,4).join(' || '));
  }
 }
})().catch(e=>console.log('ERR',e.message));
"
