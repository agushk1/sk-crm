// Фізичні товари (косметика Girl hour і майбутні магазини з доставкою).
// Вмикається лише для сайтів з cfg.physical = true: SK і BK (ключі) цей модуль пропускає через next().
// Тут: залишки в штуках, кошик з доставкою Новою Поштою / самовивозом, післяплата або картка (MonoPay),
// безкоштовна доставка від суми, подарунок від суми, фільтри розділів, сторінки брендів, свій вигляд сайту,
// замовлення й залишки для оператора (/admin/goods/). Бот автовидачі ключів і CRM Smart Keys ці замовлення не отримують.
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { db, J } = require('../db');
const np = require('./np');
const V = require('./render');

// ---------- міграції (лише нові колонки, старі не чіпаємо) ----------
function addCol(table, col, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
addCol('products', 'stock', 'INTEGER');        // залишок у штуках; NULL = не рахуємо (ключі SK/BK)
addCol('products', 'attrs', 'TEXT');           // JSON характеристик для фільтрів: {"Тип шкіри":["Суха"], "Країна":"Корея"}
addCol('products', 'cats', 'TEXT');            // JSON додаткових розділів: ["/momenty/zyma/", "/komponenty/centella/"]
addCol('products', 'weight_g', 'INTEGER');     // вага для ТТН
addCol('products', 'barcode', 'TEXT');         // штрихкод для звірки з прайсом постачальника
addCol('orders', 'ship', 'TEXT');              // JSON доставки: {method, city, cityRef, wh, whRef, address}
addCol('orders', 'ttn', 'TEXT');
addCol('orders', 'ship_status', 'TEXT');
addCol('orders', 'stock_back', 'INTEGER');     // 1 = залишки повернуто після скасування
addCol('orders', 'notified', "TEXT NOT NULL DEFAULT '{}'"); // які сповіщення оператору вже пішли
addCol('orders', 'extra', 'TEXT');             // JSON: пробники під тип шкіри, «не дзвонити», подарунок

const DEF = {
  freeFrom: 1000,                       // безкоштовна доставка від суми (після знижки)
  methods: ['np_branch', 'np_postomat', 'np_courier', 'pickup'],
  pay: ['cod', 'mono'],                 // mono показується лише коли є токен мерчанта
  pickup: { uk: 'Самовивіз', ru: 'Самовывоз' },
  gifts: [],                            // [{ from: 1500, sku: 'gift-mask', uk: 'Маска в подарунок', ru: '...' }]
  samples: true,                        // вибір типу шкіри для пробників
};
const cfgOf = (site) => ({ ...DEF, ...(site.cfg.goods || {}) });
const isGoods = (req) => !!(req.site && req.site.cfg && req.site.cfg.physical);

// ---------- каталог ----------
// Дерево розділів з cfg.catalog (будь-яка глибина): шлях -> вузол і всі нащадки
function tree(site) {
  const byPath = {};
  const walk = (list, parent) => (list || []).forEach((c) => { byPath[c.path] = { ...c, parent }; walk(c.children, c.path); });
  walk(site.cfg.catalog, null);
  walk(site.cfg.collections, null);
  return byPath;
}
function descendants(site, p) {
  const t = tree(site), out = new Set([p]);
  const add = (node) => (node && node.children || []).forEach((c) => { out.add(c.path); add(t[c.path]); });
  add(t[p]);
  return out;
}

const prodQ = `SELECT p.*, pg.path FROM products p JOIN pages pg ON pg.site=p.site AND pg.sku=p.sku AND pg.type='product' AND pg.lang=? AND pg.published=1 WHERE p.site=?`;
const named = (p, lang) => ({ ...p, name: (lang === 'ru' ? p.name_ru : p.name_uk) || p.name_uk, attrs: J(p.attrs, {}), cats: J(p.cats, []), avail: avail(p) });
const avail = (p) => (p.stock == null ? (p.in_stock ? 99 : 0) : Math.max(0, p.stock));
function allProducts(site, lang) { return db.prepare(prodQ + ' ORDER BY p.in_stock DESC, p.updated_at DESC').all(lang, site.id).map((p) => named(p, lang)); }
function productRow(site, sku, lang) {
  const p = db.prepare(prodQ + ' AND p.sku=?').get(lang, site.id, sku);
  return p ? named(p, lang) : null;
}

// Товари сторінки: розділ (з підрозділами і додатковими розділами товару), бренд або правило (ціна до N)
function productsFor(site, page, lang) {
  const d = J(page.data, {});
  const base = V.langPath(page.path, 'uk');
  let list = allProducts(site, lang);
  if (d.brand) return list.filter((p) => (p.brand || '').toLowerCase() === d.brand.toLowerCase());
  if (d.rule) {
    if (d.rule.maxPrice) list = list.filter((p) => p.price <= d.rule.maxPrice);
    if (d.rule.sticker) list = list.filter((p) => J(p.stickers, []).includes(d.rule.sticker));
    if (d.rule.country) list = list.filter((p) => [].concat(p.attrs['Країна'] || []).includes(d.rule.country));
    return list;
  }
  if (Array.isArray(d.products) && d.products.length) { const set = new Set(d.products); return list.filter((p) => set.has(p.sku)); }
  const ds = descendants(site, base);
  return list.filter((p) => ds.has(p.category_path) || p.cats.some((c) => ds.has(c)));
}

// Фільтри: ?f=Бренд:SKIN1004|Anua;Тип шкіри:Суха & ?price=100-500
const FKEY_BRAND = { uk: 'Бренд', ru: 'Бренд' };
function parseF(q) {
  const out = {};
  String(q || '').split(';').filter(Boolean).forEach((part) => { const i = part.indexOf(':'); if (i > 0) out[part.slice(0, i)] = part.slice(i + 1).split('|').filter(Boolean); });
  return out;
}
const valsOf = (p, k) => (k === 'Бренд' ? [p.brand].filter(Boolean) : [].concat(p.attrs[k] || []).map(String));
function facets(site, list, sel) {
  const keys = ['Бренд', ...(site.cfg.filters || [])];
  const res = [];
  for (const k of keys) {
    // лічильник значення - з урахуванням інших обраних фільтрів (як на маркетплейсах)
    const others = applyF(list, Object.fromEntries(Object.entries(sel).filter(([kk]) => kk !== k)));
    const cnt = {};
    for (const p of others) for (const v of valsOf(p, k)) cnt[v] = (cnt[v] || 0) + 1;
    const vals = Object.entries(cnt).sort((a, b) => a[0].localeCompare(b[0], 'uk'));
    if (vals.length > 1 || (sel[k] || []).length) res.push({ key: k, vals: vals.map(([v, n]) => ({ v, n, on: (sel[k] || []).includes(v) })) });
  }
  return res;
}
function applyF(list, sel) {
  return list.filter((p) => Object.entries(sel).every(([k, vs]) => !vs.length || valsOf(p, k).some((v) => vs.includes(v))));
}

// ---------- кошик ----------
function promoFor(site, code, email, sum) {
  if (!code) return { discount: 0 };
  const pc = db.prepare("SELECT * FROM promo_codes WHERE site=? AND code=? COLLATE NOCASE AND active=1 AND (expires IS NULL OR expires >= date('now','localtime'))").get(site.id, String(code).trim());
  if (!pc) return { discount: 0, err: 'unknown' };
  if (pc.max_uses && pc.uses >= pc.max_uses) return { discount: 0, err: 'limit' };
  if (pc.email && (!email || pc.email.toLowerCase() !== String(email).trim().toLowerCase())) return { discount: 0, err: 'email' };
  return { code: pc.code, discount: Math.floor((sum * pc.percent) / 100) };
}
function priceGoods(site, b) {
  const lang = b.lang === 'ru' ? 'ru' : 'uk';
  const G = cfgOf(site);
  const lines = [], gone = [];
  const seen = new Map();
  for (const it of (b.items || []).slice(0, 60)) { const s = String(it.sku || ''); seen.set(s, (seen.get(s) || 0) + (parseInt(it.qty, 10) || 1)); }
  for (const [sku, want] of seen) {
    const p = productRow(site, sku, lang);
    if (!p || p.avail <= 0) { gone.push(sku); continue; }
    const qty = Math.max(1, Math.min(99, want, p.avail));
    lines.push({ article: p.sku, title: p.name, brand: p.brand || '', qty, price: p.price, old: p.old_price || null, path: p.path, image: J(p.images, [])[0] || '', limited: want > p.avail ? p.avail : 0 });
  }
  const sum = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const pr = promoFor(site, b.promo, b.email, sum);
  const total = sum - pr.discount;
  // подарунок від суми: найбільший доступний поріг
  const gifts = (G.gifts || []).filter((g) => productRow(site, g.sku, lang)).sort((a, b2) => a.from - b2.from);
  const got = gifts.filter((g) => total >= g.from).pop();
  const nextGift = gifts.find((g) => total < g.from);
  const gift = got ? { sku: got.sku, title: got[lang] || got.uk || productRow(site, got.sku, lang).name, image: J(productRow(site, got.sku, lang).images, [])[0] || '' } : null;
  const method = G.methods.includes(b.method) ? b.method : null;
  const free = total >= G.freeFrom;
  const ship = method === 'pickup' ? 0 : free ? 0 : null; // null = за тарифами перевізника, платить отримувач
  return {
    lines, gone, sum, discount: pr.discount, promo: pr.code || null, promoErr: b.promo && pr.err ? pr.err : null, total,
    freeFrom: G.freeFrom, freeLeft: Math.max(0, G.freeFrom - total), ship, gift,
    nextGift: nextGift ? { left: nextGift.from - total, title: nextGift[lang] || nextGift.uk } : null,
  };
}

// ---------- номер і створення замовлення ----------
const nextNumber = (siteId, start) => {
  const k = 'order_seq_' + siteId;
  const cur = db.prepare('SELECT v FROM kv WHERE k=?').get(k);
  let n = (cur ? Number(cur.v) : Math.max(db.prepare('SELECT MAX(number) m FROM orders WHERE site=?').get(siteId).m || 0, start || 0)) + 1;
  const busy = db.prepare('SELECT 1 FROM orders WHERE site=? AND number=?');
  while (busy.get(siteId, n)) n++;
  db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(n));
  return n;
};
class OutOfStock extends Error {}
// Списання залишку і запис замовлення - одна транзакція: двоє покупців не куплять останню штуку разом
const takeStock = db.prepare('UPDATE products SET stock=stock-?, in_stock=CASE WHEN stock-?>0 THEN 1 ELSE 0 END, updated_at=? WHERE site=? AND sku=? AND stock IS NOT NULL AND stock>=?');
const hasStockCol = db.prepare('SELECT stock FROM products WHERE site=? AND sku=?');
const createOrder = db.transaction((site, o, lines) => {
  for (const l of lines) {
    const row = hasStockCol.get(site.id, l.article);
    if (row && row.stock != null && !takeStock.run(l.qty, l.qty, Date.now(), site.id, l.article, l.qty).changes) throw new OutOfStock(l.title);
  }
  o.number = nextNumber(site.id, site.cfg.orderStart || 0);
  db.prepare(`INSERT INTO orders (site,number,created_at,status,amount,discount,promo_code,payment_method,name,email,phone,comment,lang,items,utm,gclid,referrer,landing_page,token,channel,ship,extra)
    VALUES (@site,@number,@created_at,@status,@amount,@discount,@promo_code,@payment_method,@name,@email,@phone,@comment,@lang,@items,@utm,@gclid,@referrer,@landing_page,@token,@channel,@ship,@extra)`).run(o);
  if (o.promo_code) db.prepare('UPDATE promo_codes SET uses=uses+1 WHERE site=? AND code=?').run(site.id, o.promo_code);
  return o.number;
});
// Скасування: повертаємо залишки один раз
const restoreStock = db.transaction((siteId, number) => {
  const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(siteId, number);
  if (!o || o.stock_back) return false;
  for (const i of J(o.items, [])) if (!i.gift || true) db.prepare('UPDATE products SET stock=stock+?, in_stock=1, updated_at=? WHERE site=? AND sku=? AND stock IS NOT NULL').run(i.qty, Date.now(), siteId, i.article);
  db.prepare('UPDATE orders SET stock_back=1 WHERE site=? AND number=?').run(siteId, number);
  return true;
});

