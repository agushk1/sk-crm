#!/bin/bash
# Лише читання (Вадим 24.12 «Замовлень нема», «Точно все ок з сайтом?»): замовлення і воронка 23.12 vs 24.12, рахунки mono, виписка mono.
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "
const {db,J}=require('./src/db');const s=require('./src/settings');
const D=(d)=>Date.parse(d);const W=[['23.12',D('2026-12-23T06:00:00Z'),D('2026-12-23T12:05:00Z')],['24.12',D('2026-12-24T06:00:00Z'),D('2026-12-24T12:05:00Z')]];
const isTest=(o)=>/test|example\.com/i.test(o.email||'');
(async()=>{
for(const [nm,a,b] of W){
 const os=db.prepare('SELECT number,status,amount,created_at,paid_at,mono_invoice_id,utm,gclid,payment_method,items,email,lang FROM orders WHERE site=? AND created_at BETWEEN ? AND ? ORDER BY number').all('sk',a,b);
 console.log('== SK orders',nm,os.length);
 for(const o of os){const u=J(o.utm,{});console.log(o.number,new Date(o.created_at+7200e3).toISOString().slice(11,16),o.status,o.amount,o.payment_method,J(o.items,[]).map(i=>i.article+'x'+i.qty).join(','),(u.utm_medium||'-'),o.gclid?'gclid':'',isTest(o)?'TEST':'',o.paid_at?('paid+'+Math.round((o.paid_at-o.created_at)/60e3)+'m'):'');
  if(nm==='24.12'&&!o.paid_at&&o.mono_invoice_id){try{const r=await fetch('https://api.monobank.ua/api/merchant/invoice/status?invoiceId='+o.mono_invoice_id,{headers:{'X-Token':s.monoToken('sk')}});const j=await r.json();console.log('   mono',j.status,j.failureReason||'',j.errCode||'','created',(j.createdDate||'').slice(11,19),'mod',(j.modifiedDate||'').slice(11,19),'pm',j.paymentInfo?j.paymentInfo.paymentMethod||'':'');}catch(e){console.log('   mono err',e.message)}}}
 const f=db.prepare('SELECT step,device,count(*) n,count(DISTINCT s) u FROM fn WHERE site=? AND at BETWEEN ? AND ? GROUP BY step,device ORDER BY step').all('sk',a,b);
 console.log('-- fn',nm,f.map(r=>r.step+'/'+r.device+'='+r.n+'('+r.u+')').join(' '));
 const pv=db.prepare(\"SELECT x,count(DISTINCT s) u FROM fn WHERE site='sk' AND step='pv' AND x<>'' AND at BETWEEN ? AND ? GROUP BY x ORDER BY u DESC LIMIT 15\").all(a,b);
 const ad=db.prepare(\"SELECT x,count(DISTINCT s) u FROM fn WHERE site='sk' AND step IN ('add','q') AND at BETWEEN ? AND ? GROUP BY x\").all(a,b);const am={};ad.forEach(r=>am[r.x]=r.u);
 console.log('-- pv/add by sku',nm,pv.map(r=>r.x+' '+r.u+'/'+(am[r.x]||0)).join(' | '));
 const inv=db.prepare(\"SELECT step,x,device,count(*) n FROM fn WHERE site='sk' AND step IN ('inv','err') AND at BETWEEN ? AND ? GROUP BY step,x,device\").all(a,b);
 console.log('-- inv/err',nm,JSON.stringify(inv));
 const adsh=db.prepare(\"SELECT ad,count(DISTINCT s) u FROM fn WHERE site='sk' AND step='pv' AND at BETWEEN ? AND ? GROUP BY ad\").all(a,b);console.log('-- pv sessions by ad',nm,JSON.stringify(adsh));
}
const t0=D('2026-12-24T11:40:30Z');
console.log('== after 13:40 Kyiv',JSON.stringify(db.prepare(\"SELECT step,device,count(DISTINCT s) u FROM fn WHERE site='sk' AND at>? AND step IN ('co','fs','inv','sub','pay','err') GROUP BY step,device\").all(t0)));
const t1=D('2026-12-23T11:40:30Z'),t2=D('2026-12-23T12:05:00Z');
console.log('== same window 23.12',JSON.stringify(db.prepare(\"SELECT step,device,count(DISTINCT s) u FROM fn WHERE site='sk' AND at BETWEEN ? AND ? AND step IN ('co','fs','inv','sub','pay','err') GROUP BY step,device\").all(t1,t2)));
for(const k of ['win11pro','win10pro','office2024proplus','office2021proplus','win11pro-office2021','win10pro-office2021']){const p=db.prepare('SELECT sku,price,in_stock,delivery FROM products WHERE site=? AND sku=?').get('sk',k);console.log('prod',k,p?[p.price,p.in_stock,p.delivery].join(' '):'none');}
for(const site of ['sk','bk']){try{const from=Math.floor(D('2026-12-23T22:00:00Z')/1000);const r=await fetch('https://api.monobank.ua/api/merchant/statement?from='+from,{headers:{'X-Token':s.monoToken(site)}});const j=await r.json();const L=j.list||[];console.log('== mono statement',site,L.length);
 for(const x of L){const o=db.prepare('SELECT number,status FROM orders WHERE mono_invoice_id=?').get(x.invoiceId);console.log('  ',(x.date||'').slice(11,16),x.status,x.amount/100,x.paymentMethod||'',o?('order '+o.number+' '+o.status):'NOT IN SHOP ref='+(x.reference||''));}}catch(e){console.log('stmt err',site,e.message)}}
})();
" 2>&1 | tail -120
