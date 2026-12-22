#!/bin/bash
# Лише перевірка: файли прибутку з паролем (401 без нього) і запит залишків бота (Вадим 22.12). Значення паролів не друкуються.
until git -C /opt/shop merge-base --is-ancestor feea41ba72232ea3af506206aae63e4229bda797 HEAD 2>/dev/null; do sleep 10; done; sleep 25
cd /opt/shop/shop
K=$(sudo -u crm SHOP_DATA=/opt/shop-data node -e "console.log(require('/opt/shop/shop/src/adsconv').key())")
A=$(sudo -u crm SHOP_DATA=/opt/shop-data node -e "const a=require('/opt/shop/shop/src/adsconv').auth();console.log(a.user+':'+a.pass)")
curl -s -o /dev/null -w "no auth %{http_code}\n" "https://smart-keys.com.ua/ads/conv/$K.csv"
curl -s -o /dev/null -w "with auth conv %{http_code}\n" -u "$A" "https://smart-keys.com.ua/ads/conv/$K.csv"
curl -s -o /dev/null -w "with auth adj %{http_code}\n" -u "$A" "https://smart-keys.com.ua/ads/adj/$K.csv"
EP=$(node -e "console.log(require('/opt/shop/shop/sites/sk.json').botEndpoint)")
curl -sL -m 40 "$EP?t=stock&site=SK" | head -c 1200; echo
curl -sL -m 40 "$EP?t=stock&site=BK" | head -c 400; echo