const phoneUA = (s) => { const d = String(s || '').replace(/\D/g, ''); const n = d.length === 9 ? '380' + d : d.length === 10 && d[0] === '0' ? '38' + d : d; return /^380\d{9}$/.test(n) ? '+' + n : null; };
const SHIP_T = {
  np_branch: { uk: 'Нова Пошта, відділення', ru: 'Новая Почта, отделение' },
  np_postomat: { uk: 'Нова Пошта, поштомат', ru: 'Новая Почта, почтомат' },
  np_courier: { uk: 'Нова Пошта, курʼєр', ru: 'Новая Почта, курьер' },
  ukrposhta: { uk: 'Укрпошта', ru: 'Укрпочта' },
  pickup: { uk: 'Самовивіз', ru: 'Самовывоз' },
};
const PAY_T = { cod: { uk: 'Оплата при отриманні', ru: 'Оплата при получении' }, mono: { uk: 'Карткою онлайн', ru: 'Картой онлайн' } };
const STATUS_T = { new: 'Нове', awaiting_payment: 'Очікує оплату', paid: 'Оплачено', confirmed: 'Підтверджено', shipped: 'Відправлено', delivered: 'Отримано', returned: 'Повернення', cancelled: 'Скасовано', refunded: 'Кошти повернуто' };

