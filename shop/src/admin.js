// Адмінка магазину: вхід за паролем (сесія в cookie) або ключ X-Admin-Key (для Claude/скриптів).
// Товари, сторінки, промокоди, відгуки, завантаження картинок. Замовлення й аналітика - у CRM.
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { db, J, DIR } = require('./db');

const router = express.Router();
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const kvGet = (k) => (db.prepare('SELECT v FROM kv WHERE k=?').get(k) || {}).v;
const kvSet = (k, v) => db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v);
const kvDel = (k) => db.prepare('DELETE FROM kv WHERE k=?').run(k);

// Хеші одноразового токена першого входу і ключа API лежать у репо (shop/admin-auth.json), самі ключі - ні
function authCfg() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'admin-auth.json'), 'utf8')); } catch { return {}; }
}
const COOKIE = 'shop_admin';
const SESSION_DAYS = 60;

function cookieOf(req) {
  const m = (req.get('Cookie') || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([A-Za-z0-9_-]+)'));
  return m ? m[1] : '';
}
function sessionOk(req) {
  const t = cookieOf(req);
  if (!t) return false;
  const s = J(kvGet('sess:' + sha(t)), null);
  return !!(s && s.exp > Date.now());
}
function keyOk(req) {
  const key = req.get('X-Admin-Key') || '';
  if (!key) return false;
  const h = sha(key);
  return h === process.env.ADMIN_KEY_SHA256 || h === authCfg().apiKeySha256;
}
function auth(req, res, next) {
  if (keyOk(req) || sessionOk(req)) return next();
  res.status(401).json({ error: 'login' });
}

// захист від підбору пароля: 10 спроб на 15 хв з однієї адреси
const tries = new Map();
function limited(ip) {
  const now = Date.now(), t = (tries.get(ip) || []).filter((x) => now - x < 15 * 60e3);
  tries.set(ip, t);
  return t.length >= 10;
}
const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
const checkPw = (pw, stored) => { const [salt, h] = String(stored || '').split(':'); if (!salt || !h) return false; const a = Buffer.from(hashPw(pw, salt).split(':')[1], 'hex'); return crypto.timingSafeEqual(a, Buffer.from(h, 'hex')); };
function startSession(res, req) {
  const t = crypto.randomBytes(32).toString('base64url');
  kvSet('sess:' + sha(t), JSON.stringify({ exp: Date.now() + SESSION_DAYS * 864e5 }));
  res.set('Set-Cookie', `${COOKIE}=${t}; Path=/admin; HttpOnly;${req.secure ? ' Secure;' : ''} SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}`);
}

router.use(express.json({ limit: '2mb' }));
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });

