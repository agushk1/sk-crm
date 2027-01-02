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
// Биті посилання зі статей (обхід 24.12, гілка Clarity): 302 на найближчий розділ/товар, uk і /ru/.
// Лише якщо за адресою немає сторінки і переспрямування ще не задано (не перебиває ручні правки).
if (fs.existsSync(seed('redirects'))) {
  let k = 0;
  const has = db.prepare('SELECT 1 FROM pages WHERE site=? AND path=?');
  const ins = db.prepare('INSERT OR IGNORE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)');
  for (const [src, dst] of Object.entries(JSON.parse(fs.readFileSync(seed('redirects'), 'utf8'))))
    for (const pre of ['', '/ru']) if (!has.get(id, pre + src)) k += ins.run(id, pre + src, pre + dst).changes;
  if (k) console.log('redirects added', k);
}
// Хіти першими в розділах (Вадим 29.12 «3 так звісно»): seed/<id>-cat-top.json {шлях розділу: [артикули]}, uk і /ru/.
// Один раз на кожен розділ і набір (kv), щоб не перебивати пізніший ручний порядок з адмінки.
if (fs.existsSync(seed('cat-top'))) {
  const get = db.prepare('SELECT data FROM pages WHERE site=? AND path=?'), put = db.prepare('UPDATE pages SET data=? WHERE site=? AND path=?');
  for (const [p, top] of Object.entries(JSON.parse(fs.readFileSync(seed('cat-top'), 'utf8')))) {
    for (const path of [p, '/ru' + p]) {
      const k = 'seed:cattop:' + id + ':' + path + ':' + top.join(','), row = get.get(id, path);
      if (!row || db.prepare('SELECT 1 FROM kv WHERE k=?').get(k)) continue;
      const d = JSON.parse(row.data || '{}'), list = d.products || [];
      d.products = top.filter((s) => list.includes(s)).concat(list.filter((s) => !top.includes(s)));
      put.run(JSON.stringify(d), id, path);
      db.prepare("INSERT INTO kv(k,v) VALUES(?, '1')").run(k);
      console.log('cat top', path, top.filter((s) => list.includes(s)).join(','));
    }
  }
}
// Нові розділи (31.12, Вадим «1-4 ок»): seed/<id>-new-cats.json {шлях: {products, image, parent, uk:{...}, ru:{...}}}.
// Створюються один раз, якщо сторінки ще немає; далі розділ ведеться з адмінки (сід не перебиває).
if (fs.existsSync(seed('new-cats'))) {
  const ins = db.prepare(`INSERT OR IGNORE INTO pages(site,path,lang,type,title,description,keywords,robots,canonical,h1,og,alternates,breadcrumbs,body_html,data,published,in_sitemap,sort,updated_at)
    VALUES(@site,@path,@lang,'category',@title,@description,@keywords,'all',@canonical,@h1,@og,@alternates,@breadcrumbs,@body,@data,1,1,0,@now)`);
  const dom = db.prepare('SELECT domain FROM sites WHERE id=?').get(id).domain;
  for (const [p, c] of Object.entries(JSON.parse(fs.readFileSync(seed('new-cats'), 'utf8')))) {
    const im = db.prepare('SELECT images FROM products WHERE site=? AND sku=?').get(id, c.image);
    const img = im ? (JSON.parse(im.images || '[]')[0] || '') : '';
    for (const lang of ['uk', 'ru']) {
      const t = c[lang], pre = lang === 'ru' ? '/ru' : '', path = pre + p, abs = (u) => `https://${dom}${u}`;
      const crumbs = [{ name: t.home, url: pre + '/' }].concat(c.parent ? [{ name: c.parent[1], url: pre + c.parent[0] }] : [], [{ name: t.crumb, url: path }]);
      const og = { 'og:locale': lang === 'ru' ? 'ru_RU' : 'ua_UA', 'og:site_name': cfg.name || id, 'og:title': t.title, 'og:url': abs(path), 'og:description': t.description, ...(img ? { 'og:image': abs(img) } : {}), 'og:type': 'product.group' };
      const r = ins.run({ site: id, path, lang, title: t.title, description: t.description, keywords: t.keywords, canonical: abs(path), h1: t.h1, og: JSON.stringify(og), alternates: JSON.stringify({ uk: abs(p), ru: abs('/ru' + p) }), breadcrumbs: JSON.stringify(crumbs), body: t.body, data: JSON.stringify({ products: c.products }), now: Date.now() });
      if (r.changes) console.log('new cat', path);
    }
  }
}
// Суперечності в текстах (31.12, Вадим «1-4 ок»): seed/<id>-text-fixes.json [[регулярка, заміна]] по body_html і data сторінок.
// Ідемпотентно: після заміни старий текст більше не знаходиться.
if (fs.existsSync(seed('text-fixes'))) {
  const fx = JSON.parse(fs.readFileSync(seed('text-fixes'), 'utf8')).map(([a, b]) => [new RegExp(a, 'g'), b]);
  const rows = db.prepare('SELECT path, body_html, data FROM pages WHERE site=?').all(id);
  const put = db.prepare('UPDATE pages SET body_html=?, data=?, updated_at=? WHERE site=? AND path=?');
  let k = 0;
  db.transaction(() => {
    for (const r of rows) {
      let b = r.body_html || '', d = r.data || '';
      for (const [re, to] of fx) { b = b.replace(re, to); d = d.replace(re, to); }
      if (b !== (r.body_html || '') || d !== (r.data || '')) { put.run(b, d, Date.now(), id, r.path); k++; }
    }
  })();
  if (k) console.log('text fixes', k);
}
// «Окремо вони коштують X, у комплекті - Y, економія Z» в описах комплектів - за поточними цінами складових
if (cfg.bundles) {
  const B = cfg.bundles, price = db.prepare("SELECT p.price FROM pages pg JOIN products p ON p.site=pg.site AND p.sku=pg.sku WHERE pg.site=? AND pg.path=?");
  const put = db.prepare('UPDATE pages SET body_html=?, updated_at=? WHERE site=? AND path=?');
  let k = 0;
  for (const w of Object.keys(B.windows)) for (const [o, v] of Object.entries(B.office)) for (const pre of ['', '/ru']) {
    const path = `${pre}/${w}-${o}/`, row = db.prepare('SELECT body_html FROM pages WHERE site=? AND path=?').get(id, path);
    const pw = price.get(id, `/${w}/`), po = price.get(id, v[2]), pb = price.get(id, `/${w}-${o}/`);
    if (!row || !row.body_html || !pw || !po || !pb || pw.price + po.price <= pb.price) continue;
    const sep = pw.price + po.price, save = sep - pb.price;
    const b = row.body_html
      .replace(/Окремо вони коштують \d+ грн, у комплекті - \d+ грн, економія \d+ грн/g, `Окремо вони коштують ${sep} грн, у комплекті - ${pb.price} грн, економія ${save} грн`)
      .replace(/По отдельности они стоят \d+ грн, в комплекте - \d+ грн, экономия \d+ грн/g, `По отдельности они стоят ${sep} грн, в комплекте - ${pb.price} грн, экономия ${save} грн`);
    if (b !== row.body_html) { put.run(b, Date.now(), id, path); k++; }
  }
  if (k) console.log('bundle prices in text', k);
}
// 2.01.2027 (Вадим «1-15, 17 ок»): банер комплекту Win 11 Pro + Office 2024 на головній - 949 замість 999
if (id === 'sk') {
  const get = db.prepare('SELECT data FROM pages WHERE site=? AND path=?');
  const put = db.prepare('UPDATE pages SET data=? WHERE site=? AND path=?');
  const NB = { img: '/content/uploads/2027/01/komplekt-949-d1x-73dcd9.jpg', img2x: '/content/uploads/2027/01/komplekt-949-d2x-4f66ab.jpg', mimg: '/content/uploads/2027/01/komplekt-949-m-3b3f5a.jpg', alt: 'Комплект Windows 11 Pro + Office 2024 Pro Plus за 949 грн' };
  let k = 0;
  for (const p of ['/', '/ru/']) {
    const row = get.get(id, p); if (!row) continue;
    const d = JSON.parse(row.data || '{}'); let ch = false;
    for (const b of d.banners || []) if (/windows-11-pro-office-2024\/$/.test(b.href || '') && b.img !== NB.img) { Object.assign(b, NB); ch = true; }
    if (ch) { put.run(JSON.stringify(d), id, p); k++; }
  }
  if (k) console.log('bundle banner 949', k);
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

// Нові товари з асортименту SK з власними текстами сайту (Вадим 21.12: «бк не заважав ск, але хай буде ще сильнішим»).
// Той самий артикул, що на SK (бот знає), свої адреса/title/опис. Додається лише те, чого ще нема; картинки копіюються з media/sk.
if (fs.existsSync(seed('new-products'))) {
  const list = JSON.parse(fs.readFileSync(seed('new-products'), 'utf8'));
  const J = (s, d) => { try { return JSON.parse(s) || d; } catch { return d; } };
  const DATA = process.env.SHOP_DATA || path.join(__dirname, '..', 'data');
  const site = db.prepare('SELECT * FROM sites WHERE id=?').get(id);
  const abs = (p) => `https://${site.domain}${p}`;
  const page = db.prepare('SELECT * FROM pages WHERE site=? AND path=?');
  const anyProd = db.prepare("SELECT data FROM pages WHERE site=? AND type='product' AND lang=? AND data LIKE '%\"tabs\"%' LIMIT 1");
  const fetchImg = [];
  let k = 0;
  db.transaction(() => {
    for (const p of list) {
      if (db.prepare('SELECT 1 FROM products WHERE site=? AND sku=?').get(id, p.sku)) continue;
      const pu = `/${p.slug}/`, pr = `/ru/${p.slug}/`;
      if (page.get(id, pu) || page.get(id, pr)) continue;
      const now = Date.now();
      const cat = p.cats[0];
      db.prepare('INSERT INTO products(site,sku,name_uk,name_ru,price,old_price,in_stock,category_path,images,stickers,brand,delivery,grp,updated_at) VALUES(?,?,?,?,?,NULL,?,?,?,?,?,?,?,?)')
        .run(id, p.sku, p.name_uk, p.name_ru, p.price, p.in_stock ? 1 : 0, cat, JSON.stringify(p.images), '[]', p.brand || null, p.delivery, p.sku, now);
      for (const [lang, pth] of [['uk', pu], ['ru', pr]]) {
        const t = p[lang], name = lang === 'ru' ? p.name_ru : p.name_uk;
        const cp = page.get(id, lang === 'ru' ? '/ru' + cat : cat);
        const crumbs = [...(cp ? J(cp.breadcrumbs, []) : [{ name: lang === 'ru' ? 'Главная' : 'Головна', url: lang === 'ru' ? '/ru/' : '/' }]), { name, url: pth }];
        const tabs = J((anyProd.get(id, lang) || {}).data, {}).tabs || [];
        const og = { 'og:locale': lang === 'ru' ? 'ru_RU' : 'ua_UA', 'og:site_name': site.name, 'og:title': t.title, 'og:description': t.description, 'og:url': abs(pth), 'og:type': 'product', 'og:image': p.images[0] ? abs(p.images[0]) : undefined };
        db.prepare(`INSERT INTO pages(site,path,lang,type,sku,title,description,keywords,robots,canonical,h1,og,alternates,breadcrumbs,body_html,data,published,in_sitemap,sort,updated_at)
          VALUES(?,?,?,'product',?,?,?,?,'all',?,?,?,?,?,?,?,1,1,0,?)`)
          .run(id, pth, lang, p.sku, t.title, t.description, t.keywords, abs(pth), t.h1, JSON.stringify(og), JSON.stringify({ uk: abs(pu), ru: abs(pr) }), JSON.stringify(crumbs), t.body_html,
            JSON.stringify({ features: t.features, tabs, category: cp ? cp.h1 : '' }), now);
      }
      for (const c of p.cats) for (const cpath of [c, '/ru' + c]) {
        const row = page.get(id, cpath); if (!row) continue;
        const d = J(row.data, {}); d.products = d.products || [];
        if (!d.products.includes(p.sku)) { d.products.push(p.sku); db.prepare('UPDATE pages SET data=?, updated_at=? WHERE site=? AND path=?').run(JSON.stringify(d), now, id, cpath); }
      }
      for (const img of p.images) {
        const dst = path.join(DATA, 'media', id, img), src = path.join(DATA, 'media', 'sk', img);
        if (fs.existsSync(dst)) continue;
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        if (fs.existsSync(src)) fs.copyFileSync(src, dst); else fetchImg.push([img, dst]);
      }
      k++;
    }
  })();
  if (k) console.log('new products', k);
  (async () => {
    for (const [img, dst] of fetchImg) {
      try {
        const r = await fetch('https://smart-keys.com.ua' + img, { headers: { 'User-Agent': 'Mozilla/5.0 (shop media)' }, signal: AbortSignal.timeout(20000) });
        if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) fs.writeFileSync(dst, Buffer.from(await r.arrayBuffer()));
        else console.log('img fail', img, r.status);
      } catch (e) { console.log('img fail', img, e.message); }
    }
  })();
}

