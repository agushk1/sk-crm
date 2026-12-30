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
addCol('promo_codes', 'skus', 'TEXT');       // JSON артикулів: знижка лише на ці товари (ТЗ Girl hour); NULL = на весь кошик
addCol('products', 'line_name', 'TEXT');
// Власні таблиці модуля (спільну reviews не чіпаємо: тут потрібен тип шкіри й модерація оператором Girl hour)
db.exec(`CREATE TABLE IF NOT EXISTS goods_reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, site TEXT NOT NULL, sku TEXT NOT NULL, lang TEXT, author TEXT, skin TEXT, rating INTEGER, text TEXT, created_at INTEGER, approved INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS goods_reviews_sku ON goods_reviews(site, sku, approved);
CREATE TABLE IF NOT EXISTS goods_survey (site TEXT NOT NULL, number INTEGER NOT NULL, rating INTEGER, comment TEXT, device TEXT, lang TEXT, created_at INTEGER, updated_at INTEGER, PRIMARY KEY (site, number));`);
// «Повідомити про наявність» (ТЗ ч. 6, 8.1): власна черга з каналом (пошта або телефон), обʼємом і галочкою новин; спільну stock_watch (лише e-mail) не чіпаємо.
// Розсилку робимо в релізі 3; до того Хелен пише вручну за списком в адмінці (вкладка «Наявність»).
// журнал пошуку без результату (ТЗ ч. 5, розділ 10): запит, скільки разів, коли востаннє
db.exec(`CREATE TABLE IF NOT EXISTS goods_search_miss (site TEXT NOT NULL, q TEXT NOT NULL, lang TEXT, n INTEGER NOT NULL DEFAULT 0, last_at INTEGER, PRIMARY KEY (site, q))`);
db.exec(`CREATE TABLE IF NOT EXISTS goods_notify (site TEXT NOT NULL, sku TEXT NOT NULL, channel TEXT NOT NULL, contact TEXT NOT NULL, volume TEXT, news INTEGER NOT NULL DEFAULT 0, lang TEXT, created_at INTEGER, notified_at INTEGER, PRIMARY KEY (site, sku, channel, contact))`);
// форма «Чи легко було оформити замовлення?» (ТЗ ч. 6, 8.2): службові дані до відповіді
for (const c of ['consent INTEGER', 'browser TEXT', 'screen TEXT', 'ship TEXT', 'pay TEXT', 'promo INTEGER']) addCol('goods_survey', c.split(' ')[0], c.split(' ')[1]);
const SKINS = ['Жирна', 'Комбінована', 'Суха', 'Чутлива', 'Нормальна'];
function reviewsOf(site, sku) { return db.prepare('SELECT id, author, skin, rating, text, created_at FROM goods_reviews WHERE site=? AND sku=? AND approved=1 ORDER BY created_at DESC').all(site.id, sku); }
addCol('products', 'created_at', 'INTEGER');   // коли додано: «Новинка» живе cfg.newDays днів (NULL = від updated_at)       // назва лінійки латиницею: «Azelaic Acid 10 Serum» (другий рядок назви)

const DEF = {
  freeFrom: 2000,
  methods: ['np_branch', 'np_postomat', 'np_courier'],
  tariffs: { np_branch: 90, np_postomat: 100, np_courier: 150, village: 30 }, // «приблизно», точну суму рахує НП
  codFee: '20 ₴ + 2%',
  shelf: [], shelfMin: 50, shelfMax: 279, // «полиця добивки»: ручний список артикулів 50-279 ₴
  pay: ['cod'],       // онлайн-оплата лише коли явно додано 'mono' у cfg.goods.pay (Вадим 22.12: поки без неї)
  samples: true,
};
const cfgOf = (site) => ({ ...DEF, ...(site.cfg.goods || {}) });
const isGoods = (req) => !!(req.site && req.site.cfg && req.site.cfg.physical);
const STATUS_DEF = { in: { uk: 'В наявності', ru: 'В наличии' }, preorder: { uk: 'Під замовлення: привеземо для тебе', ru: 'Под заказ: привезём для тебя' }, out: { uk: 'Очікується', ru: 'Ожидается' } };

