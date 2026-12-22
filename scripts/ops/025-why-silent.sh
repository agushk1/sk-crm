#!/bin/bash
D=/opt/crm/data/crm.db
echo "== чати з вхідними сьогодні"
sqlite3 $D "select c.id,c.channel,c.title,c.ignored,c.autopilot,datetime(c.last_in_at/1000,'unixepoch'),datetime(c.last_out_at/1000,'unixepoch'),datetime(c.alerted_at/1000,'unixepoch') from conversations c where c.last_in_at > strftime('%s','now','-14 hours')*1000 order by c.last_in_at;"
echo "== чернетки сьогодні"
sqlite3 $D "select d.id,d.conv_id,d.status,datetime(d.created_at/1000,'unixepoch'),substr(replace(d.text,char(10),' '),1,60) from drafts d where d.created_at > strftime('%s','now','-14 hours')*1000 order by d.created_at;"
echo "== журнал crm (claude/bot/alert/помилки)"
journalctl -u crm --since '-14 hours' --no-pager | grep -iE 'claude|bot|alert|error|помил|draft|limit|429|usage' | tail -n 80 | cut -c1-260
echo "== рестарти"; journalctl -u crm --since '-14 hours' --no-pager | grep -c 'Started'
