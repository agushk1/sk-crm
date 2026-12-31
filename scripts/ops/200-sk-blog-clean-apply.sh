#!/bin/bash
# ЗАСТОСУВАННЯ (після сухого прогону 199): чистка текстів SK від прибраних товарів (Вадим 31.12 «так»).
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-blog3112-$(date +%H%M)
cat > /tmp/clean-3112-tx.js <<'TXEOF'
// Дочистка статей SK 31.12: мертві посилання -> текст, розділи «Як купити» без живих товарів - геть, речення «у нас є <прибране>» - геть
module.exports = function tx(html, dead, live) {
  let changed = [], h = html;
  const DL = (href) => dead.has(href);
  // 3) розділи «Як купити / Як отримати / Що купити» без жодного живого товару
  h = h.replace(/<h2>((?:Як купити|Як отримати|Що купити|Как купить|Как получить|Что купить)[^<]*)<\/h2>([\s\S]*?)(?=<h2>|$)/g, (m, title, sec) => {
    const hrefs = [...sec.matchAll(/href="([^"]+)"/g)].map((x) => x[1]);
    const hadDead = hrefs.some(DL), liveProd = hrefs.filter((x) => live.has(x));
    if (hadDead && !liveProd.length) { changed.push('section: ' + title); return ''; }
    return m;
  });
  // 1) речення з мертвим посиланням і продажним словом
  const SALE = /у нас|в нас|smart keys|купити|придбати|у нас есть|в нас есть|купить|приобрести|доступн/i;
  h = h.replace(/<p>([\s\S]*?)<\/p>/g, (m, inner) => {
    const parts = inner.split(/(?<=[.!?])\s+(?=[A-ZА-ЯІЇЄҐ<])/);
    const keep = parts.filter((s) => { const hrefs = [...s.matchAll(/href="([^"]+)"/g)].map((x) => x[1]); const bad = hrefs.some(DL) && SALE.test(s.replace(/<[^>]+>/g, '')) && !hrefs.some((x) => live.has(x)); if (bad) changed.push('sent: ' + s.replace(/<[^>]+>/g, '').slice(0, 90)); return !bad; });
    if (keep.length === parts.length) return m;
    return keep.length ? `<p>${keep.join(' ')}</p>` : '';
  });
  // 2) <li>, що цілком було мертвим посиланням
  h = h.replace(/<li>\s*<a href="([^"]+)">[^<]*<\/a>\s*<\/li>\s*/g, (m, href) => (DL(href) ? (changed.push('li: ' + href), '') : m));
  // 4) решта мертвих посилань -> звичайний текст
  h = h.replace(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (m, href, t) => (DL(href) ? (changed.push('unlink: ' + href), t) : m));
  for (const [a, b] of [
    ['У Smart Keys доступні Disney+ Premium та <a href="/hbo-max-standard/">HBO Max Standard</a>.', 'У Smart Keys доступна підписка <a href="/hbo-max-standard/">HBO Max Standard</a>.'],
    ['В Smart Keys доступны Disney+ Premium и <a href="/ru/hbo-max-standard/">HBO Max Standard</a>.', 'В Smart Keys доступна подписка <a href="/ru/hbo-max-standard/">HBO Max Standard</a>.'],
  ]) if (h.includes(a)) { h = h.replace(a, b); changed.push('manual: ' + b.slice(0, 50)); }
  return { html: h, changed };
};
TXEOF
chmod 644 /tmp/clean-3112-tx.js
cd /opt/shop/shop && sudo -u crm SHOP_DATA=/opt/shop-data APPLY=1 node -e '
const {db}=require("./src/db");const fs=require("fs");const tx=require("/tmp/clean-3112-tx.js");
const pub=new Set(db.prepare("SELECT path FROM pages WHERE site=? AND published=1").all("sk").map(x=>x.path));
const dead=new Set([...db.prepare("SELECT src FROM redirects WHERE site=?").all("sk").map(x=>x.src),...db.prepare("SELECT path FROM pages WHERE site=? AND published=0").all("sk").map(x=>x.path)].filter(p=>!pub.has(p)));
const live=new Set(db.prepare("SELECT path FROM pages WHERE site=? AND published=1 AND type=?").all("sk","product").map(x=>x.path));
const RM=new Map(db.prepare("SELECT src,dst FROM redirects WHERE site=?").all("sk").map(x=>[x.src,x.dst]));
const moved=new Map([...RM].filter(([s,d])=>live.has(d)&&!pub.has(s)));for(const s of moved.keys())dead.delete(s);
const rows=db.prepare("SELECT path,body_html FROM pages WHERE site=? AND published=1 AND body_html IS NOT NULL").all("sk");
const st=[];let n=0;const up=db.prepare("UPDATE pages SET body_html=?, updated_at=? WHERE site=? AND path=?");
const cnt={};
for(const r of rows){let b0=r.body_html;for(const [s,d] of moved){if(b0.includes('href="'+s+'"')){b0=b0.split('href="'+s+'"').join('href="'+d+'"');cnt.moved=(cnt.moved||0)+1}}const o=tx(b0,dead,live);if(o.html===r.body_html)continue;n++;st.push({path:r.path,old:r.body_html});
 for(const c of o.changed){const k=c.split(":")[0];cnt[k]=(cnt[k]||0)+1}
 if(!r.path.startsWith("/ru/")) console.log(r.path,"|",o.changed.filter(c=>!c.startsWith("unlink")).join(" ; ").slice(0,400), "| unlinks", o.changed.filter(c=>c.startsWith("unlink")).length);
 if(process.env.APPLY==="1") up.run(o.html,Date.now(),"sk",r.path);}
console.log("pages",n,JSON.stringify(cnt),"apply",process.env.APPLY);
if(process.env.APPLY==="1") fs.writeFileSync("/opt/shop-data/blog-clean-3112-state.json",JSON.stringify(st));
'
