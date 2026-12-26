#!/bin/bash
# Сховати статтю Sweet.tv (тариф M чи L) на SK і BK, 302 на розділ стримінгу (Вадим 26.12 - прибрати Sweet.tv в цілому).
cd /opt/shop/shop && sudo -u crm node -e '
const D=require("better-sqlite3")("/opt/shop-data/shop.sqlite");
for(const r of D.prepare("SELECT site,path,published FROM pages WHERE type=? AND path LIKE ?").all("article","%sweet%")){
 D.prepare("UPDATE pages SET published=0 WHERE site=? AND path=?").run(r.site,r.path);
 const dst=r.path.startsWith("/ru/")?"/ru/videoservisy-ta-stryminh/":"/videoservisy-ta-stryminh/";
 D.prepare("INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)").run(r.site,r.path,dst);
 D.prepare("UPDATE redirects SET dst=? WHERE site=? AND dst=?").run(dst,r.site,r.path);
 console.log(r.site,r.path,"was published",r.published,"->",dst);}
'
for h in smart-keys.com.ua buykey.com.ua; do curl -s -o /dev/null -w "$h %{http_code} %{redirect_url}\n" -H "Host: $h" http://127.0.0.1:${SHOP_PORT:-3100}/sweet-tv-taryf-m-chy-l/; done
