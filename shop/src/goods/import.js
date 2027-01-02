// Імпорт карток, сторінок і фото Girl hour в адмінці (ТЗ ч. 5, розділи 2 і 3; аркуші «Колонки імпорту», «Довідники», «Імпорт сторінок», «Галерея»).
// Спершу перевірка (звіт: нові, змінені, помилки з номером рядка), запис - лише після «Застосувати»; перед записом знімок для відкату.
const fs = require('fs');
const path = require('path');
const express = require('express');
const { db, J, DIR } = require('../db');
const { readXlsx } = require('./xlsx');

const PAK = require('../../scripts/gh-pak');
const R2 = (() => { try { return require('../../scripts/gh-data/reliz2.json'); } catch { return {}; } })();

db.exec(`CREATE TABLE IF NOT EXISTS goods_import (id INTEGER PRIMARY KEY AUTOINCREMENT, site TEXT NOT NULL, kind TEXT, file TEXT, created_at INTEGER, applied_at INTEGER, rolled_at INTEGER, rows TEXT, report TEXT, snapshot TEXT)`);
db.exec(`CREATE TABLE IF NOT EXISTS goods_photos (site TEXT NOT NULL, name TEXT NOT NULL, url TEXT NOT NULL, url_s TEXT, w INTEGER, h INTEGER, bytes INTEGER, updated_at INTEGER, PRIMARY KEY (site, name))`);

