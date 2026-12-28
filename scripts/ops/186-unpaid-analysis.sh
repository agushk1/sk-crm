#!/bin/bash
# Лише читання: неоплачені після переїзду - спосіб оплати і де зупинились (рахунок mono створено? той самий e-mail потім оплатив?).
git -C /opt/shop log --oneline -1
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite",{readonly:true});
const cols=D.prepare("PRAGMA table_info(orders)").all().map(c=>c.name);console.log("cols:",cols.join(","));
const since={sk:Date.parse("2026-12-22T12:12:00Z"),bk:Date.parse("2026-12-21T21:15:00Z")};
const test=(o)=>/^support\+|@smart-keys\.com\.ua$|@buykey\.com\.ua$|example\.com$/i.test(o.email||"")||o.number===5001;
for(const s of ["sk","bk"]){
 const all=D.prepare("SELECT * FROM orders WHERE site=? AND created_at>=?").all(s,since[s]).filter(o=>!test(o));
 const paid=all.filter(o=>["paid","issued"].includes(o.status)), un=all.filter(o=>!["paid","issued","refunded","cancelled"].includes(o.status));
 console.log("==",s,"total",all.length,"paid",paid.length,"unpaid",un.length,"cancelled",all.filter(o=>o.status==="cancelled").length);
 const by={};for(const o of un){const k=o.payment_method||"?";by[k]=(by[k]||0)+1;}console.log(" unpaid by method",JSON.stringify(by));
 const paidEmails=new Set(paid.map(o=>(o.email||"").toLowerCase()));
 let inv=0,noinv=0,later=0,urlOnly=0;const sums=[];
 for(const o of un.filter(o=>o.payment_method!=="fop")){ if(o.mono_invoice_id)inv++;else noinv++; if(o.pay_url&&!o.mono_invoice_id)urlOnly++;
   if(paidEmails.has((o.email||"").toLowerCase()))later++; sums.push(o.amount);}
 console.log(" mono unpaid: invoice created",inv,"no invoice",noinv,"| same e-mail has a paid order",later,"| sum",sums.reduce((a,b)=>a+b,0));
 const fopAll=all.filter(o=>o.payment_method==="fop");console.log(" fop chosen",fopAll.length,"of",all.length);
 const fn=D.prepare("SELECT step,count(*) n,count(DISTINCT s) t FROM fn WHERE site=? AND at>=? GROUP BY step").all(s,since[s]);console.log(" funnel",JSON.stringify(fn));
 const err=D.prepare("SELECT x,count(*) n FROM fn WHERE site=? AND at>=? AND step IN (?,?) GROUP BY x ORDER BY n DESC LIMIT 8").all(s,since[s],"err","inv");console.log(" err/inv x",JSON.stringify(err));
}'
