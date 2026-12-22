#!/bin/bash
D=/opt/crm/data/crm.db
echo "== WA розмови"; sqlite3 $D "select id,title,external_id,datetime(last_in_at/1000,'unixepoch') from conversations where channel='whatsapp' and (external_id like '%952211097%' or last_in_at > strftime('%s','now','-14 hours')*1000);"
echo "== WA вхідні сьогодні"; sqlite3 $D "select count(*), datetime(max(m.ts)/1000,'unixepoch') from messages m join conversations c on c.id=m.conv_id where c.channel='whatsapp' and m.direction='in' and m.ts > strftime('%s','now','-14 hours')*1000;"
echo "== журнал WA"; journalctl -u crm --since '-4 hours' --no-pager | grep -iE 'whatsapp|baileys|wa\]|lid|decrypt|bad mac|stream' | tail -n 30 | cut -c1-300
