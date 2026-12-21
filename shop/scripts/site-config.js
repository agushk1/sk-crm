// Оновлює конфіг сайту в базі з sites/<id>.json (без зміни сторінок і товарів).
// Також доливає ідемпотентні сіди: промокоди (лише нові коди) і SEO-текст головної (лише якщо порожній).
// Запускається при кожному оновленні коду на сервері (shop-update).
const fs = require('fs');
const path = require('path');
const { db } = require('../src/db');
const [id, file] = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
const r = db.prepare('UPDATE sites SET config=?, name=? WHERE id=?').run(JSON.stringify(cfg), cfg.name || id, id);
console.log(id, r.changes ? 'config updated' : 'site not found');
if (!r.changes) process.exit(0);

const seed = (n) => path.join(__dirname, '..', 'seed', `${id}-${n}.json`);
if (fs.existsSync(seed('promo'))) {
  let k = 0;
  for (const c of JSON.parse(fs.readFileSync(seed('promo'), 'utf8')))
    k += db.prepare('INSERT OR IGNORE INTO promo_codes(site,code,percent,active,expires) VALUES(?,?,?,1,?)').run(id, c.code, c.percent, c.expires || null).changes;
  if (k) console.log('promo added', k);
}
if (fs.existsSync(seed('home-seo'))) {
  for (const [p, html] of Object.entries(JSON.parse(fs.readFileSync(seed('home-seo'), 'utf8')))) {
    const u = db.prepare("UPDATE pages SET body_html=? WHERE site=? AND path=? AND (body_html IS NULL OR body_html='')").run(html, id, p);
    if (u.changes) console.log('home seo', p);
  }
}
// Мініатюри статей для списків і мобільні банери головної (окремі картинки на Хорошопі)
if (fs.existsSync(seed('media-extra'))) {
  const mx = JSON.parse(fs.readFileSync(seed('media-extra'), 'utf8'));
  const get = db.prepare('SELECT data FROM pages WHERE site=? AND path=?');
  const put = db.prepare('UPDATE pages SET data=? WHERE site=? AND path=?');
  let k = 0;
  db.transaction(() => {
    for (const [p, t] of Object.entries(mx.blogThumbs || {})) {
      const row = get.get(id, p); if (!row) continue;
      const d = JSON.parse(row.data || '{}'); if (d.thumb) continue;
      d.thumb = t; put.run(JSON.stringify(d), id, p); k++;
    }
    for (const [p, list] of Object.entries(mx.mobileBanners || {})) {
      const row = get.get(id, p); if (!row) continue;
      const d = JSON.parse(row.data || '{}'); let ch = false;
      (d.banners || []).forEach((b, i) => { if (!b.mimg && list[i]) { b.mimg = list[i]; ch = true; } });
      if (ch) { put.run(JSON.stringify(d), id, p); k++; }
    }
  })();
  if (k) console.log('media extra', k);
}

// Підписка з автосписанням за замовчуванням (місячні товари) - один раз; далі керує адмінка
if (cfg.subDefaults && !db.prepare("SELECT 1 FROM kv WHERE k=?").get('seed:sub:' + id)) {
  for (const [sku, iv] of Object.entries(cfg.subDefaults)) db.prepare('UPDATE products SET sub_interval=? WHERE site=? AND sku=? AND sub_interval IS NULL').run(iv, id, sku);
  db.prepare("INSERT INTO kv(k,v) VALUES(?, '1')").run('seed:sub:' + id);
  console.log('sub defaults', Object.keys(cfg.subDefaults).length);
}

// Відгуки зі Smart Keys на BK (Вадим 21.12: «відгуки підтягнув частково з смарткіс») - один раз
if (fs.existsSync(seed('reviews-from-sk')) && !db.prepare('SELECT 1 FROM kv WHERE k=?').get('seed:rvsk:' + id)) {
  const rv = JSON.parse(fs.readFileSync(seed('reviews-from-sk'), 'utf8'));
  const has = db.prepare('SELECT 1 FROM reviews WHERE site=? AND text=?');
  const ins = db.prepare('INSERT INTO reviews(site,sku,lang,author,rating,text,created_at,approved) VALUES(?,?,?,?,?,?,?,1)');
  const okSku = db.prepare('SELECT 1 FROM products WHERE site=? AND sku=?');
  let k = 0;
  db.transaction(() => {
    for (const r of rv.store || []) if (!has.get(id, r.text)) { ins.run(id, null, 'uk', r.author, r.rating, r.text, r.date); k++; }
    for (const [sku, list] of Object.entries(rv.products || {})) {
      if (!okSku.get(id, sku)) continue;
      for (const r of list) if (!has.get(id, r.text)) { ins.run(id, sku, r.lang || 'uk', r.author, r.rating, r.text, r.date); k++; }
    }
    db.prepare("INSERT INTO kv(k,v) VALUES(?, '1')").run('seed:rvsk:' + id);
  })();
  console.log('reviews from sk', k);
}