// ---------- сповіщення оператору в Telegram (бот і чат задаються в /admin/goods/) ----------
async function notify(site, text) {
  const t = J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:tg:' + site.id) || {}).v, null);
  if (!t || !t.token || !t.chat || process.env.SHOP_LIVE !== '1') return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${t.token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: t.chat, text, disable_web_page_preview: true }), signal: AbortSignal.timeout(10000) });
    return r.ok;
  } catch (e) { console.error('goods tg', e.message); return false; }
}
function orderText(site, o, head) {
  const s = J(o.ship, {}), items = J(o.items, []);
  return `${head} №${o.number} · ${site.name}\n${items.map((i) => `• ${i.title}${i.qty > 1 ? ' × ' + i.qty : ''}${i.gift ? ' (подарунок)' : ''}`).join('\n')}\nРазом: ${o.amount} грн · ${(PAY_T[o.payment_method] || {}).uk || o.payment_method}\n${o.name}, ${o.phone}${o.email ? ', ' + o.email : ''}\n${(SHIP_T[s.method] || {}).uk || ''}: ${[s.city, s.wh || s.address].filter(Boolean).join(', ')}${J(o.extra, {}).skin ? `\nПробники: ${J(o.extra, {}).skin}` : ''}${J(o.extra, {}).noCall ? '\nНе дзвонити' : ''}${o.comment ? '\nКоментар: ' + o.comment : ''}\nhttps://${site.domain}/admin/goods/#${o.number}`;
}
function markNotified(site, o, k) { const n = J(o.notified, {}); n[k] = Date.now(); db.prepare('UPDATE orders SET notified=? WHERE site=? AND number=?').run(JSON.stringify(n), site.id, o.number); }

