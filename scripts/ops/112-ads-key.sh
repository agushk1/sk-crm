#!/bin/bash
# Адреси CSV конверсій «прибуток» для гілки реклами (Вадим 22.12: «так» на конверсії з сервера). Лише читання + створення ключа в kv.
sleep 20
cd /opt/shop/shop
sudo -u crm SHOP_DATA=/opt/shop-data node -e "const k=require('/opt/shop/shop/src/adsconv').key();console.log('conv https://smart-keys.com.ua/ads/conv/'+k+'.csv');console.log('adj  https://smart-keys.com.ua/ads/adj/'+k+'.csv')"
systemctl restart sk-shop; sleep 4
K=$(sudo -u crm SHOP_DATA=/opt/shop-data node -e "console.log(require('/opt/shop/shop/src/adsconv').key())")
curl -s "https://smart-keys.com.ua/ads/conv/$K.csv" | head -3
