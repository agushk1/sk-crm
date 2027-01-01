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

// Заголовки безпеки (HSTS - лише на бойових доменах за HTTPS)
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' });
  if (req.secure && !req.staging) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});

// IndexNow (Bing, Seznam, Naver...): ключ-файл у корені, пінг після зміни товару в адмінці
app.get(/^\/([a-f0-9]{32})\.txt$/, (req, res, next) => {
  const k = (db.prepare("SELECT v FROM kv WHERE k='indexnow:key'").get() || {}).v;
  if (!k || req.params[0] !== k) return next();
  res.type('text/plain').send(k);
});

// ---------- адмінка (/admin/) ----------
app.use('/admin', require('./admin'));

// ---------- статика ----------
// статика з ?v=версія - кешується назавжди; без версії - на добу
app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: '1d', setHeaders: (res, p) => { if (res.req && res.req.query && res.req.query.v) res.set('Cache-Control', 'public, max-age=31536000, immutable'); } }));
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
  const rows = db.prepare(`SELECT pg.path, pg.alternates, pg.updated_at, pg.type, pg.data, p.images, p.updated_at AS pu FROM pages pg LEFT JOIN products p ON p.site=pg.site AND p.sku=pg.sku AND pg.type='product' WHERE pg.site=? AND pg.published=1 AND pg.in_sitemap=1 AND pg.type IN (${g.map(() => '?').join(',')}) ORDER BY pg.sort, pg.path`).all(req.site.id, ...g);
  const d = req.site.domain;
  const abs = (u) => (u && u.startsWith('/') ? `https://${d}${u}` : u);
  const iso = (t) => { const n = Number(t); return n > 1e12 ? new Date(n).toISOString().slice(0, 10) : null; };
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${rows.map((r) => {
    const alt = J(r.alternates, {});
    const lm = iso(r.pu) || iso(r.updated_at) || (J(r.data, {}).modified || J(r.data, {}).date || '').slice(0, 10);
    const img = r.type === 'product' ? J(r.images, [])[0] : J(r.data, {}).cover;
    return `<url><loc>https://${d}${R.esc(r.path)}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ''}${Object.entries(alt).map(([l, h]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${R.esc(h)}"/>`).join('')}${img ? `<image:image><image:loc>${R.esc(abs(img))}</image:loc></image:image>` : ''}</url>`;
  }).join('\n')}\n</urlset>`);
});