// Нові статті блогу (seed/<id>-new-articles.json + картинки seed/<id>-new-articles/), гілка «Розширити блог SK» 22.12.
// Додаються лише ті, яких ще немає (правки в адмінці не перезаписуються). Викладка по 2-3 на день - дописуванням у json.
{
  const f = seed('new-articles');
  if (fs.existsSync(f)) {
    const DATA = process.env.SHOP_DATA || path.join(__dirname, '..', 'data');
    const dom = db.prepare('SELECT domain FROM sites WHERE id=?').get(id).domain, abs = (p) => `https://${dom}${p}`;
    const has = db.prepare('SELECT 1 FROM pages WHERE site=? AND path=?');
    const ins = db.prepare(`INSERT INTO pages(site,path,lang,type,sku,title,description,keywords,robots,canonical,h1,og,alternates,breadcrumbs,body_html,data,published,in_sitemap,sort,updated_at)
      VALUES(?,?,?,'article',NULL,?,?,?,'all',?,?,?,?,?,?,?,1,1,0,?)`);
    const now = Date.now(); let k = 0;
    db.transaction(() => {
      for (const a of JSON.parse(fs.readFileSync(f, 'utf8'))) {
        const pu = `/${a.slug}/`, pr = `/ru/${a.slug}/`;
        for (const [lang, p] of [['uk', pu], ['ru', pr]]) {
          if (has.get(id, p)) continue;
          const t = a[lang], ru = lang === 'ru', pre = ru ? '/ru' : '';
          const og = { 'og:locale': ru ? 'ru_RU' : 'ua_UA', 'og:site_name': cfg.name || id, 'og:title': t.title, 'og:url': abs(p), 'og:description': t.description, 'og:image': abs(a.cover), 'og:type': 'article' };
          const crumbs = [{ name: ru ? 'Главная' : 'Головна', url: pre + '/' }, { name: 'Блог', url: pre + '/blog/' }, { name: t.h1, url: p }];
          ins.run(id, p, lang, t.title, t.description, t.keywords, abs(p), t.h1, JSON.stringify(og), JSON.stringify({ uk: abs(pu), ru: abs(pr) }), JSON.stringify(crumbs), t.body_html,
            JSON.stringify({ date: a.date, modified: a.date, cover: a.cover, thumb: a.thumb }), now);
          k++;
        }
        for (const u of [a.cover, a.thumb]) {
          const src = path.join(__dirname, '..', 'seed', `${id}-new-articles`, path.basename(u)), dst = path.join(DATA, 'media', id, u);
          if (fs.existsSync(src) && !fs.existsSync(dst)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); }
        }
      }
    })();
    if (k) console.log('new articles', k);
  }
}

