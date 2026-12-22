#!/bin/bash
# Лише читання: чий мерчант на SK і чи пройшла 5001 (координатор 22.12, «Savvy Keys» на сторінці оплати).
git -C /opt/shop show 908b7f2de7aaf098bffa11a1723d08609e1f404e:shop/tools/mono-stmt.js > /tmp/mono-stmt.js
sudo -u crm SHOP_DATA=/opt/shop-data node /tmp/mono-stmt.js
