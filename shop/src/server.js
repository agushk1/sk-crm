// Магазини Smart Keys на власній платформі. Один процес обслуговує всі домени (SK, BK, нові).
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { db, J, DIR } = require('./db');
const R = require('./render');
const pay = require('./pay');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
const PORT = process.env.SHOP_PORT || 3100;
const V = Date.now().toString(36); // версія статики

// ---------- сайти ----------
let sitesCache = { at: 0, byDomain: {}, byId: {} };
function sites() {
  if (Date.now() - sitesCache.at < 5000) return sitesCache;
  const byDomain = {}, byId = {};
  for (const s of db.prepare('SELECT * FROM sites').all()) {
    const site = { ...s, cfg: J(s.config, {}), v: V };
    byDomain[s.domain] = site; byDomain['www.' + s.domain] = site;
    for (const a of site.cfg.aliases || []) byDomain[a] = site; // напр. staging-піддомен
    byId[s.id] = site;
  }
  sitesCache = { at: Date.now(), byDomain, byId };
  return sitesCache;
}
function siteOf(req) {
  const s = sites();
  const host = (req.hostname || '').toLowerCase();
  return s.byDomain[host] || s.byId[process.env.SHOP_DEFAULT_SITE || ''] || null;
}
app.use((req, res, next) => {
  const site = siteOf(req);
  if (!site) return res.status(404).send('Unknown site');
  if (req.hostname.startsWith('www.') && site.domain !== req.hostname) return res.redirect(301, `https://${site.domain}${req.originalUrl}`);
  req.site = site;
  // Тестова адреса (alias): закрита від індексу, без пікселів аналітики, без бота автовидачі й CRM
  req.staging = !!site.cfg.staging || (site.cfg.aliases || []).includes(req.hostname);
  if (req.staging) { res.set('X-Robots-Tag', 'noindex, nofollow'); req.site = { ...site, cfg: { ...site.cfg, tags: {} }, staging: true }; }
  next();
});

// ---------- адмінка (/admin/) ----------
app.use('/admin', require('./admin'));

