#!/bin/bash
# Лише читання (Вадим 24.12 «Замовлень нема»): помилки магазину за ранок, замовлення 3174/3175 і стан рахунку mono 3175.
journalctl -u sk-shop --since "2026-12-24 06:00" --no-pager | grep -iv "GET /\|fn " | grep -i "error\|fail\|warn\|mono\|500\|crash" | tail -30
echo ---
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "
const {db,J}=require('./src/db');const s=require('./src/settings');
(async()=>{
for(const n of [3173,3174,3175]){const o=db.prepare('SELECT number,status,amount,created_at,mono_invoice_id,lang,utm_source,gclid,referrer,landing_page,items FROM orders WHERE site=? AND number=?').get('sk',n);if(!o){console.log(n,'none');continue;}
 const it=J(o.items,[]).map(i=>i.article).join(',');console.log(n,o.status,o.amount,new Date(o.created_at).toISOString(),it,'utm',o.utm_source,'gclid',!!o.gclid,'land',(o.landing_page||'').slice(0,60));
 if(o.mono_invoice_id){const r=await fetch('https://api.monobank.ua/api/merchant/invoice/status?invoiceId='+o.mono_invoice_id,{headers:{'X-Token':s.monoToken('sk')}});const j=await r.json();console.log('  mono',j.status,j.failureReason||'',j.errCode||'',j.modifiedDate||'');}}
const since=Date.parse('2026-12-24T05:00:00Z');
console.log('orders today',db.prepare('SELECT site,count(*) n,sum(status IN (\'paid\',\'issued\')) p FROM orders WHERE created_at>? GROUP BY site').all(since));
console.log('carts',db.prepare(\"SELECT count(*) n FROM carts WHERE updated_at>?\").get(since));
console.log('fn err',db.prepare(\"SELECT step,x,device,count(*) n FROM fn WHERE site='sk' AND at>? AND step IN ('err','inv','q') GROUP BY step,x,device\").all(since));
})();
" 2>&1 | tail -30
