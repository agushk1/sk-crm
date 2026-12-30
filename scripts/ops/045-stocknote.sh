#!/bin/bash
cd /opt/crm && node -e "const D=require('better-sqlite3')('/opt/crm/data/crm.db',{readonly:true});console.log(D.prepare(\"select key,value from settings where key like 'cfg:STOCK%' or key='STOCK_NOTE'\").all())"