// Власні мініатюри статей блогу (seed/<id>-blog/*.jpg, «ru-» - для /ru/); малює tools/blog-covers.js. Один раз на кожну картинку.
{
  const dir = path.join(__dirname, '..', 'seed', `${id}-blog`);
  if (fs.existsSync(dir)) {
    const DATA = process.env.SHOP_DATA || path.join(__dirname, '..', 'data');
    const get = db.prepare("SELECT data FROM pages WHERE site=? AND path=? AND type='article'");
    const put = db.prepare('UPDATE pages SET data=? WHERE site=? AND path=?');
    let k = 0;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jpg'))) {
      const slug = f.replace(/^ru-/, '').replace(/\.jpg$/, '');
      const p = (f.startsWith('ru-') ? '/ru/' : '/') + slug + '/';
      const url = `/content/blog/${f}`;
      const row = get.get(id, p); if (!row) continue;
      const d = JSON.parse(row.data || '{}');
      if (d.thumb === url) continue;
      const dst = path.join(DATA, 'media', id, url);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(dir, f), dst);
      d.thumb = url; put.run(JSON.stringify(d), id, p); k++;
    }
    if (k) console.log('blog covers', k);
  }
}

// Картинки нових товарів BK у стилі сайту (seed/<id>-cards/<sku>.jpg, малює tools/bk-cards.js) - лише замість картинки, взятої з SK
{
  const dir = path.join(__dirname, '..', 'seed', `${id}-cards`);
  const np = seed('new-products');
  if (fs.existsSync(dir) && fs.existsSync(np)) {
    const DATA = process.env.SHOP_DATA || path.join(__dirname, '..', 'data');
    const orig = Object.fromEntries(JSON.parse(fs.readFileSync(np, 'utf8')).map((p) => [p.sku, JSON.stringify(p.images)]));
    let k = 0;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jpg'))) {
      const sku = f.replace(/\.jpg$/, ''), url = `/content/cards/${f}`;
      const row = db.prepare('SELECT images FROM products WHERE site=? AND sku=?').get(id, sku);
      if (!row || row.images !== orig[sku]) continue;
      const dst = path.join(DATA, 'media', id, url);
      fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(path.join(dir, f), dst);
      db.prepare('UPDATE products SET images=?, updated_at=? WHERE site=? AND sku=?').run(JSON.stringify([url]), Date.now(), id, sku);
      for (const pgr of db.prepare("SELECT path, og FROM pages WHERE site=? AND sku=? AND type='product'").all(id, sku)) {
        const og = JSON.parse(pgr.og || '{}'); og['og:image'] = `https://${db.prepare('SELECT domain FROM sites WHERE id=?').get(id).domain}${url}`;
        db.prepare('UPDATE pages SET og=? WHERE site=? AND path=?').run(JSON.stringify(og), id, pgr.path);
      }
      k++;
    }
    if (k) console.log('bk cards', k);
  }
}