// ---------- статика ----------
app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: '7d' }));
// Картинки і файли сайту лежать за тими самими шляхами, що на Хорошопі (/content/images/..., /assets/...)
app.use((req, res, next) => {
  if (!/^\/(content|assets|uploads)\//.test(req.path)) return next();
  const f = path.join(DIR, 'media', req.site.id, path.normalize(decodeURIComponent(req.path)).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(path.join(DIR, 'media', req.site.id))) return res.status(400).end();
  res.sendFile(f, { maxAge: '30d' }, (e) => {
    if (!e) return;
    // поки картинки не скопійовані - тимчасово беремо з Хорошопу (MEDIA_FALLBACK=1)
    if (process.env.MEDIA_FALLBACK) return res.redirect(302, `https://${req.site.domain}${req.path}`);
    // Нової картинки ще нема на диску - докачуємо один раз з джерела (поки живий Хорошоп), далі віддаємо з диска
    const src = req.site.cfg.mediaSource ?? (process.env.MEDIA_MIRROR === '0' ? '' : `https://${req.site.domain}`);
    if (!src || !/^\/content\/images\//.test(req.path)) return next();
    mirror(src + req.path, f).then((ok) => (ok ? res.sendFile(f, { maxAge: '30d' }) : next())).catch(() => next());
  });
});
const mirroring = new Map();
function mirror(url, file) {
  if (mirroring.has(file)) return mirroring.get(file);
  const p = (async () => {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (shop media mirror)' }, signal: AbortSignal.timeout(20000) });
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || !/^image\//.test(ct)) return false;
    const buf = Buffer.from(await r.arrayBuffer());
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', buf); fs.renameSync(file + '.tmp', file);
    return true;
  })().finally(() => setTimeout(() => mirroring.delete(file), 60000));
  mirroring.set(file, p);
  return p;
}

// ---------- робот і sitemap ----------
app.get('/robots.txt', (req, res) => {
  const cfg = req.site.cfg;
  res.type('text/plain').send(req.staging ? 'User-agent: *\nDisallow: /\n' : (cfg.robots || `User-agent: *\nDisallow: /cart/\nDisallow: /ru/cart/\nDisallow: /order/\nDisallow: /search/\nDisallow: /ru/search/\nDisallow: /api/\n`) + `Sitemap: https://${req.site.domain}/sitemap.xml\n`);
});
const SM_GROUPS = { pages: ['home', 'page', 'category', 'blog'], news: ['article'], catalog: ['product'] };
app.get('/sitemap.xml', (req, res) => {
  const d = req.site.domain, now = new Date().toISOString();
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.keys(SM_GROUPS).map((g) => `\t<sitemap>\n\t\t<loc>https://${d}/content/export/${d}/${g}-sitemap.xml</loc>\n\t\t<lastmod>${now}</lastmod>\n\t</sitemap>`).join('\n')}\n</sitemapindex>`);
});
app.get('/content/export/:domain/:group-sitemap.xml', (req, res, next) => {
  const g = SM_GROUPS[req.params.group];
  if (!g || req.params.domain !== req.site.domain) return next();
  const rows = db.prepare(`SELECT path, alternates, updated_at FROM pages WHERE site=? AND published=1 AND in_sitemap=1 AND type IN (${g.map(() => '?').join(',')}) ORDER BY sort, path`).all(req.site.id, ...g);
  const d = req.site.domain;
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${rows.map((r) => {
    const alt = J(r.alternates, {});
    return `<url><loc>https://${d}${R.esc(r.path)}</loc>${Object.entries(alt).map(([l, h]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${R.esc(h)}"/>`).join('')}</url>`;
  }).join('\n')}\n</urlset>`);
});

// ---------- фід Google Merchant ----------
app.get('/feeds/google.xml', (req, res) => {
  const s = req.site, d = s.domain;
  const rows = db.prepare(`SELECT p.*, pg.path, pg.description AS pdesc, pg.data AS pdata FROM products p JOIN pages pg ON pg.site=p.site AND pg.sku=p.sku AND pg.lang='uk' AND pg.type='product' WHERE p.site=? AND pg.published=1`).all(s.id);
  const abs = (u) => (u && u.startsWith('/') ? `https://${d}${u}` : u);
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${R.esc(s.name)}</title><link>https://${d}/</link>\n${rows.map((p) => {
    const extra = J(p.pdata, {}).feed || {};
    const img = J(p.images, []);
    return `<item><g:id>${R.esc(extra.id || p.sku)}</g:id><g:title>${R.esc(extra.title || p.name_uk)}</g:title><g:description>${R.esc(extra.description || p.pdesc || '')}</g:description><g:link>https://${d}${R.esc(p.path)}</g:link>${img[0] ? `<g:image_link>${R.esc(abs(img[0]))}</g:image_link>` : ''}<g:availability>${p.in_stock ? 'in_stock' : 'out_of_stock'}</g:availability><g:price>${p.price}.00 UAH</g:price><g:condition>new</g:condition>${p.brand ? `<g:brand>${R.esc(p.brand)}</g:brand>` : ''}<g:identifier_exists>no</g:identifier_exists>${extra.product_type ? `<g:product_type>${R.esc(extra.product_type)}</g:product_type>` : ''}</item>`;
  }).join('\n')}\n</channel></rss>`);
});

// ---------- API кошика і оформлення ----------
app.use('/api', express.json({ limit: '100kb', verify: (req, res, buf) => { req.raw = buf; } }));

function productRow(site, sku, lang) {
  return db.prepare(`SELECT p.*, pg.path FROM products p LEFT JOIN pages pg ON pg.site=p.site AND pg.sku=p.sku AND pg.type='product' AND pg.lang=? AND pg.published=1 WHERE p.site=? AND p.sku=?`).get(lang, site.id, sku);
}
function priceCart(site, items, promo, lang) {
  const lines = [];
  for (const it of (items || []).slice(0, 50)) {
    const p = productRow(site, String(it.sku), lang);
    if (!p || !p.in_stock) continue;
    const qty = Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1));
    lines.push({ article: p.sku, title: (lang === 'ru' ? p.name_ru : p.name_uk) || p.name_uk, qty, price: p.price, path: p.path, image: J(p.images, [])[0] || '' });
  }
  const sum = lines.reduce((a, l) => a + l.price * l.qty, 0);
  let discount = 0, code = null;
  if (promo) {
    const pc = db.prepare("SELECT * FROM promo_codes WHERE site=? AND code=? COLLATE NOCASE AND active=1 AND (expires IS NULL OR expires >= date('now','localtime'))").get(site.id, String(promo).trim());
    if (pc) { code = pc.code; discount = Math.floor((sum * pc.percent) / 100); }
  }
  return { lines, sum, discount, promo: code, total: sum - discount };
}
app.post('/api/cart', (req, res) => res.json(priceCart(req.site, req.body.items, req.body.promo, req.body.lang === 'ru' ? 'ru' : 'uk')));
app.get('/api/products', (req, res) => {
  const lang = req.query.lang === 'ru' ? 'ru' : 'uk';
  const skus = String(req.query.skus || '').split(',').filter(Boolean).slice(0, 50);
  res.json(skus.map((s) => productRow(req.site, s, lang)).filter(Boolean).map((p) => ({ sku: p.sku, name: lang === 'ru' ? p.name_ru || p.name_uk : p.name_uk, price: p.price, path: p.path, image: J(p.images, [])[0], in_stock: !!p.in_stock })));
});

const nextNumber = db.transaction((siteId, start) => {
  const k = 'order_seq_' + siteId;
  const cur = db.prepare('SELECT v FROM kv WHERE k=?').get(k);
  const maxO = db.prepare('SELECT MAX(number) m FROM orders WHERE site=?').get(siteId).m || 0;
  const n = Math.max(Number(cur?.v || 0), maxO, start || 0) + 1;
  db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(n));
  return n;
});

app.post('/api/checkout', async (req, res) => {
  const site = req.site, b = req.body || {};
  const lang = b.lang === 'ru' ? 'ru' : 'uk';
  const email = String(b.email || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: lang === 'ru' ? 'Проверьте e-mail' : 'Перевірте e-mail' });
  const name = String(b.name || '').trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: lang === 'ru' ? 'Укажите имя' : "Вкажіть ім'я" });
  const c = priceCart(site, b.items, b.promo, lang);
  if (!c.lines.length) return res.status(400).json({ error: lang === 'ru' ? 'Корзина пуста' : 'Кошик порожній' });
  const method = b.pay === 'fop' ? 'fop' : 'mono';
  const number = nextNumber(site.id, site.cfg.orderStart || 0);
  const o = {
    site: site.id, number, created_at: Date.now(), status: method === 'mono' ? 'awaiting_payment' : 'new', amount: c.total, discount: c.discount,
    promo_code: c.promo, payment_method: method, name, email, phone: String(b.phone || '').slice(0, 40), comment: String(b.comment || '').slice(0, 1000), lang,
    items: JSON.stringify(c.lines.map(({ article, title, qty, price }) => ({ article, title, qty, price }))),
    utm: JSON.stringify(b.utm || {}), gclid: b.gclid || null, referrer: String(b.referrer || '').slice(0, 500), landing_page: String(b.landing || '').slice(0, 500),
    token: crypto.randomBytes(12).toString('hex'),
  };
  db.prepare(`INSERT INTO orders (site,number,created_at,status,amount,discount,promo_code,payment_method,name,email,phone,comment,lang,items,utm,gclid,referrer,landing_page,token)
    VALUES (@site,@number,@created_at,@status,@amount,@discount,@promo_code,@payment_method,@name,@email,@phone,@comment,@lang,@items,@utm,@gclid,@referrer,@landing_page,@token)`).run(o);
  const base = `https://${req.hostname}`;
  let redirect = `${base}/order/${number}/${o.token}/`;
  if (method === 'mono') {
    try {
      const inv = await pay.createInvoice(site, o, base);
      o.mono_invoice_id = inv.invoiceId;
      db.prepare('UPDATE orders SET mono_invoice_id=? WHERE site=? AND number=?').run(inv.invoiceId, site.id, number);
      redirect = inv.pageUrl;
    } catch (e) { console.error(e.message); }
  }
  // Бот автовидачі й CRM - лише на бойовому сервері (SHOP_LIVE=1) і не на тестових адресах
  if (!req.staging && process.env.SHOP_LIVE === '1') { pay.notifyBot(site, o); pay.syncOrder(site, o); }
  res.json({ number, redirect });
});

