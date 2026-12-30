#!/bin/bash
D=/opt/crm/data/crm.db
sqlite3 $D "select id,channel,title,external_id,ignored,client_id from conversations where external_id like '%479004056%' or title like '%banuzz%';"
sqlite3 $D "select id,name,tg_id,tg_username from clients where tg_id='479004056' or tg_username like '%banuzz%';"
echo "== журнал"; journalctl -u crm --since '-3 hours' --no-pager | grep -iE '479004056|telegram|sync' | tail -n 40 | cut -c1-250
echo "== рестарти"; journalctl -u crm --since '-6 hours' --no-pager | grep -c 'підключено як'