// ---------- фід Google Merchant ----------
function googleFeed(req, res, lang) {
  if (req.site.cfg.physical) { try { return require('./goods').feed(req, res, lang); } catch (e) { console.error('goods feed', e); return res.status(503).end(); } } // косметика: бренд + назва + обʼєм, варіанти
  const s = req.site, d = s.domain;
  const rows = db.prepare(`SELECT p.*, pg.path, pg.description AS pdesc, pg.data AS pdata, pg.breadcrumbs AS crumbs FROM products p JOIN pages pg ON pg.site=p.site AND pg.sku=p.sku AND pg.lang=? AND pg.type='product' WHERE p.site=? AND pg.published=1`).all(lang, s.id);
  const abs = (u) => (u && u.startsWith('/') ? `https://${d}${u}` : u);
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${R.esc(s.name)}</title><link>https://${d}/</link>\n${rows.filter((p) => !(J(p.pdata, {}).feed || {}).off).map((p) => { // feed.off: товар лишається на сайті, але не йде в Google-фід
    const extra = J(p.pdata, {}).feed || {};
    const img = J(p.images, []);
    const name = (lang === 'ru' ? p.name_ru : p.name_uk) || p.name_uk;
    const type = extra.product_type || J(p.crumbs, []).slice(1, -1).map((b) => b.name).filter((n) => !/^(Каталог|Головна|Главная)$/.test(n)).join(' > ');
    return `<item><g:id>${R.esc(extra.id || p.sku)}</g:id><g:title>${R.esc(extra.title || name)}</g:title><g:description>${R.esc(extra.description || p.pdesc || '')}</g:description><g:link>https://${d}${R.esc(p.path)}</g:link>${img[0] ? `<g:image_link>${R.esc(abs(img[0]))}</g:image_link>` : ''}<g:availability>${p.in_stock ? 'in_stock' : 'out_of_stock'}</g:availability><g:price>${p.price} UAH</g:price><g:condition>new</g:condition>${p.brand ? `<g:brand>${R.esc(p.brand)}</g:brand>` : ''}<g:identifier_exists>no</g:identifier_exists><g:google_product_category>${R.esc(extra.google_product_category || '321')}</g:google_product_category>${type ? `<g:product_type>${R.esc(type)}</g:product_type>` : ''}</item>`;
  }).join('\n')}\n</channel></rss>`);
}
app.get(['/feeds/google.xml', '/ru/feeds/google.xml'], (req, res) => googleFeed(req, res, req.path.startsWith('/ru/') ? 'ru' : 'uk'));
// Стара адреса фіду Хорошопу (на неї вже налаштований Merchant): langId=3 - українська, інші - російська
app.get('/marketplace-integration/google-feed/:hash', (req, res) => googleFeed(req, res, String(req.query.langId) === '3' ? 'uk' : 'ru'));

// ---------- API кошика і оформлення ----------
app.use('/api', express.json({ limit: '100kb', verify: (req, res, buf) => { req.raw = buf; } }));
// Фізичні товари (Girl hour і ін. з cfg.physical): окремий router, у який заходять ЛИШЕ запити сайтів з physical=true.
// SK/BK його не проходять зовсім; якщо модуль не завантажився, сайти з physical віддають 503, а решта працює як завжди.
const goodsRouter = express.Router();
let goodsOk = false;
try { require('./goods')(goodsRouter, { sites: () => sites() }); goodsOk = true; } catch (e) { console.error('goods module failed to load, physical sites are off:', e); }
goodsRouter.use((err, req, res, next) => { console.error('goods', req.method, req.originalUrl, err); if (res.headersSent) return next(err); res.status(500).type('text/plain').send('Помилка, спробуйте ще раз'); });
app.use((req, res, next) => {
  if (!(req.site && req.site.cfg && req.site.cfg.physical)) return next();
  if (!goodsOk) return res.status(503).type('text/plain').send('Магазин оновлюється, зайдіть за хвилину');
  goodsRouter(req, res, next);
});

function productRow(site, sku, lang) {
  return db.prepare(`SELECT p.*, pg.path FROM products p LEFT JOIN pages pg ON pg.site=p.site AND pg.sku=p.sku AND pg.type='product' AND pg.lang=? AND pg.published=1 WHERE p.site=? AND p.sku=?`).get(lang, site.id, sku);
}
// Комплекти в кошику (Вадим 31.12): Windows + Office з «Разом дешевше», покладені окремо, сервер зводить в артикул комплекту
// за ціною комплекту (999 замість 1 238). Замовлення йде з артикулом комплекту - бот, собівартість і фід ті самі, що й для готового комплекту.
// Пари беруться з site.cfg.bundles: /<windows>/ + сторінка Office -> /<windows>-<office>/. Комплект має бути в наявності.
function bundlePairs(site) {
  const B = site.cfg.bundles;
  if (!B || site.cfg.cartBundles === false) return [];
  const skuAt = db.prepare("SELECT p.sku, p.in_stock FROM pages pg JOIN products p ON p.site=pg.site AND p.sku=pg.sku WHERE pg.site=? AND pg.path=? AND pg.type='product' AND pg.published=1");
  const out = [];
  for (const w of Object.keys(B.windows)) for (const [o, v] of Object.entries(B.office)) {
    const ws = skuAt.get(site.id, `/${w}/`), os = skuAt.get(site.id, v[2]), bs = skuAt.get(site.id, `/${w}-${o}/`);
    if (ws && os && bs && bs.in_stock) out.push({ w: ws.sku, o: os.sku, b: bs.sku });
  }
  return out;
}
// items [{sku, qty}] -> items, де кожна пара Windows + Office (за кількістю) замінена комплектом; bundled - скільки комплектів зібрано
function mergeBundles(site, items) {
  const list = (items || []).slice(0, 50).map((i) => ({ sku: String(i.sku), qty: Math.max(1, Math.min(99, parseInt(i.qty, 10) || 1)) }));
  const pairs = bundlePairs(site);
  if (!pairs.length) return { items: list, bundled: 0, pairs };
  const q = {}; for (const i of list) q[i.sku] = (q[i.sku] || 0) + i.qty;
  const add = {}; let bundled = 0;
  // порядок кошика: перший Windows з першим Office, далі наступні
  for (const it of list) for (const p of pairs) {
    if (p.w !== it.sku && p.o !== it.sku) continue;
    const n = Math.min(q[p.w] || 0, q[p.o] || 0);
    if (n > 0) { q[p.w] -= n; q[p.o] -= n; add[p.b] = (add[p.b] || 0) + n; bundled += n; }
  }
  if (!bundled) return { items: list, bundled: 0, pairs };
  // місце комплекту - там, де в кошику стояла перша з його частин; залишки частин лишаються окремими рядками
  const order = [];
  for (const it of list) {
    const pb = pairs.find((p) => add[p.b] && (p.w === it.sku || p.o === it.sku));
    if (pb && !order.includes(pb.b)) order.push(pb.b);
    if (!order.includes(it.sku)) order.push(it.sku);
  }
  const out = order.map((sku) => ({ sku, qty: (q[sku] || 0) + (add[sku] || 0) })).filter((i) => i.qty > 0);
  return { items: out, bundled, pairs };
}
function priceCart(site, items, promo, lang, email) {
  const lines = [];
  const mb = mergeBundles(site, items);
  items = mb.items;
  for (const it of items) {
    const p = productRow(site, String(it.sku), lang);
    if (!p || !p.in_stock) continue;
    const qty = Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1));
    const bp = mb.pairs.find((x) => x.b === p.sku), parts = bp && [productRow(site, bp.w, lang), productRow(site, bp.o, lang)];
    const sep = parts && parts[0] && parts[1] ? parts[0].price + parts[1].price : 0; // «окремо» для рядка комплекту
    lines.push({ article: p.sku, title: (lang === 'ru' ? p.name_ru : p.name_uk) || p.name_uk, qty, price: p.price, path: p.path, image: J(p.images, [])[0] || '', manual: p.delivery === 'manual' || require('./stock').out(site, p.sku, qty), ...(sep > p.price ? { sep } : {}) });
  }
  const sum = lines.reduce((a, l) => a + l.price * l.qty, 0);
  let discount = 0, code = null, promoErr = null;
  if (promo) {
    const pc = db.prepare("SELECT * FROM promo_codes WHERE site=? AND code=? COLLATE NOCASE AND active=1 AND (expires IS NULL OR expires >= date('now','localtime'))").get(site.id, String(promo).trim());
    // персональний код (з «Дякую») - лише для своєї пошти і з лімітом використань
    const okEmail = pc && (!pc.email || (email && pc.email.toLowerCase() === String(email).trim().toLowerCase()));
    const okUses = pc && (!pc.max_uses || pc.uses < pc.max_uses);
    if (pc && okUses && (okEmail || !email)) { code = pc.code; discount = Math.floor((sum * pc.percent) / 100); if (pc.email && !email) promoErr = 'email'; }
    else promoErr = pc ? 'limit' : 'unknown';
  }
  return { lines, sum, discount, promo: code, total: sum - discount, promoErr, items: mb.bundled ? items : undefined, bundled: mb.bundled || 0 };
}
app.post('/api/cart', (req, res) => {
  const lang = req.body.lang === 'ru' ? 'ru' : 'uk';
  const c = priceCart(req.site, req.body.items, req.body.promo, lang, req.body.email);
  // «З цим купують»: ті ж пари, що й апсел на «Дякую», але без знижки
  c.extra = c.lines.length ? X.upsellFor(req.site, { items: JSON.stringify(c.lines) }, lang, 4).map(({ sku, name, price, image, path }) => ({ sku, name, price, image, path })) : [];
  // Office до Windows у кошику: показуємо, скільки він додасть у комплекті (999 - 449 = 550), а не повну ціну
  const pairs = bundlePairs(req.site), inCart = new Set(c.lines.map((l) => l.article));
  // частини комплекту, який уже в кошику, не пропонуємо ще раз
  const parts = new Set(pairs.filter((p) => inCart.has(p.b)).flatMap((p) => [p.w, p.o]));
  c.extra = c.extra.filter((e) => !parts.has(e.sku));
  for (const e of c.extra) {
    const pr = pairs.find((p) => p.o === e.sku && inCart.has(p.w)), b = pr && productRow(req.site, pr.b, lang), w = pr && productRow(req.site, pr.w, lang);
    if (b && w && b.price - w.price < e.price) e.bundleAdd = b.price - w.price;
  }
  // підказки, що складаються в комплект, - першими
  c.extra.sort((a, b2) => (b2.bundleAdd ? 1 : 0) - (a.bundleAdd ? 1 : 0));
  res.json(c);
});
app.get('/api/products', (req, res) => {
  const lang = req.query.lang === 'ru' ? 'ru' : 'uk';
  const skus = String(req.query.skus || '').split(',').filter(Boolean).slice(0, 50);
  res.json(skus.map((s) => productRow(req.site, s, lang)).filter(Boolean).map((p) => ({ sku: p.sku, name: lang === 'ru' ? p.name_ru || p.name_uk : p.name_uk, price: p.price, path: p.path, image: J(p.images, [])[0], in_stock: !!p.in_stock })));
});

const nextNumber = db.transaction((siteId, start) => {
  const k = 'order_seq_' + siteId;
  const cur = db.prepare('SELECT v FROM kv WHERE k=?').get(k);
  // лічильник у kv головний (SK продовжує ряд Хорошопу 3101+, хоча в базі вже є 5001); MAX(number) - лише якщо лічильника ще нема
  let n = (cur ? Number(cur.v) : Math.max(db.prepare('SELECT MAX(number) m FROM orders WHERE site=?').get(siteId).m || 0, start || 0)) + 1;
  const busy = db.prepare('SELECT 1 FROM orders WHERE site=? AND number=?');
  while (busy.get(siteId, n)) n++;
  db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(n));
  return n;
});

const CHANNELS = ['email', 'telegram', 'viber', 'whatsapp'];
// Створення замовлення: спільне для кошика, «Купити в 1 клік», апселу на «Дякую» і підписки
async function placeOrder(req, f) {
  const site = req.site;
  const number = nextNumber(site.id, site.cfg.orderStart || 0);
  const o = {
    site: site.id, number, created_at: Date.now(), status: f.method === 'fop' ? 'new' : 'awaiting_payment', amount: f.total, discount: f.discount || 0,
    promo_code: f.promo || null, payment_method: f.method, name: f.name, email: f.email, phone: String(f.phone || '').slice(0, 40), comment: String(f.comment || '').slice(0, 1000), lang: f.lang,
    items: JSON.stringify(f.lines.map(({ article, title, qty, price }) => ({ article, title, qty, price }))),
    utm: JSON.stringify(f.utm || {}), gclid: f.gclid || null, referrer: String(f.referrer || '').slice(0, 500), landing_page: String(f.landing || '').slice(0, 500),
    token: crypto.randomBytes(12).toString('hex'), channel: CHANNELS.includes(f.channel) ? f.channel : 'email', upsell_of: f.upsell_of || null, sub_id: f.sub_id || null,
  };
  db.prepare(`INSERT INTO orders (site,number,created_at,status,amount,discount,promo_code,payment_method,name,email,phone,comment,lang,items,utm,gclid,referrer,landing_page,token,channel,upsell_of,sub_id)
    VALUES (@site,@number,@created_at,@status,@amount,@discount,@promo_code,@payment_method,@name,@email,@phone,@comment,@lang,@items,@utm,@gclid,@referrer,@landing_page,@token,@channel,@upsell_of,@sub_id)`).run(o);
  if (o.promo_code) db.prepare('UPDATE promo_codes SET uses=uses+1 WHERE site=? AND code=?').run(site.id, o.promo_code);
  // покупець дійшов до замовлення - лист «ви не завершили» вже не потрібен
  db.prepare('UPDATE carts SET recovered=? WHERE site=? AND email=? COLLATE NOCASE').run(number, site.id, o.email);
  const base = `https://${req.hostname}`;
  let redirect = `${base}/order/${number}/${o.token}/`;
  if (f.method === 'mono') {
    try {
      const inv = await pay.createInvoice(site, o, base);
      o.mono_invoice_id = inv.invoiceId;
      db.prepare('UPDATE orders SET mono_invoice_id=? WHERE site=? AND number=?').run(inv.invoiceId, site.id, number);
      redirect = inv.pageUrl;
      o.pay_url = inv.pageUrl; o.pay_url_at = new Date().toISOString(); // бот кладе в «Посилання на оплату» і нагадує цим самим рахунком
    } catch (e) { console.error(e.message); }
  } else if (f.method === 'mono_sub' && f.sub) {
    try {
      const r = await pay.createSubscription(site, o, f.sub, base);
      const sid = r.subscriptionId || `local-${number}`;
      db.prepare("INSERT INTO subscriptions(site,id,order_number,email,name,lang,sku,amount,interval,status,created_at,raw) VALUES (?,?,?,?,?,?,?,?,?,'pending',?,?)")
        .run(site.id, sid, number, o.email, o.name, o.lang, f.sub.sku, f.sub.amount, f.sub.interval, Date.now(), JSON.stringify(r));
      db.prepare('UPDATE orders SET sub_id=? WHERE site=? AND number=?').run(sid, site.id, number);
      redirect = r.pageUrl;
    } catch (e) { console.error(e.message); }
  }
  // Бот автовидачі й CRM - лише на бойовому сервері (SHOP_LIVE=1) і не на тестових адресах
  if (!req.staging && process.env.SHOP_LIVE === '1') { pay.notifyBot(site, o); pay.syncOrder(site, o); }
  return { number, token: o.token, redirect };
}