// ---------- шаблони назв: «{brand} {name}», «{brand} {name} {volume}» ----------
const DEF_TPL = {
  h1: '{brand} {name}',
  title: { uk: '{h1}: купити | {site}', ru: '{h1}: купить | {site}' },
  description: { uk: '{brand} {name} {volume} у {site}: оригінал, пробники в кожному замовленні, доставка Новою Поштою.', ru: '{brand} {name} {volume} в {site}: оригинал, пробники в каждом заказе, доставка Новой Почтой.' },
  feed: '{brand} {name} {line} {volume}',
};
function tpl(site, kind, p, lang) {
  const T = { ...DEF_TPL, ...(site.cfg.templates || {}) }[kind];
  const s = typeof T === 'string' ? T : (T[lang] || T.uk);
  // {lname}: англійська назва лінійки, а якщо її немає - назва товару (title «[Бренд] [назва], [обʼєм] | Girl hour», п. 5.2)
  return s.replace(/\{(\w+)\}/g, (m, k) => ({ brand: p.brand || '', name: p.name || '', line: p.line_name || '', lname: p.line_name || p.name || '', volume: p.volume || '', h1: p.h1 || '', site: site.name }[k] ?? '')).replace(/\s+/g, ' ').replace(/\s+([:,.|])/g, (m0, c) => (c === '|' ? ' |' : c)).replace(/,\s*\|/g, ' |').replace(/,\s*$/, '').trim();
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
// Мітки: максимум 2, пріоритет Перевірено → Набір → Хіт → Новинка → Міні; «Новинка» живе cfg.newDays днів від додавання
const STK_ORDER = ['перевірено на собі', 'набір', 'хіт', 'новинка', 'міні'];
function labels(p, newDays) {
  let l = J(p.stickers, []).map((x) => String(x).toLowerCase()).map((x) => (x === 'перевірено' ? 'перевірено на собі' : x));
  const born = p.created_at || p.updated_at || 0;
  if (newDays && born && Date.now() - born > newDays * 864e5) l = l.filter((x) => x !== 'новинка');
  return [...new Set(l)].filter((x) => STK_ORDER.includes(x)).sort((a, b) => STK_ORDER.indexOf(a) - STK_ORDER.indexOf(b)).slice(0, 2);
}
// обʼєм у параметрі адреси (ТЗ ч. 6, 8.7): «30 мл» → 30-ml
const volSlug = (v) => String(v || '').toLowerCase().replace(/мл/g, 'ml').replace(/шт/g, 'sht').replace(/г/g, 'g').replace(/,/g, '.').replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '');
function named(p, lang) {
  const st = statusOf(p);
  const main = !p.grp || p.grp === p.sku;
  return { ...p, name: (lang === 'ru' ? p.name_ru : p.name_uk) || p.name_uk, tagline: (lang === 'ru' ? p.tagline_ru : p.tagline_uk) || p.tagline_uk || '', labels: labels(p, 30), attrs: J(p.attrs, {}), cats: J(p.cats, []),
    status: st, avail: st === 'out' ? 0 : st === 'preorder' ? 99 : p.stock == null ? 99 : p.stock, main, href: main ? p.path : `${p.path}?variant=${encodeURIComponent(volSlug(p.volume) || p.sku)}` };
}
function allProducts(site, lang, withVariants) {
  const list = db.prepare(prodQ + ' ORDER BY p.updated_at DESC').all({ lang, site: site.id }).filter((p) => p.price > 0 || site.cfg.physical).filter((p) => site.cfg.setsOn || p.category_path !== '/nabory/').map((p) => named(p, lang)); // SK/BK: подарунки (ціна 0) - лише в кошику; gh: товар без ціни показуємо зі «Скоро» (ТЗ ч. 6, розділ 1)
  const byGrp = {};
  for (const p of list) if (p.grp) (byGrp[p.grp] = byGrp[p.grp] || []).push(p);
  for (const p of list) p.variants = p.grp ? (byGrp[p.grp] || []).sort((a, b) => (parseFloat(a.volume) || 0) - (parseFloat(b.volume) || 0) || a.price - b.price) : [];
  return withVariants ? list : list.filter((p) => p.main);
}
function productRow(site, sku, lang) {
  const p = db.prepare(prodQ + ' AND p.sku=@sku').get({ lang, site: site.id, sku });
  if (p) return named(p, lang);
  return /^maskbar-\d$/.test(sku) ? maskRow(site, sku, lang) : null;
}
// набір маска-бару (maskbar-1..4): своєї сторінки немає, адреса - сторінка маска-бару з ?typ=; у кошик лише з ціною й коли маска-бар показується
function maskRow(site, sku, lang) {
  const mb = site.cfg.maskBar || {};
  const p = db.prepare('SELECT * FROM products WHERE site=? AND sku=?').get(site.id, sku);
  if (!p || !(p.price > 0) || !mbShow(site)) return null;
  const i = +sku.split('-')[1] - 1;
  return { ...named({ ...p, path: V.langPath(mb.path || '/oblychchia/masky/maska-bar/', lang) }, lang), href: `${V.langPath(mb.path || '/oblychchia/masky/maska-bar/', lang)}${i ? `?typ=${i}` : ''}` };
}
// «Показувати маска-бар» (перемикач в адмінці, kv goods:maskbar:<site>); поки не збережено - як у конфігу (maskBar.on)
function mbShow(site) {
  const v = J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:maskbar:' + site.id) || {}).v, null);
  return v && typeof v.show === 'boolean' ? v.show : !!(site.cfg.maskBar || {}).on;
}
// «Показувати набори» (ТЗ ч. 5, 6.4): /nabory/, сторінки наборів, «Є в наборі», набір на сторінці потреби, блок на головній і пункт меню
// склад маска-бару з адмінки (ТЗ ч. 5, розділ 5: «зручно, якщо склад змінюється в адмінці»): kv goods:mbcomp:<site> поверх даних сторінки.
// UA: задача, код, формат, для кого, як часто, важливо знати; RU: лише коди й формат (задачі RU лишаються з сторінки, поки їх не задано)
function mbVariants(site, lang, variants) {
  const comp = J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:mbcomp:' + site.id) || {}).v, null);
  if (!Array.isArray(comp)) return variants || [];
  const by = {};
  for (const p of db.prepare('SELECT sku, brand, line_name, name_uk FROM products WHERE site=?').all(site.id)) by[p.sku] = p;
  return (variants || []).map((v, i) => {
    const c = comp[i];
    if (!c) return v;
    return { ...v, ...(lang === 'uk' ? { for: c.for, often: c.often, warn: c.warn } : {}),
      nights: (c.nights || []).map((n, j) => { const old = (v.nights || [])[j] || {}, p = by[String(n.code)] || {}; return { ...old, code: String(n.code), format: n.format || old.format, task: lang === 'uk' ? n.task : n.taskRu || old.task, brand: p.brand || old.brand, name: p.line_name || old.name }; }) };
  });
}
function setsShow(site) { return !!(J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:sets:' + site.id) || {}).v, {}) || {}).show; }
const withMb = (site) => { const on = mbShow(site), so = site.cfg.physical ? setsShow(site) : false; return on === !!(site.cfg.maskBar || {}).on && !so ? site : { ...site, cfg: { ...site.cfg, setsOn: so, maskBar: { ...(site.cfg.maskBar || {}), on } } }; };
// набори для карток: ціна, «окремо» (сума цін складу), «дешевше на», фото складу
function setsList(site, lang) {
  const all = allProducts(site, lang, true), by = Object.fromEntries(all.map((p) => [p.sku, p]));
  return all.filter((p) => p.main && p.category_path === '/nabory/').map((p) => setInfo(p, by));
}
function setInfo(p, by, vi = 0) {
  const vs = p.variants && p.variants.length ? p.variants.slice().sort((a, b) => (a.sku.length - b.sku.length) || a.sku.localeCompare(b.sku)) : [p];
  const v = vs[vi] || p, codes = (v.attrs || {})._codes || [];
  const items = codes.map((c) => by[String(c)] || null);
  const sep = items.every((x) => x && x.price > 0) ? items.reduce((a, x) => a + x.price, 0) : 0;
  return { sku: v.sku, href: p.href, name: p.name, for: '', n: codes.length, price: v.price, sep, cheaper: sep > v.price && v.price > 0 ? sep - v.price : 0, imgs: items.map((x) => (x ? J(x.images, [])[0] || '' : '')), need: ((p.attrs || {})['Потреба'] || [])[0] || '', status: v.status, items, codes, variants: vs.map((x) => ({ name: x.volume, sku: x.sku })), vi };
}

// ---------- каталог ----------
function tree(site) {
  const byPath = {};
  const walk = (list, parent) => (list || []).forEach((c) => { byPath[c.path] = { ...c, parent }; walk(c.children, c.path); });
  for (const k of ['catalog', 'needs', 'actives', 'collections']) walk(site.cfg[k], null);
  for (const [k, kind] of [['needs', 'need'], ['actives', 'active'], ['collections', 'collection']]) for (const c of site.cfg[k] || []) byPath[c.path].kind = kind;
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
  // ручний список кодів (імпорт сторінок, «Товари підбірки»): саме ці товари в заданому порядку
  if (Array.isArray(d.products) && d.products.length) { const ord = d.products.map(String); return list.filter((p) => ord.includes(p.sku)).sort((a, b) => ord.indexOf(a.sku) - ord.indexOf(b.sku)); }
  if (rule) {
    if (rule.all) return list;
    // «Хіти з Кореї» (ТЗ ч. 6, розділ 5): нагорода («показувати: так») або оцінка Olive Young, плюс ручні коди; спершу нагороди, потім оцінки, потім ручні
    if (rule.korea) {
      const w = (p) => { const x = J(p.pdata, {}); return x.award ? 0 : x.oy ? 1 : (rule.extra || []).includes(p.sku) ? 2 : -1; };
      return list.filter((p) => w(p) >= 0).sort((a, b) => w(a) - w(b));
    }
    if (rule.maxPrice) list = list.filter((p) => p.price <= rule.maxPrice);
    if (rule.sticker) list = list.filter((p) => J(p.stickers, []).map((s) => String(s).toLowerCase()).includes(rule.sticker.toLowerCase()));
    if (rule.attr) list = list.filter((p) => has(p, rule.attr, rule.value));
    return list;
  }
  const ds = descendants(site, base);
  return list.filter((p) => ds.has(p.category_path) || p.cats.some((c) => ds.has(c)));
}

// Фільтри: ?f=Бренд:SKIN1004|Anua;Тип шкіри:Суха & ?price=100-500
function parseF(q) {
  const out = {};
  String(q || '').split(';').filter(Boolean).forEach((part) => { const i = part.indexOf(':'); if (i > 0) out[part.slice(0, i)] = part.slice(i + 1).split('|').filter(Boolean); });
  return out;
}
// Спеціальні фільтри: «Перевірено на собі» (мітка), «Наявність» (статус), «Ціна» (діапазони); решта - характеристики товару
const valsOf = (p, k) => {
  if (k === 'Бренд') return [p.brand].filter(Boolean);
  if (k === 'Перевірено на собі') return p.labels.includes('перевірено на собі') ? ['так'] : [];
  if (k === 'Наявність') return p.status === 'in' ? ['в наявності'] : p.status === 'preorder' ? ['під замовлення'] : [];
  // «Для всіх» у фільтрі «Тип шкіри» окремим пунктом не показуємо: такий товар підходить під будь-який обраний тип (ТЗ ч. 5, 4.6)
  if (k === 'Тип шкіри' && [].concat(p.attrs[k] || []).includes('Для всіх')) return ['Нормальна', 'Суха', 'Комбінована', 'Жирна', 'Чутлива'];
  return [].concat(p.attrs[k] || []).map(String);
};
function applyF(list, sel) { return list.filter((p) => Object.entries(sel).every(([k, vs]) => !vs.length || valsOf(p, k).some((v) => vs.includes(v)))); }
// Які фільтри на якій сторінці (ТЗ): категорії - усі, крім «Тип засобу»; Губи/Руки - свій список (node.filters);
// потреба без «Потреба», актив без «Актив», бренд без «Бренд»; хаби й підбірки - з «Тип засобу». Порожні значення ховаємо.
function filterKeys(site, node, page) {
  const cfg = site.cfg;
  let keys = node && node.filters ? node.filters : node && (node.kind === 'need' || node.kind === 'active' || node.kind === 'collection' || node.hub) || page.type === 'brand' || J(page.data, {}).hub ? cfg.filtersHub || cfg.filters || [] : cfg.filters || [];
  if (!keys.includes('Бренд') && !(node && node.filters)) keys = [...keys.slice(0, 3), 'Бренд', ...keys.slice(3)];
  const drop = node && node.kind === 'need' ? 'Потреба' : node && node.kind === 'active' ? 'Актив' : page.type === 'brand' ? 'Бренд' : '';
  return keys.filter((k) => k !== drop);
}
function facets(site, list, sel, keys) {
  const res = [];
  for (const k of keys) {
    if (k === 'Ціна') { res.push({ key: k, price: true }); continue; }
    const others = applyF(list, Object.fromEntries(Object.entries(sel).filter(([kk]) => kk !== k)));
    const cnt = {};
    for (const p of others) for (const v of valsOf(p, k)) cnt[v] = (cnt[v] || 0) + 1;
    let vals = Object.entries(cnt).sort((a, b) => a[0].localeCompare(b[0], 'uk'));
    if (k === 'Потреба') { const ord = (site.cfg.needs || []).map((x) => x.rule && x.rule.value); const i = (v) => (ord.includes(v) ? ord.indexOf(v) : 99); vals = vals.sort((a, b) => i(a[0]) - i(b[0])); }
    if (vals.length || (sel[k] || []).length) res.push({ key: k, flag: k === 'Перевірено на собі' || k === 'Наявність', vals: vals.map(([v, n]) => ({ v, n, on: (sel[k] || []).includes(v) })) });
  }
  return res;
}

// Пошук: бренду в назві немає, тому шукаємо за брендом, назвою, обʼємом, активами, розділом і синонімами («скін» -> SKIN1004).
// ТЗ ч. 5, розділ 10 + аркуш «SEO-вимоги»: без регістру, апострофа, дефіса, крапки й пробілу; одна помилка прощається.
const norm = (s) => String(s || '').toLowerCase().replace(/[ʼ'’`.\-]/g, '').replace(/ё/g, 'е');
const R2 = (() => { try { return require('../../scripts/gh-data/reliz2.json'); } catch { return {}; } })();
// синоніми аркуша: фраза -> варіанти (будь-який з них), напр. «патчі» -> «Патчі під очі» або «Патчі на прищі»
const SYN2 = (() => {
  const out = [];
  for (const [a, b] of R2.synonyms || []) {
    const brandRow = !/[а-яіїєґ]/i.test(a) || /^[A-Z]/.test(a);
    // рядок бренду: «SKIN1004 | скін 1004, скін…»; рядок запиту: «педи, тонер педи | Пади»
    const [phr, tgt] = brandRow && !/,/.test(a) ? [b, a] : [a, b];
    const alts = String(tgt).split(/\s*,\s*|\s+і\s+/).map((x) => norm(x.replace(/^засоби для\s+/i, '')).replace(/\s+/g, '')).filter(Boolean);
    for (const p of String(phr).split(/\s*,\s*/).map((x) => norm(x).replace(/\s+/g, ' ').trim()).filter(Boolean)) out.push([p, alts]);
  }
  return out.sort((x, y) => y[0].length - x[0].length);
})();
const lev1 = (a, b) => { // відстань Левенштейна не більше 1 (одна помилка: заміна, пропуск, зайва літера, переставлені сусідні)
  if (a === b) return true;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0; while (i < la && i < lb && a[i] === b[i]) i++;
  if (la === lb) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
};
function search(site, lang, q) {
  const syn = Object.fromEntries(Object.entries(site.cfg.synonyms || {}).map(([k, v]) => [norm(k), norm(v)]));
  // кирилиця брендів фразою (аркуш «Бренди кирилицею»: «кос де баха» -> Cos De BAHA)
  let nq = ` ${norm(q).replace(/\s+/g, ' ')} `;
  for (const [ph, name] of Object.entries(site.cfg.brandSyn || {}).sort((a, b) => b[0].length - a[0].length)) nq = nq.split(` ${norm(ph)} `).join(` ${norm(name).replace(/\s/g, '')} `);
  const groups = []; // кожна група = кілька варіантів, товар має збігтися хоча б з одним
  for (const [ph, alts] of SYN2) if (nq.includes(` ${ph} `)) { nq = nq.split(` ${ph} `).join(' '); groups.push(alts); }
  for (const w of nq.split(/\s+/).filter(Boolean)) groups.push([syn[w] || w]);
  if (!groups.length) return [];
  const T = tree(site);
  return allProducts(site, lang).map((p) => {
    const brand = norm(p.brand).replace(/\s/g, '');
    const chain = []; for (let n = T[p.category_path]; n; n = n.parent && T[n.parent]) chain.push(n.uk || '', n.ru || '');
    const hay = norm(`${p.brand} ${brand} ${p.name_uk} ${p.name_ru} ${p.line_name || ''} ${p.volume} ${p.sku} ${chain.join(' ')} ${Object.values(p.attrs).flat().join(' ')}`);
    const flat = hay.replace(/\s+/g, ''), hw = hay.split(/\s+/).filter((w) => w.length >= 4);
    const hit = (w) => { const f = w.replace(/\s/g, ''); return hay.includes(w) || flat.includes(f) || (f.length >= 5 && hw.some((x) => lev1(f, x) || (x.length > f.length && lev1(f, x.slice(0, f.length))))); };
    if (!groups.every((g) => g.some(hit))) return null;
    const ws = groups.flat();
    return { p, score: ws.filter((w) => brand.startsWith(w.replace(/\s/g, ''))).length * 2 + ws.filter((w) => norm(p.name).includes(w)).length };
  }).filter(Boolean).sort((a, b) => b.score - a.score).map((x) => x.p);
}

// ---------- кошик ----------
// Промокод: відсоток на конкретні товари (skus) або на весь кошик. Помилки (ТЗ): немає коду, строк минув, не той товар, уже використано.
function promoFor(site, code, email, lines) {
  if (!code) return { discount: 0 };
  const pc = db.prepare('SELECT * FROM promo_codes WHERE site=? AND code=? COLLATE NOCASE AND active=1').get(site.id, String(code).trim());
  if (!pc) return { discount: 0, err: 'unknown' };
  if (pc.expires && pc.expires < new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' })) return { discount: 0, err: 'expired' };
  if (pc.max_uses && pc.uses >= pc.max_uses) return { discount: 0, err: 'used' };
  if (pc.email && (!email || pc.email.toLowerCase() !== String(email).trim().toLowerCase())) return { discount: 0, err: 'email' };
  const skus = J(pc.skus, null);
  const hit = skus && skus.length ? lines.filter((l) => skus.includes(l.article) || skus.includes(l.grp)) : lines;
  if (!hit.length) return { discount: 0, err: 'product' };
  return { code: pc.code, percent: pc.percent, on: skus && skus.length ? hit.map((l) => l.title + (l.line ? ' ' + l.line : '')) : null, discount: Math.floor((hit.reduce((a, l) => a + l.price * l.qty, 0) * pc.percent) / 100) };
}
const phoneUA = (s) => { const d = String(s || '').replace(/\D/g, ''); const n = d.length === 9 ? '380' + d : d.length === 10 && d[0] === '0' ? '38' + d : d; return /^380\d{9}$/.test(n) ? '+' + n : null; };
function soldCount(site) {
  const out = {};
  for (const o of db.prepare("SELECT items FROM orders WHERE site=? AND status NOT IN ('cancelled','returned') AND created_at > ?").all(site.id, Date.now() - 90 * 864e5))
    for (const i of J(o.items, [])) if (!i.gift) out[i.article] = (out[i.article] || 0) + i.qty;
  return out;
}
function priceGoods(site, b) {
  const lang = b.lang === 'ru' ? 'ru' : 'uk';
  const G = cfgOf(site);
  const lines = [], gone = [];
  const want = new Map();
  for (const it of (b.items || []).slice(0, 60)) { const s = String(it.sku || ''); want.set(s, (want.get(s) || 0) + (parseInt(it.qty, 10) || 1)); }
  for (const [sku, w] of want) {
    const p = productRow(site, sku, lang);
    if (!p || p.avail <= 0 || !(p.price > 0)) { gone.push(sku); continue; } // без ціни (ТЗ ч. 6, розділ 1) у кошик не потрапляє
    const qty = Math.max(1, Math.min(99, w, p.avail));
    lines.push({ ...((p.attrs || {})._kit ? { kit: p.attrs._kit } : {}), article: p.sku, grp: p.grp || null, title: p.name, line: p.line_name || '', brand: p.brand || '', volume: p.volume || '', qty, price: p.price, old: p.old_price || null, path: p.href, image: J(p.images, [])[0] || '', limited: w > p.avail ? p.avail : 0, preorder: p.status === 'preorder' });
  }
  const sum = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const pr = promoFor(site, b.promo, b.email, lines);
  const total = sum - pr.discount;
  const free = total >= G.freeFrom; // поріг рахуємо від суми після знижки
  return {
    lines, gone, sum, discount: pr.discount, promo: pr.code || null, promoPercent: pr.percent || null, promoOn: pr.on || null, promoErr: b.promo && pr.err ? pr.err : null, total,
    freeFrom: G.freeFrom, freeLeft: Math.max(0, G.freeFrom - total), ship: free ? 0 : null, tariffs: G.tariffs,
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
  // демо-товари тестової копії (артикул demo-…) у фід не йдуть: ТЗ ч. 5, 10.2 - перед переїздом їх видаляємо, у Merchant їм не місце
  const items = allProducts(site, lang, true).filter((p) => p.price > 0 && p.status === 'in' && !/^demo-/i.test(p.sku)).map((p) => { // без ціни у фід не йде (ТЗ ч. 6, розділ 1); лише «В наявності» (ТЗ ч. 5, 10.3)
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
  const only = (fn) => (req, res, next) => { if (!isGoods(req)) return next(); req.site = withMb(req.site); return fn(req, res, next); };

  // Оплатні маршрути двигуна ключів (дооплата, upsell, підписки) для фізичних сайтів закриті; повторна оплата - лише коли mono увімкнено
  app.post(['/api/upsell', '/api/subscribe', '/api/subscription/cancel', '/api/mono/sub-webhook'], only((req, res) => res.status(404).json({ error: 'not available' })));
  app.post('/api/order/:n/:token/pay', only((req, res, next) => (monoOn(req.site, cfgOf(req.site)) ? next() : res.status(400).json({ error: 'Онлайн-оплата поки недоступна, оплата при отриманні' }))));

  // Реквізити ФОП, e-mail, дата редакції: поля в операторській («Налаштування»), поверх заглушок із конфігу
  app.use(only((req, res, next) => {
    const L = J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:legal:' + req.site.id) || {}).v, null);
    if (L) req.site = { ...req.site, cfg: { ...req.site.cfg, legal: { ...(req.site.cfg.legal || {}), ...L } } };
    next();
  }));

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

  app.post('/api/checkout', only(async (req, res) => {
    const site = req.site, b = req.body || {}, G = cfgOf(site);
    const lang = b.lang === 'ru' ? 'ru' : 'uk', ru = lang === 'ru';
    const err = (uk, r) => res.status(400).json({ error: ru ? r : uk });
    const last = String(b.last || '').trim().slice(0, 60), first = String(b.first || '').trim().slice(0, 60);
    if (!last || !first) return err('Вкажіть прізвище та імʼя отримувача', 'Укажите фамилию и имя получателя');
    const phone = phoneUA(b.phone);
    if (!phone) return err('Перевірте номер телефону', 'Проверьте номер телефона');
    const email = String(b.email || '').trim().slice(0, 120);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err('Перевірте e-mail: туди надішлемо статус замовлення', 'Проверьте e-mail: туда пришлём статус заказа');
    const s = b.ship || {};
    if (!G.methods.includes(s.method)) return err('Оберіть спосіб доставки', 'Выберите способ доставки');
    const ship = { method: s.method };
    {
      ship.city = String(s.city || '').trim().slice(0, 120); ship.cityRef = /^[0-9a-f-]{36}$/i.test(s.cityRef || '') ? s.cityRef : '';
      if (!ship.city) return err('Вкажіть місто', 'Укажите город');
      if (s.method === 'np_courier' || s.method === 'ukrposhta') { ship.address = String(s.address || '').trim().slice(0, 200); if (!ship.address) return err('Вкажіть адресу доставки', 'Укажите адрес доставки'); }
      else { ship.wh = String(s.wh || '').trim().slice(0, 200); ship.whRef = /^[0-9a-f-]{36}$/i.test(s.whRef || '') ? s.whRef : ''; if (!ship.wh) return err(s.method === 'np_postomat' ? 'Оберіть поштомат' : 'Оберіть відділення', s.method === 'np_postomat' ? 'Выберите почтомат' : 'Выберите отделение'); }
    }
    const canMono = monoOn(site, G);
    const method = b.pay === 'mono' && canMono ? 'mono' : 'cod';
    if (method === 'cod' && !G.pay.includes('cod')) return err('Оберіть оплату', 'Выберите оплату');
    if (b.other && b.recipient && (!String(b.recipient.last || '').trim() || !String(b.recipient.first || '').trim() || !phoneUA(b.recipient.phone))) return err('Заповніть дані того, хто забере посилку', 'Заполните данные получателя посылки');
    const c = priceGoods(site, { ...b, method: s.method, email, phone });
    if (!c.lines.length) return err('Кошик порожній або товару вже немає', 'Корзина пуста или товара уже нет');
    const lines = c.lines.map(({ article, title, brand, volume, qty, price, preorder }) => ({ article, title, brand, volume, qty, price, preorder: preorder || undefined }));
    const o = {
      site: site.id, created_at: Date.now(), status: method === 'mono' ? 'awaiting_payment' : 'new', amount: c.total, discount: c.discount, promo_code: c.promo,
      payment_method: method, name: `${last} ${first}`, email, phone, comment: String(b.comment || '').slice(0, 1000), lang, items: '[]',
      utm: JSON.stringify(b.utm || {}), gclid: b.gclid || null, referrer: String(b.referrer || '').slice(0, 500), landing_page: String(b.landing || '').slice(0, 500),
      token: crypto.randomBytes(12).toString('hex'), channel: 'delivery', ship: JSON.stringify({ ...ship, cost: c.ship }),
      extra: JSON.stringify({ skin: String(b.skin || '').slice(0, 60) || undefined, noCall: !!b.noCall || undefined, news: !!b.news || undefined, newsAt: b.news ? new Date().toISOString() : undefined,
        recipient: b.other && b.recipient ? { last: String(b.recipient.last || '').slice(0, 60), first: String(b.recipient.first || '').slice(0, 60), phone: phoneUA(b.recipient.phone) || String(b.recipient.phone || '').slice(0, 20) } : undefined }),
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
  const hits = (site, lang, n = 8) => { const all = allProducts(site, lang); const h = all.filter((p) => p.labels.includes('хіт')); return (h.length ? h : all.filter((p) => p.avail > 0)).slice(0, n); };
  const ctx = (site) => ({ tree: tree(site), statuses: { ...STATUS_DEF, ...(site.cfg.statuses || {}) }, G: cfgOf(site) });

  // Добивка до безкоштовної доставки: ручна «полиця» (cfg.goods.shelf), інакше товари в наявності 50-279 ₴
  const shelf = (site, lang, G) => { const all = allProducts(site, lang).filter((p) => p.avail > 0 && p.price >= G.shelfMin && p.price <= G.shelfMax); return (G.shelf.length ? G.shelf.map((k) => all.find((p) => p.sku === k)).filter(Boolean) : all).slice(0, 12); };
  app.get(['/cart/', '/ru/cart/'], only((req, res) => {
    const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk', G = cfgOf(req.site);
    res.send(V.cartPage(req.site, { lang, path: req.path, title: lang === 'ru' ? 'Корзина' : 'Кошик', canonical: '', type: 'cart' }, { ...ctx(req.site), ...G, canMono: monoOn(req.site, G), SHIP_T, extra: shelf(req.site, lang, G), checked: allProducts(req.site, lang).filter((x) => x.labels.includes('перевірено на собі')).slice(0, 8) }));
  }));
  app.get(['/checkout/', '/ru/checkout/'], only((req, res) => {
    const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk', G = cfgOf(req.site);
    res.send(V.checkoutPage(req.site, { lang, path: req.path, title: lang === 'ru' ? 'Оформление' : 'Оформлення', canonical: '', type: 'checkout' }, { ...ctx(req.site), ...G, canMono: monoOn(req.site, G), SHIP_T }));
  }));
  app.get('/api/goods/shelf', only((req, res) => { const lang = req.query.lang === 'ru' ? 'ru' : 'uk'; res.json(shelf(req.site, lang, cfgOf(req.site)).map((p) => ({ sku: p.sku, brand: p.brand, name: p.name, price: p.price, image: J(p.images, [])[0] || '', path: p.href }))); }));
  // Рекомендації у флай-кошику (дошка «Кошик · стани смуги»): A - далі ніж 500 ₴ до порога: наступний крок рутини до того, що в кошику;
  // B - лишилось ≤500 ₴: дрібниці з ціною ≤ залишок + 300 ₴, від найближчої до залишку; C - поріг є: «Ще трохи для себе» (полиця добивки)
  app.get('/api/goods/recs', only((req, res) => {
    const lang = req.query.lang === 'ru' ? 'ru' : 'uk', G = cfgOf(req.site), left = +req.query.left || 0;
    const inCart = String(req.query.skus || '').split(',').filter(Boolean);
    const all = allProducts(req.site, lang).filter((p) => p.avail > 0 && !p.variants.length && !inCart.includes(p.sku) && !inCart.includes(p.grp));
    let list;
    if (left > 500) {
      const cats = inCart.map((k) => (productRow(req.site, k, lang) || {}).category_path).filter(Boolean);
      const steps = (req.site.cfg.routine || []).map((r) => r.path);
      const nx = [...new Set(cats.map((c) => steps.findIndex((s) => c.startsWith(s))).filter((i) => i >= 0).map((i) => steps[i + 1]).filter(Boolean))];
      list = all.filter((p) => nx.some((s) => (p.category_path || '').startsWith(s)));
      if (list.length < 3) list = list.concat(all.filter((p) => !list.includes(p) && p.labels.includes('хіт')));
    } else if (left > 0) list = all.filter((p) => p.price <= left + 300).sort((a, b) => Math.abs(a.price - left) - Math.abs(b.price - left));
    else list = shelf(req.site, lang, G).filter((p) => all.includes(p));
    if (list.length < 3) list = list.concat(all.filter((p) => !list.includes(p)).sort((a, b) => a.price - b.price));
    res.json(list.slice(0, 3).map((p) => ({ sku: p.sku, brand: p.brand, name: p.name, price: p.price, image: J(p.images, [])[0] || '', path: p.href })));
  }));
  // Відгук покупця: на модерацію (approved=0), на сайті лише після «Показати» в кабінеті оператора
  const hits10 = new Map();
  const flood = (req, k) => { const now = Date.now(), key = k + (req.ip || ''), a = (hits10.get(key) || []).filter((x) => now - x < 600000); a.push(now); hits10.set(key, a); return a.length > 5; };
  app.post('/api/goods/review', only((req, res) => {
    const b = req.body || {}, sku = String(b.sku || ''), rating = Math.round(+b.rating);
    if (flood(req, 'rv')) return res.status(429).json({ error: 'later' });
    if (!productRow(req.site, sku, 'uk') || !(rating >= 1 && rating <= 5) || String(b.text || '').trim().length < 3 || b.website) return res.status(400).json({ error: 'bad' });
    db.prepare('INSERT INTO goods_reviews(site,sku,lang,author,skin,rating,text,created_at,approved) VALUES (?,?,?,?,?,?,?,?,0)').run(req.site.id, sku, b.lang === 'ru' ? 'ru' : 'uk', String(b.author || '').trim().slice(0, 40), SKINS.includes(b.skin) ? b.skin : '', rating, String(b.text).trim().slice(0, 1500), Date.now());
    notify(req.site, `Новий відгук на ${sku}: ${'★'.repeat(rating)}\n${String(b.text).trim().slice(0, 300)}\nМодерація: /admin/goods/#reviews`).catch(() => {});
    // лист Хелен про новий відгук (ТЗ ч. 5, 4.4) на ту саму адресу, що й відгуки про оформлення; поки немає відправника - чернетка в журналі пошти
    const to = (J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:survey:' + req.site.id) || {}).v, {}).email || '').trim();
    if (to) require('../mail').send(req.site, 'review', sku, to, `Girl hour: новий відгук на товар ${sku}, ${rating} з 5`, `<p>${'★'.repeat(rating)}</p><p>${V.esc(String(b.text).trim().slice(0, 1500))}</p><p>Опублікувати чи відхилити: https://${req.site.domain}/admin/goods/#reviews</p>`).catch((e) => console.error('review mail', e.message));
    res.json({ ok: true });
  }));
  // Опитування на «Дякуємо» (правки Лени, ч. 2): одна відповідь на замовлення, оцінка зберігається одразу; без персональних даних
  app.post('/api/goods/survey', only(async (req, res) => {
    const b = req.body || {}, n = +b.n, rating = b.rating == null || b.rating === '' ? null : Math.round(+b.rating);
    const o = db.prepare('SELECT number, ship, payment_method, promo_code FROM orders WHERE site=? AND number=? AND token=?').get(req.site.id, n, String(b.token || ''));
    const comment = typeof b.comment === 'string' ? b.comment.trim().slice(0, 1000) : '';
    if (!o || (rating !== null && !(rating >= 1 && rating <= 5)) || (rating === null && !comment)) return res.status(400).json({ error: 'bad' });
    if (db.prepare('SELECT 1 FROM goods_survey WHERE site=? AND number=?').get(req.site.id, n)) return res.json({ ok: true, done: true }); // на цьому замовленні вже відповіли
    const now = Date.now(), ua = String(req.headers['user-agent'] || '');
    const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'інший';
    const ship = (J(o.ship, {}) || {}).method || '';
    db.prepare(`INSERT INTO goods_survey(site,number,rating,comment,device,lang,created_at,updated_at,consent,browser,screen,ship,pay,promo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(req.site.id, n, rating, comment || null, b.device === 'phone' ? 'phone' : b.device === 'tablet' ? 'tablet' : 'desktop', b.lang === 'ru' ? 'ru' : 'uk', now, now, b.consent ? 1 : 0, browser, String(b.screen || '').slice(0, 20), ship, o.payment_method || '', o.promo_code ? 1 : 0);
    // оцінка 1–3 або є текст: лист Хелен на адресу з налаштувань (поки немає відправника, лист лягає чернеткою в журнал пошти)
    const to = (J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:survey:' + req.site.id) || {}).v, {}).email || '').trim();
    if (to && ((rating && rating <= 3) || comment)) {
      try { await require('../mail').send(req.site, 'survey', n, to, `Girl hour: відгук про оформлення, замовлення №${n}${rating ? `, оцінка ${rating}` : ''}`, `<p>Оцінка: <b>${rating || '—'}</b> з 5</p><p>${V.esc(comment) || '(без тексту)'}</p><p>Замовлення №${n}${b.consent ? ' · можна написати клієнтці' : ''}</p>`); } catch (e) { console.error('survey mail', e.message); }
    }
    res.json({ ok: true });
  }));
  app.post('/api/goods/notify', only((req, res) => {
    const b = req.body || {}, channel = b.channel === 'phone' ? 'phone' : 'email';
    let contact = String(b.contact || '').trim().toLowerCase();
    if (channel === 'phone') { const d = contact.replace(/\D/g, '').replace(/^380/, '').replace(/^0/, ''); contact = d.length === 9 ? '+380' + d : ''; }
    else if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(contact)) contact = '';
    const p = productRow(req.site, String(b.sku || ''), 'uk');
    if (!contact || !p) return res.status(400).json({ error: channel });
    if (flood(req, 'ntf')) return res.status(429).json({ error: 'later' });
    const r = db.prepare('INSERT OR IGNORE INTO goods_notify(site,sku,channel,contact,volume,news,lang,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(req.site.id, p.sku, channel, contact, p.volume || '', b.news ? 1 : 0, b.lang === 'ru' ? 'ru' : 'uk', Date.now());
    if (!r.changes) { const w = db.prepare('SELECT notified_at FROM goods_notify WHERE site=? AND sku=? AND channel=? AND contact=?').get(req.site.id, p.sku, channel, contact); if (w && w.notified_at) db.prepare('UPDATE goods_notify SET notified_at=NULL, created_at=? WHERE site=? AND sku=? AND channel=? AND contact=?').run(Date.now(), req.site.id, p.sku, channel, contact); else return res.json({ ok: true, already: true }); }
    res.json({ ok: true });
  }));
  app.get(['/order/:n/:token/', '/ru/order/:n/:token/'], only((req, res, next) => {
    const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=? AND token=?').get(req.site.id, +req.params.n, req.params.token);
    if (!o) return next();
    const lang = o.lang === 'ru' ? 'ru' : 'uk';
    res.send(V.thanksPage(req.site, { lang, path: lang === 'ru' ? '/ru/' : '/', title: `№${o.number}`, canonical: '', type: 'thanks' }, o, { SHIP_T, PAY_T, survey: db.prepare('SELECT * FROM goods_survey WHERE site=? AND number=?').get(req.site.id, o.number) }));
  }));
  // фід Google Merchant за адресою /feed.xml (ТЗ ч. 5, 10.3): лише «В наявності» з ціною
  app.get(['/feed.xml', '/ru/feed.xml'], only((req, res) => feed(req, res, req.path.startsWith('/ru/') ? 'ru' : 'uk')));
  app.get(['/search/', '/ru/search/'], only((req, res) => {
    const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
    const q = String(req.query.q || '').trim().slice(0, 80);
    const list = search(req.site, lang, q);
    // журнал без результату: запит 2–60 знаків, не частіше за ліміт запитів з однієї адреси, у таблиці не більше 2000 рядків (найстаріші за датою видаляються)
    if (q.length >= 2 && q.length <= 60 && !list.length && !flood(req, 'sm')) {
      db.prepare('INSERT INTO goods_search_miss(site,q,lang,n,last_at) VALUES (?,?,?,1,?) ON CONFLICT(site,q) DO UPDATE SET n=n+1, last_at=excluded.last_at, lang=excluded.lang').run(req.site.id, q.toLowerCase(), lang, Date.now());
      db.prepare('DELETE FROM goods_search_miss WHERE site=? AND q NOT IN (SELECT q FROM goods_search_miss WHERE site=? ORDER BY last_at DESC LIMIT 2000)').run(req.site.id, req.site.id);
    }
    res.send(V.listPage(req.site, { lang, path: req.path, type: 'search', title: q, h1: (lang === 'ru' ? 'Поиск: ' : 'Пошук: ') + q, robots: 'noindex, follow', canonical: '' }, list.slice(0, 48), { facets: [], q, total: list.length, hits: list.length ? [] : hits(req.site, lang, 4), num: 1, pages: 1, ...ctx(req.site) }));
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
    let page = pageAt(site, p);
    // RU-сторінку показуємо лише з готовим перекладом (ТЗ ч. 5, розділ 8): немає RU-сторінки, а UA є - 301 на UA
    if (!page && lang === 'ru' && pageAt(site, V.langPath(p, 'uk'))) return res.redirect(301, V.langPath(p, 'uk') + (req.url.slice(req.path.length) || ''));
    if (!page) return res.status(404).send(V.notFound(site, lang, hits(site, lang, 8)));
    { // hreflang другої мови лише коли та сторінка є й опублікована (розділ 8)
      const alt = J(page.alternates, null), o = lang === 'ru' ? 'uk' : 'ru';
      if (alt && alt[o] && !pageAt(site, V.langPath(V.langPath(p, 'uk'), o))) { delete alt[o]; page.alternates = JSON.stringify(alt); }
    }
    res.set('Cache-Control', 'public, max-age=60');
    const d = J(page.data, {});
    const X = ctx(site);
    switch (page.type) {
      case 'product': {
        const all = allProducts(site, page.lang, true);
        const base = all.find((x) => x.sku === page.sku);
        if (!base) return res.status(404).send(V.notFound(site, lang, hits(site, lang, 8)));
        if (d.set) { // сторінка набору (ТЗ ч. 5, 6.2)
          const by = Object.fromEntries(all.map((p) => [p.sku, p]));
          const vi = Math.max(0, (parseInt(req.query.v, 10) || 1) - 1);
          const s = setInfo(base, by, vi);
          const others = setsList(site, page.lang).filter((o) => o.sku !== base.sku && o.sku !== s.sku);
          return res.send(V.setPage(site, { ...page, title: page.title || `${V.esc(page.h1).replace(/\*/g, '')} | Girl hour`, canonical: `https://${site.domain}${page.path}`, robots: site.cfg.setsOn ? page.robots : 'noindex, follow' }, { ...s, vi: Math.min(vi, s.variants.length - 1), others }, X));
        }
        const variants = base.variants.length ? base.variants : [base];
        const prod = (req.query.variant && variants.find((v) => volSlug(v.volume) === String(req.query.variant))) || (req.query.v && variants.find((v) => v.sku === req.query.v)) || base;
        const mains = all.filter((x) => x.main && x.sku !== base.sku);
        // рекомендації (ТЗ ч. 5, 4.3): порядок «Перевірено» → «Хіт» → решта, «Під замовлення» в кінці; поточного товару немає
        const rk = (x) => (x.status === 'preorder' ? 10 : 0) + (x.labels.includes('перевірено на собі') ? 0 : x.labels.includes('хіт') ? 1 : 2);
        const rsort = (l) => l.map((x, i) => [x, i]).sort((a, b2) => rk(a[0]) - rk(b2[0]) || a[1] - b2[1]).map((a) => a[0]);
        const need1 = [].concat((base.attrs || {})['Потреба'] || [])[0];
        let related = (d.related || []).map((s) => mains.find((x) => x.sku === String(s))).filter(Boolean);
        // «З чим поєднувати» без ручного списку: наступний крок рутини (тонер -> сироватка -> крем -> SPF)
        const steps = (site.cfg.routine || []).map((r) => r.path), si = steps.findIndex((s) => (base.category_path || '').startsWith(s));
        if (!related.length && si >= 0) {
          // сусідні кроки рутини з тією ж потребою; для ретинолу й кислот SPF першим
          const near = [steps[si + 1], steps[si - 1]].filter(Boolean), spf = steps.find((s) => /spf/.test(s));
          const acid = [].concat((base.attrs || {})['Актив'] || []).some((a) => /ретинол|кислот/i.test(a));
          const pick = (pfx) => mains.filter((x) => (x.category_path || '').startsWith(pfx));
          let pool = [...(acid && spf ? pick(spf) : []), ...near.flatMap(pick)];
          const same = pool.filter((x) => !need1 || [].concat((x.attrs || {})['Потреба'] || []).includes(need1));
          related = [...new Set([...(acid && spf ? pick(spf) : []), ...(same.length >= 2 ? same : pool)])];
        }
        if (related.length < 2) related = [];
        const catNode = tree(site)[V.langPath(base.category_path || '', 'uk')];
        // коди 99 і 222 у рекомендації не ставимо (аркуш «Рекомендації»)
        const NOREC = new Set(['99', '222']);
        related = related.filter((x) => !NOREC.has(x.sku));
        if (related.length < 2) related = [];
        const sameCat = mains.filter((x) => x.category_path === base.category_path && !NOREC.has(x.sku));
        let similar = sameCat.filter((x) => need1 && [].concat((x.attrs || {})['Потреба'] || [])[0] === need1);
        if (similar.length < 4) similar = [...similar, ...sameCat.filter((x) => !similar.includes(x))];
        similar = rsort(similar).slice(0, 8); related = rsort(related).slice(0, 8);
        let sameBrand = rsort(mains.filter((x) => !NOREC.has(x.sku) && base.brand && (x.brand || '').toLowerCase() === base.brand.toLowerCase())).slice(0, 8);
        if (sameBrand.length < 2) sameBrand = [];
        // банери: скільки товарів на сторінці (банер лише коли їх щонайменше 3); верхній розділ товару для «Усі [категорія]»
        const cntCache = {};
        const count = (p0) => { if (cntCache[p0] != null) return cntCache[p0]; const pg = pageAt(site, V.langPath(p0, page.lang)) || { path: p0, data: '{}' }; return (cntCache[p0] = productsFor(site, pg, page.lang).length); };
        const T0 = tree(site); let topNode = T0[V.langPath(base.category_path || '', 'uk')];
        while (topNode && topNode.parent && T0[topNode.parent] && !T0[topNode.parent].hub) topNode = T0[topNode.parent];
        // аромат / відтінок (п. 5.6): окремі товари зі своїми сторінками; плашки ведуть на «сестер» - той самий бренд, розділ і назва
        const famKey = ['Аромат', 'Відтінок'].find((k) => (base.attrs || {})[k]);
        const family = famKey ? all.filter((x) => x.main && x.brand === base.brand && x.category_path === base.category_path && x.name_uk === base.name_uk && (x.attrs || {})[famKey]) : [];
        const brandPage = base.brand ? db.prepare("SELECT path FROM pages WHERE site=? AND lang=? AND type='brand' AND json_extract(data,'$.brand')=? COLLATE NOCASE").get(site.id, page.lang, base.brand) : null;
        const h1 = d.h1 || tpl(site, 'h1', base, page.lang);
        // SEO-текст сторінки (ТЗ ч. 6, 8.3): href="/…/" - адреса сайту (на RU з /ru), href="tovar:КОД" - картка товару; прихований чи знятий товар - лише слова
        const seoHtml = d.seo ? String(d.seo).replace(/<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (m, h, txt) => {
          if (h.startsWith('tovar:')) { const q = productRow(site, h.slice(6).trim(), page.lang); return q ? `<a href="${V.esc(q.href)}">${txt}</a>` : txt; }
          if (!h.startsWith('/')) return m;
          const lp = V.langPath(h, page.lang), rd = db.prepare('SELECT dst FROM redirects WHERE site=? AND src=?').get(site.id, lp); // стара адреса - одразу на нову, без 301
          return `<a href="${V.esc(rd ? rd.dst : lp)}">${txt}</a>`;
        }) : '';
        // title (ТЗ ч. 5, 4.7): з файлу як є; запасний «{тип засобу} {назва латиницею} | Girl hour», довше 60 знаків - без « | Girl hour»
        const fbT = `${prod.name || ''}${prod.line_name ? ' ' + prod.line_name : ''}`.trim(), fbTitle = d.code ? (`${fbT} | ${site.name}`.length > 60 ? fbT : `${fbT} | ${site.name}`) : null;
        const T = { h1, title: d.title || fbTitle || tpl(site, 'title', { ...prod, h1 }, page.lang), description: page.description || tpl(site, 'description', prod, page.lang) };
        return res.send(V.productPage(site, { ...page, h1: T.h1, title: T.title, description: T.description, canonical: `https://${site.domain}${page.path}` }, prod, { variants, related, similar, sameBrand, brandPath: brandPage && brandPage.path, catNode, family, famKey, seoHtml, count, topNode, inSets: site.cfg.setsOn ? setsList(site, page.lang).filter((s) => s.codes.includes(base.sku)) : [], pageInfo: (p0) => { const pg = pageAt(site, V.langPath(p0, page.lang)); if (!pg) return null; const dd = J(pg.data, {}); return { h1: pg.h1, intro: typeof dd.intro === 'object' ? dd.intro[page.lang] || dd.intro.uk : dd.intro }; }, myPhoto: (() => { const ph = (d.my || {}).photo; if (!ph) return ''; if (ph.startsWith('/')) return ph; const r0 = db.prepare('SELECT url, url_s FROM goods_photos WHERE site=? AND name=?').get(site.id, require('./import').photoKey(ph)); return r0 ? r0.url_s || r0.url : ''; })(), reviews: reviewsOf(site, base.sku), canMono: monoOn(site, cfgOf(site)), ...X }));
      }
      case 'category': case 'brand': {
        if (V.langPath(page.path, 'uk') === '/nabory/') { // «Набори й рутини» (ТЗ ч. 5, 6.1)
          return res.send(V.setsPage(site, { ...page, robots: site.cfg.setsOn ? page.robots : 'noindex, follow' }, setsList(site, page.lang), X));
        }
        // title бренду за шаблоном SEO-вимог: «Купити {Бренд}: {2–3 типи засобів} | Girl hour», поки його не задано імпортом сторінок
        if (page.type === 'brand' && !d.seoSet && d.brand) {
          const cnt = {};
          for (const p of productsFor(site, page, 'uk')) for (const tp of [].concat((p.attrs || {})['Тип засобу'] || [])) cnt[tp] = (cnt[tp] || 0) + 1;
          const types = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
          if (types.length) page = { ...page, title: `${lang === 'ru' ? 'Купить' : 'Купити'} ${d.brand}: ${types.join(', ')} | Girl hour` };
        }
        const sel = parseF(req.query.f);
        const pr = String(req.query.price || '').match(/^(\d*)-(\d*)$/);
        let all = productsFor(site, page, page.lang);
        // фільтр лінійки бренду (?liniia=): товари за кодами з аркуша «Лінійки» (код = номер картки: артикул або атрибут «Код»);
        // поки товарів із такими кодами на сайті немає (демо) - за назвою лінійки в назві товару
        const line = page.type === 'brand' && req.query.liniia ? (d.lines || []).find((l) => l.name === String(req.query.liniia)) : null;
        if (line) {
          const codes = new Set((line.codes || []).map(String));
          const byCode = all.filter((x) => codes.has(String(x.sku)) || codes.has(String((x.attrs || {})['Код'] || '')));
          const ln = line.name.toLowerCase();
          all = byCode.length ? byCode : all.filter((x) => `${x.line_name || ''} ${x.name_uk || ''}`.toLowerCase().includes(ln));
        }
        const node = tree(site)[V.langPath(page.path, 'uk')];
        const fac = facets(site, all, sel, filterKeys(site, node, page));
        let list = applyF(all, sel);
        if (pr) list = list.filter((x) => (!pr[1] || x.price >= +pr[1]) && (!pr[2] || x.price <= +pr[2]));
        const sort = ['popular', 'price_asc', 'price_desc', 'new'].includes(req.query.sort) ? req.query.sort : '';
        // «Рекомендуємо»: ручний порядок сторінки (data.order), далі «Перевірено» → герої (Хіт) → решта
        if (!sort && !(d.rule || {}).korea) { const ord = d.order || []; const w = (x) => (ord.includes(x.sku) ? ord.indexOf(x.sku) - 1e4 : x.labels.includes('перевірено на собі') ? 0 : x.labels.includes('хіт') ? 1 : 2); list.sort((a, b) => w(a) - w(b)); }
        if (sort === 'popular') { const sold = soldCount(site); list.sort((a, b) => (sold[b.grp || b.sku] || 0) - (sold[a.grp || a.sku] || 0)); }
        if (sort === 'price_asc') list.sort((a, b) => a.price - b.price);
        if (sort === 'price_desc') list.sort((a, b) => b.price - a.price);
        if (sort === 'new') list.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
        const rank = { in: 0, preorder: 1, out: 2 };
        list.sort((a, b) => rank[a.status] - rank[b.status]);
        const per = site.cfg.perPage || 24;
        const pages = Math.max(1, Math.ceil(list.length / per));
        if (num > pages) return res.status(404).send(V.notFound(site, lang, hits(site, lang, 8)));
        const filtered = Object.keys(sel).length || pr || sort || line;
        // сторінки 2+: canonical на себе, title «… · сторінка N» (ТЗ ч. 5, розділ 10); порожня категорія - noindex
        let pv = num > 1 ? { ...page, title: `${page.title || page.h1} · ${lang === 'ru' ? 'страница' : 'сторінка'} ${num}`, description: '', canonical: `https://${site.domain}${page.path}filter/page=${num}/`, path: `${page.path}filter/page=${num}/`, body_html: '' } : page;
        if (!list.length && !filtered) pv = { ...pv, robots: 'noindex, follow' };
        if (filtered) pv = { ...pv, robots: 'noindex, follow', canonical: `https://${site.domain}${page.path}` };
        const nRule = d.rule || (tree(site)[V.langPath(page.path, 'uk')] || {}).rule;
        const needSet = site.cfg.setsOn && nRule && nRule.attr === 'Потреба' ? setsList(site, page.lang).find((x) => x.need === nRule.value) : null;
        return res.send(V.listPage(site, pv, list.slice((num - 1) * per, num * per), { needSet, facets: fac, sel, price: pr ? pr[0] : '', sort, num, pages, base: page.path, total: list.length, intro: num > 1 ? '' : d.intro, all, line: line ? line.name : '', ...X }));
      }
      case 'brands': {
        const all = allProducts(site, page.lang);
        const brands = db.prepare("SELECT path, h1, data FROM pages WHERE site=? AND lang=? AND type='brand' AND published=1").all(site.id, page.lang)
          .map((b) => ({ ...b, d: J(b.data, {}), n: all.filter((p) => (p.brand || '').toLowerCase() === (J(b.data, {}).brand || '').toLowerCase()).length }))
          .sort((a, b) => String(a.d.brand).localeCompare(String(b.d.brand)));
        return res.send(V.brandsPage(site, page, brands, X));
      }
      case 'blog': {
        const arts = db.prepare(`SELECT * FROM pages WHERE site=? AND type='article' AND lang=? AND published=1 ORDER BY json_extract(data,'$.date') DESC`).all(site.id, page.lang);
        return res.send(V.blogPage(site, page, arts));
      }
      case 'article': {
        const all = allProducts(site, page.lang);
        const more = db.prepare(`SELECT path, h1, data FROM pages WHERE site=? AND type='article' AND lang=? AND published=1 AND path<>? ORDER BY json_extract(data,'$.date') DESC LIMIT 3`).all(site.id, page.lang, page.path);
        // title «{H1} | Girl hour», description = лід, коли полів не заповнено (ТЗ ч. 5, розділ 7)
        const lead = typeof d.lead === 'object' && d.lead ? d.lead[page.lang] || d.lead.uk : d.lead;
        page = { ...page, title: page.title || `${String(page.h1 || '').replace(/\*/g, '')} | Girl hour`, description: page.description || lead || '' };
        return res.send(V.articlePage(site, page, (d.products || []).map((s) => all.find((x) => x.sku === s)).filter(Boolean), { ...X, more }));
      }
      case 'needs': return res.send(V.needsPage(site, page));
      case 'maskbar': {
        // маски набору поштучно: товари розділу «Маски», де лінійка є в розкладі вечорів
        const all = allProducts(site, page.lang);
        const nights = (d.nights || []).map((n) => String(n[1] || '').toLowerCase());
        const masks = all.filter((x) => x.line_name && nights.some((n) => n.includes(x.line_name.toLowerCase())));
        // маска вечора за кодом товару (артикул або атрибут «Код»): фото й ціна поштучно для «окремо»
        const byCode = {};
        for (const x of allProducts(site, page.lang, true)) { byCode[String(x.sku)] = x; if ((x.attrs || {})['Код']) byCode[String(x.attrs['Код'])] = x; }
        d.variants = mbVariants(site, page.lang, d.variants);
        const sets = (d.variants || []).map((v) => {
          const row = db.prepare('SELECT price, stock, in_stock, avail_status FROM products WHERE site=? AND sku=?').get(site.id, v.sku) || {};
          const ps = (v.nights || []).map((n) => byCode[String(n.code)]);
          return { price: row.price > 0 ? row.price : 0, avail: row.price > 0 && statusOf(row) !== 'out', sep: ps.every(Boolean) ? ps.reduce((a, x) => a + x.price, 0) : 0, prods: ps };
        });
        const typ = Math.max(0, Math.min((d.variants || []).length - 1, parseInt(req.query.typ, 10) || 0));
        return res.send(V.maskBarPage(site, { ...page, data: JSON.stringify(d), robots: (site.cfg.maskBar || {}).on ? page.robots : 'noindex, follow' }, masks, { ...X, sets, typ }));
      }
      case 'home': {
        const all = allProducts(site, page.lang);
        const ok = all.filter((x) => x.labels.includes('перевірено на собі'));
        const win = all.filter((x) => has(x, 'Підбірка', 'Зимовий догляд'));
        const winOn = (site.cfg.collections || []).some((c) => c.path === '/momenty/zyma/' && (!c.until || c.until > new Date().toISOString().slice(0, 10)));
        const mbp = (site.cfg.maskBar || {}).on ? pageAt(site, V.langPath((site.cfg.maskBar || {}).path || '/oblychchia/masky/maska-bar/', page.lang)) : null;
        const mbNights = (mbVariants(site, page.lang, J(mbp && mbp.data, {}).variants || [])[0] || {}).nights || [];
        return res.send(V.homePage(site, page, { sets: site.cfg.setsOn ? setsList(site, page.lang) : [], mbNights, checked: ok.slice(0, 8), hits: productsFor(site, { path: '/pidbirky/hity-z-korei/', data: '{}' }, page.lang).slice(0, 4), winter: winOn ? win.slice(0, 8) : [], ...X }));
      }
      default: return res.send(V.staticPage(site, page, { ...X, canMono: monoOn(site, cfgOf(site)), checked: page.path.endsWith('/pro-nas/') ? allProducts(site, page.lang).filter((p) => p.labels.includes('перевірено на собі')) : [] }));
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
  r.get('/api/subscribers', (req, res) => res.json(db.prepare("SELECT number, created_at, name, phone, email FROM orders WHERE site=? AND json_extract(extra,'$.news')=1 ORDER BY number DESC").all(req.site.id)));
  r.get('/api/settings', (req, res) => {
    const tg = J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:tg:' + req.site.id) || {}).v, {});
    res.json({ legal: { ...(req.site.cfg.legal || {}), ...J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:legal:' + req.site.id) || {}).v, {}) }, npKey: !!np.key(req.site.id), tg: { chat: tg.chat || '', token: !!tg.token }, mono: !!require('../settings').monoToken(req.site.id), surveyEmail: (J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:survey:' + req.site.id) || {}).v, {}).email || ''), maskBarShow: mbShow(req.site), setsShow: setsShow(req.site) });
  });
  r.put('/api/settings', (req, res) => {
    const b = req.body || {}, kv = db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v');
    if (typeof b.npKey === 'string') { if (b.npKey.trim()) kv.run('np:key:' + req.site.id, b.npKey.trim()); else db.prepare('DELETE FROM kv WHERE k=?').run('np:key:' + req.site.id); }
    if (b.legal && typeof b.legal === 'object') { const L = {}; for (const k of ['fop', 'ipn', 'address', 'email', 'city', 'date', 'telegram']) if (typeof b.legal[k] === 'string') L[k] = b.legal[k].slice(0, 200); kv.run('goods:legal:' + req.site.id, JSON.stringify(L)); }
    if (typeof b.maskBarShow === 'boolean') kv.run('goods:maskbar:' + req.site.id, JSON.stringify({ show: b.maskBarShow }));
    if (typeof b.setsShow === 'boolean') { // разом із перемикачем - sitemap: /nabory/ і опубліковані набори
      kv.run('goods:sets:' + req.site.id, JSON.stringify({ show: b.setsShow }));
      db.prepare("UPDATE pages SET in_sitemap=? WHERE site=? AND (path IN ('/nabory/', '/ru/nabory/') OR (type='product' AND published=1 AND (path LIKE '/nabory/%' OR path LIKE '/ru/nabory/%')))").run(b.setsShow ? 1 : 0, req.site.id);
    }
    if (typeof b.surveyEmail === 'string') kv.run('goods:survey:' + req.site.id, JSON.stringify({ email: b.surveyEmail.trim().slice(0, 120) }));
    if (b.tg) { const cur = J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:tg:' + req.site.id) || {}).v, {}); kv.run('goods:tg:' + req.site.id, JSON.stringify({ token: b.tg.token || cur.token || '', chat: b.tg.chat !== undefined ? String(b.tg.chat) : cur.chat || '' })); }
    res.json({ ok: true });
  });
  // відгуки покупців: модерація
  r.get('/api/reviews', (req, res) => res.json(db.prepare('SELECT r.*, p.name_uk AS name, p.brand FROM goods_reviews r LEFT JOIN products p ON p.site=r.site AND p.sku=r.sku WHERE r.site=? ORDER BY r.approved, r.created_at DESC LIMIT 500').all(req.site.id)));
  r.patch('/api/reviews/:id', (req, res) => { db.prepare('UPDATE goods_reviews SET approved=? WHERE site=? AND id=?').run(req.body && req.body.approved ? 1 : 0, req.site.id, +req.params.id); res.json({ ok: true }); });
  r.delete('/api/reviews/:id', (req, res) => { db.prepare('DELETE FROM goods_reviews WHERE site=? AND id=?').run(req.site.id, +req.params.id); res.json({ ok: true }); });
  // опитування «Як тобі наш сайт?»: фільтр за оцінкою й датами, середня за період, CSV
  const surveyRows = (req) => {
    const q = req.query, w = ['site=@site'], a = { site: req.site.id };
    if (+q.rating) { w.push('rating=@rating'); a.rating = +q.rating; }
    if (q.from) { w.push('created_at>=@from'); a.from = Date.parse(q.from) || 0; }
    if (q.to) { w.push('created_at<@to'); a.to = (Date.parse(q.to) || 0) + 864e5; }
    return db.prepare(`SELECT number, rating, comment, device, lang, created_at, consent, browser, screen, ship, pay, promo FROM goods_survey WHERE ${w.join(' AND ')} ORDER BY created_at DESC LIMIT 5000`).all(a);
  };
  // тексти сторінок (вкладка «Тексти»): поля data сторінки + SEO-текст (body_html); товар - SEO title, блоки картки, 5 питань
  const pgRow = (req, p, lang) => db.prepare('SELECT * FROM pages WHERE site=? AND path=?').get(req.site.id, V.langPath(String(p || ''), lang === 'ru' ? 'ru' : 'uk'));
  const s1 = (v, n) => String(v == null ? '' : v).slice(0, n);
  r.get('/api/page', (req, res) => {
    const pg = pgRow(req, req.query.path, req.query.lang);
    if (!pg) return res.status(404).json({ error: 'not found' });
    const d = J(pg.data, {}), lang = pg.lang;
    const v = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x[lang] || x.uk || '' : x || '');
    res.json({ path: pg.path, type: pg.type, h1: pg.h1, intro: v(d.intro), seoTitle: v(d.seoTitle), body_html: pg.body_html || '', title: d.title || '', why: v(d.why), handy: v(d.handy), kit: [].concat(v(d.kit) || []), texture: v(d.texture), pair: v(d.pair), tip: v(d.tip), notes: d.notes || [], faq: d.faq || [] });
  });
  r.put('/api/page', (req, res) => {
    const b = req.body || {}, pg = pgRow(req, b.path, b.lang);
    if (!pg) return res.status(404).json({ error: 'not found' });
    const d = J(pg.data, {});
    const put = (k, val) => { if (val === undefined) return; if (val === '' || (Array.isArray(val) && !val.length)) delete d[k]; else d[k] = val; };
    let body = pg.body_html;
    if (pg.type === 'product') {
      put('title', b.title !== undefined ? s1(b.title, 200).trim() : undefined);
      for (const k of ['why', 'texture', 'pair', 'tip']) put(k, b[k] !== undefined ? s1(b[k], 2000).trim() : undefined);
      put('handy', b.handy !== undefined ? s1(b.handy, 120).trim() : undefined);
      if (Array.isArray(b.kit)) put('kit', b.kit.map((x) => s1(x, 200).trim()).filter(Boolean).slice(0, 20));
      if (Array.isArray(b.notes)) put('notes', b.notes.map((x) => s1(x, 500).trim()).filter(Boolean).slice(0, 10));
      if (Array.isArray(b.faq)) put('faq', b.faq.map((f) => ({ q: s1(f && f.q, 300).trim(), a: s1(f && f.a, 2000).trim() })).filter((f) => f.q && f.a).slice(0, 5));
    } else {
      put('intro', b.intro !== undefined ? s1(b.intro, 3000).trim() : undefined);
      put('seoTitle', b.seoTitle !== undefined ? s1(b.seoTitle, 200).trim() : undefined);
      if (typeof b.seo === 'string') body = s1(b.seo, 60000);
    }
    db.prepare('UPDATE pages SET data=?, body_html=?, updated_at=? WHERE site=? AND path=?').run(JSON.stringify(d), body, Date.now(), req.site.id, pg.path);
    res.json({ ok: true });
  });
  r.get('/api/notify', (req, res) => {
    const rows = db.prepare(`SELECT w.sku, w.channel, w.contact, w.volume, w.news, w.lang, w.created_at, w.notified_at, p.brand, p.name_uk, p.line_name FROM goods_notify w LEFT JOIN products p ON p.site=w.site AND p.sku=w.sku WHERE w.site=? ORDER BY w.created_at DESC LIMIT 5000`).all(req.site.id);
    const by = {};
    for (const x of rows) if (!x.notified_at) { const k = x.sku; by[k] = by[k] || { sku: k, name: [x.brand, x.name_uk, x.line_name].filter(Boolean).join(' '), volume: x.volume, n: 0 }; by[k].n++; }
    res.json({ rows, counts: Object.values(by).sort((a, b) => b.n - a.n) });
  });
  r.post('/api/notify/done', (req, res) => { const sku = String((req.body || {}).sku || ''); db.prepare('UPDATE goods_notify SET notified_at=? WHERE site=? AND sku=? AND notified_at IS NULL').run(Date.now(), req.site.id, sku); res.json({ ok: true }); });
  require('./import')(r); // імпорт карток і сторінок, фото (ТЗ ч. 5, розділи 2–3)
  r.get('/api/maskbar', (req, res) => {
    const mb = db.prepare("SELECT data FROM pages WHERE site=? AND type='maskbar' AND lang='uk'").get(req.site.id);
    res.json({ variants: mbVariants(req.site, 'uk', J(mb && mb.data, {}).variants || []).map((v) => ({ name: v.name, for: v.for || '', often: v.often || '', warn: v.warn || '', nights: (v.nights || []).map((n) => ({ task: n.task || '', code: n.code || '', format: n.format || '', brand: n.brand || '', name: n.name || '' })) })) });
  });
  r.put('/api/maskbar', (req, res) => {
    const vs = (req.body || {}).variants;
    if (!Array.isArray(vs) || vs.length !== 4) return res.status(400).json({ error: 'Потрібні 4 варіанти' });
    const bad = [], warn = []; // маски ще без карток - зберігаємо, фото й ціна «окремо» зʼявляться після імпорту їхніх карток
    const comp = vs.map((v, i) => ({ for: s1(v.for, 200).trim(), often: s1(v.often, 120).trim(), warn: s1(v.warn, 400).trim(),
      nights: (v.nights || []).slice(0, 7).map((n, j) => { const code = s1(n.code, 20).trim(); if (!/^\d+$/.test(code)) bad.push(`варіант ${i + 1}, вечір ${j + 1}: код товару - число`); else if (!db.prepare('SELECT 1 FROM products WHERE site=? AND sku=?').get(req.site.id, code)) warn.push(code); return { task: s1(n.task, 60).trim(), code, format: s1(n.format, 60).trim() }; }) }));
    if (comp.some((v) => v.nights.length !== 7)) bad.push('у кожному варіанті 7 вечорів');
    if (bad.length) return res.status(400).json({ error: bad.join('; ') });
    db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run('goods:mbcomp:' + req.site.id, JSON.stringify(comp));
    res.json({ ok: true, noCard: [...new Set(warn)] });
  });
  r.get('/api/search-miss', (req, res) => res.json({ rows: db.prepare('SELECT q, lang, n, last_at FROM goods_search_miss WHERE site=? ORDER BY n DESC, last_at DESC LIMIT 500').all(req.site.id) }));
  r.post('/api/search-miss/del', (req, res) => { db.prepare('DELETE FROM goods_search_miss WHERE site=? AND q=?').run(req.site.id, String((req.body || {}).q || '')); res.json({ ok: true }); });
  // блог (ТЗ ч. 5, розділ 7): статті /blog/{slug}/ і /ru/blog/{slug}/; редактор - вкладка «Блог»
  const artPath = (slug, lang) => `${lang === 'ru' ? '/ru' : ''}/blog/${slug}/`;
  const BL_DATA = ['rubric', 'date', 'min', 'lead', 'cover', 'checked', 'notes', 'stepsTitle'];
  r.get('/api/blog', (req, res) => {
    const rows = db.prepare(`SELECT path, lang, h1, published, data, updated_at FROM pages WHERE site=? AND type='article' ORDER BY json_extract(data,'$.date') DESC, path`).all(req.site.id);
    res.json({ rows: rows.map((x) => { const d = J(x.data, {}); return { path: x.path, lang: x.lang, h1: x.h1, published: x.published, rubric: d.rubric || '', date: d.date || '' }; }) });
  });
  r.get('/api/blog/one', (req, res) => {
    const pg = db.prepare(`SELECT * FROM pages WHERE site=? AND type='article' AND path=?`).get(req.site.id, String(req.query.path || ''));
    if (!pg) return res.status(404).json({ error: 'not found' });
    const d = J(pg.data, {});
    res.json({ path: pg.path, lang: pg.lang, slug: pg.path.replace(/^\/ru/, '').split('/')[2], h1: pg.h1, title: pg.title || '', description: pg.description || '', body_html: pg.body_html || '', published: pg.published, ...Object.fromEntries(BL_DATA.map((k) => [k, d[k] || ''])),
      products: (d.products || []).join(', '), brands: (d.brands || []).join(', '), short: (d.short || []).join('\n'), steps: (d.steps || []).join('\n'), faq: d.faq || [] });
  });
  r.put('/api/blog', (req, res) => {
    const b = req.body || {}, lang = b.lang === 'ru' ? 'ru' : 'uk', slug = String(b.slug || '').trim().toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !String(b.h1 || '').trim()) return res.status(400).json({ error: 'Потрібні адреса (латиниця, цифри, дефіс) і заголовок H1' });
    const p = artPath(slug, lang), old = db.prepare('SELECT * FROM pages WHERE site=? AND path=?').get(req.site.id, p);
    if (old && old.type !== 'article') return res.status(409).json({ error: 'Ця адреса вже зайнята іншою сторінкою' });
    const list = (v, re) => String(v || '').split(re).map((x) => x.trim()).filter(Boolean);
    const d = J(old && old.data, {});
    for (const k of BL_DATA) { const v = s1(b[k], k === 'lead' || k === 'notes' ? 2000 : 300).trim(); if (v) d[k] = k === 'min' ? +v || v : v; else delete d[k]; }
    d.products = list(b.products, /[\s,;]+/).slice(0, 12); d.brands = list(b.brands, /,/).slice(0, 6);
    d.short = list(b.short, /\n/).slice(0, 6); d.steps = list(b.steps, /\n/).slice(0, 12);
    d.faq = (Array.isArray(b.faq) ? b.faq : []).map((f) => ({ q: s1(f && f.q, 300).trim(), a: s1(f && f.a, 2000).trim() })).filter((f) => f.q && f.a).slice(0, 8);
    const D = req.site.domain, pub = b.published ? 1 : 0, other = artPath(slug, lang === 'ru' ? 'uk' : 'ru');
    const hasOther = !!db.prepare('SELECT 1 FROM pages WHERE site=? AND path=? AND published=1').get(req.site.id, other);
    // hreflang лише коли є обидві мови (розділ 8)
    const alt = (u, r2) => JSON.stringify(u && r2 ? { uk: `https://${D}${artPath(slug, 'uk')}`, ru: `https://${D}${artPath(slug, 'ru')}` } : u ? { uk: `https://${D}${artPath(slug, 'uk')}` } : { ru: `https://${D}${artPath(slug, 'ru')}` });
    const crumbs = JSON.stringify(lang === 'ru' ? [{ name: 'Главная', url: '/ru/' }, { name: 'Блог', url: '/ru/blog/' }, { name: s1(b.h1, 200).replace(/\*/g, ''), url: p }] : [{ name: 'Головна', url: '/' }, { name: 'Блог', url: '/blog/' }, { name: s1(b.h1, 200).replace(/\*/g, ''), url: p }]);
    const row = { site: req.site.id, path: p, lang, h1: s1(b.h1, 200).trim(), title: s1(b.title, 200).trim() || null, description: s1(b.description, 400).trim() || null, body_html: s1(b.body_html, 100000), data: JSON.stringify(d), published: pub, alternates: alt(lang === 'uk' ? pub : hasOther, lang === 'ru' ? pub : hasOther), breadcrumbs: crumbs, now: Date.now() };
    if (old) db.prepare('UPDATE pages SET h1=@h1, title=@title, description=@description, body_html=@body_html, data=@data, published=@published, in_sitemap=@published, alternates=@alternates, breadcrumbs=@breadcrumbs, updated_at=@now WHERE site=@site AND path=@path').run(row);
    else db.prepare(`INSERT INTO pages(site,path,lang,type,h1,title,description,body_html,data,published,in_sitemap,alternates,breadcrumbs,sort,updated_at) VALUES (@site,@path,@lang,'article',@h1,@title,@description,@body_html,@data,@published,@published,@alternates,@breadcrumbs,0,@now)`).run(row);
    // друга мова: оновити її hreflang
    const o = db.prepare('SELECT published FROM pages WHERE site=? AND path=?').get(req.site.id, other);
    if (o) { const uk = lang === 'uk' ? pub : o.published, ru = lang === 'ru' ? pub : o.published; db.prepare('UPDATE pages SET alternates=? WHERE site=? AND path=?').run(alt(uk, ru), req.site.id, other); }
    res.json({ ok: true, path: p });
  });
  r.get('/api/survey', (req, res) => {
    const rows = surveyRows(req), rated = rows.filter((r2) => r2.rating), avg = rated.length ? Math.round(rated.reduce((x, r2) => x + r2.rating, 0) / rated.length * 100) / 100 : null;
    res.json({ rows, avg, email: (J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:survey:' + req.site.id) || {}).v, {}).email || '') });
  });
  r.get('/api/survey.csv', (req, res) => {
    const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename="survey.csv"');
    res.send('\ufeff' + ['number,rating,comment,device,browser,screen,ship,pay,promo,consent,lang,date', ...surveyRows(req).map((r2) => [r2.number, r2.rating || '', q(r2.comment), r2.device, r2.browser || '', r2.screen || '', r2.ship || '', r2.pay || '', r2.promo ? 1 : 0, r2.consent ? 1 : 0, r2.lang, new Date(r2.created_at).toISOString()].join(','))].join('\n'));
  });
  r.get('/api/promo', (req, res) => res.json(db.prepare('SELECT code, percent, skus, expires, max_uses, uses FROM promo_codes WHERE site=? AND active=1 ORDER BY code').all(req.site.id)));
  r.post('/api/promo', (req, res) => {
    const b = req.body || {}, code = String(b.code || '').trim().toUpperCase().slice(0, 40), percent = parseInt(b.percent, 10);
    if (!/^[A-Z0-9_-]{3,40}$/.test(code) || !(percent > 0 && percent <= 90)) return res.status(400).json({ error: 'Код латиницею й цифрами, знижка 1-90%' });
    const skus = String(b.skus || '').split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
    const cols = db.prepare('PRAGMA table_info(promo_codes)').all().map((c) => c.name);
    const row = { site: req.site.id, code, percent, skus: skus.length ? JSON.stringify(skus) : null, expires: /^\d{4}-\d{2}-\d{2}$/.test(b.expires || '') ? b.expires : null, max_uses: parseInt(b.max_uses, 10) || null, active: 1, uses: 0 };
    if (cols.includes('created_at')) row.created_at = Date.now();
    const keys = Object.keys(row).filter((k) => cols.includes(k));
    db.prepare(`INSERT OR REPLACE INTO promo_codes(${keys.join(',')}) VALUES(${keys.map((k) => '@' + k).join(',')})`).run(Object.fromEntries(keys.map((k) => [k, row[k]])));
    res.json({ ok: true });
  });
  r.delete('/api/promo/:code', (req, res) => res.json({ changed: db.prepare('UPDATE promo_codes SET active=0 WHERE site=? AND code=?').run(req.site.id, req.params.code).changes }));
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
