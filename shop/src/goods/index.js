// Фізичні товари (косметика Girl hour і майбутні магазини з доставкою).
// Вмикається лише для сайтів з cfg.physical = true: SK і BK (ключі) цей модуль пропускає через next().
// Тут: залишки й статуси наявності («Під замовлення · 2-3 дні»), варіанти обʼєму в одній картці, шаблони H1/title/фіду,
// кошик з доставкою Новою Поштою / самовивозом, післяплата або картка (MonoPay), безкоштовна доставка від суми,
// подарунки, фільтри, бренди, потреби й активи, пошук із синонімами, відгуки, блог, фід Google Merchant,
// кабінет оператора (/admin/goods/). Бот автовидачі ключів і CRM Smart Keys ці замовлення не отримують.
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
addCol('products', 'attrs', 'TEXT');           // JSON характеристик для фільтрів і добірок: {"Тип шкіри":["Суха"], "Актив":["Ретинол"]}
addCol('products', 'cats', 'TEXT');            // JSON додаткових розділів: ["/syrovatky/"]
addCol('products', 'weight_g', 'INTEGER');     // вага для ТТН
addCol('products', 'barcode', 'TEXT');         // штрихкод / GTIN
addCol('products', 'volume', 'TEXT');          // обʼєм: «30 мл» (біля ціни, у фіді)
addCol('products', 'avail_status', 'TEXT');    // NULL = за залишком; preorder = можна замовити без залишку; out = немає
addCol('products', 'tagline_uk', 'TEXT');      // «Для кого», до 45 знаків
addCol('products', 'tagline_ru', 'TEXT');
addCol('orders', 'ship', 'TEXT');              // JSON доставки: {method, city, cityRef, wh, whRef, address, cost}
addCol('orders', 'ttn', 'TEXT');
addCol('orders', 'ship_status', 'TEXT');
addCol('orders', 'stock_back', 'INTEGER');     // 1 = залишки повернуто після скасування
addCol('orders', 'notified', "TEXT NOT NULL DEFAULT '{}'");
addCol('orders', 'extra', 'TEXT');             // JSON: тип шкіри для пробників, «не дзвонити», згода на розсилку
addCol('reviews', 'email', 'TEXT');

const DEF = {
  freeFrom: 2000,
  methods: ['np_branch', 'np_postomat', 'np_courier', 'pickup'],
  pay: ['cod'],       // онлайн-оплата лише коли явно додано 'mono' у cfg.goods.pay (Вадим 22.12: поки без неї)
  pickup: { uk: 'Самовивіз', ru: 'Самовывоз' },
  gifts: [],          // від суми: [{ from: 3000, sku, uk, ru }]
  firstGift: null,    // до першого замовлення (за телефоном): { sku, uk, ru }
  samples: true,
};
const cfgOf = (site) => ({ ...DEF, ...(site.cfg.goods || {}) });
const isGoods = (req) => !!(req.site && req.site.cfg && req.site.cfg.physical);
const STATUS_DEF = { in: { uk: 'В наявності', ru: 'В наличии' }, preorder: { uk: 'Під замовлення · 2-3 дні', ru: 'Под заказ · 2-3 дня' }, out: { uk: 'Очікується', ru: 'Ожидается' } };

// ---------- шаблони назв: «{brand} {name}», «{brand} {name} {volume}» ----------
const DEF_TPL = {
  h1: '{brand} {name}',
  title: { uk: '{brand} {name}: купити в Україні | {site}', ru: '{brand} {name}: купить в Украине | {site}' },
  description: { uk: '{brand} {name} {volume} у {site}: оригінал, пробники в кожному замовленні, доставка Новою Поштою.', ru: '{brand} {name} {volume} в {site}: оригинал, пробники в каждом заказе, доставка Новой Почтой.' },
  feed: '{brand} {name} {volume}',
};
function tpl(site, kind, p, lang) {
  const T = { ...DEF_TPL, ...(site.cfg.templates || {}) }[kind];
  const s = typeof T === 'string' ? T : (T[lang] || T.uk);
  return s.replace(/\{(\w+)\}/g, (m, k) => ({ brand: p.brand || '', name: p.name || '', volume: p.volume || '', site: site.name }[k] ?? '')).replace(/\s+/g, ' ').replace(/\s+([:,.])/g, '$1').trim();
}

// ---------- товари ----------
// Варіант обʼєму не має своєї сторінки: його адреса - сторінка основного товару групи (grp) з ?v=<артикул>
const prodQ = `SELECT p.*, COALESCE(pg.path, mp.path) AS path, COALESCE(pg.data, mp.data) AS pdata
  FROM products p
  LEFT JOIN pages pg ON pg.site=p.site AND pg.sku=p.sku AND pg.type='product' AND pg.lang=@lang
  LEFT JOIN pages mp ON mp.site=p.site AND mp.sku=p.grp AND mp.type='product' AND mp.lang=@lang AND pg.path IS NULL
  WHERE p.site=@site AND COALESCE(pg.published, mp.published)=1`;
