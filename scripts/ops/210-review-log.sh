#!/bin/bash
# Лише читання: звідки сьогоднішні відгуки і вхідні листи-відповіді на «Усе запрацювало?»
journalctl -u crm --since "today" --no-pager | grep -iE "star-review|\[review\]|shop-review" | tail -40
sqlite3 /opt/crm/data/crm.db "select m.id,m.conv_id,substr(m.ts,1,16),replace(substr(m.text,1,200),char(10),' | ') from messages m where m.ts>='2027-01-02' and m.direction='in' and m.conv_id in (select conv_id from messages where ts>='2027-01-02' and author like '%review%') order by m.id" 2>&1 | head -60