app.post('/api/checkout', async (req, res) => {
  const site = req.site, b = req.body || {};
  const lang = b.lang === 'ru' ? 'ru' : 'uk';
  const email = String(b.email || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: lang === 'ru' ? 'Проверьте e-mail' : 'Перевірте e-mail' });
  // ім'я необов'язкове (і в «Купити в 1 клік», і в кошику): порожнє - частина пошти до @
  const name = String(b.name || '').trim().slice(0, 120) || email.split('@')[0];
  const channel = CHANNELS.includes(b.channel) ? b.channel : 'email';
  if (channel !== 'email' && String(b.phone || '').replace(/\D/g, '').length < 9) return res.status(400).json({ error: lang === 'ru' ? 'Укажите номер для мессенджера' : 'Вкажіть номер для месенджера' });
  const c = priceCart(site, b.items, b.promo, lang, email);
  if (!c.lines.length) return res.status(400).json({ error: lang === 'ru' ? 'Корзина пуста' : 'Кошик порожній' });
  const r = await placeOrder(req, { ...c, method: b.pay === 'fop' ? 'fop' : 'mono', lang, name, email, phone: b.phone, comment: b.comment, channel, utm: b.utm, gclid: b.gclid, referrer: b.referrer, landing: b.landing });
  res.json(r);
});