// BK = той самий асортимент, що на SK (Вадим 2.01.2027: «прибери тих яких нема, щоб був один і тот же асортимент»).
// Один раз (kv): ховаємо товари, прибрані на SK (in_stock=0, сторінки published=0, 302 у найближчий розділ), не видаляємо.
// Ціни Server Datacenter - до рівня SK (план 2.01, Вадим «додай всі»). Повернути товар - in_stock=1, published=1 і прибрати рядок з redirects.
if (id === 'bk' && !db.prepare('SELECT 1 FROM kv WHERE k=?').get('seed:bk-same-as-sk-0102')) {
  const HIDE = {
    'eset-nod32-12m': '/', 'eset-nod32-24m': '/', 'eset-essential-12m': '/', 'eset-essential-24m': '/', 'eset-essential-12m-3': '/', 'eset-premium-12m': '/', 'eset-premium-24m': '/',
    'bitdefender-ts-12m': '/', mcafeeis: '/', 'avastpremium-1y1pc': '/', avastultimate: '/', malwarebytes: '/', trendmicro: '/',
    'anydesk-solo-1y': '/anydesk-standard-1-rik/', 'anydesk-advanced-1y': '/anydesk-standard-1-rik/',
    'bk-easeus-pm-pro': '/prohramy/', 'bk-easeus-drw-pro-1y': '/prohramy/', 'bk-easeus-todo-backup-home': '/prohramy/', ccleaner: '/prohramy/', iobitasc: '/prohramy/', acronis: '/prohramy/',
    purevpn: '/prohramy/', hmavpn: '/prohramy/', '1password': '/prohramy/',
    capcutpro: '/dyzain-i-hrafika/', 'filmora-1y': '/dyzain-i-hrafika/', camtasia: '/dyzain-i-hrafika/',
    office13proall: '/office-2021-professional-plus/',
  };
  const CATS = { '/antyvirusy/': '/', '/eset/': '/', '/bitdefender/': '/', '/office-2013/': '/office-2021/' };
  const now = Date.now(); let k = 0;
  const rd = db.prepare('INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)');
  db.transaction(() => {
    for (const [sku, dst] of Object.entries(HIDE)) {
      k += db.prepare('UPDATE products SET in_stock=0, updated_at=? WHERE site=? AND sku=?').run(now, id, sku).changes;
      for (const pg of db.prepare("SELECT path, lang FROM pages WHERE site=? AND sku=? AND type='product'").all(id, sku)) {
        db.prepare('UPDATE pages SET published=0, in_sitemap=0, updated_at=? WHERE site=? AND path=?').run(now, id, pg.path);
        rd.run(id, pg.path, (pg.lang === 'ru' ? '/ru' : '') + dst);
      }
    }
    for (const [p, dst] of Object.entries(CATS)) for (const [src, d] of [[p, dst], ['/ru' + p, '/ru' + dst]]) {
      db.prepare('UPDATE pages SET published=0, in_sitemap=0, updated_at=? WHERE site=? AND path=?').run(now, id, src);
      rd.run(id, src, d);
    }
    // AnyDesk Standard на SK без Google-фіду (27.12) - так само на BK
    for (const pg of db.prepare("SELECT path, data FROM pages WHERE site=? AND sku='anydesk-standard-1y' AND type='product'").all(id)) {
      const d = JSON.parse(pg.data || '{}'); d.feed = { ...(d.feed || {}), off: true };
      db.prepare('UPDATE pages SET data=? WHERE site=? AND path=?').run(JSON.stringify(d), id, pg.path);
    }
    db.prepare('UPDATE products SET price=1299, updated_at=? WHERE site=? AND sku=?').run(now, id, 'winserver2022dc');
    db.prepare('UPDATE products SET price=1499, updated_at=? WHERE site=? AND sku=?').run(now, id, 'winserverdc-2025');
    db.prepare("INSERT INTO kv(k,v) VALUES(?, '1')").run('seed:bk-same-as-sk-0102');
  })();
  console.log('bk hidden like sk', k);
}

