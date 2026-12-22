#!/bin/bash
# Копія живої бази магазину перед вливанням PR 2 (GirlHour на тестову адресу). Вадим 22.12: «Так, сьогодні».
set -e
T=$(date +%H%M)
cd /opt/shop
sudo -u crm node -e "const D=require('/opt/shop/shop/node_modules/better-sqlite3');const d=new D('/opt/shop-data/shop.sqlite',{readonly:true});d.backup('/opt/shop-data/shop.sqlite.bak-pr2-$T').then(()=>console.log('backup ok'))"
ls -la /opt/shop-data/shop.sqlite.bak-pr2-$T
git -C /opt/shop log --oneline -1
