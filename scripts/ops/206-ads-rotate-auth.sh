#!/bin/bash
# Новий ключ адрес і пароль Basic Auth для файлів Google Ads / витрат / звіту (старі потрапили у вивід іншої сесії; ніде ще не використовувались). Значення в лог не друкуємо.
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e '
const {db}=require("./src/db");const c=require("crypto");
db.prepare("INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)").run("ads:key",c.randomBytes(16).toString("hex"));
db.prepare("INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)").run("ads:auth",JSON.stringify({user:"ads-"+c.randomBytes(3).toString("hex"),pass:c.randomBytes(15).toString("base64url")}));
console.log("rotated");
'
