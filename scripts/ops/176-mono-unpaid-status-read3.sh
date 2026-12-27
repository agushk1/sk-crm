#!/bin/bash
# Лише читання: чому неоплачені замовлення SK за 1,5 дня (27.12) не оплачені - статус рахунку mono (created/processing/failure + причина)
# і всі рядки виписки mono за 1,5 дня (27.12) з не-success статусами. Вадим 27.12: «дуже багато незавершених до кінця замовлень».
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite",{readonly:true});
const settings=require("/opt/shop/shop/src/settings");
(async()=>{
 for(const site of ["sk","bk"]){
  const t=settings.monoToken(site); if(!t){console.log(site,"no token");continue;}
  const rows=D.prepare("SELECT number,amount,created_at,status,mono_invoice_id,payment_method FROM orders WHERE site=? AND created_at>? ORDER BY number").all(site,Date.now()-1.2*864e5);
  console.log("##",site,"orders",rows.length,"unpaid",rows.filter(o=>o.status==="awaiting_payment").length);
  for(const o of rows.filter(o=>o.status==="awaiting_payment")){
   const kyiv=new Date(o.created_at+2*36e5).toISOString().slice(5,16);
   if(!o.mono_invoice_id){console.log(o.number,kyiv,o.amount,o.payment_method,"NO INVOICE");continue;}
   try{const r=await fetch("https://api.monobank.ua/api/merchant/invoice/status?invoiceId="+encodeURIComponent(o.mono_invoice_id),{headers:{"X-Token":t}});const j=await r.json();
    console.log(o.number,kyiv,o.amount,"->",j.status,j.failureReason||"",j.errCode||"",j.paymentInfo?(j.paymentInfo.paymentMethod||"")+" "+(j.paymentInfo.paymentSystem||""):"",j.modifiedDate||"");}catch(e){console.log(o.number,"err",e.message);}
  }
  try{const r=await fetch("https://api.monobank.ua/api/merchant/statement?from="+Math.floor(Date.now()/1000-1.2*86400),{headers:{"X-Token":t}});const j=await r.json();
   const l=j.list||[];const c={};l.forEach(x=>c[x.status]=(c[x.status]||0)+1);console.log(site,"statement",JSON.stringify(c));
   l.filter(x=>x.status!=="success").forEach(x=>console.log("  ",x.date,x.status,x.amount/100,x.reference,x.failureReason||""));}catch(e){console.log("stmt err",e.message);}
 }
})();'