const X = require('./extra')(app, { priceCart, productRow, placeOrder, nextNumber, sites, cardsFor: (...a) => cardsFor(...a), pageAt: (...a) => pageAt(...a) });
require('./hscompat')(app, { X, productRow });
require('./adsconv')(app);
require('./adsconv').mountSpend(app);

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
    if (!site.cfg.staging && process.env.SHOP_LIVE === '1') { pay.syncStatus(site, n); pay.serverConversion(site, n); }
  } else if (b.status === 'reversed') {
    db.prepare("UPDATE orders SET status='refunded', refunded_at=? WHERE site=? AND number=?").run(Date.now(), o.site, o.number);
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
  const st = require('./settings').get(req.site.id);
  const fop = (st.fopText || req.site.cfg.fopInfo || {})[lang];
  const howto = (req.site.cfg.topMenu || []).find((m) => /yak-aktyv/.test(m.path));
  res.send(R.thanksPage(req.site, { lang, path: lang === 'ru' ? '/ru/' : '/', title: `№${o.number}`, canonical: '' }, o, fop, howto ? R.langPath(howto.path, lang) : ''));
});
app.get(['/search/', '/ru/search/', '/katalog/search/', '/ru/katalog/search/'], (req, res) => {
  const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
  const q = String(req.query.q || '').trim().slice(0, 80);
  const rows = q ? X.search(req.site, q, 60) : [];
  const page = { lang, path: req.path, title: q, h1: (lang === 'ru' ? 'Поиск: ' : 'Пошук: ') + q, robots: 'noindex, follow', canonical: '' };
  res.send(R.categoryPage(req.site, page, cardsFor(req.site, rows.map((r) => r.sku), lang), {}));
});

