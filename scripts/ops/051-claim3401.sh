#!/bin/bash
K=$(grep -h '^CRM_SHOP_KEY=' /opt/shop-data/.env | cut -d= -f2- | tr -d '"\r')
curl -s -X POST -H "X-Shop-Key: $K" -H 'Content-Type: application/json' http://127.0.0.1:3000/api/shop/claim -d '{"shop":"SK","order_id":"3401","email":"caplacleshofclens@gmail.com","problem":"Ключ не активується","error":"Windows 11 Pro, помилка 0xc0020036 (звернення з форми о 12:29, внесено вручну)"}'; echo
