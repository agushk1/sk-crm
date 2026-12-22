#!/bin/bash
D=/opt/crm/data/crm.db
sqlite3 $D "select id,title,external_id,datetime(last_in_at/1000,'unixepoch'),datetime(last_out_at/1000,'unixepoch') from conversations where channel='viber' order by id;"
echo "== повідомлення viber сьогодні"
sqlite3 $D "select m.conv_id,m.direction,m.author,datetime(m.ts/1000,'unixepoch'),substr(replace(m.text,char(10),' '),1,70) from messages m join conversations c on c.id=m.conv_id where c.channel='viber' and m.ts > strftime('%s','now','-12 hours')*1000 order by m.ts;"
echo "== журнал"; journalctl -u crm --since '-6 hours' --no-pager | grep -iE 'viber|не той|кілька' | tail -n 30 | cut -c1-260
echo "== notify"; tail -n 15 /opt/viber-home/notify.log; echo "== windows"; tail -n 15 /opt/viber-home/windows.log
