#!/bin/bash
cd /opt/crm
echo "== viber"; systemctl is-active viber viber-notify viber-watch 2>&1 | tr '\n' ' '; echo; systemctl list-units --no-pager | grep -i viber
tail -n 5 /opt/viber-home/notify.log 2>/dev/null; ls -la --time-style=+%H:%M /opt/viber-home/*.log 2>/dev/null
pgrep -af -i viber | cut -c1-120 | head
node -e "
const D=require('better-sqlite3')('/opt/crm/data/crm.db',{readonly:true});
console.log('viber останні:',D.prepare(\"select c.id,c.title,m.direction,datetime(m.ts/1000,'unixepoch') t,substr(m.text,1,50) x from messages m join conversations c on c.id=m.conv_id where c.channel='viber' order by m.ts desc limit 8\").all());
// перша відповідь: для кожного вхідного після паузи (>2 год від попереднього повідомлення) - час до наступного out
const rows=D.prepare(\"select m.conv_id,c.channel,m.direction,m.ts,m.author from messages m join conversations c on c.id=m.conv_id where c.ignored=0 and m.ts>strftime('%s','now','-5 days')*1000 and c.channel in('telegram','whatsapp','viber','email') order by m.conv_id,m.ts\").all();
const res={};let prev={};
for(const r of rows){const p=prev[r.conv_id];
 if(r.direction==='in'&&(!p||r.ts-p.ts>2*3600e3||p.direction==='out'&&r.ts-p.ts>2*3600e3)){(res[r.channel]=res[r.channel]||[]).push({conv:r.conv_id,start:r.ts,open:true});}
 if(r.direction==='out'){const a=res[r.channel]&&res[r.channel].filter(x=>x.conv===r.conv_id&&x.open);if(a)for(const x of a){x.open=false;x.wait=(r.ts-x.start)/60e3;x.author=r.author;}}
 prev[r.conv_id]=r;}
const q=(a,p)=>a.length?a.slice().sort((x,y)=>x-y)[Math.floor(p*(a.length-1))].toFixed(0):'-';
for(const [ch,a] of Object.entries(res)){const w=a.filter(x=>!x.open).map(x=>x.wait);const auth={};a.filter(x=>!x.open).forEach(x=>auth[x.author]=(auth[x.author]||0)+1);
 console.log(ch,'звернень',a.length,'без відп',a.filter(x=>x.open).length,'медіана хв',q(w,.5),'p75',q(w,.75),'p90',q(w,.9),'>30хв',w.filter(v=>v>30).length,'автори',JSON.stringify(auth));}
// чернетки: час від вхідного до створення і до відправки
const dr=D.prepare(\"select d.status,d.created_at,m.ts in_ts,c.channel from drafts d join messages m on m.id=d.for_msg_id join conversations c on c.id=d.conv_id where d.created_at>strftime('%s','now','-5 days')*1000\").all();
const byS={};dr.forEach(d=>{(byS[d.status]=byS[d.status]||[]).push((d.created_at-d.in_ts)/60e3)});
for(const [s,a] of Object.entries(byS))console.log('чернетки',s,a.length,'до чернетки медіана хв',q(a,.5),'p90',q(a,.9));
console.log('колонки drafts',D.prepare('pragma table_info(drafts)').all().map(x=>x.name).join(','));
console.log('автопілот увімкнено:',D.prepare('select count(*) n from conversations where autopilot=1').get());
"
