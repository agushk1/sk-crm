#!/bin/bash
cd /opt/crm
node -e "
const D=require('better-sqlite3')('/opt/crm/data/crm.db',{readonly:true});
console.log(D.prepare(\"select id,channel,external_id,title,ignored,datetime(last_in_at/1000,'unixepoch') li from conversations where external_id like '%479004056%' or title like '%banuz%'\").all());
console.log(D.prepare(\"select id,name,tg_id,tg_username from clients where tg_id like '%479004056%' or tg_username like '%banuz%' or name like '%banuz%'\").all());
console.log('TG за сьогодні:',D.prepare(\"select c.id,c.title,count(*) n,datetime(max(m.ts)/1000,'unixepoch') last from messages m join conversations c on c.id=m.conv_id where c.channel='telegram' and m.ts>strftime('%s','now','-14 hours')*1000 group by c.id order by last\").all());
"
echo "== uptime"; uptime -s; systemctl show crm -p ActiveEnterTimestamp
echo "== telegram журнал"; journalctl -u crm --since today --no-pager | grep -v baileys | grep -iE 'telegram|TIMEOUT|updates|disconnect|reconnect|Not connected' | tail -n 60 | cut -c1-220
