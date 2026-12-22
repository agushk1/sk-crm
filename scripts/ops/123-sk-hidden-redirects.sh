#!/bin/bash
# Знятi товари віддавали 404 (в GA4 «Сторінку не знайдено»; реклама і Merchant ще можуть вести туди) - тимчасово 302 на розділ.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
const s=D.prepare('INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)');
for (const [a,b] of [['/office-2016-home-business-mac-pryviazka/','/office-dlia-mac/'],['/ru/office-2016-home-business-mac-pryviazka/','/ru/office-dlia-mac/'],['/mcafee-livesafe/','/mcafee/'],['/mcafee-livesafe-3y1/','/mcafee/'],['/ru/mcafee-livesafe/','/ru/mcafee/'],['/ru/mcafee-livesafe-3y1/','/ru/mcafee/']]) s.run('sk',a,b);
console.log('ok');
"