// Кружечки розділів без своєї картинки (BK) - картинка першого товару розділу в наявності, щоб не було порожніх кіл
if (cfg.autoCatImg) {
  const pg = db.prepare("SELECT data FROM pages WHERE site=? AND path=? AND type='category'");
  const pr = db.prepare('SELECT images FROM products WHERE site=? AND sku=? AND in_stock=1');
  const fill = (n) => {
    for (const c of n || []) {
      if (!c.img) {
        const row = pg.get(id, c.path);
        for (const sku of row ? (JSON.parse(row.data || '{}').products || []) : []) { const p = pr.get(id, sku); const im = p && JSON.parse(p.images || '[]')[0]; if (im) { c.img = im; break; } }
      }
      fill(c.children);
    }
  };
  fill(cfg.catalog);
}
if (cfg.autoCatImg) db.prepare('UPDATE sites SET config=? WHERE id=?').run(JSON.stringify(cfg), id);

// собівартості (грн за 1 шт.) для конверсій «прибуток» - seed/costs.json, Вадим 22.12
try {
  const C = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "seed", "costs.json"), "utf8"))[id];
  if (C) { const u = db.prepare('UPDATE products SET cost=? WHERE site=? AND sku=?'); let n = 0; for (const [k, v] of Object.entries(C)) n += u.run(v, id, k).changes; console.log('costs', n); }
} catch (e) { console.log('costs skip', e.message); }

