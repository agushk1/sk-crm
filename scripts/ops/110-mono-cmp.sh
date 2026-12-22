#!/bin/bash
# Лише читання: токен mono SK - той самий, що BK, чи ні (без виводу значень). Перед перемиканням SK (Вадим 22.12).
sleep 70
cd /opt/shop/shop && git -C /opt/shop log --oneline -1
git -C /opt/shop show ee0be6004cdcd43ee75404957032a44f23e58be8:shop/tools/mono-cmp.js > /tmp/mono-cmp.js && cp /tmp/mono-cmp.js tools/mono-cmp.js 2>/dev/null || true
sudo -u crm SHOP_DATA=/opt/shop-data node /tmp/mono-cmp.js
