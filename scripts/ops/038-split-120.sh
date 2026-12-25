#!/bin/bash
# Розмова 120 (постачальник, «support») помилково зведена з клієнтом ZEE - окрема картка і «Не клієнт»
D=/opt/crm/data/crm.db
sqlite3 $D "insert into clients (name,created_at,updated_at) values ('support (постачальник)', strftime('%s','now')*1000, strftime('%s','now')*1000);
update conversations set client_id=last_insert_rowid(), ignored=1 where id=120;
select id,client_id,ignored from conversations where id=120;"