app.get(['/store-reviews/', '/ru/store-reviews/'], (req, res) => {
  const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
  // 31.12 (Вадим «1-4 ок»): усі відгуки - і про магазин, і з товарів, щоб число збігалося з «N відгуків про Smart Keys» біля кнопки
  const list = db.prepare('SELECT * FROM reviews WHERE site=? AND approved=1 ORDER BY created_at DESC').all(req.site.id);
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
  if (!page) {
    // старі посилання Хорошопу з листів і повідомлень
    const om = p.match(/^\/(?:ru\/)?(profile|checkout\/(?:complete|success|done|finish|thank)|order|orders|payment|pay|cabinet|personal|account|login|logout|registration|register|signup|restore|remind|recovery|password|unsubscribe|download|downloads)(?:\/|$)/);
    if (om) {
      const nm = (p + ' ' + JSON.stringify(req.query || {})).match(/(?:^|[^\da-z])(\d{4,5})(?![\da-z])/i);
      const num = nm && +nm[1] > 1000 && +nm[1] < 100000 ? nm[1] : '';
      return res.status(200).set('X-Robots-Tag', 'noindex').send(R.oldOrderPage(site, lang, num, /^(payment|pay|checkout)/.test(om[1])));
    }
    const home = pageAt(site, lang === 'ru' ? '/ru/' : '/');
    return res.status(404).send(R.notFound(site, lang, home ? cardsFor(site, (J(home.data, {}).hits || []).slice(0, 10), lang) : []));
  }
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
      const st = require('./settings').get(site.id);
      const SUBL = { '1m': lang === 'ru' ? 'месяц' : 'місяць', '3m': lang === 'ru' ? '3 месяца' : '3 місяці', '6m': lang === 'ru' ? '6 месяцев' : '6 місяців', '1y': lang === 'ru' ? 'год' : 'рік' };
      const x = prod.sub_interval && st.subDiscount >= 0 ? { subPrice: require('./extra').discounted(prod.price, st.subDiscount), subDiscount: st.subDiscount, subLabel: SUBL[prod.sub_interval] || prod.sub_interval } : {};
      // 31.12 (Вадим): на сторінці Windows галочка «+ Office 2024 за 550» - кнопки кладуть артикул комплекту
      const addKey = site.cfg.bundleAddon;
      if (addKey && site.cfg.bundles && site.cfg.bundles.office[addKey] && prod.in_stock) {
        const B = site.cfg.bundles, pr = bundlePairs(site).find((p) => p.w === prod.sku && productRow(site, p.o, lang) && pageAt(site, B.office[addKey][2]) && pageAt(site, B.office[addKey][2]).sku === p.o);
        const b = pr && productRow(site, pr.b, lang), o = pr && productRow(site, pr.o, lang);
        if (b && o && b.price > prod.price && b.price < prod.price + o.price)
          x.addon = { sku: b.sku, add: b.price - prod.price, total: b.price, sep: prod.price + o.price, office: B.office[addKey][0], name: (lang === 'ru' ? b.name_ru : b.name_uk) || b.name_uk, manual: b.delivery === 'manual' };
      }
      // 22.12 (Вадим): загальна оцінка і свіжі відгуки біля кнопок - лише SK; у розмітку товару для Google не йде
      if (site.id === 'sk') {
        x.allRev = db.prepare('SELECT count(*) n, avg(COALESCE(rating,5)) a FROM reviews WHERE site=? AND approved=1').get(site.id);
        x.latestRev = reviews.length >= 2 ? reviews.slice(0, 2) : db.prepare('SELECT * FROM reviews WHERE site=? AND sku IS NULL AND approved=1 ORDER BY created_at DESC LIMIT 2').all(site.id);
      }
      return res.send(R.productPage(site, page, prod, reviews, related, siblings, bundlesFor(site, page), x));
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
      const sr = db.prepare('SELECT count(*) n, round(avg(COALESCE(rating,5)),1) avg FROM reviews WHERE site=? AND sku IS NULL AND approved=1').get(site.id);
      return res.send(R.homePage({ ...site, storeRating: sr }, page, { hits, combos, posts, reviews }));
    }
    default: return res.send(R.staticPage(site, page));
  }
});

app.use((err, req, res, next) => { console.error(err); res.status(500).send('Помилка сервера'); });

if (require.main === module) app.listen(PORT, '127.0.0.1', () => console.log('shop on', PORT));
module.exports = app;
