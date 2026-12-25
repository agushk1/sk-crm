#!/bin/bash
D=/opt/crm/data/crm.db
journalctl -u crm --since '-5 min' --no-pager | grep -E '\[clients\]' | head -20 | cut -c1-200
echo "== клієнтів з кількома каналами"; sqlite3 $D "select cl.id, cl.name, group_concat(c.channel||':'||c.title, ' | ') from clients cl join conversations c on c.client_id=cl.id group by cl.id having count(*)>1 limit 20;"
echo "== замовлень за джерелом"; sqlite3 $D "select ifnull(source,'бот'), count(*), sum(client_id is not null) from orders group by 1;"
