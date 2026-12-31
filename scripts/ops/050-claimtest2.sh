#!/bin/bash
cut -d= -f1 /opt/shop-data/.env | tr '\n' ' '; echo
K=$(grep -h '^CRM_SHOP_KEY=' /opt/shop-data/.env | cut -d= -f2- | tr -d '"\r')
echo len ${#K}
curl -s -w " bad=%{http_code}\n" -X POST -H "X-Shop-Key: $K" -H 'Content-Type: application/json' http://127.0.0.1:3000/api/shop/claim -d '{"email":"x","order_id":"1"}'
