#!/bin/bash
# Лише читання: сеанси SK з кошиком 23.12 і 24.12 (8:00-15:00 Києва) - кроки по порядку, без персональних даних.
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "
const {db}=require('./src/db');
for (const [nm,a,b] of [['23.12',Date.parse('2026-12-23T06:00:00Z'),Date.parse('2026-12-23T13:00:00Z')],['24.12',Date.parse('2026-12-24T06:00:00Z'),Date.parse('2026-12-24T13:00:00Z')]]) {
  const ss=db.prepare(\"SELECT DISTINCT s FROM fn WHERE site='sk' AND step='co' AND at BETWEEN ? AND ?\").all(a,b).map(r=>r.s);
  console.log('==',nm,'sessions with cart',ss.length);
  for (const s of ss) { const ev=db.prepare('SELECT step,device,ad,x,at FROM fn WHERE site=? AND s=? ORDER BY at').all('sk',s);
    const t0=ev[0].at; console.log(s.slice(0,4),ev[0].device,'ad'+ev[0].ad,new Date(t0+7200e3).toISOString().slice(11,16),ev.map(e=>e.step+(e.step==='pv'||e.step==='add'||e.step==='inv'||e.step==='err'?':'+e.x.slice(0,18):'')+'@'+Math.round((e.at-t0)/1000)).join(' ').slice(0,400)); }
}"
