#!/bin/bash
D=/opt/crm/data/crm.db
echo "== settings"; sqlite3 $D "select key,value from settings where key like 'email%';"
echo "== out з Gmail"; sqlite3 $D "select count(*), datetime(max(ts)/1000,'unixepoch') from messages where author='пошта (Gmail)';"
echo "== вхідні пошти за адресою"; sqlite3 $D "select json_extract(meta,'$.to'), count(*), datetime(max(ts)/1000,'unixepoch') from messages m join conversations c on c.id=m.conv_id where c.channel='email' and m.direction='in' group by 1;"
echo "== conv 124"; sqlite3 $D "select direction,author,datetime(ts/1000,'unixepoch'),substr(replace(text,char(10),' '),1,90) from messages where conv_id=124 order by ts;"
echo "== журнал пошти"; journalctl -u crm --since '-1 day' --no-pager | grep -i 'email' | tail -n 15 | cut -c1-200