const nk = (s) => String(s == null ? '' : s).toLowerCase().replace(/[ʼ'’`]/g, '').replace(/\s+/g, ' ').trim();
const str = (v) => (v == null ? '' : typeof v === 'number' ? String(Number.isInteger(v) ? v : +v.toFixed(2)) : String(v).trim());
const lines = (s) => String(s || '').split(/\n+/).map((x) => x.trim()).filter(Boolean);
const list = (s) => String(s || '').split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean);
// імʼя фото: «295-1-packshot.jpg» → «295-1-packshot»
const photoKey = (s) => String(s || '').trim().toLowerCase().replace(/\.(jpe?g|png|webp)$/, '').replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');

const COLS = R2.cols || [];
const COL_BY_NAME = Object.fromEntries(COLS.map((c) => [nk(c.name), c]));
// ліміт з аркуша: «55», «120–300», «по 60», «3–4 пункти», «60, можна більше»
function limitOf(c) {
  const l = String(c.lim || '');
  if (!/\d/.test(l)) return null;
  const soft = /можна більше/.test(l), each = /^по\s/.test(l), items = /пункт/.test(l);
  const m = l.match(/(\d+)(?:\s*[–-]\s*(\d+))?/);
  const a = +m[1], b = m[2] ? +m[2] : null;
  return { min: b ? a : 0, max: b || a, each, items, soft };
}
const DICT = R2.dict || {};
const dictOf = (...keys) => new Set(keys.flatMap((k) => DICT[k] || []).map(nk));
const D_AVAIL = dictOf('Наявність'), D_CAT = dictOf('Категорія'), D_SUB = dictOf('Підкатегорія: Вмивання', 'Підкатегорія: сироватки, креми, тонери');
const D_NEED = dictOf('Потреба'), D_SKIN = dictOf('Тип шкіри'), D_FMT = dictOf('Формат'), D_VAR = dictOf('Тип варіанта'), D_LBL = dictOf('Мітки'), D_TYPE_CL = dictOf('Тип засобу: Вмивання');
const YESNO = new Set(['так', 'ні', 'да', 'нет']);

// Таблиця: перший аркуш із потрібною колонкою в першому непорожньому рядку
function findSheet(book, mustHave) {
  for (const [name, rows] of Object.entries(book)) {
    const hi = rows.findIndex((r) => r && r.some((c) => c != null && String(c).trim()));
    if (hi < 0) continue;
    const head = rows[hi].map(nk);
    if (mustHave.every((h) => head.includes(nk(h)))) return { name, head, hi, rows };
  }
  return null;
}

// ---------- картки ----------
function checkCards(site, sh) {
  const cfg = site.cfg;
  const map = {}, unknown = [];
  sh.head.forEach((h, i) => { if (!h) return; const c = COL_BY_NAME[h]; if (c) map[i] = c.n; else unknown.push(sh.rows[sh.hi][i]); });
  const has = {}; Object.values(map).forEach((n) => { has[n] = 1; });
  const PRICE_ONLY = new Set([1, 2, 3, 4, 5, 6]);
  const priceOnly = Object.keys(has).every((n) => PRICE_ONLY.has(+n));
  const missing = priceOnly ? [] : COLS.filter((c) => c.req && !has[c.n]).map((c) => c.name);
  const brands = new Set((cfg.brands || []).map((b) => nk(b.name)));
  const photos = new Set(db.prepare('SELECT name FROM goods_photos WHERE site=?').all(site.id).map((x) => x.name));
  const rows = [], seen = {};
  for (let i = sh.hi + 1; i < sh.rows.length; i++) {
    const raw = sh.rows[i] || [];
    const u = {};
    for (const [ci, n] of Object.entries(map)) { const v = str(raw[ci]); if (v) u[n] = v; }
    if (!Object.keys(u).length) continue;
    if (!/^\d+$/.test(u[1] || '')) { if (Object.keys(u).length > 1 || !u[1]) rows.push({ line: i + 1, code: u[1] || '', errors: ['«Код» має бути числом'], warnings: [] }); continue; }
    const lang = nk(u[2]) === 'ru' ? 'ru' : nk(u[2]) === 'uk' || !has[2] ? 'uk' : '';
    const e = [], w = [];
    if (!lang) e.push('«Мова»: лише uk або ru');
    const key = `${u[1]}:${lang}`;
    if (seen[key]) e.push(`код ${u[1]} (${lang}) уже був у рядку ${seen[key]}`); else seen[key] = i + 1;
    if (!priceOnly) {
      for (const c of COLS) {
        if (!has[c.n]) continue;
        const v = u[c.n] || '';
        // RU: характеристики, ціна й наявність беруться з UA (розділ 8), тож для RU їх не вимагаємо
        const shared = c.n >= 50 || [3, 4, 5, 6, 7, 8, 9, 14, 15, 17, 21, 22, 36, 37, 63].includes(c.n);
        if (c.req && !v && !(lang === 'ru' && shared)) e.push(`порожня обовʼязкова колонка «${c.name}»`);
        const L = v && limitOf(c);
        if (L) {
          const parts = c.n === 25 ? v.split(/\s*·\s*|\n+/) : L.each ? lines(v) : [v.replace(/\*\*/g, '')];
          if (L.items) { const k = lines(v).length; if (k < L.min || k > L.max) w.push(`«${c.name}»: ${k} пунктів, треба ${L.min}–${L.max}`); }
          else for (const p of parts) {
            const len = p.replace(/\*\*/g, '').length;
            if (len > L.max) (L.soft ? w : e).push(`«${c.name}»: ${len} знаків, ліміт ${L.max}`);
            else if (L.min && len < L.min && !L.each) w.push(`«${c.name}»: ${len} знаків, треба від ${L.min}`);
          }
        }
      }
    }
    if (lang === 'uk' || priceOnly) {
      if (u[4] && !D_AVAIL.has(nk(u[4]))) e.push(`«Наявність»: «${u[4]}» немає в довіднику`);
      if (u[5] && !/^\d+(\.\d+)?$/.test(u[5])) e.push('«Ціна, ₴» має бути числом');
      if (u[6] && !/^\d+(\.\d+)?$/.test(u[6])) e.push('«Ціна до знижки, ₴» має бути числом');
    }
    if (lang === 'uk' && !priceOnly) {
      if (u[9] && !brands.has(nk(u[9]))) e.push(`«Бренд»: «${u[9]}» немає в довіднику брендів`);
      if (u[50] && !D_CAT.has(nk(u[50]))) e.push(`«Категорія»: «${u[50]}» немає в довіднику`);
      else if (u[50] && !PAK.CAT_PATH[u[50]]) e.push(`«Категорія»: «${u[50]}» ще немає на сайті`);
      if (u[51] && !D_SUB.has(nk(u[51]))) e.push(`«Підкатегорія»: «${u[51]}» немає в довіднику`);
      else if (u[51] && !PAK.SUB_PATH[u[51]]) w.push(`підкатегорії «${u[51]}» на сайті ще немає, товар буде в категорії «${u[50] || ''}»`);
      for (const [n, d, nm] of [[55, D_SKIN, 'Тип шкіри'], [56, D_NEED, 'Потреба'], [61, D_LBL, 'Мітки']]) for (const v of list(u[n])) if (!d.has(nk(v))) e.push(`«${nm}»: «${v}» немає в довіднику`);
      if (u[53] && !D_FMT.has(nk(u[53]))) e.push(`«Формат»: «${u[53]}» немає в довіднику`);
      if (u[17] && !D_VAR.has(nk(u[17]))) e.push(`«Тип варіанта»: «${u[17]}» немає в довіднику`);
      if (u[52] && nk(u[50]) === 'вмивання' && !D_TYPE_CL.has(nk(u[52]))) e.push(`«Тип засобу»: «${u[52]}» немає в довіднику вмивання`);
      for (const n of [3, 54, 58, 59]) if (u[n] && !YESNO.has(nk(u[n]))) e.push(`«${(COLS.find((c) => c.n === n) || {}).name}»: лише так або ні`);
      for (const ph of list(u[63])) if (!photos.has(photoKey(ph))) e.push(`фото не знайдено: ${ph} (спершу завантаж його у вкладці «Фото»)`);
      if (u[15] && u[15] !== u[1] && !db.prepare('SELECT 1 FROM products WHERE site=? AND sku=?').get(site.id, u[15]) && !sh.rows.some((r) => r && str(r[Object.keys(map).find((k) => map[k] === 1)]) === u[15])) e.push(`«Група варіантів»: товару з кодом ${u[15]} немає`);
      if (u[36]) for (const c of String(u[36]).split(/[\s,;]+/).filter(Boolean)) if (!/^\d+$/.test(c)) e.push(`«З чим поєднувати: коди»: «${c}» не код`);
    }
    const prev = db.prepare('SELECT row FROM goods_rows WHERE site=? AND code=? AND lang=?').get(site.id, u[1], lang || 'uk');
    const exists = db.prepare('SELECT 1 FROM products WHERE site=? AND sku=?').get(site.id, u[1]);
    if (lang === 'ru' && !priceOnly && !seen[`${u[1]}:uk`] && !db.prepare("SELECT 1 FROM goods_rows WHERE site=? AND code=? AND lang='uk'").get(site.id, u[1])) e.push('немає рядка uk з цим кодом: спершу імпортуй українську картку');
    if (priceOnly && !exists) e.push('товару з таким кодом ще немає: ціни й наявність оновлюються лише для наявних карток');
    const st = e.length ? 'error' : !exists && !prev ? 'new' : prev && prev.row === JSON.stringify(u) ? 'same' : 'changed';
    rows.push({ line: i + 1, code: u[1], lang, name: [u[9], u[10]].filter(Boolean).join(' '), status: st, errors: e, warnings: w, u });
  }
  // RU без пари в UA цього файлу підтягне UA з попереднього імпорту
  const count = (s) => rows.filter((r) => r.status === s).length;
  return { kind: priceOnly ? 'prices' : 'cards', sheet: sh.name, has, missing, unknown, rows, counts: { new: count('new'), changed: count('changed'), same: count('same'), error: count('error') } };
}

function applyCards(site, rep) {
  const ok = rep.rows.filter((r) => r.status !== 'error' && r.u);
  const codes = [...new Set(ok.map((r) => r.code))];
  const snap = snapshot(site, codes);
  const now = Date.now();
  db.transaction(() => {
    if (rep.kind === 'prices') {
      for (const r of ok) {
        const u = r.u, set = [], a = { site: site.id, sku: u[1] };
        if (rep.has[5]) { set.push('price=@price'); a.price = Math.round(+u[5] || 0); }
        if (rep.has[6]) { set.push('old_price=@old'); a.old = +u[6] > (+u[5] || 0) ? Math.round(+u[6]) : null; }
        if (rep.has[4] && u[4]) { set.push('avail_status=@av, in_stock=@in'); a.av = availOf(u[4]); a.in = a.av === 'in' ? 1 : 0; }
        if (rep.has[3] && u[3]) db.prepare("UPDATE pages SET published=@p, in_sitemap=@p WHERE site=@site AND sku=@sku AND type='product'").run({ site: site.id, sku: u[1], p: /^(так|да)$/i.test(u[3]) ? 1 : 0 });
        if (set.length) db.prepare(`UPDATE products SET ${set.join(', ')}, updated_at=${now} WHERE site=@site AND sku=@sku`).run(a);
      }
      return;
    }
    // повна картка: UA-рядок + RU-рядок (з файлу або з попереднього імпорту)
    const byCode = {};
    for (const r of ok) (byCode[r.code] = byCode[r.code] || {})[r.lang] = r.u;
    const all = [];
    for (const [code, x] of Object.entries(byCode)) {
      const u = x.uk || J((db.prepare("SELECT row FROM goods_rows WHERE site=? AND code=? AND lang='uk'").get(site.id, code) || {}).row, null);
      const ru = x.ru || J((db.prepare("SELECT row FROM goods_rows WHERE site=? AND code=? AND lang='ru'").get(site.id, code) || {}).row, {});
      if (u) all.push({ u, r: ru && ru[1] ? ru : {} });
    }
    const res = PAK.writeRows({ db, ID: site.id, D: site.domain, cfg: site.cfg, now }, all, { mode: 'import', has: rep.has });
    // фото: імена з колонки «Фото» → адреси WebP
    for (const { u } of all) if (rep.has[63]) {
      const urls = list(u[63]).map((n) => (db.prepare('SELECT url FROM goods_photos WHERE site=? AND name=?').get(site.id, photoKey(n)) || {}).url).filter(Boolean);
      db.prepare('UPDATE products SET images=? WHERE site=? AND sku=?').run(JSON.stringify(urls), site.id, String(u[1]));
    }
    // ціна й наявність із UA
    for (const { u } of all) {
      if (u[4]) db.prepare('UPDATE products SET avail_status=?, in_stock=? WHERE site=? AND sku=?').run(availOf(u[4]), availOf(u[4]) === 'in' ? 1 : 0, site.id, String(u[1]));
    }
    // нові товари: у кінець ручного порядку їхнього розділу
    for (const [c, o] of Object.entries(res.order)) {
      const pg = db.prepare('SELECT data FROM pages WHERE site=? AND path=?').get(site.id, c);
      if (!pg) continue;
      const cur = J(pg.data, {}).order || [];
      const next = [...cur, ...o.filter((x) => !cur.includes(x))];
      db.prepare("UPDATE pages SET data=json_set(COALESCE(data,'{}'),'$.order',json(?)) WHERE site=? AND path IN (?, ?)").run(JSON.stringify(next), site.id, c, '/ru' + c);
    }
    for (const r of ok) db.prepare('INSERT INTO goods_rows(site,code,lang,row,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(site,code,lang) DO UPDATE SET row=excluded.row, updated_at=excluded.updated_at').run(site.id, r.code, r.lang, JSON.stringify(r.u), now);
  })();
  return snap;
}
// «В наявності» → in, «Під замовлення» → preorder, «Немає в наявності» → out
const availOf = (v) => (/немає|нет/i.test(v) ? 'out' : /замовлення|заказ/i.test(v) ? 'preorder' : 'in');

// знімок перед записом: товари з кодами (і варіанти групи), їхні сторінки UA і RU, сирі рядки імпорту
function snapshot(site, codes, paths = []) {
  const q = (sql, ...a) => db.prepare(sql).all(...a);
  const prods = [], pages = [], rows = [];
  for (const c of codes) {
    prods.push(...q('SELECT * FROM products WHERE site=? AND sku=?', site.id, c));
    pages.push(...q("SELECT * FROM pages WHERE site=? AND sku=? AND type='product'", site.id, c));
    rows.push(...q('SELECT * FROM goods_rows WHERE site=? AND code=?', site.id, c));
  }
  for (const p of paths) pages.push(...q('SELECT * FROM pages WHERE site=? AND path=?', site.id, p));
  // сторінки розділів (ручний порядок)
  for (const p of Object.values(PAK.CAT_PATH).concat(Object.values(PAK.SUB_PATH))) pages.push(...q('SELECT * FROM pages WHERE site=? AND path IN (?, ?)', site.id, p, '/ru' + p));
  return { codes, paths, prods, pages, rows };
}
function restore(site, snap) {
  const ins = (table, row) => { const k = Object.keys(row); db.prepare(`INSERT OR REPLACE INTO ${table}(${k.join(',')}) VALUES (${k.map((x) => '@' + x).join(',')})`).run(row); };
  db.transaction(() => {
    for (const c of snap.codes) {
      db.prepare('DELETE FROM products WHERE site=? AND sku=?').run(site.id, c);
      db.prepare("DELETE FROM pages WHERE site=? AND sku=? AND type='product'").run(site.id, c);
      db.prepare('DELETE FROM goods_rows WHERE site=? AND code=?').run(site.id, c);
    }
    for (const p of snap.paths || []) db.prepare('DELETE FROM pages WHERE site=? AND path=?').run(site.id, p);
    snap.prods.forEach((r) => ins('products', r));
    snap.pages.forEach((r) => ins('pages', r));
    snap.rows.forEach((r) => ins('goods_rows', r));
  })();
}

// ---------- сторінки (аркуш «Імпорт сторінок») ----------
const PAGE_COLS = { url: 'url', мова: 'lang', h1: 'h1', title: 'title', description: 'description', 'текст під h1': 'intro', 'seo-текст': 'seo', 'товари підбірки': 'codes' };
function md(s) { // ## H2, ### H3, списки «- », [текст](/url/), **жирне**, абзаци через порожній рядок
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const inl = (x) => esc(x).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => `<a href="${/^(\/|https?:\/\/)/.test(u) ? u : '#'}">${t}</a>`);
  return String(s || '').replace(/\r/g, '').split(/\n\s*\n/).map((b) => {
    const L = b.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!L.length) return '';
    const out = []; let ul = null;
    for (const l of L) {
      const m = l.match(/^(#{2,3})\s+(.*)$/);
      if (/^[-•*]\s+/.test(l)) { if (!ul) { ul = []; out.push(ul); } ul.push(`<li>${inl(l.replace(/^[-•*]\s+/, ''))}</li>`); continue; }
      ul = null;
      if (m) out.push(`<h${m[1].length}>${inl(m[2])}</h${m[1].length}>`); else out.push(`<p>${inl(l)}</p>`);
    }
    return out.map((x) => (Array.isArray(x) ? `<ul>${x.join('')}</ul>` : x)).join('');
  }).join('\n');
}
function checkPages(site, sh) {
  const map = {};
  sh.head.forEach((h, i) => {
    if (PAGE_COLS[h]) map[i] = PAGE_COLS[h];
    const f = h.match(/^faq\s*(\d)\s*(питання|відповідь)/); if (f) map[i] = `faq${f[1]}${f[2] === 'питання' ? 'q' : 'a'}`;
  });
  const rows = [];
  for (let i = sh.hi + 1; i < sh.rows.length; i++) {
    const x = {};
    for (const [ci, k] of Object.entries(map)) { const v = str((sh.rows[i] || [])[ci]); if (v) x[k] = v; }
    if (!Object.keys(x).length) continue;
    const e = [], w = [];
    const lang = nk(x.lang) === 'ru' ? 'ru' : 'uk';
    let p = String(x.url || '').trim().replace(/^https?:\/\/[^/]+/, '');
    if (p && !p.endsWith('/')) p += '/';
    const ua = p.replace(/^\/ru\//, '/'), target = lang === 'ru' ? '/ru' + ua : ua;
    const base = db.prepare('SELECT type FROM pages WHERE site=? AND path=?').get(site.id, ua);
    if (!p) e.push('порожній URL');
    else if (!base) e.push(`сторінки ${ua} на сайті немає`);
    else if (base.type === 'product') e.push('це сторінка товару: товари імпортуються з аркуша карток');
    for (const [k, nm, lim] of [['h1', 'H1', 0], ['title', 'Title', 60], ['description', 'Description', 160], ['intro', 'Текст під H1', 0]]) {
      if (!x[k]) e.push(`порожня обовʼязкова колонка «${nm}»`);
      else if (lim && x[k].length > lim) e.push(`«${nm}»: ${x[k].length} знаків, ліміт ${lim}`);
    }
    if (x.codes) for (const c of list(x.codes)) if (!db.prepare('SELECT 1 FROM products WHERE site=? AND sku=?').get(site.id, c)) w.push(`«Товари підбірки»: товару ${c} немає`);
    const cur = db.prepare('SELECT 1 FROM pages WHERE site=? AND path=?').get(site.id, target);
    rows.push({ line: i + 1, code: target, lang, name: x.h1 || '', status: e.length ? 'error' : cur ? 'changed' : 'new', errors: e, warnings: w, x: { ...x, path: target, ua } });
  }
  const count = (s) => rows.filter((r) => r.status === s).length;
  return { kind: 'pages', sheet: sh.name, rows, counts: { new: count('new'), changed: count('changed'), same: 0, error: count('error') } };
}
function applyPages(site, rep) {
  const ok = rep.rows.filter((r) => r.status !== 'error');
  const paths = [...new Set(ok.flatMap((r) => [r.x.path, r.x.ua, '/ru' + r.x.ua]))];
  const snap = snapshot(site, [], paths);
  const D = site.domain, now = Date.now();
  db.transaction(() => {
    for (const { x, lang } of ok) {
      let pg = db.prepare('SELECT * FROM pages WHERE site=? AND path=?').get(site.id, x.path);
      if (!pg) { // RU-сторінки ще немає (не було перекладу): створюємо з UA
        const ua = db.prepare('SELECT * FROM pages WHERE site=? AND path=?').get(site.id, x.ua);
        const crumbs = J(ua.breadcrumbs, []).map((c, i) => ({ name: i ? c.name : 'Главная', url: c.url === '/' ? '/ru/' : '/ru' + c.url }));
        db.prepare('INSERT INTO pages(site,path,lang,type,sku,h1,breadcrumbs,data,published,in_sitemap,sort,updated_at,body_html) VALUES (?,?,?,?,?,?,?,?,1,1,?,?,?)').run(site.id, x.path, 'ru', ua.type, ua.sku, x.h1, JSON.stringify(crumbs), ua.data, ua.sort || 0, now, '');
        pg = db.prepare('SELECT * FROM pages WHERE site=? AND path=?').get(site.id, x.path);
      }
      const d = J(pg.data, {});
      d.seoSet = 1; // title з файлу: шаблон бренду більше не підставляємо
      d.intro = x.intro || undefined;
      const faq = [1, 2, 3, 4, 5].filter((k) => x[`faq${k}q`] && x[`faq${k}a`]).map((k) => ({ q: x[`faq${k}q`], a: x[`faq${k}a`] }));
      if (faq.length) d.faq = faq; else delete d.faq;
      if (x.codes) d.products = list(x.codes); else if (rep.hasCodes) delete d.products;
      // SEO-текст: заголовок H2 першим рядком «## …» іде в seoTitle (як у вкладці «Тексти»)
      let seo = String(x.seo || '');
      const h2 = seo.match(/^\s*##\s+(.+)\n/);
      if (h2) { d.seoTitle = h2[1].trim(); seo = seo.slice(h2[0].length); } else delete d.seoTitle;
      db.prepare('UPDATE pages SET h1=?, title=?, description=?, data=?, body_html=?, published=1, updated_at=? WHERE site=? AND path=?').run(x.h1, x.title, x.description, JSON.stringify(d), md(seo), now, site.id, x.path);
      // hreflang: обидві мови, коли обидві сторінки є
      const both = db.prepare('SELECT count(*) n FROM pages WHERE site=? AND path IN (?, ?) AND published=1').get(site.id, x.ua, '/ru' + x.ua).n === 2;
      const alt = JSON.stringify(both ? { uk: `https://${D}${x.ua}`, ru: `https://${D}/ru${x.ua}` } : { uk: `https://${D}${x.ua}` });
      db.prepare('UPDATE pages SET alternates=? WHERE site=? AND path IN (?, ?)').run(alt, site.id, x.ua, '/ru' + x.ua);
      void lang;
    }
  })();
  return snap;
}

// ---------- набори (аркуш «Набори», ТЗ ч. 5, розділ 6) ----------
// Набір = товар-комплект: артикул = «Код набору», сторінка /nabory/{назва}/, склад - коди товарів у порядку кроків.
// Варіанти («назва · коди») - окремі артикули {код}-2, {код}-3 у групі набору: у кошику й замовленні видно варіант і склад.
const TR = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e', ё: 'io', ъ: '' };
const translit = (x) => String(x || '').toLowerCase().replace(/[ʼ'’`]/g, '').split('').map((c) => (TR[c] != null ? TR[c] : c)).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const SET_COLS = { 'код набору': 'code', мова: 'lang', публікація: 'pub', назва: 'name', h1: 'h1', опис: 'desc', 'для кого': 'for', потреба: 'need', 'склад: коди': 'codes', 'кроки: навіщо': 'why', 'ціна, ₴': 'price', варіанти: 'variants', 'як вибирали': 'how', зранку: 'am', увечері: 'pm', 'важливо знати': 'notes', 'seo title': 'title', 'seo description': 'description', фото: 'photo' };
function checkSets(site, sh) {
  const map = {};
  sh.head.forEach((h, i) => { if (SET_COLS[h]) map[i] = SET_COLS[h]; const f = h.match(/^faq\s*(\d)\s*(питання|відповідь)/); if (f) map[i] = `faq${f[1]}${f[2] === 'питання' ? 'q' : 'a'}`; });
  const rows = [];
  const exists = (c) => !!db.prepare('SELECT 1 FROM products WHERE site=? AND sku=?').get(site.id, c);
  for (let i = sh.hi + 1; i < sh.rows.length; i++) {
    const x = {};
    for (const [ci, k] of Object.entries(map)) { const v = str((sh.rows[i] || [])[ci]); if (v) x[k] = v; }
    if (!x.code) continue;
    const e = [], w = [], lang = nk(x.lang) === 'ru' ? 'ru' : 'uk';
    if (!/^[A-Za-z0-9-]+$/.test(x.code)) e.push('«Код набору»: латиниця, цифри й дефіс, напр. N-01');
    for (const [k, nm] of [['pub', 'Публікація'], ['name', 'Назва'], ['h1', 'H1'], ['desc', 'Опис'], ['for', 'Для кого'], ['codes', 'Склад: коди'], ['why', 'Кроки: навіщо'], ['how', 'Як вибирали'], ['title', 'SEO title'], ['description', 'SEO description']]) if (!x[k] && !(lang === 'ru' && ['pub', 'codes', 'price'].includes(k))) e.push(`порожня обовʼязкова колонка «${nm}»`);
    if (lang === 'uk' && !x.price) e.push('порожня обовʼязкова колонка «Ціна, ₴»');
    if (x.price && !/^\d+(\.\d+)?$/.test(x.price)) e.push('«Ціна, ₴» має бути числом');
    if (x.desc && x.desc.length > 160) e.push(`«Опис»: ${x.desc.length} знаків, ліміт 160`);
    if (x.need && !D_NEED.has(nk(x.need))) e.push(`«Потреба»: «${x.need}» немає в довіднику`);
    const codes = list(x.codes);
    for (const c of codes) if (!exists(c)) e.push(`«Склад: коди»: товару ${c} немає`);
    for (const c of codes) if (exists(c) && !db.prepare("SELECT 1 FROM pages WHERE site=? AND published=1 AND type='product' AND (sku=? OR sku=(SELECT grp FROM products WHERE site=? AND sku=?))").get(site.id, c, site.id, c)) w.push(`товар ${c} прихований («Публікація: ні»): у наборі його не буде видно, доки не опублікуєш`);
    if (codes.length && (codes.length < 3 || codes.length > 5)) w.push(`у наборі ${codes.length} засобів, зазвичай 3–5`);
    if (codes.length && lines(x.why).length !== codes.length) w.push(`кроків «навіщо» ${lines(x.why).length}, а засобів ${codes.length}`);
    for (const v of lines(x.variants)) { const [nm, cs] = v.split(/\s*·\s*/); if (!nm || !cs) e.push(`«Варіанти»: «${v}» - треба «назва · коди»`); else for (const c of list(cs)) if (!exists(c)) e.push(`«Варіанти»: товару ${c} немає`); }
    if (x.pub && !YESNO.has(nk(x.pub))) e.push('«Публікація»: лише так або ні');
    rows.push({ line: i + 1, code: x.code, lang, name: x.name || '', status: e.length ? 'error' : exists(x.code) ? 'changed' : 'new', errors: e, warnings: w, x });
  }
  const count = (st) => rows.filter((r) => r.status === st).length;
  return { kind: 'sets', sheet: sh.name, rows, counts: { new: count('new'), changed: count('changed'), same: 0, error: count('error') } };
}
function applySets(site, rep) {
  const ok = rep.rows.filter((r) => r.status !== 'error');
  const codes = [...new Set(ok.flatMap((r) => [r.code, ...[2, 3, 4, 5, 6].map((k) => `${r.code}-${k}`)]))];
  const snap = snapshot(site, codes);
  const D = site.domain, now = Date.now();
  const setsOn = !!(J((db.prepare('SELECT v FROM kv WHERE k=?').get('goods:sets:' + site.id) || {}).v, {}) || {}).show;
  const nameOf = (c) => { const p = db.prepare('SELECT brand, name_uk, line_name FROM products WHERE site=? AND sku=?').get(site.id, c); return p ? [p.brand, p.name_uk, p.line_name].filter(Boolean).join(' ') : c; };
  db.transaction(() => {
    const ukRow = {};
    for (const r of ok.filter((r0) => r0.lang === 'uk')) ukRow[r.code] = r.x;
    for (const { x, lang } of ok) {
      const u = lang === 'uk' ? x : ukRow[x.code] || J((db.prepare("SELECT row FROM goods_rows WHERE site=? AND code=? AND lang='uk'").get(site.id, x.code) || {}).row, null);
      if (!u) continue;
      const was = db.prepare("SELECT path FROM pages WHERE site=? AND sku=? AND lang='uk' AND type='product'").get(site.id, x.code);
      const p = was ? was.path : `/nabory/${translit(u.name)}/`;
      // «Варіанти» заповнені - кожен рядок «назва · коди» є варіантом; інакше один склад із «Склад: коди»
      const vl = lines(u.variants).map((v) => { const [nm, cs] = v.split(/\s*·\s*/); return { name: nm, codes: list(cs) }; }).filter((v) => v.name && v.codes.length);
      const variants = vl.length ? vl : [{ name: '', codes: list(u.codes) }];
      const pub = /^(так|да)$/i.test(u.pub || '') ? 1 : 0;
      if (lang === 'uk') {
        variants.forEach((v, i) => {
          const sku = i ? `${x.code}-${i + 1}` : x.code;
          const attrs = { _kit: v.codes.map(nameOf), _codes: v.codes, 'Потреба': x.need ? [x.need] : undefined };
          if (!attrs['Потреба']) delete attrs['Потреба'];
          db.prepare(`INSERT INTO products(site,sku,grp,name_uk,name_ru,line_name,brand,volume,price,old_price,in_stock,stock,avail_status,category_path,cats,images,stickers,delivery,attrs,updated_at,created_at)
            VALUES (@site,@sku,@grp,@name,@name,'','Girl hour',@vol,@price,NULL,0,NULL,'preorder','/nabory/','[]',@img,'["Набір"]','manual',@attrs,@t,@t)
            ON CONFLICT(site,sku) DO UPDATE SET grp=excluded.grp, name_uk=excluded.name_uk, volume=excluded.volume, price=excluded.price, avail_status='preorder', category_path='/nabory/', images=excluded.images, stickers=excluded.stickers, attrs=excluded.attrs, updated_at=excluded.updated_at`)
            .run({ site: site.id, sku, grp: variants.length > 1 ? x.code : null, name: x.name, vol: v.name || `${v.codes.length} засобів`, price: Math.round(+x.price || 0), img: JSON.stringify(x.photo ? [(db.prepare('SELECT url FROM goods_photos WHERE site=? AND name=?').get(site.id, photoKey(x.photo)) || {}).url].filter(Boolean) : []), attrs: JSON.stringify(attrs), t: now });
        });
        db.prepare("INSERT INTO goods_rows(site,code,lang,row,updated_at) VALUES (?,?,'uk',?,?) ON CONFLICT(site,code,lang) DO UPDATE SET row=excluded.row, updated_at=excluded.updated_at").run(site.id, x.code, JSON.stringify(x), now);
      } else db.prepare('UPDATE products SET name_ru=? WHERE site=? AND (sku=? OR grp=?)').run(x.name, site.id, x.code, x.code);
      const pp = lang === 'ru' ? '/ru' + p : p;
      const faq = [1, 2, 3, 4, 5].filter((k) => x[`faq${k}q`] && x[`faq${k}a`]).map((k) => ({ q: x[`faq${k}q`], a: x[`faq${k}a`] }));
      const data = { set: { for: x.for || '', need: u.need || '', steps: lines(x.why), how: x.how || '', am: x.am || '', pm: x.pm || '', notes: lines(x.notes), variants }, faq, title: x.title || undefined, code: x.code };
      const crumbs = lang === 'ru' ? [{ name: 'Главная', url: '/ru/' }, { name: 'Наборы и рутины', url: '/ru/nabory/' }, { name: x.name, url: pp }] : [{ name: 'Головна', url: '/' }, { name: 'Набори й рутини', url: '/nabory/' }, { name: x.name, url: pp }];
      db.prepare(`INSERT INTO pages(site,path,lang,type,sku,title,description,h1,alternates,breadcrumbs,body_html,data,published,in_sitemap,sort,updated_at)
        VALUES (@site,@path,@lang,'product',@sku,@title,@description,@h1,'{}',@crumbs,@body,@data,@pub,@sm,0,@t)
        ON CONFLICT(site,path) DO UPDATE SET title=excluded.title, description=excluded.description, h1=excluded.h1, breadcrumbs=excluded.breadcrumbs, body_html=excluded.body_html, data=excluded.data, published=excluded.published, in_sitemap=excluded.in_sitemap, updated_at=excluded.updated_at`)
        .run({ site: site.id, path: pp, lang, sku: x.code, title: x.title || '', description: x.description || '', h1: x.h1 || x.name, crumbs: JSON.stringify(crumbs), body: x.desc ? `<p>${String(x.desc).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</p>` : '', data: JSON.stringify(data), pub, sm: pub && setsOn ? 1 : 0, t: now });
      const both = !!db.prepare('SELECT 1 FROM pages WHERE site=? AND path=?').get(site.id, '/ru' + p) && !!db.prepare('SELECT 1 FROM pages WHERE site=? AND path=?').get(site.id, p);
      db.prepare('UPDATE pages SET alternates=? WHERE site=? AND path IN (?, ?)').run(JSON.stringify(both ? { uk: `https://${D}${p}`, ru: `https://${D}/ru${p}` } : { uk: `https://${D}${p}` }), site.id, p, '/ru' + p);
    }
  })();
  return snap;
}

// ---------- маршрути адмінки ----------
module.exports = function mountImport(r) {
  db.exec('CREATE TABLE IF NOT EXISTS goods_rows (site TEXT NOT NULL, code TEXT NOT NULL, lang TEXT NOT NULL, row TEXT, updated_at INTEGER, PRIMARY KEY (site, code, lang))');
  const raw0 = express.raw({ type: () => true, limit: '5mb' });
  const raw = (req, res, next) => raw0(req, res, (e) => (e ? res.status(413).json({ error: 'Файл більший за 5 МБ' }) : next())); // XLSX на 200 карток - сотні КБ; більше 5 МБ не приймаємо (розбір синхронний)
  r.post('/api/import/check', raw, (req, res) => {
    let book;
    try { book = readXlsx(req.body); } catch (e) { if (/^Заб|^Зав/.test(e.message)) return res.status(400).json({ error: e.message }); return res.status(400).json({ error: 'Не вдалося прочитати файл: потрібен XLSX (Excel або Google Таблиці → Завантажити → .xlsx)' }); }
    const cards = findSheet(book, ['Код', 'Мова']) || findSheet(book, ['Код', 'Ціна, ₴']) || findSheet(book, ['Код', 'Наявність']), pages = findSheet(book, ['URL', 'H1']), sets = findSheet(book, ['Код набору']);
    if (!cards && !pages && !sets) return res.status(400).json({ error: 'У файлі немає аркуша з колонкою «Код» (картки) чи «URL» (сторінки)' });
    const reps = [];
    if (cards) reps.push(checkCards(req.site, cards));
    if (sets) reps.push(checkSets(req.site, sets));
    if (pages) { const p = checkPages(req.site, pages); p.hasCodes = pages.head.includes('товари підбірки'); reps.push(p); }
    const out = reps.map((rep) => {
      const id = db.prepare('INSERT INTO goods_import(site,kind,file,created_at,rows,report) VALUES (?,?,?,?,?,?)').run(req.site.id, rep.kind, String(req.query.name || '').slice(0, 120), Date.now(), JSON.stringify(rep), '').lastInsertRowid;
      return { id, ...rep, rows: rep.rows.map(({ u, x, ...rest }) => rest) };
    });
    res.json({ reports: out });
  });
  r.post('/api/import/:id/apply', (req, res) => {
    const im = db.prepare('SELECT * FROM goods_import WHERE site=? AND id=?').get(req.site.id, +req.params.id);
    if (!im || im.applied_at) return res.status(400).json({ error: im ? 'Цей файл уже застосовано' : 'Немає такої перевірки' });
    if (Date.now() - im.created_at > 3600e3) return res.status(400).json({ error: 'Перевірка застаріла: завантаж файл ще раз' });
    const rep = J(im.rows, {});
    const snap = rep.kind === 'pages' ? applyPages(req.site, rep) : rep.kind === 'sets' ? applySets(req.site, rep) : applyCards(req.site, rep);
    db.prepare('UPDATE goods_import SET applied_at=?, snapshot=? WHERE id=?').run(Date.now(), JSON.stringify(snap), im.id);
    res.json({ ok: true, written: rep.rows.filter((x) => x.status !== 'error').length, skipped: rep.counts.error });
  });
  r.get('/api/import', (req, res) => {
    const rows = db.prepare('SELECT id, kind, file, created_at, applied_at, rolled_at, report FROM goods_import WHERE site=? AND applied_at IS NOT NULL ORDER BY id DESC LIMIT 30').all(req.site.id);
    const last = rows.find((x) => !x.rolled_at);
    res.json({ rows: rows.map((x) => ({ id: x.id, kind: x.kind, file: x.file, created_at: x.created_at, applied_at: x.applied_at, rolled_at: x.rolled_at, canRollback: last && last.id === x.id })) });
  });
  // відкат лише останнього застосованого файлу: старіший знімок перезаписав би пізніші зміни
  r.post('/api/import/:id/rollback', (req, res) => {
    const last = db.prepare('SELECT * FROM goods_import WHERE site=? AND applied_at IS NOT NULL AND rolled_at IS NULL ORDER BY id DESC LIMIT 1').get(req.site.id);
    if (!last || last.id !== +req.params.id) return res.status(400).json({ error: 'Відкотити можна лише останній застосований файл' });
    restore(req.site, J(last.snapshot, {}));
    db.prepare('UPDATE goods_import SET rolled_at=? WHERE id=?').run(Date.now(), last.id);
    res.json({ ok: true });
  });
  // ---------- фото (розділ 3): браузер стискає в WebP (1200 і 600 px, до 300 КБ), сервер лише зберігає ----------
  const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg' };
  r.post('/api/photo', express.raw({ type: Object.keys(EXT), limit: '2mb' }), (req, res) => {
    const ext = EXT[(req.get('Content-Type') || '').split(';')[0]], name = photoKey(req.query.name), w = +req.query.w === 600 ? 600 : 1200;
    if (!ext || !name || !Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Потрібне фото WebP або JPEG і імʼя файлу' });
    if (req.body.length > 300 * 1024 && w === 1200 && ext === 'webp') return res.status(400).json({ error: 'Фото більше за 300 КБ' });
    const rel = `/content/uploads/p/${name}-${w}.${ext}`;
    const f = path.join(DIR, 'media', req.site.id, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, req.body);
    const v = `?v=${Date.now().toString(36)}`; // нова версія фото з тим самим імʼям - браузер не бере стару з кешу
    if (w === 1200) db.prepare('INSERT INTO goods_photos(site,name,url,w,h,bytes,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(site,name) DO UPDATE SET url=excluded.url, w=excluded.w, h=excluded.h, bytes=excluded.bytes, updated_at=excluded.updated_at').run(req.site.id, name, rel + v, +req.query.pw || 0, +req.query.ph || 0, req.body.length, Date.now());
    else db.prepare('UPDATE goods_photos SET url_s=? WHERE site=? AND name=?').run(rel + v, req.site.id, name);
    // товари, де це фото вже стоїть, отримують нову адресу
    if (w === 1200) for (const p of db.prepare("SELECT sku, images FROM products WHERE site=? AND images LIKE ?").all(req.site.id, `%/p/${name}-1200.%`)) {
      db.prepare('UPDATE products SET images=? WHERE site=? AND sku=?').run(JSON.stringify(J(p.images, []).map((u) => (u.includes(`/p/${name}-1200.`) ? rel + v : u))), req.site.id, p.sku);
    }
    res.json({ ok: true, url: rel + v });
  });
  r.get('/api/photos', (req, res) => res.json({ rows: db.prepare('SELECT name, url, url_s, w, h, bytes, updated_at FROM goods_photos WHERE site=? ORDER BY updated_at DESC LIMIT 1000').all(req.site.id) }));
};
module.exports.md = md;
module.exports.photoKey = photoKey;
