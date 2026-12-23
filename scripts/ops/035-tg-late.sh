#!/bin/bash
# Вхідні, що потрапили в CRM із запізненням >5 хв (дотягнуті пізніше - значить, живу подію пропущено), за 4 дні
sleep 90
sqlite3 /opt/crm/data/crm.db "
WITH x AS (SELECT m.id, m.conv_id, m.ts, m.direction, (SELECT MAX(ts) FROM messages p WHERE p.id < m.id) AS before_max FROM messages m WHERE m.ts > strftime('%s','now','-4 days')*1000)
SELECT c.channel, c.id, c.title, datetime(x.ts/1000,'unixepoch','+2 hours') AS kyiv, ROUND((x.before_max - x.ts)/60000.0) AS late_min
FROM x JOIN conversations c ON c.id=x.conv_id WHERE x.direction='in' AND x.before_max - x.ts > 5*60000 ORDER BY x.ts;"
echo "== журнал"; journalctl -u crm --since '-5 min' --no-pager | grep -E '\[telegram\]' | tail -n 20 | cut -c1-200
