#!/bin/bash
# Лише читання (Хорошоп 24.12: BK зітруть після 08.01): чи все з Хорошопу лежить у нас - файли /content/, картинки, сторінки, відгуки, перенаправлення.
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data node -e "
const {db}=require('./src/db');const fs=require('fs');const path=require('path');
const DIR='/opt/shop-data/media';
for(const site of ['sk','bk']){
 const refs=new Set();
 const add=(s)=>{for(const m of String(s||'').matchAll(/(?:https?:\/\/(?:www\.)?(?:smart-keys|buykey)\.com\.ua)?(\/content\/[^\"'\s)<>?#]+)/g)) refs.add(decodeURI(m[1]));};
 for(const p of db.prepare('SELECT images FROM products WHERE site=?').all(site)) add(p.images);
 for(const p of db.prepare('SELECT body_html,data,og FROM pages WHERE site=?').all(site)){add(p.body_html);add(p.data);add(p.og);}
 const miss=[...refs].filter(r=>!fs.existsSync(path.join(DIR,site,r)));
 const byExt={};for(const r of miss){const e=(r.split('.').pop()||'').toLowerCase().slice(0,5);byExt[e]=(byExt[e]||0)+1;}
 console.log(site,'refs',refs.size,'missing',miss.length,JSON.stringify(byExt));
 console.log('  e.g.',miss.slice(0,12).join(' '));
 const ext=new Set();for(const p of db.prepare('SELECT body_html FROM pages WHERE site=?').all(site)) for(const m of String(p.body_html||'').matchAll(/(?:src|href)=\"(https?:\/\/[^\"]+)\"/g)){const h=m[1].split('/')[2];ext.add(h);}
 console.log('  external hosts',[...ext].filter(h=>/horoshop|51\.68/.test(h)).join(' ')||'none horoshop');
 console.log('  counts',JSON.stringify({products:db.prepare('SELECT count(*) n FROM products WHERE site=?').get(site).n,pages:db.prepare('SELECT count(*) n FROM pages WHERE site=?').get(site).n,reviews:db.prepare('SELECT count(*) n FROM reviews WHERE site=?').get(site).n,redirects:db.prepare('SELECT count(*) n FROM redirects WHERE site=?').get(site).n,orders:db.prepare('SELECT count(*) n,min(number) a FROM orders WHERE site=?').get(site)}));
}
"
du -sh /opt/shop-data/media/sk /opt/shop-data/media/bk 2>/dev/null
ls /opt/shop-data/ | head -30
ls /opt/shop-data/bk 2>/dev/null | head
