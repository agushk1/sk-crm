#!/bin/bash
# Лише читання: стан SK перед перемиканням (Вадим 22.12: «може ми ск вже перевеземо»). Нічого не змінює.
sleep 70
cd /opt/shop/shop && git -C /opt/shop log --oneline -1
sudo -u crm SHOP_DATA=/opt/shop-data node tools/sk-check.js
grep -E '^[A-Z_]+=' /opt/shop-data/.env | sed -E 's/=.*/=***/'