function statusOf(p) {
  if (p.avail_status === 'out') return 'out';
  const has = p.stock == null ? !!p.in_stock : p.stock > 0;
  if (has) return 'in';
  return p.avail_status === 'preorder' ? 'preorder' : 'out';
}
function named(p, lang) {
  const st = statusOf(p);
  const main = !p.grp || p.grp === p.sku;
  return { ...p, name: (lang === 'ru' ? p.name_ru : p.name_uk) || p.name_uk, tagline: (lang === 'ru' ? p.tagline_ru : p.tagline_uk) || p.tagline_uk || '', attrs: J(p.attrs, {}), cats: J(p.cats, []),
    status: st, avail: st === 'out' ? 0 : st === 'preorder' ? 99 : p.stock == null ? 99 : p.stock, main, href: main ? p.path : `${p.path}?v=${encodeURIComponent(p.sku)}` };
}
function allProducts(site, lang, withVariants) {
  const list = db.prepare(prodQ + ' ORDER BY p.updated_at DESC').all({ lang, site: site.id }).filter((p) => p.price > 0).map((p) => named(p, lang)); // подарунки (ціна 0) - лише в кошику
  const byGrp = {};
  for (const p of list) if (p.grp) (byGrp[p.grp] = byGrp[p.grp] || []).push(p);
  for (const p of list) p.variants = p.grp ? (byGrp[p.grp] || []).sort((a, b) => a.price - b.price) : [];
  return withVariants ? list : list.filter((p) => p.main);
}
function productRow(site, sku, lang) {
  const p = db.prepare(prodQ + ' AND p.sku=@sku').get({ lang, site: site.id, sku });
  return p ? named(p, lang) : null;
}

// ---------- каталог ----------
function tree(site) {
  const byPath = {};
  const walk = (list, parent) => (list || []).forEach((c) => { byPath[c.path] = { ...c, parent }; walk(c.children, c.path); });
  for (const k of ['catalog', 'needs', 'actives', 'collections']) walk(site.cfg[k], null);
  return byPath;
}
function descendants(site, p) {
  const t = tree(site), out = new Set([p]);
  const add = (node) => ((node && node.children) || []).forEach((c) => { out.add(c.path); add(t[c.path]); });
  add(t[p]);
  return out;
}
const has = (p, k, v) => [].concat(k === 'Бренд' ? p.brand : p.attrs[k] || []).map((x) => String(x).toLowerCase()).includes(String(v).toLowerCase());
function productsFor(site, page, lang) {
  const d = J(page.data, {});
  const base = V.langPath(page.path, 'uk');
  let list = allProducts(site, lang);
  if (d.brand) return list.filter((p) => (p.brand || '').toLowerCase() === d.brand.toLowerCase());
  const node = tree(site)[base] || {};
  const rule = d.rule || node.rule;
  if (rule) {
    if (rule.maxPrice) list = list.filter((p) => p.price <= rule.maxPrice);
    if (rule.sticker) list = list.filter((p) => J(p.stickers, []).map((s) => String(s).toLowerCase()).includes(rule.sticker.toLowerCase()));
    if (rule.attr) list = list.filter((p) => has(p, rule.attr, rule.value));
    return list;
  }
  if (Array.isArray(d.products) && d.products.length) { const set = new Set(d.products); return list.filter((p) => set.has(p.sku)); }
  const ds = descendants(site, base);
  return list.filter((p) => ds.has(p.category_path) || p.cats.some((c) => ds.has(c)));
}

// Фільтри: ?f=Бренд:SKIN1004|Anua;Тип шкіри:Суха & ?price=100-500
function parseF(q) {
  const out = {};
  String(q || '').split(';').filter(Boolean).forEach((part) => { const i = part.indexOf(':'); if (i > 0) out[part.slice(0, i)] = part.slice(i + 1).split('|').filter(Boolean); });
  return out;
}
const valsOf = (p, k) => (k === 'Бренд' ? [p.brand].filter(Boolean) : [].concat(p.attrs[k] || []).map(String));
function applyF(list, sel) { return list.filter((p) => Object.entries(sel).every(([k, vs]) => !vs.length || valsOf(p, k).some((v) => vs.includes(v)))); }
function facets(site, list, sel) {
  const res = [];
  for (const k of ['Бренд', ...(site.cfg.filters || [])]) {
    const others = applyF(list, Object.fromEntries(Object.entries(sel).filter(([kk]) => kk !== k)));
    const cnt = {};
    for (const p of others) for (const v of valsOf(p, k)) cnt[v] = (cnt[v] || 0) + 1;
    const vals = Object.entries(cnt).sort((a, b) => a[0].localeCompare(b[0], 'uk'));
    if (vals.length > 1 || (sel[k] || []).length) res.push({ key: k, vals: vals.map(([v, n]) => ({ v, n, on: (sel[k] || []).includes(v) })) });
  }
  return res;
}