router.get('/api/me', (req, res) => res.json({ ok: keyOk(req) || sessionOk(req), hasPassword: !!kvGet('admin:pw'), site: req.site.id, domain: req.site.domain, name: req.site.name }));
router.post('/api/setup', (req, res) => {
  const { token, password } = req.body || {};
  const cfg = authCfg();
  if (limited(req.ip)) return res.status(429).json({ error: 'Забагато спроб, зачекайте 15 хвилин' });
  if (!cfg.setupSha256 || kvGet('admin:setup-used') === cfg.setupSha256 || sha(token) !== cfg.setupSha256) { tries.get(req.ip).push(Date.now()); return res.status(403).json({ error: 'Посилання недійсне або вже використане' }); }
  if (!password || String(password).length < 8) return res.status(400).json({ error: 'Пароль - мінімум 8 символів' });
  kvSet('admin:pw', hashPw(String(password)));
  kvSet('admin:setup-used', cfg.setupSha256);
  startSession(res, req);
  res.json({ ok: true });
});
router.post('/api/login', (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Забагато спроб, зачекайте 15 хвилин' });
  if (!checkPw(String((req.body || {}).password || ''), kvGet('admin:pw'))) { tries.get(req.ip).push(Date.now()); return res.status(403).json({ error: 'Невірний пароль' }); }
  startSession(res, req);
  res.json({ ok: true });
});
router.post('/api/logout', (req, res) => {
  const t = cookieOf(req);
  if (t) kvDel('sess:' + sha(t));
  res.set('Set-Cookie', `${COOKIE}=; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
  res.json({ ok: true });
});
router.post('/api/password', auth, (req, res) => {
  const { password } = req.body || {};
  if (!password || String(password).length < 8) return res.status(400).json({ error: 'Пароль - мінімум 8 символів' });
  kvSet('admin:pw', hashPw(String(password)));
  db.prepare("DELETE FROM kv WHERE k LIKE 'sess:%'").run(); // вийти на всіх пристроях
  startSession(res, req);
  res.json({ ok: true });
});

// ---------- довідники ----------
const catPages = (site) => db.prepare("SELECT path, h1, data FROM pages WHERE site=? AND type='category' AND lang='uk' ORDER BY path").all(site);
// розділи у порядку меню сайту (cfg.catalog), решта - в кінці
function categoryTree(req) {
  const all = catPages(req.site.id), byPath = Object.fromEntries(all.map((c) => [c.path, c]));
  const out = [], seen = new Set();
  const add = (p, level, name) => { if (seen.has(p) || !byPath[p]) return; seen.add(p); out.push({ path: p, level, name: name || byPath[p].h1, count: (J(byPath[p].data, {}).products || []).length }); };
  for (const c of req.site.cfg.catalog || []) { add(c.path, 0, c.uk); for (const k of c.children || []) add(k.path, 1, k.uk); }
  for (const c of all) add(c.path, 0, c.h1);
  return out;
}
router.get('/api/categories', auth, (req, res) => res.json(categoryTree(req)));

// ---------- товари ----------
function productList(req) {
  const site = req.site.id;
  const rows = db.prepare(`SELECT p.*, pg.path, pg.published FROM products p LEFT JOIN pages pg ON pg.site=p.site AND pg.sku=p.sku AND pg.type='product' AND pg.lang='uk' WHERE p.site=?`).all(site);
  const inCat = {};
  for (const c of catPages(site)) for (const s of J(c.data, {}).products || []) (inCat[s] ||= []).push(c.path);
  return rows.filter((r) => r.path).map((r) => ({
    sku: r.sku, name: r.name_uk, name_ru: r.name_ru, price: r.price, old_price: r.old_price, in_stock: r.in_stock, delivery: r.delivery,
    stickers: J(r.stickers, []), image: J(r.images, [])[0] || '', path: r.path, published: r.published, cats: inCat[r.sku] || [], updated_at: r.updated_at,
  })).sort((a, b) => a.name.localeCompare(b.name, 'uk'));
}
router.get('/api/products', auth, (req, res) => res.json(productList(req)));

const STICKERS = ['Хіт', 'Новинка', 'Комплект', 'Акція'];
const normSt = (list) => [...new Set((list || []).map((s) => ({ хит: 'Хіт', акция: 'Акція' }[String(s).toLowerCase()] || String(s))).filter((s) => STICKERS.includes(s)))];
const intOrNull = (v) => (v === '' || v === null || v === undefined ? null : Math.max(0, Math.round(Number(v)) || 0));

router.patch('/api/products/:sku', auth, (req, res) => {
  const b = req.body || {}, set = {}, site = req.site.id;
  if ('price' in b) { const p = intOrNull(b.price); if (!p) return res.status(400).json({ error: 'Ціна має бути більше 0' }); set.price = p; }
  if ('old_price' in b) set.old_price = intOrNull(b.old_price) || null;
  if ('in_stock' in b) set.in_stock = b.in_stock ? 1 : 0;
  if ('delivery' in b) set.delivery = b.delivery === 'manual' ? 'manual' : 'auto';
  if ('stickers' in b) set.stickers = JSON.stringify(normSt(b.stickers));
  if ('name_uk' in b) set.name_uk = String(b.name_uk).trim();
  if ('name_ru' in b) set.name_ru = String(b.name_ru).trim();
  if ('images' in b) set.images = JSON.stringify((b.images || []).map(String).filter((u) => u.startsWith('/')));
  const keys = Object.keys(set);
  if (!keys.length) return res.status(400).json({ error: 'nothing to update' });
  const r = db.prepare(`UPDATE products SET ${keys.map((k) => k + '=?').join(',')}, updated_at=? WHERE site=? AND sku=?`).run(...keys.map((k) => set[k]), Date.now(), site, req.params.sku);
  if (!r.changes) return res.status(404).json({ error: 'Товар не знайдено' });
  indexNow(req.site, req.params.sku);
  res.json(productList(req).find((p) => p.sku === req.params.sku));
});

const PAGE_FIELDS = ['title', 'description', 'keywords', 'h1', 'body_html', 'robots'];
function pagePair(site, sku) {
  const rows = db.prepare("SELECT * FROM pages WHERE site=? AND sku=? AND type='product'").all(site, sku);
  return { uk: rows.find((r) => r.lang === 'uk'), ru: rows.find((r) => r.lang === 'ru') };
}
const pageOut = (p) => p && { path: p.path, title: p.title, description: p.description, keywords: p.keywords, h1: p.h1, body_html: p.body_html, robots: p.robots, published: p.published, features: J(p.data, {}).features || [] };

router.get('/api/products/:sku', auth, (req, res) => {
  const site = req.site.id, sku = req.params.sku;
  const p = db.prepare('SELECT * FROM products WHERE site=? AND sku=?').get(site, sku);
  if (!p) return res.status(404).json({ error: 'Товар не знайдено' });
  const pg = pagePair(site, sku);
  const cats = catPages(site).filter((c) => (J(c.data, {}).products || []).includes(sku)).map((c) => c.path);
  res.json({ sku, name_uk: p.name_uk, name_ru: p.name_ru, price: p.price, old_price: p.old_price, in_stock: p.in_stock, delivery: p.delivery, stickers: normSt(J(p.stickers, [])), images: J(p.images, []), brand: p.brand, term_days: p.term_days, term_auto: require('./extra').termDays({ name_uk: p.name_uk }), sub_interval: p.sub_interval || '', category_path: (p.category_path || '').replace(/^\/ru\//, '/'), cats, uk: pageOut(pg.uk), ru: pageOut(pg.ru) });
});

// головний розділ товару -> хлібні крихти обох мов
function crumbsFor(site, catPath, lang, name, selfPath) {
  const cp = lang === 'ru' ? '/ru' + catPath : catPath;
  const c = db.prepare('SELECT breadcrumbs, h1 FROM pages WHERE site=? AND path=?').get(site, cp);
  const base = c ? J(c.breadcrumbs, []) : [{ name: lang === 'ru' ? 'Главная' : 'Головна', url: lang === 'ru' ? '/ru/' : '/' }];
  return JSON.stringify([...base, { name, url: selfPath }]);
}
function setCategories(site, sku, cats) {
  const want = new Set(cats || []);
  for (const lang of ['uk', 'ru']) {
    for (const c of db.prepare("SELECT path, data FROM pages WHERE site=? AND type='category' AND lang=?").all(site, lang)) {
      const base = lang === 'ru' ? c.path.replace(/^\/ru\//, '/') : c.path;
      const d = J(c.data, {}); const list = d.products || [];
      const has = list.includes(sku);
      if (want.has(base) && !has) d.products = [sku, ...list]; // новий товар - на початок розділу
      else if (!want.has(base) && has) d.products = list.filter((s) => s !== sku);
      else continue;
      db.prepare('UPDATE pages SET data=?, updated_at=? WHERE site=? AND path=?').run(JSON.stringify(d), Date.now(), site, c.path);
    }
  }
}
function savePage(site, p, b, prod) {
  if (!p || !b) return;
  const d = J(p.data, {});
  if (Array.isArray(b.features)) d.features = b.features.filter((r) => r && (r[0] || r[1])).map((r) => [String(r[0] || ''), String(r[1] || '')]);
  const v = {};
  for (const k of PAGE_FIELDS) if (k in b) v[k] = b[k] == null ? '' : String(b[k]);
  if ('published' in b) v.published = b.published ? 1 : 0;
  const og = J(p.og, {});
  if ('title' in v) og['og:title'] = v.title;
  if ('description' in v) og['og:description'] = v.description;
  if (prod) { const img = J(prod.images, [])[0]; if (img) og['og:image'] = `https://${site.domain}${img}`; }
  const keys = Object.keys(v);
  db.prepare(`UPDATE pages SET ${keys.map((k) => k + '=?').join(',')}${keys.length ? ',' : ''} data=?, og=?, updated_at=? WHERE site=? AND path=?`).run(...keys.map((k) => v[k]), JSON.stringify(d), JSON.stringify(og), Date.now(), site.id, p.path);
}

router.put('/api/products/:sku', auth, (req, res) => {
  const site = req.site, sku = req.params.sku, b = req.body || {};
  const prod = db.prepare('SELECT * FROM products WHERE site=? AND sku=?').get(site.id, sku);
  if (!prod) return res.status(404).json({ error: 'Товар не знайдено' });
  const price = intOrNull(b.price);
  if (!price) return res.status(400).json({ error: 'Ціна має бути більше 0' });
  if (!String(b.name_uk || '').trim()) return res.status(400).json({ error: 'Потрібна назва українською' });
  db.transaction(() => {
    const catPath = (b.category_path || (b.cats || [])[0] || prod.category_path || '').replace(/^\/ru\//, '/');
    db.prepare('UPDATE products SET name_uk=?, name_ru=?, price=?, old_price=?, in_stock=?, delivery=?, stickers=?, images=?, brand=?, category_path=?, updated_at=? WHERE site=? AND sku=?')
      .run(String(b.name_uk).trim(), String(b.name_ru || b.name_uk).trim(), price, intOrNull(b.old_price) || null, b.in_stock ? 1 : 0, b.delivery === 'manual' ? 'manual' : 'auto', JSON.stringify(normSt(b.stickers)), JSON.stringify((b.images || []).filter((u) => String(u).startsWith('/'))), b.brand || prod.brand || null, catPath, Date.now(), site.id, sku);
    db.prepare('UPDATE products SET term_days=?, sub_interval=? WHERE site=? AND sku=?').run(intOrNull(b.term_days) || null, ['1m', '3m', '6m', '1y'].includes(b.sub_interval) ? b.sub_interval : null, site.id, sku);
    const fresh = db.prepare('SELECT * FROM products WHERE site=? AND sku=?').get(site.id, sku);
    const pg = pagePair(site.id, sku);
    savePage(site, pg.uk, b.uk, fresh);
    savePage(site, pg.ru, b.ru, fresh);
    if (Array.isArray(b.cats)) setCategories(site.id, sku, b.cats);
    // крихти: назва товару і головний розділ
    if (catPath) for (const [lang, p] of Object.entries(pg)) if (p) db.prepare('UPDATE pages SET breadcrumbs=? WHERE site=? AND path=?').run(crumbsFor(site.id, catPath, lang, lang === 'ru' ? fresh.name_ru : fresh.name_uk, p.path), site.id, p.path);
  })();
  indexNow(site, sku);
  res.json({ ok: true });
});

// новий товар (порожній або копія наявного): артикул + адреса /slug/ і /ru/slug/
const slugOk = (s) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
router.post('/api/products', auth, (req, res) => {
  const site = req.site, b = req.body || {};
  const sku = String(b.sku || '').trim(), slug = String(b.slug || '').trim().toLowerCase();
  if (!/^[A-Za-z0-9._-]{2,40}$/.test(sku)) return res.status(400).json({ error: 'Артикул: латиниця, цифри, - _ . (2-40 символів)' });
  if (!slugOk(slug)) return res.status(400).json({ error: 'Адреса: маленька латиниця, цифри і дефіси, напр. windows-11-pro' });
  if (db.prepare('SELECT 1 FROM products WHERE site=? AND sku=?').get(site.id, sku)) return res.status(409).json({ error: 'Такий артикул уже є' });
  const pu = `/${slug}/`, pr = `/ru/${slug}/`;
  if (db.prepare('SELECT 1 FROM pages WHERE site=? AND path IN (?,?)').get(site.id, pu, pr)) return res.status(409).json({ error: 'Така адреса вже зайнята' });
  const src = b.copyFrom ? db.prepare('SELECT * FROM products WHERE site=? AND sku=?').get(site.id, b.copyFrom) : null;
  const srcPg = src ? pagePair(site.id, src.sku) : {};
  const name_uk = String(b.name_uk || (src && src.name_uk + ' (копія)') || sku).trim(), name_ru = String(b.name_ru || (src && src.name_ru) || name_uk).trim();
  const price = intOrNull(b.price) || (src && src.price) || 0;
  if (!price) return res.status(400).json({ error: 'Вкажіть ціну' });
  const now = Date.now(), abs = (p) => `https://${site.domain}${p}`;
  db.transaction(() => {
    db.prepare('INSERT INTO products(site,sku,name_uk,name_ru,price,old_price,in_stock,category_path,images,stickers,brand,delivery,grp,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(site.id, sku, name_uk, name_ru, price, null, 0, src ? src.category_path : null, src ? src.images : '[]', '[]', src ? src.brand : null, src ? src.delivery : 'auto', sku, now);
    for (const [lang, p] of [['uk', pu], ['ru', pr]]) {
      const s = srcPg[lang] || {};
      const name = lang === 'ru' ? name_ru : name_uk;
      const d = J(s.data, {});
      const data = { features: d.features || [], tabs: d.tabs || [], digitalInfo: d.digitalInfo || '', category: d.category || '' };
      const og = { 'og:locale': lang === 'ru' ? 'ru_RU' : 'ua_UA', 'og:site_name': site.name, 'og:title': name, 'og:url': abs(p), 'og:type': 'product' };
      // новий товар спершу прихований (published=0, «Немає в наявності») - доки не заповните і не ввімкнете
      db.prepare(`INSERT INTO pages(site,path,lang,type,sku,title,description,keywords,robots,canonical,h1,og,alternates,breadcrumbs,body_html,data,published,in_sitemap,sort,updated_at)
        VALUES(?,?,?,'product',?,?,?,?,'all',?,?,?,?,?,?,?,0,1,0,?)`)
        .run(site.id, p, lang, sku, name, s.description || '', s.keywords || '', abs(p), name, JSON.stringify(og), JSON.stringify({ uk: abs(pu), ru: abs(pr) }), '[]', s.body_html || '', JSON.stringify(data), now);
    }
    if (src) {
      const cats = catPages(site.id).filter((c) => (J(c.data, {}).products || []).includes(src.sku)).map((c) => c.path);
      setCategories(site.id, sku, cats);
      const cp = (src.category_path || '').replace(/^\/ru\//, '/');
      if (cp) for (const [lang, p] of [['uk', pu], ['ru', pr]]) db.prepare('UPDATE pages SET breadcrumbs=? WHERE site=? AND path=?').run(crumbsFor(site.id, cp, lang, lang === 'ru' ? name_ru : name_uk, p), site.id, p);
    }
  })();
  res.json({ ok: true, sku });
});

// ---------- сторінки (розділи, статті, інформаційні, головна) ----------
router.get('/api/pages', auth, (req, res) => {
  const type = ['category', 'article', 'page', 'home', 'blog'].includes(req.query.type) ? req.query.type : null;
  const rows = db.prepare(`SELECT path, lang, type, h1, title, published, updated_at FROM pages WHERE site=? AND type!='product' ${type ? 'AND type=?' : ''} ORDER BY type, path`).all(...[req.site.id, type].filter(Boolean));
  res.json(rows);
});
router.get('/api/page', auth, (req, res) => {
  const p = db.prepare('SELECT * FROM pages WHERE site=? AND path=?').get(req.site.id, String(req.query.path || ''));
  if (!p) return res.status(404).json({ error: 'Сторінку не знайдено' });
  const d = J(p.data, {});
  res.json({ path: p.path, lang: p.lang, type: p.type, title: p.title, description: p.description, keywords: p.keywords, h1: p.h1, body_html: p.body_html, robots: p.robots, published: p.published, cover: d.cover || '', thumb: d.thumb || '', date: d.date || '' });
});
router.put('/api/page', auth, (req, res) => {
  const site = req.site, b = req.body || {};
  const p = db.prepare('SELECT * FROM pages WHERE site=? AND path=?').get(site.id, String(b.path || ''));
  if (!p || p.type === 'product') return res.status(404).json({ error: 'Сторінку не знайдено' });
  const d = J(p.data, {});
  if ('cover' in b) d.cover = String(b.cover || '');
  if ('thumb' in b) d.thumb = String(b.thumb || '');
  p.data = JSON.stringify(d);
  savePage(site, p, b, null);
  if (p.type === 'category' && 'h1' in b) {
    // назва розділу в крихтах самого розділу
    const bc = J(p.breadcrumbs, []); if (bc.length) { bc[bc.length - 1].name = String(b.h1); db.prepare('UPDATE pages SET breadcrumbs=? WHERE site=? AND path=?').run(JSON.stringify(bc), site.id, p.path); }
  }
  res.json({ ok: true });
});

// ---------- промокоди ----------
router.get('/api/promo', auth, (req, res) => res.json(db.prepare('SELECT code, percent, active, expires FROM promo_codes WHERE site=? ORDER BY active DESC, code').all(req.site.id)));
router.post('/api/promo', auth, (req, res) => {
  const b = req.body || {}, code = String(b.code || '').trim().toUpperCase(), pct = Math.round(Number(b.percent));
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return res.status(400).json({ error: 'Код: латиниця і цифри, 3-30 символів' });
  if (!(pct >= 1 && pct <= 90)) return res.status(400).json({ error: 'Знижка від 1 до 90%' });
  const exp = b.expires && /^\d{4}-\d{2}-\d{2}$/.test(b.expires) ? b.expires : null;
  db.prepare('INSERT INTO promo_codes(site,code,percent,active,expires) VALUES(?,?,?,?,?) ON CONFLICT(site,code) DO UPDATE SET percent=excluded.percent, active=excluded.active, expires=excluded.expires').run(req.site.id, code, pct, b.active === false ? 0 : 1, exp);
  res.json({ ok: true });
});
router.delete('/api/promo/:code', auth, (req, res) => { db.prepare('DELETE FROM promo_codes WHERE site=? AND code=?').run(req.site.id, req.params.code); res.json({ ok: true }); });

// ---------- відгуки ----------
router.get('/api/reviews', auth, (req, res) => {
  const q = req.query.sku === 'store' ? ' AND r.sku IS NULL' : req.query.sku ? ' AND r.sku=?' : '';
  const args = [req.site.id]; if (req.query.sku && req.query.sku !== 'store') args.push(req.query.sku);
  res.json(db.prepare(`SELECT r.id, r.sku, r.author, r.rating, r.text, r.created_at, r.approved, p.name_uk AS product FROM reviews r LEFT JOIN products p ON p.site=r.site AND p.sku=r.sku WHERE r.site=?${q} ORDER BY r.created_at DESC LIMIT 500`).all(...args));
});
router.patch('/api/reviews/:id', auth, (req, res) => {
  const b = req.body || {}, set = {};
  if ('approved' in b) set.approved = b.approved ? 1 : 0;
  if ('text' in b) set.text = String(b.text);
  if ('author' in b) set.author = String(b.author);
  if ('rating' in b) set.rating = Math.min(5, Math.max(1, Math.round(Number(b.rating) || 5)));
  const k = Object.keys(set); if (!k.length) return res.status(400).json({ error: 'nothing' });
  db.prepare(`UPDATE reviews SET ${k.map((x) => x + '=?').join(',')} WHERE site=? AND id=?`).run(...k.map((x) => set[x]), req.site.id, +req.params.id);
  res.json({ ok: true });
});
router.post('/api/reviews', auth, (req, res) => {
  const b = req.body || {};
  if (!String(b.author || '').trim() || !String(b.text || '').trim()) return res.status(400).json({ error: "Потрібні ім'я і текст" });
  const sku = b.sku && b.sku !== 'store' ? String(b.sku) : null;
  const r = db.prepare('INSERT INTO reviews(site,sku,lang,author,rating,text,created_at,approved) VALUES(?,?,?,?,?,?,?,1)').run(req.site.id, sku, 'uk', String(b.author).trim(), Math.min(5, Math.max(1, Math.round(Number(b.rating) || 5))), String(b.text).trim(), new Date().toISOString());
  res.json({ ok: true, id: r.lastInsertRowid });
});
router.delete('/api/reviews/:id', auth, (req, res) => { db.prepare('DELETE FROM reviews WHERE site=? AND id=?').run(req.site.id, +req.params.id); res.json({ ok: true }); });

// ---------- картинки: тіло запиту = файл (до 8 МБ) ----------
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };
router.post('/api/upload', auth, express.raw({ type: Object.keys(EXT), limit: '8mb' }), (req, res) => {
  const ext = EXT[(req.get('Content-Type') || '').split(';')[0]];
  if (!ext || !Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Потрібна картинка JPG, PNG, WEBP, GIF або SVG' });
  const base = String(req.query.name || 'img').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'img';
  const d = new Date(), rel = `/content/uploads/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${base}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
  const f = path.join(DIR, 'media', req.site.id, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, req.body);
  res.json({ url: rel });
});

// ---------- сторінка адмінки ----------
// IndexNow: Bing та інші пошуковики дізнаються про зміну ціни/наявності за хвилини (лише бойовий режим)
function indexNow(site, sku) {
  if (process.env.SHOP_LIVE !== '1' || site.staging) return;
  let key = kvGet('indexnow:key');
  if (!key) { key = crypto.randomBytes(16).toString('hex'); kvSet('indexnow:key', key); }
  const urls = db.prepare("SELECT path FROM pages WHERE site=? AND sku=? AND type='product' AND published=1").all(site.id, sku).map((r) => `https://${site.domain}${r.path}`);
  if (!urls.length) return;
  fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ host: site.domain, key, keyLocation: `https://${site.domain}/${key}.txt`, urlList: urls }) }).catch(() => {});
}

// ---------- налаштування: оплата, апсел, листи ----------
const settings = require('./settings');
const pay = require('./pay');
router.get('/api/settings', auth, (req, res) => {
  const tok = settings.monoToken(req.site.id);
  const st = settings.get(req.site.id);
  res.json({ ...st, ga4Secret: st.ga4Secret ? '••••' + st.ga4Secret.slice(-3) : '', mono: { set: !!tok, tail: tok ? tok.slice(-4) : '', info: J(kvGet('mono:info:' + req.site.id), null) }, fopDefault: req.site.cfg.fopInfo || null, live: process.env.SHOP_LIVE === '1', ads: (() => { const A = require('./adsconv'), k = A.key(), a = A.auth(), b = `https://${req.site.domain}/ads/`; return { conv: b + 'conv/' + k + '.csv', adj: b + 'adj/' + k + '.csv', user: a.user, pass: a.pass }; })() });
});
router.put('/api/settings', auth, (req, res) => {
  const b = { ...(req.body || {}) };
  if (typeof b.ga4Secret === 'string' && b.ga4Secret.startsWith('••••')) delete b.ga4Secret;
  for (const k of ['upsellPercent', 'upsellHours', 'nextPromoPercent', 'nextPromoDays', 'subDiscount', 'expiryDays', 'cartMailMinutes', 'reviewMailHours']) if (k in b) b[k] = Math.max(0, Math.min(k.endsWith('Hours') || k.endsWith('Days') || k.endsWith('Minutes') ? 10000 : 90, parseInt(b[k], 10) || 0));
  res.json(settings.set(req.site.id, b));
});
// Токен MonoPay: перевіряємо в mono (дані мерчанта, без платежів) і лише тоді зберігаємо. Назад не віддаємо.
router.put('/api/mono-token', auth, async (req, res) => {
  const token = String((req.body || {}).token || '').trim();
  if (!token) { settings.setMonoToken(req.site.id, ''); kvDel('mono:info:' + req.site.id); return res.json({ ok: true, removed: true }); }
  if (!/^[A-Za-z0-9_-]{20,120}$/.test(token)) return res.status(400).json({ error: 'Схоже, це не токен: скопіюйте його повністю з кабінету mono' });
  try {
    const info = await pay.merchantDetails(token);
    settings.setMonoToken(req.site.id, token);
    const keep = { merchantName: info.merchantName, merchantId: info.merchantId, edrpou: info.edrpou, at: Date.now() };
    kvSet('mono:info:' + req.site.id, JSON.stringify(keep));
    res.json({ ok: true, info: keep });
  } catch (e) { res.status(400).json({ error: 'mono не прийняв токен: ' + e.message }); }
});
router.post('/api/mono-check', auth, async (req, res) => {
  const tok = settings.monoToken(req.site.id);
  if (!tok) return res.status(400).json({ error: 'Токен ще не введено' });
  try { const info = await pay.merchantDetails(tok); res.json({ ok: true, info: { merchantName: info.merchantName, merchantId: info.merchantId } }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

router.get('/api/mails', auth, (req, res) => {
  const list = db.prepare('SELECT id, kind, ref, email, subject, status, error, created_at FROM mail_log WHERE site=? ORDER BY id DESC LIMIT 200').all(req.site.id);
  const stats = db.prepare('SELECT kind, status, count(*) n FROM mail_log WHERE site=? GROUP BY 1,2').all(req.site.id);
  res.json({ list, stats, carts: db.prepare('SELECT count(*) n FROM carts WHERE site=? AND recovered IS NULL').get(req.site.id).n, watch: db.prepare('SELECT count(*) n FROM stock_watch WHERE site=? AND notified_at IS NULL').get(req.site.id).n });
});
router.get('/api/mails/:id', auth, (req, res) => {
  const m = db.prepare('SELECT html FROM mail_log WHERE site=? AND id=?').get(req.site.id, +req.params.id);
  if (!m) return res.status(404).end();
  res.set('Content-Security-Policy', "default-src 'none'; img-src * data:; style-src 'unsafe-inline'").type('html').send(m.html);
});
// Зразки листів для перегляду (на тестовому замовленні), нічого не надсилає
// Ручний список листа «Усе запрацювало?»: [{n, at}] (at - мс), відправка лише 10-20 за Києвом, коли увімкнено mails.review і бойові листи
router.get('/api/review-queue', auth, (req, res) => res.json(J(kvGet('review:queue:' + req.site.id), [])));
router.put('/api/review-queue', auth, (req, res) => {
  const q = (Array.isArray(req.body) ? req.body : []).map((x) => ({ n: parseInt(x.n, 10), at: Number(x.at) || Date.now() })).filter((x) => x.n > 0).slice(0, 200);
  db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run('review:queue:' + req.site.id, JSON.stringify(q));
  res.json({ ok: true, n: q.length });
});
// Кандидати для ручного списку: оплачені за N днів + чому варто/не варто писати
router.get('/api/review-candidates', auth, async (req, res) => {
  const mail = require('./mail'), now = Date.now(), days = Math.min(14, +req.query.days || 7);
  const rows = db.prepare("SELECT number, created_at, paid_at, status, name, email, phone, items, mailed, upsell_of FROM orders WHERE site=? AND status IN ('paid','issued') AND paid_at>? ORDER BY paid_at").all(req.site.id, now - days * 864e5);
  const out = [];
  for (const o of rows) { const m = J(o.mailed, {}); out.push({ number: o.number, paid_at: o.paid_at, name: o.name, email: o.email, phone: o.phone, items: J(o.items, []).map((i) => i.title), upsell_of: o.upsell_of, reviewed: !!m.reviewed, sent: !!db.prepare("SELECT 1 FROM mail_log WHERE site=? AND kind='review' AND ref=? AND status='sent'").get(req.site.id, String(o.number)), skip: await mail.reviewSkip(req.site, o, now) }); }
  res.json(out);
});
router.get('/api/mail-preview/:kind', auth, (req, res) => {
  const mail = require('./mail');
  const site = req.site, base = `https://${site.domain}`;
  const samples = {
    cart: '<p>Вітаю, Олено!</p><p>Ви почали оформлювати замовлення, але не завершили його. Товари чекають у кошику:</p><ul><li>Windows 11 Pro - ключ активації (1 ПК, безстроково) - 469 грн</li></ul><p>Після оплати ключ приходить на пошту автоматично, зазвичай за кілька хвилин.</p><p><a href="' + base + '/cart/" style="background:#534ab7;color:#fff;padding:13px 26px;border-radius:8px;text-decoration:none;font-weight:bold">Завершити замовлення</a></p>',
    review: '<p>Вітаю, Олено!</p><p>Дякуємо за замовлення №3100. Підкажіть, будь ласка, чи все вдалося з активацією? Оцініть покупку - це займе 10 секунд:</p><p style="font-size:30px;color:#f5a623">★★★★★</p><p style="background:#f0eefc;border-radius:8px;padding:14px">Ваш особистий промокод на наступну покупку: <b>SK4F2A9C</b> (−7%, діє 60 днів).</p>',
    expiry: '<p>Вітаю, Олено!</p><p>Нагадуємо: 28 грудня закінчується строк дії товару із замовлення №3100:</p><ul><li>ESET Home Security Essential - ключ активації (12 місяців, 1 ПК)</li></ul><p>Щоб не залишитися без захисту, продовжте заздалегідь - з вашим промокодом <b>SK4F2A9C</b> буде на 7% дешевше.</p>',
    stock: '<p>Вітаю!</p><p>Товар, на який ви підписалися, знову в наявності:</p><p><b>Disney+ Premium - готовий акаунт (3 місяці)</b> - 899 грн</p>',
  };
  if (!samples[req.params.kind]) return res.status(404).end();
  if (req.params.kind === 'review') return res.set('Content-Security-Policy', "default-src 'none'; img-src * data:; style-src 'unsafe-inline'").type('html').send(mail.reviewHtml(site, { number: 3143, token: 'preview', name: 'Олена', email: 'client@example.com', items: JSON.stringify([{ article: 'win11pro', title: 'Windows 11 Pro' }]) }));
  res.set('Content-Security-Policy', "default-src 'none'; img-src * data:; style-src 'unsafe-inline'").type('html').send(mail.layout(site, 'client@example.com', samples[req.params.kind]));
});
router.get('/api/subscriptions', auth, (req, res) => res.json(db.prepare('SELECT * FROM subscriptions WHERE site=? ORDER BY created_at DESC LIMIT 200').all(req.site.id)));
router.get('/api/speed', auth, (req, res) => {
  const since = Date.now() - 7 * 864e5;
  const rows = db.prepare('SELECT metric, device, value FROM rum WHERE site=? AND at>? ORDER BY metric, device, value').all(req.site.id, since);
  const g = {};
  for (const r of rows) (g[r.metric + '|' + r.device] ||= []).push(r.value);
  res.json(Object.entries(g).map(([k, v]) => { const [metric, device] = k.split('|'); return { metric, device, n: v.length, p75: v[Math.floor(v.length * 0.75)] }; }));
});
// воронка по годинах: унікальні вкладки на крок, пристрій, реклама; ?since=мс
router.get('/api/funnel', auth, (req, res) => {
  const since = +req.query.since || Date.now() - 864e5;
  res.json({
    steps: db.prepare("SELECT strftime('%Y-%m-%d %H', at/1000, 'unixepoch', '+2 hours') h, step, device, ad, COUNT(DISTINCT s) n FROM fn WHERE site=? AND at>? GROUP BY h, step, device, ad ORDER BY h").all(req.site.id, since),
    invalid: db.prepare("SELECT x, device, COUNT(*) n FROM fn WHERE site=? AND at>? AND step IN ('inv','err') GROUP BY x, device ORDER BY n DESC LIMIT 30").all(req.site.id, since),
    orders: db.prepare("SELECT strftime('%Y-%m-%d %H', created_at/1000, 'unixepoch', '+2 hours') h, COUNT(*) n, SUM(paid_at IS NOT NULL) paid FROM orders WHERE site=? AND created_at>? GROUP BY h ORDER BY h").all(req.site.id, since),
  });
});
// 1.01 (Вадим: ROAS у звіті має рахуватись сам): мітки кампаній і час оплати; ?since=<мс> і ?limit= (до 5000) для звіту за дні з 22.12
router.get('/api/orders-local', auth, (req, res) => {
  const since = +req.query.since || 0, limit = Math.min(5000, Math.max(1, +req.query.limit || (since ? 5000 : 100)));
  const rows = db.prepare('SELECT number, created_at, status, amount, payment_method, email, channel, upsell_of, sub_id, next_promo, paid_at, utm, gclid FROM orders WHERE site=? AND created_at>=? ORDER BY number DESC LIMIT ?').all(req.site.id, since, limit);
  res.json(rows.map(({ utm, gclid, ...o }) => {
    let u = {}; try { u = JSON.parse(utm || '{}') || {}; } catch {}
    return { ...o, utm_source: u.utm_source || null, utm_medium: u.utm_medium || null, utm_campaign: u.utm_campaign || null, utm_id: u.utm_id || null, utm_term: u.utm_term || null,
      gclid: !!gclid, gbraid: !!u.gbraid, wbraid: !!u.wbraid };
  }));
});
// Лише на тестовому магазині: позначити тестове замовлення оплаченим/виданим, щоб перевірити «Дякую»
router.post('/api/test-order/:n', auth, (req, res) => {
  if (process.env.SHOP_LIVE === '1') return res.status(403).json({ error: 'Лише в тестовому режимі' });
  const b = req.body || {};
  const status = ['awaiting_payment', 'paid', 'issued'].includes(b.status) ? b.status : 'paid';
  const d = status === 'issued' ? JSON.stringify({ found: true, paid: true, issued: true, keys: b.keys || 'XXXXX-XXXXX-XXXXX-XXXXX-TEST1', at: Date.now() }) : null;
  const r = db.prepare('UPDATE orders SET status=?, paid_at=CASE WHEN ?=\'awaiting_payment\' THEN NULL ELSE COALESCE(paid_at, ?) END, delivery=? WHERE site=? AND number=?').run(status, status, Date.now(), d, req.site.id, +req.params.n);
  res.json({ changed: r.changes });
});

router.get(['/', '/index.html'], (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'admin', 'index.html')));
router.use('/static', express.static(path.join(__dirname, '..', 'public', 'admin'), { maxAge: 0 }));

module.exports = router;
