#!/bin/bash
D=/opt/crm/data/crm.db
sqlite3 $D "select id,name,phone,email,tg_id,tg_username from clients where id in (33,79,97,117,216);"
sqlite3 $D "select id,channel,title,ignored,client_id from conversations where client_id in (33,79,97,117,216);"
sqlite3 $D "select client_id,shop,number,email from orders where client_id in (33,79,97,117,216);"
