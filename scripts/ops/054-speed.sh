#!/bin/bash
cd /opt/crm
cat > /tmp/speed.js <<'JS'
const D=require('/opt/crm/node_modules/better-sqlite3')('/opt/crm/data/crm.db',{readonly:true});
const T0=Date.UTC(2026,11,30,15,45); // 30.12 17:45 Kyiv
const EX=new Set([1,6,26,30,46,70,120,127,128,140,154,158,161,201,218,221]);
const convs=D.prepare("select id,channel,external_id,title name,ignored,autopilot from conversations").all();
const hand=D.prepare("select conv_id,ts,kind from auto_log").all();
const kyiv=t=>new Date(t+2*3600e3).toISOString().slice(5,16).replace('T',' ');
const rows=[];
for(const c of convs){ if(EX.has(c.id)||c.ignored||String(c.external_id).startsWith('-')) continue;
  const ms=D.prepare("select direction d,ts,author a,text from messages where conv_id=? and ts>? order by ts,id").all(c.id,T0-6*3600e3);
  let wait=null,lastOut=0,lastIn=0;
  for(const m of ms){
    if(m.d==='in'){ if(/^\[клієнт змінив/.test(m.text||'')) continue; if(!wait&&m.ts>=T0) wait={ts:m.ts,text:m.text,first:m.ts-lastOut>3*3600e3, lastOut}; lastIn=m.ts; }
    else { if(wait){ const who=/веде сам/.test(m.a||'')?'CRM':/погоджено/.test(m.a||'')?'підтримка':/^телефон/.test(m.a||'')?'телефон':(m.a||'?');
        const h=hand.filter(x=>x.conv_id===c.id&&x.kind.startsWith('handoff')&&x.ts<=wait.ts+5*60e3&&x.ts>wait.ts-6*3600e3).pop();
        const manual=ms.some(x=>x.d==='out'&&/^(телефон\/|Claude \(погоджено)/.test(x.a||'')&&x.ts<wait.ts&&x.ts>wait.ts-20*60e3);
        rows.push({c:c.id,ch:c.channel,ap:c.autopilot,name:(c.name||'').slice(0,14),at:wait.ts,s:Math.round((m.ts-wait.ts)/1000),who,first:wait.first,why:(h?('передача '+h.kind+' '+kyiv(h.ts)):'')+(manual?' ручна<20хв':''),t:(wait.text||'').slice(0,50).replace(/\n/g,' ')}); wait=null;}
      lastOut=m.ts; }
  }
  if(wait) rows.push({c:c.id,ch:c.channel,name:(c.name||'').slice(0,14),at:wait.ts,s:null,who:'БЕЗ ВІДПОВІДІ',first:wait.first,why:'',t:(wait.text||'').slice(0,50).replace(/\n/g,' ')});
}
const med=a=>{a=a.slice().sort((x,y)=>x-y);return a.length?a[Math.floor(a.length/2)]:null}, p90=a=>{a=a.slice().sort((x,y)=>x-y);return a.length?a[Math.floor(a.length*0.9)]:null};
for(const g of ['messenger','email']) for(const f of [true,false]) for(const w of ['CRM','підтримка','телефон']){
  const s=rows.filter(r=>(g==='email')===(r.ch==='email')&&r.first===f&&r.who===w).map(r=>r.s);
  if(s.length) console.log(g,f?'перша':'далі',w,'n',s.length,'медіана',med(s),'p90',p90(s),'макс',Math.max(...s));
}
console.log('--- всі (мс)');
for(const r of rows.sort((a,b)=>a.at-b.at)) console.log(kyiv(r.at),r.c,r.ch.slice(0,2),r.ap?'AP':'',r.name,'|',r.first?'1':'n',r.who,r.s===null?'-':r.s+'s','|',r.why,'|',r.t);
JS
node /tmp/speed.js
echo '--- claude timing'
journalctl -u crm --since '2026-12-30 16:40' --no-pager | grep -E '\[claude\]|\[auto\]' | tail -40 | cut -c1-220