// Вебхук MonoPay: статус рахунку. Підпис X-Sign перевіряємо публічним ключем мерчанта.
app.post('/api/mono/webhook', async (req, res) => {
  const b = req.body || {};
  const o = db.prepare('SELECT * FROM orders WHERE mono_invoice_id=?').get(String(b.invoiceId || ''));
  if (!o) return res.status(200).end();
  const site = sites().byId[o.site];
  if (!(await pay.verifyWebhook(site.id, req.raw, req.get('X-Sign')))) return res.status(400).end();
  if (b.status === 'success' && o.status !== 'paid' && o.status !== 'issued') {
    db.prepare("UPDATE orders SET status='paid', paid_at=? WHERE site=? AND number=?").run(Date.now(), o.site, o.number);
    const n = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(o.site, o.number);
    if (!site.cfg.staging && process.env.SHOP_LIVE === '1') pay.syncStatus(site, n);
  } else if (b.status === 'reversed') {
    db.prepare("UPDATE orders SET status='refunded' WHERE site=? AND number=?").run(o.site, o.number);
    pay.syncStatus(site, { ...o, status: 'refunded' });
  }
  res.status(200).end();
});

// ---------- адмін-API (Claude/CRM): ціни, наявність, сторінки ----------
function admin(req, res, next) {
  const key = req.get('X-Admin-Key') || '';
  const h = crypto.createHash('sha256').update(key).digest('hex');
  if (!process.env.ADMIN_KEY_SHA256 || h !== process.env.ADMIN_KEY_SHA256) return res.status(403).json({ error: 'forbidden' });
  next();
}
app.get('/api/admin/products', admin, (req, res) => res.json(db.prepare('SELECT * FROM products WHERE site=? ORDER BY sku').all(req.site.id)));
app.patch('/api/admin/products/:sku', admin, (req, res) => {
  const allowed = ['price', 'old_price', 'in_stock', 'name_uk', 'name_ru', 'delivery', 'images', 'stickers'];
  const set = Object.keys(req.body).filter((k) => allowed.includes(k));
  if (!set.length) return res.status(400).json({ error: 'nothing to update' });
  const vals = set.map((k) => (typeof req.body[k] === 'object' ? JSON.stringify(req.body[k]) : req.body[k]));
  const r = db.prepare(`UPDATE products SET ${set.map((k) => k + '=?').join(',')}, updated_at=? WHERE site=? AND sku=?`).run(...vals, Date.now(), req.site.id, req.params.sku);
  res.json({ changed: r.changes });
});
app.get('/api/admin/orders', admin, (req, res) => res.json(db.prepare('SELECT * FROM orders WHERE site=? ORDER BY number DESC LIMIT ?').all(req.site.id, Math.min(500, +req.query.limit || 100))));

