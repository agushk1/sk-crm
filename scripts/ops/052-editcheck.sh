#!/bin/bash
cd /opt/crm
journalctl -u crm --since '-6 min' --no-pager | grep -E 'Started|telegram\]|edit|Error' | grep -v baileys | head -20 | cut -c1-200
node -e "const D=require('better-sqlite3')('/opt/crm/data/crm.db',{readonly:true});console.log(D.prepare(\"select conv_id,datetime(ts/1000,'unixepoch') t,substr(text,1,120) x from messages where external_id like 'edit-%' or text like '%(змінено, було%' order by id desc limit 10\").all())"