// Пошук: бренду в назві немає, тому шукаємо за брендом, назвою, обʼємом, активами й синонімами («скін» -> SKIN1004)
const norm = (s) => String(s || '').toLowerCase().replace(/[ʼ'’`.\-]/g, '').replace(/ё/g, 'е');
function search(site, lang, q) {
  const syn = Object.fromEntries(Object.entries(site.cfg.synonyms || {}).map(([k, v]) => [norm(k), norm(v)]));
  const words = norm(q).split(/\s+/).filter(Boolean).map((w) => syn[w] || w);
  if (!words.length) return [];
  return allProducts(site, lang).map((p) => {
    const brand = norm(p.brand).replace(/\s/g, '');
    const hay = norm(`${p.brand} ${brand} ${p.name_uk} ${p.name_ru} ${p.volume} ${p.sku} ${Object.values(p.attrs).flat().join(' ')}`);
    if (!words.every((w) => hay.includes(w) || hay.includes(w.replace(/\s/g, '')))) return null;
    return { p, score: words.filter((w) => brand.startsWith(w.replace(/\s/g, ''))).length * 2 + words.filter((w) => norm(p.name).includes(w)).length };
  }).filter(Boolean).sort((a, b) => b.score - a.score).map((x) => x.p);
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
const phoneUA = (s) => { const d = String(s || '').replace(/\D/g, ''); const n = d.length === 9 ? '380' + d : d.length === 10 && d[0] === '0' ? '38' + d : d; return /^380\d{9}$/.test(n) ? '+' + n : null; };
const firstOrder = (site, phone) => !db.prepare("SELECT 1 FROM orders WHERE site=? AND phone=? AND status NOT IN ('cancelled')").get(site.id, phone);
function giftLine(site, g, lang) { const p = productRow(site, g.sku, lang); return p ? { sku: g.sku, title: g[lang] || g.uk || p.name, image: J(p.images, [])[0] || '' } : null; }
function priceGoods(site, b) {
  const lang = b.lang === 'ru' ? 'ru' : 'uk';
  const G = cfgOf(site);
  const lines = [], gone = [];
  const want = new Map();
  for (const it of (b.items || []).slice(0, 60)) { const s = String(it.sku || ''); want.set(s, (want.get(s) || 0) + (parseInt(it.qty, 10) || 1)); }
  for (const [sku, w] of want) {
    const p = productRow(site, sku, lang);
    if (!p || p.avail <= 0) { gone.push(sku); continue; }
    const qty = Math.max(1, Math.min(99, w, p.avail));
    lines.push({ article: p.sku, title: p.name, brand: p.brand || '', volume: p.volume || '', qty, price: p.price, old: p.old_price || null, path: p.href, image: J(p.images, [])[0] || '', limited: w > p.avail ? p.avail : 0, preorder: p.status === 'preorder' });
  }
  const sum = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const pr = promoFor(site, b.promo, b.email, sum);
  const total = sum - pr.discount;
  const gifts = [];
  // до першого замовлення (за номером телефону)
  const phone = phoneUA(b.phone);
  let firstHint = null;
  if (G.firstGift && lines.length) {
    const g = giftLine(site, G.firstGift, lang);
    if (g) { if (phone && firstOrder(site, phone)) gifts.push({ ...g, kind: 'first' }); else if (!phone) firstHint = g.title; }
  }
  // від суми: найбільший досягнутий поріг
  const tiers = (G.gifts || []).filter((g) => productRow(site, g.sku, lang)).sort((a, c) => a.from - c.from);
  const got = tiers.filter((g) => total >= g.from).pop();
  if (got) gifts.push({ ...giftLine(site, got, lang), kind: 'sum' });
  const nextGift = tiers.find((g) => total < g.from);
  const method = G.methods.includes(b.method) ? b.method : null;
  const free = total >= G.freeFrom;
  return {
    lines, gone, sum, discount: pr.discount, promo: pr.code || null, promoErr: b.promo && pr.err ? pr.err : null, total,
    freeFrom: G.freeFrom, freeLeft: Math.max(0, G.freeFrom - total), ship: method === 'pickup' || free ? 0 : null,
    gifts, firstHint, nextGift: nextGift ? { left: nextGift.from - total, title: nextGift[lang] || nextGift.uk } : null,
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
// Списання й запис замовлення - одна транзакція. «Під замовлення» списує, скільки є, але не відмовляє.
const takeStrict = db.prepare('UPDATE products SET stock=stock-@q, in_stock=CASE WHEN stock-@q>0 THEN 1 ELSE 0 END, updated_at=@t WHERE site=@s AND sku=@k AND stock IS NOT NULL AND stock>=@q');
const takeSoft = db.prepare('UPDATE products SET stock=MAX(0, stock-@q), in_stock=CASE WHEN stock-@q>0 THEN 1 ELSE 0 END, updated_at=@t WHERE site=@s AND sku=@k AND stock IS NOT NULL');
const prodRaw = db.prepare('SELECT stock, avail_status FROM products WHERE site=? AND sku=?');
const createOrder = db.transaction((site, o, lines) => {
  for (const l of lines) {
    const row = prodRaw.get(site.id, l.article);
    if (!row || row.stock == null) continue;
    if (row.avail_status === 'preorder') { const take = Math.min(row.stock, l.qty); if (take > 0) takeSoft.run({ q: take, t: Date.now(), s: site.id, k: l.article }); l.fromStock = take; continue; }
    if (!takeStrict.run({ q: l.qty, t: Date.now(), s: site.id, k: l.article }).changes) throw new OutOfStock(l.title);
    l.fromStock = l.qty;
  }
  o.items = JSON.stringify(lines);
  o.number = nextNumber(site.id, site.cfg.orderStart || 0);
  db.prepare(`INSERT INTO orders (site,number,created_at,status,amount,discount,promo_code,payment_method,name,email,phone,comment,lang,items,utm,gclid,referrer,landing_page,token,channel,ship,extra)
    VALUES (@site,@number,@created_at,@status,@amount,@discount,@promo_code,@payment_method,@name,@email,@phone,@comment,@lang,@items,@utm,@gclid,@referrer,@landing_page,@token,@channel,@ship,@extra)`).run(o);
  if (o.promo_code) db.prepare('UPDATE promo_codes SET uses=uses+1 WHERE site=? AND code=?').run(site.id, o.promo_code);
  return o.number;
});
// Скасування / повернення: повертаємо на склад те, що списали, один раз
const restoreStock = db.transaction((siteId, number) => {
  const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(siteId, number);
  if (!o || o.stock_back) return false;
  for (const i of J(o.items, [])) {
    const n = i.fromStock ?? i.qty;
    if (n > 0) db.prepare('UPDATE products SET stock=stock+?, in_stock=1, updated_at=? WHERE site=? AND sku=? AND stock IS NOT NULL').run(n, Date.now(), siteId, i.article);
  }
  db.prepare('UPDATE orders SET stock_back=1 WHERE site=? AND number=?').run(siteId, number);
  return true;
});

const SHIP_T = {
  np_branch: { uk: 'Нова Пошта, відділення', ru: 'Новая Почта, отделение' },
  np_postomat: { uk: 'Нова Пошта, поштомат', ru: 'Новая Почта, почтомат' },
  np_courier: { uk: 'Нова Пошта, курʼєр', ru: 'Новая Почта, курьер' },
  ukrposhta: { uk: 'Укрпошта', ru: 'Укрпочта' },
  pickup: { uk: 'Самовивіз', ru: 'Самовывоз' },
};
const PAY_T = { cod: { uk: 'Оплата при отриманні', ru: 'Оплата при получении' }, mono: { uk: 'Карткою онлайн', ru: 'Картой онлайн' } };
const STATUS_T = { new: 'Нове', awaiting_payment: 'Очікує оплату', paid: 'Оплачено', confirmed: 'Підтверджено', shipped: 'Відправлено', delivered: 'Отримано', returned: 'Повернення', cancelled: 'Скасовано', refunded: 'Кошти повернуто' };

// ---------- сповіщення оператору в Telegram ----------
async function notify(site, text) {
  const t = J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:tg:' + site.id) || {}).v, null);
  if (!t || !t.token || !t.chat || process.env.SHOP_LIVE !== '1') return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${t.token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: t.chat, text, disable_web_page_preview: true }), signal: AbortSignal.timeout(10000) });
    return r.ok;
  } catch (e) { console.error('goods tg', e.message); return false; }
}
function orderText(site, o, head) {
  const s = J(o.ship, {}), items = J(o.items, []), x = J(o.extra, {});
  return `${head} №${o.number} · ${site.name}\n${items.map((i) => `• ${i.brand ? i.brand + ' ' : ''}${i.title}${i.volume ? ' ' + i.volume : ''}${i.qty > 1 ? ' × ' + i.qty : ''}${i.gift ? ' (подарунок)' : ''}${i.preorder && (i.fromStock || 0) < i.qty ? ' ⏳ під замовлення' : ''}`).join('\n')}\nРазом: ${o.amount} грн · ${(PAY_T[o.payment_method] || {}).uk || o.payment_method}\n${o.name}, ${o.phone}${o.email ? ', ' + o.email : ''}\n${(SHIP_T[s.method] || {}).uk || ''}: ${[s.city, s.wh || s.address].filter(Boolean).join(', ')}${x.skin ? `\nПробники: ${x.skin}` : ''}${x.noCall ? '\nНе дзвонити' : ''}${o.comment ? '\nКоментар: ' + o.comment : ''}\nhttps://${site.domain}/admin/goods/#${o.number}`;
}
function markNotified(site, o, k) { const n = J(o.notified, {}); n[k] = Date.now(); db.prepare('UPDATE orders SET notified=? WHERE site=? AND number=?').run(JSON.stringify(n), site.id, o.number); }

// ---------- доступ оператора: той самий вхід, що й /admin/ (сесія або X-Admin-Key) ----------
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

// ---------- фід Google Merchant: title = бренд + назва + обʼєм, варіанти з item_group_id ----------
function feed(req, res, lang) {
  const site = req.site, d = site.domain;
  const abs = (u) => (u && u.startsWith('/') ? `https://${d}${u}` : u);
  const x = V.esc;
  const items = allProducts(site, lang, true).map((p) => {
    const pd = J(p.pdata, {}).feed || {};
    const img = J(p.images, []);
    const st = p.status === 'in' ? 'in_stock' : p.status === 'preorder' ? 'backorder' : 'out_of_stock';
    return `<item><g:id>${x(p.sku)}</g:id><g:title>${x(pd.title || tpl(site, 'feed', p, lang))}</g:title><g:description>${x(pd.description || tpl(site, 'description', p, lang))}</g:description><g:link>https://${d}${x(p.href)}</g:link>${img[0] ? `<g:image_link>${x(abs(img[0]))}</g:image_link>` : ''}${img.slice(1, 10).map((u) => `<g:additional_image_link>${x(abs(u))}</g:additional_image_link>`).join('')}<g:availability>${st}</g:availability>${st === 'backorder' ? `<g:availability_date>${new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10)}T12:00+02:00</g:availability_date>` : ''}${p.old_price && p.old_price > p.price ? `<g:price>${p.old_price} UAH</g:price><g:sale_price>${p.price} UAH</g:sale_price>` : `<g:price>${p.price} UAH</g:price>`}<g:condition>new</g:condition>${p.brand ? `<g:brand>${x(p.brand)}</g:brand>` : ''}${p.barcode ? `<g:gtin>${x(p.barcode)}</g:gtin>` : '<g:identifier_exists>no</g:identifier_exists>'}${p.grp ? `<g:item_group_id>${x(p.grp)}</g:item_group_id>` : ''}${p.volume ? `<g:size>${x(p.volume)}</g:size>` : ''}<g:google_product_category>${x(pd.google_product_category || site.cfg.feedCategory || '567')}</g:google_product_category></item>`;
  });
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${x(site.name)}</title><link>https://${d}/</link>\n${items.join('\n')}\n</channel></rss>`);
}

