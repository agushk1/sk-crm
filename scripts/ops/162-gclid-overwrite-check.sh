#!/bin/bash
# Повтор 161 з правильним шляхом. Лише читання, без персональних даних: чи могли повторні візити з UTM без gclid стерти gclid в оплачених замовленнях з 22.12 (сигнал Діми).
cd /opt/shop/shop && node -e '
const db=require("better-sqlite3")(process.env.D||"/opt/shop-data/shop.sqlite",{readonly:true});
const since=Date.parse("2026-12-21T21:00:00Z");
for (const site of ["sk","bk"]) {
  const rows=db.prepare("SELECT number,gclid,utm,referrer,landing_page,paid_at FROM orders WHERE site=? AND paid_at IS NOT NULL AND created_at>?").all(site,since);
  const g={total:rows.length,gclid:0,braid:0,noClick:0}; const bySrc={}; const sus=[];
  for (const o of rows) { let u={}; try{u=JSON.parse(o.utm||"{}")}catch(e){}
    if (o.gclid) g.gclid++; else if (u.gbraid||u.wbraid) g.braid++; else { g.noClick++;
      const k=(u.utm_source||"-")+"/"+(u.utm_medium||"-")+"/"+(u.utm_campaign||"-").slice(0,40); bySrc[k]=(bySrc[k]||0)+1;
      if (/cpc|paid|pmax/i.test((u.utm_medium||"")+(u.utm_campaign||""))) sus.push(o.number);
      if (/gclid|gbraid|wbraid/.test(o.landing_page||"")) sus.push(o.number+"L"); } }
  console.log(site, JSON.stringify(g)); console.log(" noClick by utm:", JSON.stringify(bySrc)); console.log(" cpc-utm without click id:", sus.join(","));
}'