// «Разом дешевше»: комплекти Windows + Office за адресою /<windows>-<office>/, ціна «окремо» = сума частин
function bundlesFor(site, page) {
  const B = site.cfg.bundles;
  if (!B) return null;
  const ru = page.lang === 'ru', pre = ru ? '/ru/' : '/';
  const base = R.langPath(page.path, 'uk').replace(/^\/|\/$/g, '');
  const priceAt = (p) => { const r = db.prepare("SELECT p.price, p.in_stock FROM pages pg JOIN products p ON p.site=pg.site AND p.sku=pg.sku WHERE pg.site=? AND pg.path=?").get(site.id, p); return r && r.in_stock ? r.price : null; };
  const offPart = Object.fromEntries(Object.entries(B.office).map(([k, v]) => [v[2].replace(/\//g, ''), k]));
  const rows = [];
  const add = (w, o) => {
    const price = priceAt(`/${w}-${o}/`);
    const wp = priceAt(`/${w}/`), op = priceAt(B.office[o][2]);
    if (!price || !wp || !op) return;
    rows.push({ href: `${pre}${w}-${o}/`, w: B.windows[w], o: B.office[o], price, save: wp + op - price });
  };
  let mode = null;
  if (B.windows[base]) { mode = 'w'; for (const o of Object.keys(B.office)) add(base, o); }
  else if (offPart[base]) { mode = 'o'; for (const w of Object.keys(B.windows)) add(w, offPart[base]); }
  return rows.length ? { mode, rows, visible: B.visible || 4 } : null;
}

// ---------- сторінки ----------
const pageAt = (site, p) => db.prepare('SELECT * FROM pages WHERE site=? AND path=? AND published=1').get(site.id, p);
const cardsFor = (site, skus, lang) => skus.map((s) => productRow(site, s, lang)).filter((p) => p && p.path).map((p) => ({ ...p, name: (lang === 'ru' ? p.name_ru : p.name_uk) || p.name_uk }));

function pager(base, page, pages, sort = '', lang = base.startsWith('/ru/') ? 'ru' : 'uk') {
  if (pages <= 1) return { html: '' };
  const q = sort ? `?sort=${sort}` : '';
  const url = (n) => (n === 1 ? base : `${base}filter/page=${n}/`) + q;
  const ru = lang === 'ru';
  let html = '<nav class="pager">';
  html += page > 1 ? `<a class="pg-b" href="${url(page - 1)}">‹ ${ru ? 'Назад' : 'Назад'}</a>` : `<span class="pg-b off">‹ ${ru ? 'Назад' : 'Назад'}</span>`;
  for (let i = 1; i <= pages; i++) html += i === page ? `<b>${i}</b>` : `<a href="${url(i)}">${i}</a>`;
  html += page < pages ? `<a class="pg-f" href="${url(page + 1)}">${ru ? 'Вперёд' : 'Вперед'} ›</a>` : `<span class="pg-f off">${ru ? 'Вперёд' : 'Вперед'} ›</span>`;
  return { html: html + '</nav>', prev: page > 1 ? url(page - 1) : null, next: page < pages ? url(page + 1) : null };
}

app.get(['/cart/', '/ru/cart/'], (req, res) => {
  const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
  res.send(R.cartPage(req.site, { lang, path: req.path, title: R.T[lang].checkout, canonical: '' }));
});
app.get('/order/:n/:token/', (req, res, next) => {
  const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=? AND token=?').get(req.site.id, +req.params.n, req.params.token);
  if (!o) return next();
  const lang = o.lang || 'uk';
  res.send(R.thanksPage(req.site, { lang, path: lang === 'ru' ? '/ru/' : '/', title: `№${o.number}`, canonical: '' }, o, (req.site.cfg.fopInfo || {})[lang]));
});
app.get(['/search/', '/ru/search/', '/katalog/search/', '/ru/katalog/search/'], (req, res) => {
  const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
  const q = String(req.query.q || '').trim().slice(0, 80);
  const rows = q ? db.prepare(`SELECT sku FROM pages WHERE site=? AND type='product' AND lang=? AND published=1 AND (h1 LIKE ? OR title LIKE ? OR keywords LIKE ? OR sku LIKE ?) LIMIT 60`).all(req.site.id, lang, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`) : [];
  const page = { lang, path: req.path, title: q, h1: (lang === 'ru' ? 'Поиск: ' : 'Пошук: ') + q, robots: 'noindex, follow', canonical: '' };
  res.send(R.categoryPage(req.site, page, cardsFor(req.site, rows.map((r) => r.sku), lang), {}));
});

app.get(['/store-reviews/', '/ru/store-reviews/'], (req, res) => {
  const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
  const list = db.prepare('SELECT * FROM reviews WHERE site=? AND sku IS NULL AND approved=1 ORDER BY created_at DESC').all(req.site.id);
  res.send(R.storeReviewsPage(req.site, { lang, path: req.path, title: (lang === 'ru' ? 'Отзывы о магазине' : 'Відгуки про магазин') + ' | ' + req.site.name, h1: lang === 'ru' ? 'Отзывы о магазине' : 'Відгуки про магазин', breadcrumbs: JSON.stringify([{ name: R.T[lang].home, url: lang === 'ru' ? '/ru/' : '/' }, { name: lang === 'ru' ? 'Отзывы о магазине' : 'Відгуки про магазин', url: req.path }]) }, list));
});

app.get(/.*/, (req, res, next) => {
  const site = req.site;
  let p = req.path;
  // Як на Хорошопі: адреса без слеша -> 301 на слеш
  if (!p.endsWith('/') && !/\.[a-z0-9]{2,5}$/i.test(p)) return res.redirect(301, p + '/' + (req.url.slice(req.path.length) || ''));
  const rd = db.prepare('SELECT dst, code FROM redirects WHERE site=? AND src=?').get(site.id, p);
  if (rd) return res.redirect(rd.code, rd.dst);
  let num = 1;
  const m = p.match(/^(.*\/)filter\/page=(\d+)\/$/);
  if (m) { p = m[1]; num = +m[2]; }
  const page = pageAt(site, p);
  const lang = p.startsWith('/ru/') ? 'ru' : 'uk';
  if (!page) return res.status(404).send(R.notFound(site, lang));
  res.set('Cache-Control', 'public, max-age=60');
  const d = J(page.data, {});
  switch (page.type) {
    case 'product': {
      const prod = productRow(site, page.sku, page.lang);
      if (!prod) return res.status(404).send(R.notFound(site, lang));
      const reviews = db.prepare('SELECT * FROM reviews WHERE site=? AND sku=? AND approved=1 ORDER BY created_at DESC').all(site.id, page.sku);
      const related = cardsFor(site, (d.related || []).slice(0, 8), page.lang);
      // сусідні модифікації: сторінки тієї ж групи і мови з їхніми значеннями властивостей
      const siblings = prod.grp ? db.prepare(`SELECT pg.path, pg.data FROM pages pg JOIN products p ON p.site=pg.site AND p.sku=pg.sku WHERE pg.site=? AND p.grp=? AND pg.lang=? AND pg.type='product' AND pg.published=1`).all(site.id, prod.grp, page.lang)
        .map((r) => ({ path: r.path, vals: Object.fromEntries((J(r.data, {}).mods || []).map((m) => [m.prop, m.value])) })) : [];
      return res.send(R.productPage(site, page, prod, reviews, related, siblings, bundlesFor(site, page)));
    }
    case 'category': {
      const sort = ['price_asc', 'price_desc', 'name'].includes(req.query.sort) ? req.query.sort : '';
      let all = cardsFor(site, d.products || [], page.lang);
      // сортування як на Хорошопі; товари без наявності - в кінці
      if (sort === 'price_asc') all.sort((a, b) => a.price - b.price);
      if (sort === 'price_desc') all.sort((a, b) => b.price - a.price);
      if (sort === 'name') all.sort((a, b) => a.name.localeCompare(b.name, 'uk'));
      if (sort) all.sort((a, b) => (b.in_stock ? 1 : 0) - (a.in_stock ? 1 : 0));
      const per = site.cfg.perPage || 24;
      const pages = Math.max(1, Math.ceil(all.length / per));
      if (num > pages) return res.status(404).send(R.notFound(site, lang));
      const pg = pager(page.path, num, pages, sort);
      let pageV = num > 1 ? { ...page, canonical: `https://${site.domain}${page.path}filter/page=${num}/`, path: `${page.path}filter/page=${num}/`, body_html: '' } : page;
      if (sort) pageV = { ...pageV, robots: 'noindex, follow' };
      return res.send(R.categoryPage(site, pageV, all.slice((num - 1) * per, num * per), pg, sort));
    }
    case 'blog': {
      const arts = db.prepare(`SELECT * FROM pages WHERE site=? AND type='article' AND lang=? AND published=1 ORDER BY json_extract(data,'$.date') DESC`).all(site.id, page.lang);
      const per = site.cfg.blogPerPage || 12;
      const pages = Math.max(1, Math.ceil(arts.length / per));
      return res.send(R.blogPage(site, page, arts.slice((num - 1) * per, num * per), pager(page.path, num, pages)));
    }
    case 'article': return res.send(R.articlePage(site, page));
    case 'home': {
      const hits = cardsFor(site, d.hits || [], page.lang);
      // вкладка «Разом дешевше» - товари розділу комплектів (як акція global_action на Хорошопі)
      const bp = site.cfg.homeBundlesPath && pageAt(site, (page.lang === 'ru' ? '/ru' : '') + site.cfg.homeBundlesPath);
      const combos = bp ? cardsFor(site, J(bp.data, {}).products || [], page.lang).filter((p) => p.in_stock && p.name.includes('+')).slice(0, 15) : [];
      const posts = db.prepare(`SELECT * FROM pages WHERE site=? AND type='article' AND lang=? AND published=1 ORDER BY json_extract(data,'$.date') DESC LIMIT 12`).all(site.id, page.lang);
      const reviews = db.prepare('SELECT * FROM reviews WHERE site=? AND sku IS NULL AND approved=1 ORDER BY created_at DESC LIMIT 9').all(site.id);
      return res.send(R.homePage(site, page, { hits, combos, posts, reviews }));
    }
    default: return res.send(R.staticPage(site, page));
  }
});

app.use((err, req, res, next) => { console.error(err); res.status(500).send('Помилка сервера'); });

if (require.main === module) app.listen(PORT, '127.0.0.1', () => console.log('shop on', PORT));
module.exports = app;
