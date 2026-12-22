#!/bin/bash
# SK перед перемиканням (Вадим 22.12: «може ми ск вже перевеземо і будемо чекати на продажі?», «лише айді головне щоб збігалось далі»):
# свіжий знімок Хорошопу на тестовий SK + нумерація з 3101 (Хорошоп зараз ~3066, запас на замовлення під час зміни DNS). Живий сайт не чіпає.
set -e
sleep 70
cd /opt/shop/shop
test "$(git -C /opt/shop rev-parse HEAD)" = "d474c77ed8c2303ee57dae5dfbd569eccbc59104" || { git -C /opt/shop fetch -q origin claude/project-thread-dlr6yz; git -C /opt/shop checkout -q d474c77ed8c2303ee57dae5dfbd569eccbc59104; }
bash deploy/sk-refresh.sh
bash deploy/sk-number.sh 3100
sudo -u crm SHOP_DATA=/opt/shop-data node -e "const {db}=require('/opt/shop/shop/src/db');console.log(JSON.stringify(db.prepare(\"SELECT sku,price,in_stock FROM products WHERE site='sk' AND (sku LIKE '%365%fam%' OR sku LIKE '%family%')\").all()))"
