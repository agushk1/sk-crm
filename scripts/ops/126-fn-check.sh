#!/bin/bash
# Лише читання: чи пише лічильник кроків (fn) з живих SK і BK.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
console.log(D.prepare('SELECT site,step,device,ad,COUNT(DISTINCT s) n FROM fn GROUP BY site,step,device,ad ORDER BY site,step').all());
"