// ---------- адмін-доступ: той самий вхід, що й /admin/ (сесія або X-Admin-Key) ----------
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
function adminOk(req) {
  const key = req.get('X-Admin-Key') || '';
  if (key) {
    const h = sha(key);
    let file = {}; try { file = require('../../admin-auth.json'); } catch {}
    if (h === process.env.ADMIN_KEY_SHA256 || h === file.apiKeySha256) return true;
  }
  const m = (req.get('Cookie') || '').match(/(?:^|;\s*)shop_admin=([A-Za-z0-9_-]+)/);
  if (!m) return false;
  const s = J((db.prepare('SELECT v FROM kv WHERE k=?').get('sess:' + sha(m[1])) || {}).v, null);
  return !!(s && s.exp > Date.now());
}

module.exports = function goods(app, C) {
  const sitesById = () => C.sites().byId;
  const only = (fn) => (req, res, next) => (isGoods(req) ? fn(req, res, next) : next());

  // ---------- API кошика й оформлення ----------
  app.post('/api/cart', only((req, res) => res.json(priceGoods(req.site, req.body || {}))));
  app.get('/api/products', only((req, res) => {
    const lang = req.query.lang === 'ru' ? 'ru' : 'uk';
    res.json(String(req.query.skus || '').split(',').filter(Boolean).slice(0, 50).map((s) => productRow(req.site, s, lang)).filter(Boolean).map((p) => ({ sku: p.sku, name: p.name, brand: p.brand, price: p.price, path: p.path, image: J(p.images, [])[0], in_stock: p.avail > 0 })));
  }));
  app.get('/api/np/cities', only(async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 60);
    if (q.length < 2) return res.json([]);
    try { res.json(await np.cities(req.site.id, q)); } catch (e) { console.error(e.message); res.status(503).json({ error: 'np' }); }
  }));
  app.get('/api/np/warehouses', only(async (req, res) => {
    const ref = String(req.query.city || '');
    if (!/^[0-9a-f-]{36}$/i.test(ref)) return res.json([]);
    try { res.json(await np.warehouses(req.site.id, ref, String(req.query.q || '').slice(0, 40), req.query.type === 'postomat' ? 'postomat' : 'branch')); } catch (e) { console.error(e.message); res.status(503).json({ error: 'np' }); }
  }));

  app.post('/api/checkout', only(async (req, res) => {
    const site = req.site, b = req.body || {}, G = cfgOf(site);
    const lang = b.lang === 'ru' ? 'ru' : 'uk', ru = lang === 'ru';
    const err = (uk, r) => res.status(400).json({ error: ru ? r : uk });
    const last = String(b.last || '').trim().slice(0, 60), first = String(b.first || '').trim().slice(0, 60);
    if (!last || !first) return err('Вкажіть прізвище та імʼя отримувача', 'Укажите фамилию и имя получателя');
    const phone = phoneUA(b.phone);
    if (!phone) return err('Перевірте номер телефону', 'Проверьте номер телефона');
    const email = String(b.email || '').trim().slice(0, 120);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err('Перевірте e-mail', 'Проверьте e-mail');
    const s = b.ship || {};
    if (!G.methods.includes(s.method)) return err('Оберіть спосіб доставки', 'Выберите способ доставки');
    const ship = { method: s.method };
    if (s.method !== 'pickup') {
      ship.city = String(s.city || '').trim().slice(0, 120); ship.cityRef = /^[0-9a-f-]{36}$/i.test(s.cityRef || '') ? s.cityRef : '';
      if (!ship.city) return err('Вкажіть місто', 'Укажите город');
      if (s.method === 'np_courier' || s.method === 'ukrposhta') { ship.address = String(s.address || '').trim().slice(0, 200); if (!ship.address) return err('Вкажіть адресу доставки', 'Укажите адрес доставки'); }
      else { ship.wh = String(s.wh || '').trim().slice(0, 200); ship.whRef = /^[0-9a-f-]{36}$/i.test(s.whRef || '') ? s.whRef : ''; if (!ship.wh) return err(s.method === 'np_postomat' ? 'Оберіть поштомат' : 'Оберіть відділення', s.method === 'np_postomat' ? 'Выберите почтомат' : 'Выберите отделение'); }
    }
    const canMono = G.pay.includes('mono') && !!require('../settings').monoToken(site.id);
    const method = b.pay === 'mono' && canMono ? 'mono' : 'cod';
    if (method === 'cod' && !G.pay.includes('cod')) return err('Оберіть оплату', 'Выберите оплату');
    const c = priceGoods(site, { ...b, method: s.method, email });
    if (!c.lines.length) return err('Кошик порожній або товару вже немає', 'Корзина пуста или товара уже нет');
    const lines = c.lines.map(({ article, title, qty, price }) => ({ article, title, qty, price }));
    if (c.gift) lines.push({ article: c.gift.sku, title: c.gift.title, qty: 1, price: 0, gift: 1 });
    const o = {
      site: site.id, created_at: Date.now(), status: method === 'mono' ? 'awaiting_payment' : 'new', amount: c.total, discount: c.discount, promo_code: c.promo,
      payment_method: method, name: `${last} ${first}`, email, phone, comment: String(b.comment || '').slice(0, 1000), lang, items: JSON.stringify(lines),
      utm: JSON.stringify(b.utm || {}), gclid: b.gclid || null, referrer: String(b.referrer || '').slice(0, 500), landing_page: String(b.landing || '').slice(0, 500),
      token: crypto.randomBytes(12).toString('hex'), channel: 'delivery', ship: JSON.stringify({ ...ship, cost: c.ship }),
      extra: JSON.stringify({ skin: String(b.skin || '').slice(0, 60) || undefined, noCall: !!b.noCall || undefined, middle: String(b.middle || '').slice(0, 60) || undefined }),
    };
    try { createOrder(site, o, lines); }
    catch (e) { if (e instanceof OutOfStock) return err(`«${e.message}» щойно закінчився, оновіть кошик`, `«${e.message}» только что закончился, обновите корзину`); throw e; }
    const base = `https://${req.hostname}`;
    let redirect = `${base}${ru ? '/ru' : ''}/order/${o.number}/${o.token}/`;
    if (method === 'mono') {
      try {
        const inv = await require('../pay').createInvoice(site, o, base);
        db.prepare('UPDATE orders SET mono_invoice_id=? WHERE site=? AND number=?').run(inv.invoiceId, site.id, o.number);
        redirect = inv.pageUrl;
      } catch (e) { console.error('goods mono', e.message); }
    }
    if (!req.staging) notify(site, orderText(site, o, method === 'mono' ? '🛒 Нове замовлення (очікує оплату)' : '🛒 Нове замовлення')).then((ok) => ok && markNotified(site, o, 'new'));
    res.json({ number: o.number, token: o.token, redirect });
  }));

  // ---------- сторінки ----------
  const pageAt = (site, p) => db.prepare('SELECT * FROM pages WHERE site=? AND path=? AND published=1').get(site.id, p);
  const home = (site, lang) => pageAt(site, lang === 'ru' ? '/ru/' : '/');
  const hits = (site, lang, n = 8) => { const h = home(site, lang); const sk = J(h && h.data, {}).hits || []; const all = allProducts(site, lang); return (sk.length ? sk.map((s) => all.find((p) => p.sku === s)).filter(Boolean) : all.filter((p) => p.avail > 0)).slice(0, n); };

  app.get(['/cart/', '/ru/cart/'], only((req, res) => {
    const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk', G = cfgOf(req.site);
    const canMono = G.pay.includes('mono') && !!require('../settings').monoToken(req.site.id);
    res.send(V.cartPage(req.site, { lang, path: req.path, title: lang === 'ru' ? 'Оформление заказа' : 'Оформлення замовлення', canonical: '', type: 'cart' }, { ...G, canMono, SHIP_T, extra: hits(req.site, lang, 8) }));
  }));
  app.get(['/order/:n/:token/', '/ru/order/:n/:token/'], only((req, res, next) => {
    const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=? AND token=?').get(req.site.id, +req.params.n, req.params.token);
    if (!o) return next();
    const lang = o.lang === 'ru' ? 'ru' : 'uk';
    res.send(V.thanksPage(req.site, { lang, path: lang === 'ru' ? '/ru/' : '/', title: `№${o.number}`, canonical: '', type: 'thanks' }, o, { SHIP_T, PAY_T }));
  }));
  app.get(['/search/', '/ru/search/'], only((req, res) => {
    const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
    const q = String(req.query.q || '').trim().slice(0, 80).toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    const list = words.length ? allProducts(req.site, lang).filter((p) => { const s = `${p.name} ${p.brand || ''} ${p.sku}`.toLowerCase(); return words.every((w) => s.includes(w)); }) : [];
    res.send(V.listPage(req.site, { lang, path: req.path, type: 'search', title: q, h1: (lang === 'ru' ? 'Поиск: ' : 'Пошук: ') + q, robots: 'noindex, follow', canonical: '' }, list, { facets: [], q }));
  }));
  // Усі бренди: /brand/ (бренд - /brand/<slug>/, як у плані семантики)
  app.get(['/brand/', '/ru/brand/'], only((req, res, next) => {
    const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
    const page = pageAt(req.site, req.path);
    if (!page) return next();
    const brands = db.prepare("SELECT path, h1, data FROM pages WHERE site=? AND lang=? AND type='brand' AND published=1 ORDER BY h1").all(req.site.id, lang)
      .map((b) => ({ ...b, d: J(b.data, {}), n: allProducts(req.site, lang).filter((p) => (p.brand || '').toLowerCase() === (J(b.data, {}).brand || '').toLowerCase()).length }));
    res.send(V.brandsPage(req.site, page, brands));
  }));

  app.get(/.*/, only((req, res, next) => {
    const site = req.site;
    let p = req.path;
    if (/^\/(admin|api|static|content|assets|uploads|feeds|sitemap)/.test(p)) return next();
    if (!p.endsWith('/') && !/\.[a-z0-9]{2,5}$/i.test(p)) return res.redirect(301, p + '/' + (req.url.slice(req.path.length) || ''));
    const rd = db.prepare('SELECT dst, code FROM redirects WHERE site=? AND src=?').get(site.id, p);
    if (rd) return res.redirect(rd.code, rd.dst);
    let num = 1;
    const m = p.match(/^(.*\/)filter\/page=(\d+)\/$/);
    if (m) { p = m[1]; num = +m[2]; }
    const lang = p.startsWith('/ru/') ? 'ru' : 'uk';
    const page = pageAt(site, p);
    if (!page) return res.status(404).send(V.notFound(site, lang, hits(site, lang, 8)));
    res.set('Cache-Control', 'public, max-age=60');
    const d = J(page.data, {});
    switch (page.type) {
      case 'product': {
        const prod = productRow(site, page.sku, page.lang);
        if (!prod) return res.status(404).send(V.notFound(site, lang, hits(site, lang, 8)));
        const reviews = db.prepare('SELECT * FROM reviews WHERE site=? AND sku=? AND approved=1 ORDER BY created_at DESC').all(site.id, page.sku);
        const all = allProducts(site, page.lang);
        const related = (d.related || []).map((s) => all.find((x) => x.sku === s)).filter(Boolean);
        const more = related.length ? related : all.filter((x) => x.sku !== prod.sku && x.avail > 0 && (x.category_path === prod.category_path || x.brand === prod.brand)).slice(0, 8);
        // «Додай до безкоштовної доставки»: недорогі товари в наявності
        const addons = all.filter((x) => x.sku !== prod.sku && x.avail > 0 && x.price <= 300).sort((a, b) => a.price - b.price).slice(0, 8);
        const brandPage = prod.brand ? db.prepare("SELECT path FROM pages WHERE site=? AND lang=? AND type='brand' AND json_extract(data,'$.brand')=? COLLATE NOCASE").get(site.id, page.lang, prod.brand) : null;
        return res.send(V.productPage(site, page, prod, { reviews, related: more, addons, brandPath: brandPage && brandPage.path, G: cfgOf(site) }));
      }
      case 'category': case 'brand': {
        const sel = parseF(req.query.f);
        const pr = String(req.query.price || '').match(/^(\d*)-(\d*)$/);
        let all = productsFor(site, page, page.lang);
        const fac = facets(site, all, sel);
        let list = applyF(all, sel);
        if (pr) list = list.filter((x) => (!pr[1] || x.price >= +pr[1]) && (!pr[2] || x.price <= +pr[2]));
        const sort = ['price_asc', 'price_desc', 'new'].includes(req.query.sort) ? req.query.sort : '';
        if (sort === 'price_asc') list.sort((a, b) => a.price - b.price);
        if (sort === 'price_desc') list.sort((a, b) => b.price - a.price);
        if (sort === 'new') list.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
        list.sort((a, b) => (b.avail > 0) - (a.avail > 0));
        const per = site.cfg.perPage || 24;
        const pages = Math.max(1, Math.ceil(list.length / per));
        if (num > pages) return res.status(404).send(V.notFound(site, lang, hits(site, lang, 8)));
        const filtered = Object.keys(sel).length || pr || sort;
        let pv = num > 1 ? { ...page, canonical: `https://${site.domain}${page.path}filter/page=${num}/`, path: `${page.path}filter/page=${num}/`, body_html: '' } : page;
        if (filtered) pv = { ...pv, robots: 'noindex, follow', canonical: `https://${site.domain}${page.path}` };
        return res.send(V.listPage(site, pv, list.slice((num - 1) * per, num * per), { facets: fac, sel, price: pr ? pr[0] : '', sort, num, pages, base: page.path, total: list.length, tree: tree(site) }));
      }
      case 'home': return res.send(V.homePage(site, page, { hits: hits(site, page.lang, 12), all: allProducts(site, page.lang) }));
      default: return res.send(V.staticPage(site, page));
    }
  }));

  // ---------- оператор: замовлення, залишки, ключі (/admin/goods/) ----------
  const r = express.Router();
  r.use(express.json({ limit: '1mb' }));
  r.use((req, res, next) => { res.set('Cache-Control', 'no-store'); res.set('X-Robots-Tag', 'noindex, nofollow'); if (!isGoods(req)) return res.status(404).end(); next(); });
  r.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', '..', 'public', 'gh', 'operator.html')));
  r.use('/api', (req, res, next) => (adminOk(req) ? next() : res.status(401).json({ error: 'login' })));
  r.get('/api/orders', (req, res) => {
    const st = String(req.query.status || '');
    const rows = db.prepare(`SELECT * FROM orders WHERE site=? ${st ? 'AND status=?' : ''} ORDER BY number DESC LIMIT 300`).all(...[req.site.id, st].filter(Boolean));
    res.json({ statuses: STATUS_T, orders: rows.map((o) => ({ number: o.number, created_at: o.created_at, status: o.status, amount: o.amount, discount: o.discount, promo: o.promo_code, pay: o.payment_method, name: o.name, phone: o.phone, email: o.email, comment: o.comment, items: J(o.items, []), ship: J(o.ship, {}), ttn: o.ttn, ship_status: o.ship_status, extra: J(o.extra, {}), lang: o.lang })) });
  });
  r.patch('/api/orders/:n', async (req, res) => {
    const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(req.site.id, +req.params.n);
    if (!o) return res.status(404).json({ error: 'not found' });
    const b = req.body || {};
    if (b.ttn !== undefined) db.prepare('UPDATE orders SET ttn=? WHERE site=? AND number=?').run(String(b.ttn).replace(/\D/g, '').slice(0, 20) || null, o.site, o.number);
    if (b.status && STATUS_T[b.status]) {
      db.prepare('UPDATE orders SET status=?, paid_at=CASE WHEN ?=\'paid\' THEN COALESCE(paid_at,?) ELSE paid_at END WHERE site=? AND number=?').run(b.status, b.status, Date.now(), o.site, o.number);
      if (['cancelled', 'returned'].includes(b.status)) restoreStock(o.site, o.number);
    }
    if (b.comment !== undefined) db.prepare('UPDATE orders SET comment=? WHERE site=? AND number=?').run(String(b.comment).slice(0, 1000), o.site, o.number);
    res.json({ ok: true });
  });
  r.get('/api/orders/:n/track', async (req, res) => {
    const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(req.site.id, +req.params.n);
    if (!o || !o.ttn) return res.json(null);
    try { const t = await np.track(req.site.id, o.ttn, o.phone); if (t) db.prepare('UPDATE orders SET ship_status=? WHERE site=? AND number=?').run(t.text, o.site, o.number); res.json(t); }
    catch (e) { res.status(503).json({ error: e.message }); }
  });
  r.get('/api/stock', (req, res) => res.json(db.prepare('SELECT p.sku, p.name_uk, p.brand, p.price, p.old_price, p.stock, p.in_stock, p.cost, p.barcode, (SELECT published FROM pages WHERE site=p.site AND sku=p.sku AND lang=\'uk\' AND type=\'product\') AS published FROM products p WHERE p.site=? ORDER BY p.name_uk').all(req.site.id)));
  r.patch('/api/stock/:sku', (req, res) => {
    const b = req.body || {}, set = [], vals = [];
    if (b.stock !== undefined) { const n = b.stock === '' || b.stock === null ? null : Math.max(0, parseInt(b.stock, 10) || 0); set.push('stock=?', 'in_stock=?'); vals.push(n, n == null ? 1 : n > 0 ? 1 : 0); }
    for (const k of ['price', 'old_price', 'cost']) if (b[k] !== undefined) { set.push(k + '=?'); vals.push(b[k] === '' || b[k] === null ? null : Number(b[k])); }
    if (!set.length) return res.status(400).json({ error: 'nothing' });
    const r2 = db.prepare(`UPDATE products SET ${set.join(',')}, updated_at=? WHERE site=? AND sku=?`).run(...vals, Date.now(), req.site.id, req.params.sku);
    res.json({ changed: r2.changes });
  });
  r.get('/api/settings', (req, res) => {
    const tg = J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:tg:' + req.site.id) || {}).v, {});
    res.json({ npKey: !!np.key(req.site.id), tg: { chat: tg.chat || '', token: !!tg.token }, mono: !!require('../settings').monoToken(req.site.id) });
  });
  r.put('/api/settings', (req, res) => {
    const b = req.body || {}, kv = db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v');
    if (typeof b.npKey === 'string') { if (b.npKey.trim()) kv.run('np:key:' + req.site.id, b.npKey.trim()); else db.prepare('DELETE FROM kv WHERE k=?').run('np:key:' + req.site.id); }
    if (b.tg) { const cur = J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:tg:' + req.site.id) || {}).v, {}); kv.run('goods:tg:' + req.site.id, JSON.stringify({ token: b.tg.token || cur.token || '', chat: b.tg.chat !== undefined ? String(b.tg.chat) : cur.chat || '' })); }
    res.json({ ok: true });
  });
  app.use('/admin/goods', r);

  // ---------- фонові задачі: неоплачені онлайн-замовлення через 24 год скасовуємо, оплачені - сповіщення ----------
  function tick() {
    for (const site of Object.values(sitesById())) {
      if (!site.cfg.physical) continue;
      const old = db.prepare("SELECT number FROM orders WHERE site=? AND status='awaiting_payment' AND payment_method='mono' AND created_at < ?").all(site.id, Date.now() - 25 * 3600e3);
      for (const o of old) { db.prepare("UPDATE orders SET status='cancelled' WHERE site=? AND number=?").run(site.id, o.number); restoreStock(site.id, o.number); }
      for (const o of db.prepare("SELECT * FROM orders WHERE site=? AND status='paid' AND payment_method='mono' AND created_at > ?").all(site.id, Date.now() - 3 * 864e5)) {
        if (J(o.notified, {}).paid) continue;
        notify(site, orderText(site, o, '✅ Оплачено')).then((ok) => ok && markNotified(site, o, 'paid'));
      }
    }
  }
  if (process.env.SHOP_JOBS !== '0') { setTimeout(tick, 30e3).unref(); setInterval(tick, 5 * 60e3).unref(); }

  return { priceGoods, productsFor, restoreStock, isGoods };
};
module.exports.priceGoods = priceGoods;
module.exports.phoneUA = phoneUA;
