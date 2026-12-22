#!/bin/bash
# Лише читання: чи застосувались собівартості SK (Вадим 22.12 «собівартості ок»).
until [ "$(git -C /opt/shop rev-parse HEAD)" = "d7a8f61fdbafbb3b7a1ac82eaedf978447363e67" ]; do sleep 10; done; sleep 30
sudo -u crm node -e "const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');console.log(D.prepare(\"SELECT COUNT(*) n FROM products WHERE site='sk' AND cost IS NOT NULL\").get(), D.prepare(\"SELECT sku,cost FROM products WHERE site='sk' AND sku IN ('win11pro','esetessential','m365family','win10pro-m365family','canvapro')\").all(), D.prepare(\"SELECT v FROM kv WHERE k='order_seq_sk'\").get())"