// Підготовка BK до Google Merchant (2.01.2027, Вадим: «мерчант там будемо робити не платний, а безкоштовний» на список правок):
// сторінки Контакти / Обмін та повернення / оферта з ФОП (seed/bk-merchant.json, один раз на версію - далі веде адмінка),
// «Для клієнтів» (порожня) -> «Обмін та повернення», без перекреслених цін, без «офіційний/оригінальний» і «знижка до 95%».
if (fs.existsSync(seed('merchant'))) {
  const M = JSON.parse(fs.readFileSync(seed('merchant'), 'utf8'));
  const dom = db.prepare('SELECT domain FROM sites WHERE id=?').get(id).domain, abs = (p) => `https://${dom}${p}`;
  const now = Date.now(); let k = 0;
  db.transaction(() => {
    for (const [p, t] of Object.entries(M.pages || {})) {
      const key = 'seed:merchant:v1:' + id + ':' + p;
      if (db.prepare('SELECT 1 FROM kv WHERE k=?').get(key)) continue;
      const base = p.replace(/^\/ru\//, '/'), pre = t.lang === 'ru' ? '/ru' : '';
      const crumbs = JSON.stringify([{ name: t.home, url: pre + '/' }, { name: t.h1, url: p }]);
      const og = JSON.stringify({ 'og:locale': t.lang === 'ru' ? 'ru_RU' : 'ua_UA', 'og:site_name': cfg.name || id, 'og:title': t.title, 'og:url': abs(p), 'og:description': t.description, 'og:type': 'website' });
      const u = db.prepare('UPDATE pages SET title=?, description=?, h1=?, body_html=?, og=?, published=1, updated_at=? WHERE site=? AND path=?').run(t.title, t.description, t.h1, t.body, og, now, id, p);
      if (!u.changes) db.prepare(`INSERT INTO pages(site,path,lang,type,title,description,keywords,robots,canonical,h1,og,alternates,breadcrumbs,body_html,data,published,in_sitemap,sort,updated_at)
        VALUES(?,?,?,'page',?,?,'','all',?,?,?,?,?,?,'{}',1,1,0,?)`).run(id, p, t.lang, t.title, t.description, abs(p), t.h1, og, JSON.stringify({ uk: abs(base), ru: abs('/ru' + base) }), crumbs, t.body, now);
      db.prepare("INSERT INTO kv(k,v) VALUES(?, '1')").run(key); k++;
    }
    if (M.cleanup) {
    for (const [src, dst] of Object.entries(M.redirects || {})) for (const pre of ['', '/ru']) {
      db.prepare('UPDATE pages SET published=0, in_sitemap=0 WHERE site=? AND path=?').run(id, pre + src);
      k += db.prepare('INSERT OR IGNORE INTO redirects(site,src,dst,code) VALUES(?,?,?,301)').run(id, pre + src, pre + dst).changes;
    }
    k += db.prepare('UPDATE products SET old_price=NULL WHERE site=? AND old_price IS NOT NULL').run(id).changes;
    // формулювання: «офіційна ліцензія» -> «ліцензія» (з великої, якщо слово стояло першим), без «знижка до 95%»
    const fix = (s) => {
      if (!s) return s;
      let r = s.replace(/([Оо])фіційна активація/g, (m, o) => (o === 'О' ? 'О' : 'о') + 'нлайн-активація').replace(/([Оо])фициальная активация/g, (m, o) => (o === 'О' ? 'О' : 'о') + 'нлайн-активация')
        .replace(/(^|[\s>«"(—-])([ОоOo]фіційн|[Оо]фициальн|[Оо]ригінальн|[Оо]ригинальн)[а-яіїєґ'ʼ]*\s+(?=ліценз|лиценз|ключ|цифров|підписк|подписк|OEM|oem|активац)/g,
        (m, pre, a) => pre + (a[0] === a[0].toUpperCase() ? '\u0001' : ''));
      r = r.replace(/\u0001(.)/g, (m, c) => c.toUpperCase());
      r = r.replace(/<li>\s*(?:Знижка|Скидка) до \d+%[^<]*<\/li>/g, '')
        .replace(/\s*(?:зі знижкою|со скидкой) до \d+%(?: від роздрібної ціни| от розничной цены)?/gi, '')
        .replace(/(?:Знижка|Скидка) до \d+% (?:від роздрібної ціни|от розничной цены)[.,;]?\s*/g, '');
      return r;
    };
    const F = ['title', 'description', 'h1', 'body_html', 'data', 'og'];
    for (const row of db.prepare(`SELECT path, ${F.join(',')} FROM pages WHERE site=?`).all(id)) {
      const nv = F.map((f) => fix(row[f]));
      if (nv.some((v, i) => v !== row[F[i]])) { db.prepare(`UPDATE pages SET ${F.map((f) => f + '=?').join(',')}, updated_at=? WHERE site=? AND path=?`).run(...nv, now, id, row.path); k++; }
    }
    const nm = (s) => s && fix(s).replace(/\s*[-—]\s*(?:ліцензійний|лицензионный) ключ$/i, '').replace(/(?:ліцензія|лицензия) на (\d)/i, '$1');
    for (const p of db.prepare('SELECT sku, name_uk, name_ru FROM products WHERE site=?').all(id)) {
      const a = nm(p.name_uk), b = nm(p.name_ru);
      if (a !== p.name_uk || b !== p.name_ru) { db.prepare('UPDATE products SET name_uk=?, name_ru=?, updated_at=? WHERE site=? AND sku=?').run(a, b, now, id, p.sku); k++; }
    }
    } // cleanup - лише BK; SK (seed/sk-merchant.json) - тільки сторінка Контакти (Вадим 9.12: ФОП у Контактах і оферті)
  })();
  if (k) console.log('merchant prep', k);
}
