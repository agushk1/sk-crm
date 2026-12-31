#!/bin/bash
cd /opt/crm
node -e "
const D=require('better-sqlite3')('/opt/crm/data/crm.db',{readonly:true});
console.log(D.prepare(\"select c.channel, m.direction, datetime(max(m.ts)/1000,'unixepoch','+2 hours') kyiv, count(*) n from messages m join conversations c on c.id=m.conv_id where m.ts>strftime('%s','now','-16 hours')*1000 group by c.channel,m.direction\").all());
console.log(D.prepare(\"select c.id,c.channel,c.title,m.direction,datetime(m.ts/1000,'unixepoch','+2 hours') t,substr(m.text,1,60) x from messages m join conversations c on c.id=m.conv_id order by m.id desc limit 8\").all());
"
tail -n 4 /opt/viber-home/notify.log
