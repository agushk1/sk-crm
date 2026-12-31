#!/bin/bash
sleep 20
K=$(grep -h '^CRM_SHOP_KEY=' /opt/shop-data/.env | cut -d= -f2-)
curl -s -o /dev/null -w "bad=%{http_code}\n" -X POST -H "X-Shop-Key: $K" -H 'Content-Type: application/json' http://127.0.0.1:3000/api/shop/claim -d '{"email":"x","order_id":"1"}'
curl -s -o /dev/null -w "nokey=%{http_code}\n" -X POST -H 'Content-Type: application/json' http://127.0.0.1:3000/api/shop/claim -d '{}'
