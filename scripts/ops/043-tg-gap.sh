#!/bin/bash
cd /opt/crm
journalctl -u crm --since '-5 min' --no-pager | grep -E '\[telegram\]' | head -5 | cut -c1-200
node -e "
const D=require('better-sqlite3')('/opt/crm/data/crm.db',{readonly:true});
for (const r of D.prepare(\"select c.id,c.title,c.ignored,datetime(max(case when m.direction='in' then m.ts end)/1000,'unixepoch') last_in,datetime(max(case when m.direction='out' then m.ts end)/1000,'unixepoch') last_out,sum(m.direction='in') n_in from messages m join conversations c on c.id=m.conv_id where c.channel='telegram' and m.ts>strftime('%s','2026-12-30 10:00')*1000 group by c.id order by last_in\").all()) console.log(JSON.stringify(r));
"
