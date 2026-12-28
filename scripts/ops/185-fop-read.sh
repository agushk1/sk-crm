#!/bin/bash
# Лише читання: замовлення з оплатою переказом ФОП на SK/BK після переїзду, і чи задано реквізити в налаштуваннях.
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite",{readonly:true});
const k=(t)=>new Date(t+2*3600e3).toISOString().slice(0,16).replace("T"," ");
for(const s of ["sk","bk"]){
 const all=D.prepare("SELECT count(*) n, min(number) a, max(number) b FROM orders WHERE site=? AND created_at>?").get(s,Date.parse("2026-12-21T00:00:00Z"));
 console.log("==",s,"orders since 21.12:",JSON.stringify(all));
 for(const o of D.prepare("SELECT number,created_at,status,amount,paid_at,email FROM orders WHERE site=? AND payment_method=? ORDER BY number").all(s,"fop"))console.log(" fop",o.number,k(o.created_at),o.status,o.amount,o.paid_at||"",(o.email||"").replace(/^(.{3}).*@/,"$1…@"));
 const st=D.prepare("SELECT v FROM kv WHERE k=?").get("settings:"+s);let fs=null;try{fs=JSON.parse(st&&st.v||"{}").fopText}catch(e){}
 console.log(" settings.fopText:",fs?"SET ("+Object.keys(fs).join(",")+")":"not set");
 console.log(" statuses:",JSON.stringify(D.prepare("SELECT payment_method,status,count(*) n FROM orders WHERE site=? AND created_at>? GROUP BY 1,2").all(s,Date.parse("2026-12-21T00:00:00Z"))));
}
console.log(D.prepare("SELECT name FROM sqlite_master WHERE type=? AND name LIKE ?").all("table","%kv%").map(x=>x.name).join(","));
'