// Онлайн-оплата: лише якщо 'mono' є в cfg.goods.pay І для цього сайту збережено свій токен (kv mono:<site> або env MONO_TOKEN_<SITE>)
function monoOn(site, G) { return G.pay.includes('mono') && !!require('../settings').monoToken(site.id); }

module.exports = function goods(app, C) {
  const sitesById = () => C.sites().byId;
  const only = (fn) => (req, res, next) => (isGoods(req) ? fn(req, res, next) : next());

  // Оплатні маршрути двигуна ключів (дооплата, upsell, підписки) для фізичних сайтів закриті; повторна оплата - лише коли mono увімкнено
  app.post(['/api/upsell', '/api/subscribe', '/api/subscription/cancel', '/api/mono/sub-webhook'], only((req, res) => res.status(404).json({ error: 'not available' })));
  app.post('/api/order/:n/:token/pay', only((req, res, next) => (monoOn(req.site, cfgOf(req.site)) ? next() : res.status(400).json({ error: 'Онлайн-оплата поки недоступна, оплата при отриманні' }))));

  // ---------- API ----------
  app.post('/api/cart', only((req, res) => res.json(priceGoods(req.site, req.body || {}))));
  app.get('/api/products', only((req, res) => {
    const lang = req.query.lang === 'ru' ? 'ru' : 'uk';
    res.json(String(req.query.skus || '').split(',').filter(Boolean).slice(0, 50).map((s) => productRow(req.site, s, lang)).filter(Boolean).map((p) => ({ sku: p.sku, name: p.name, brand: p.brand, price: p.price, path: p.href, image: J(p.images, [])[0], in_stock: p.avail > 0 })));
  }));
  app.get('/api/suggest', only((req, res) => {
    const lang = req.query.lang === 'ru' ? 'ru' : 'uk';
    res.json(search(req.site, lang, String(req.query.q || '').slice(0, 80)).slice(0, 8).map((p) => ({ name: p.name, brand: p.brand, path: p.href, price: p.price, image: J(p.images, [])[0] || '', in_stock: p.avail > 0 })));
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
  // відгук покупця - на модерацію (затверджує оператор)
  app.post('/api/goods/review', only((req, res) => {
    const b = req.body || {}, lang = b.lang === 'ru' ? 'ru' : 'uk';
    const p = productRow(req.site, String(b.sku || ''), lang);
    const text = String(b.text || '').trim().slice(0, 3000), author = String(b.author || '').trim().slice(0, 60);
    if (!p || !author || text.length < 3) return res.status(400).json({ error: lang === 'ru' ? 'Напишите имя и отзыв' : 'Напишіть імʼя і відгук' });
    db.prepare('INSERT INTO reviews(site,sku,lang,author,rating,text,created_at,approved,email) VALUES(?,?,?,?,?,?,?,0,?)').run(req.site.id, p.grp || p.sku, lang, author, Math.max(1, Math.min(5, parseInt(b.rating, 10) || 5)), text, new Date().toISOString(), String(b.email || '').slice(0, 120) || null);
    if (!req.staging) notify(req.site, `⭐ Новий відгук на «${p.brand || ''} ${p.name}» від ${author}: ${text.slice(0, 300)}\nhttps://${req.site.domain}/admin/goods/`);
    res.json({ ok: true });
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
    const canMono = monoOn(site, G);
    const method = b.pay === 'mono' && canMono ? 'mono' : 'cod';
    if (method === 'cod' && !G.pay.includes('cod')) return err('Оберіть оплату', 'Выберите оплату');
    const c = priceGoods(site, { ...b, method: s.method, email, phone });
    if (!c.lines.length) return err('Кошик порожній або товару вже немає', 'Корзина пуста или товара уже нет');
    const lines = c.lines.map(({ article, title, brand, volume, qty, price, preorder }) => ({ article, title, brand, volume, qty, price, preorder: preorder || undefined }));
    for (const g of c.gifts) lines.push({ article: g.sku, title: g.title, qty: 1, price: 0, gift: 1 });
    const o = {
      site: site.id, created_at: Date.now(), status: method === 'mono' ? 'awaiting_payment' : 'new', amount: c.total, discount: c.discount, promo_code: c.promo,
      payment_method: method, name: `${last} ${first}`, email, phone, comment: String(b.comment || '').slice(0, 1000), lang, items: '[]',
      utm: JSON.stringify(b.utm || {}), gclid: b.gclid || null, referrer: String(b.referrer || '').slice(0, 500), landing_page: String(b.landing || '').slice(0, 500),
      token: crypto.randomBytes(12).toString('hex'), channel: 'delivery', ship: JSON.stringify({ ...ship, cost: c.ship }),
      extra: JSON.stringify({ skin: String(b.skin || '').slice(0, 60) || undefined, noCall: !!b.noCall || undefined, news: !!b.news || undefined }),
    };
    try { createOrder(site, o, lines); }
    catch (e) { if (e instanceof OutOfStock) return err(`«${e.message}» щойно закінчився, оновіть кошик`, `«${e.message}» только что закончился, обновите корзину`); throw e; }
    const base = `https://${req.hostname}`;
    let redirect = `${base}${ru ? '/ru' : ''}/order/${o.number}/${o.token}/`;
    if (method === 'mono') {
      try {
        const inv = await require('../pay').createInvoice(site, { ...o, items: JSON.stringify(lines.filter((l) => l.price > 0)) }, base);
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
  const ctx = (site) => ({ tree: tree(site), statuses: { ...STATUS_DEF, ...(site.cfg.statuses || {}) }, G: cfgOf(site) });

  app.get(['/cart/', '/ru/cart/'], only((req, res) => {
    const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk', G = cfgOf(req.site);
    const canMono = monoOn(req.site, G);
    res.send(V.cartPage(req.site, { lang, path: req.path, title: lang === 'ru' ? 'Оформление заказа' : 'Оформлення замовлення', canonical: '', type: 'cart' }, { ...ctx(req.site), ...G, canMono, SHIP_T, extra: hits(req.site, lang, 12).filter((p) => p.price <= 600).slice(0, 6) }));
  }));
  app.get(['/order/:n/:token/', '/ru/order/:n/:token/'], only((req, res, next) => {
    const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=? AND token=?').get(req.site.id, +req.params.n, req.params.token);
    if (!o) return next();
    const lang = o.lang === 'ru' ? 'ru' : 'uk';
    res.send(V.thanksPage(req.site, { lang, path: lang === 'ru' ? '/ru/' : '/', title: `№${o.number}`, canonical: '', type: 'thanks' }, o, { SHIP_T, PAY_T }));
  }));
  app.get(['/search/', '/ru/search/'], only((req, res) => {
    const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
    const q = String(req.query.q || '').trim().slice(0, 80);
    res.send(V.listPage(req.site, { lang, path: req.path, type: 'search', title: q, h1: (lang === 'ru' ? 'Поиск: ' : 'Пошук: ') + q, robots: 'noindex, follow', canonical: '' }, search(req.site, lang, q), { facets: [], q, ...ctx(req.site) }));
  }));
  app.get(['/brand/', '/ru/brand/'], only((req, res, next) => {
    const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
    const page = pageAt(req.site, req.path);
    if (!page) return next();
    const all = allProducts(req.site, lang);
    const brands = db.prepare("SELECT path, h1, data FROM pages WHERE site=? AND lang=? AND type='brand' AND published=1").all(req.site.id, lang)
      .map((b) => ({ ...b, d: J(b.data, {}), n: all.filter((p) => (p.brand || '').toLowerCase() === (J(b.data, {}).brand || '').toLowerCase()).length }))
      .sort((a, b) => String(a.d.brand).localeCompare(String(b.d.brand)));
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
    const X = ctx(site);
    switch (page.type) {
      case 'product': {
        const all = allProducts(site, page.lang, true);
        const base = all.find((x) => x.sku === page.sku);
        if (!base) return res.status(404).send(V.notFound(site, lang, hits(site, lang, 8)));
        const variants = base.variants.length ? base.variants : [base];
        const prod = (req.query.v && variants.find((v) => v.sku === req.query.v)) || base;
        const reviews = db.prepare('SELECT * FROM reviews WHERE site=? AND sku=? AND approved=1 ORDER BY created_at DESC').all(site.id, base.grp || base.sku);
        const mains = all.filter((x) => x.main && x.sku !== base.sku);
        const related = (d.related || []).map((s) => mains.find((x) => x.sku === s)).filter(Boolean);
        const more = related.length ? related : mains.filter((x) => x.avail > 0 && (x.category_path === base.category_path || x.brand === base.brand)).slice(0, 8);
        const brandPage = base.brand ? db.prepare("SELECT path FROM pages WHERE site=? AND lang=? AND type='brand' AND json_extract(data,'$.brand')=? COLLATE NOCASE").get(site.id, page.lang, base.brand) : null;
        const T = { h1: d.h1 || tpl(site, 'h1', base, page.lang), title: d.title || tpl(site, 'title', prod, page.lang), description: page.description || tpl(site, 'description', prod, page.lang) };
        return res.send(V.productPage(site, { ...page, h1: T.h1, title: T.title, description: T.description, canonical: `https://${site.domain}${page.path}` }, prod, { variants, reviews, related: more, brandPath: brandPage && brandPage.path, ...X }));
      }
      case 'category': case 'brand': {
        const sel = parseF(req.query.f);
        const pr = String(req.query.price || '').match(/^(\d*)-(\d*)$/);
        const all = productsFor(site, page, page.lang);
        const fac = facets(site, all, sel);
        let list = applyF(all, sel);
        if (pr) list = list.filter((x) => (!pr[1] || x.price >= +pr[1]) && (!pr[2] || x.price <= +pr[2]));
        const sort = ['price_asc', 'price_desc', 'new'].includes(req.query.sort) ? req.query.sort : '';
        if (sort === 'price_asc') list.sort((a, b) => a.price - b.price);
        if (sort === 'price_desc') list.sort((a, b) => b.price - a.price);
        if (sort === 'new') list.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
        const rank = { in: 0, preorder: 1, out: 2 };
        list.sort((a, b) => rank[a.status] - rank[b.status]);
        const per = site.cfg.perPage || 24;
        const pages = Math.max(1, Math.ceil(list.length / per));
        if (num > pages) return res.status(404).send(V.notFound(site, lang, hits(site, lang, 8)));
        const filtered = Object.keys(sel).length || pr || sort;
        let pv = num > 1 ? { ...page, canonical: `https://${site.domain}${page.path}filter/page=${num}/`, path: `${page.path}filter/page=${num}/`, body_html: '' } : page;
        if (filtered) pv = { ...pv, robots: 'noindex, follow', canonical: `https://${site.domain}${page.path}` };
        return res.send(V.listPage(site, pv, list.slice((num - 1) * per, num * per), { facets: fac, sel, price: pr ? pr[0] : '', sort, num, pages, base: page.path, total: list.length, intro: num > 1 ? '' : d.intro, ...X }));
      }
      case 'blog': {
        const arts = db.prepare(`SELECT * FROM pages WHERE site=? AND type='article' AND lang=? AND published=1 ORDER BY json_extract(data,'$.date') DESC`).all(site.id, page.lang);
        return res.send(V.blogPage(site, page, arts));
      }
      case 'article': {
        const all = allProducts(site, page.lang);
        return res.send(V.articlePage(site, page, (d.products || []).map((s) => all.find((x) => x.sku === s)).filter(Boolean), X));
      }
      case 'home': return res.send(V.homePage(site, page, { hits: hits(site, page.lang, 8), ...X }));
      default: return res.send(V.staticPage(site, page));
    }
  }));

  // ---------- оператор (/admin/goods/) ----------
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
  r.patch('/api/orders/:n', (req, res) => {
    const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(req.site.id, +req.params.n);
    if (!o) return res.status(404).json({ error: 'not found' });
    const b = req.body || {};
    if (b.ttn !== undefined) db.prepare('UPDATE orders SET ttn=? WHERE site=? AND number=?').run(String(b.ttn).replace(/\D/g, '').slice(0, 20) || null, o.site, o.number);
    if (b.status && STATUS_T[b.status]) {
      db.prepare("UPDATE orders SET status=?, paid_at=CASE WHEN ?='paid' THEN COALESCE(paid_at,?) ELSE paid_at END WHERE site=? AND number=?").run(b.status, b.status, Date.now(), o.site, o.number);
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
  r.get('/api/stock', (req, res) => res.json(db.prepare('SELECT p.sku, p.grp, p.name_uk, p.brand, p.volume, p.price, p.old_price, p.stock, p.avail_status, p.in_stock, p.cost, p.barcode FROM products p WHERE p.site=? ORDER BY p.brand, p.name_uk').all(req.site.id)));
  r.patch('/api/stock/:sku', (req, res) => {
    const b = req.body || {}, set = [], vals = [];
    if (b.stock !== undefined) { const n = b.stock === '' || b.stock === null ? null : Math.max(0, parseInt(b.stock, 10) || 0); set.push('stock=?', 'in_stock=?'); vals.push(n, n == null ? 1 : n > 0 ? 1 : 0); }
    if (b.avail_status !== undefined) { set.push('avail_status=?'); vals.push(['preorder', 'out'].includes(b.avail_status) ? b.avail_status : null); }
    for (const k of ['price', 'old_price', 'cost']) if (b[k] !== undefined) { set.push(k + '=?'); vals.push(b[k] === '' || b[k] === null ? null : Number(b[k])); }
    if (!set.length) return res.status(400).json({ error: 'nothing' });
    res.json({ changed: db.prepare(`UPDATE products SET ${set.join(',')}, updated_at=? WHERE site=? AND sku=?`).run(...vals, Date.now(), req.site.id, req.params.sku).changes });
  });
  r.get('/api/reviews', (req, res) => res.json(db.prepare('SELECT r.*, p.name_uk, p.brand FROM reviews r LEFT JOIN products p ON p.site=r.site AND p.sku=r.sku WHERE r.site=? ORDER BY r.approved, r.id DESC LIMIT 200').all(req.site.id)));
  r.patch('/api/reviews/:id', (req, res) => res.json({ changed: db.prepare('UPDATE reviews SET approved=? WHERE site=? AND id=?').run(req.body && req.body.approved ? 1 : 0, req.site.id, +req.params.id).changes }));
  r.delete('/api/reviews/:id', (req, res) => res.json({ changed: db.prepare('DELETE FROM reviews WHERE site=? AND id=?').run(req.site.id, +req.params.id).changes }));
  r.get('/api/subscribers', (req, res) => res.json(db.prepare("SELECT number, created_at, name, phone, email FROM orders WHERE site=? AND json_extract(extra,'$.news')=1 ORDER BY number DESC").all(req.site.id)));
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

  // ---------- фонові задачі: неоплачені онлайн-замовлення через 25 год скасовуємо, оплачені - сповіщення ----------
  function tick() { try { tickOnce(); } catch (e) { console.error('goods tick', e); } }
  function tickOnce() {
    for (const site of Object.values(sitesById())) {
      if (!site.cfg.physical) continue;
      for (const o of db.prepare("SELECT number FROM orders WHERE site=? AND status='awaiting_payment' AND payment_method='mono' AND created_at < ?").all(site.id, Date.now() - 25 * 3600e3)) {
        db.prepare("UPDATE orders SET status='cancelled' WHERE site=? AND number=?").run(site.id, o.number); restoreStock(site.id, o.number);
      }
      for (const o of db.prepare("SELECT * FROM orders WHERE site=? AND status='paid' AND payment_method='mono' AND created_at > ?").all(site.id, Date.now() - 3 * 864e5)) {
        if (!J(o.notified, {}).paid) notify(site, orderText(site, o, '✅ Оплачено')).then((ok) => ok && markNotified(site, o, 'paid')).catch(() => {});
      }
    }
  }
  if (process.env.SHOP_JOBS !== '0') { setTimeout(tick, 30e3).unref(); setInterval(tick, 5 * 60e3).unref(); }
  return { priceGoods, productsFor, restoreStock, isGoods };
};
module.exports.priceGoods = priceGoods;
module.exports.phoneUA = phoneUA;
module.exports.feed = feed;
module.exports.tpl = tpl;
