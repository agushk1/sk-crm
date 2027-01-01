// Конверсії «прибуток» для Google Ads із сервера (Вадим 22.12: «так» на передачу оплат у рекламу).
// Google Ads сам забирає CSV за розкладом (Конверсії -> Завантаження -> Розклад -> HTTPS), без токенів і API:
//   /ads/conv/<ключ>.csv  - оплачені замовлення з gclid/gbraid/wbraid, цінність = продаж - собівартість - еквайринг 1,3%
//   /ads/adj/<ключ>.csv   - повернення (RETRACT) для вже переданих
// Ключ - у kv ads:key (адмінка показує посилання). Назва конверсії - ADS_CONV_NAME у налаштуваннях сайту (cfg.adsConvName).
const crypto = require('crypto');
const { db, J } = require('./db');

function key() {
  let r = db.prepare("SELECT v FROM kv WHERE k='ads:key'").get();
  if (!r) { db.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES('ads:key', ?)").run(crypto.randomBytes(16).toString('hex')); r = db.prepare("SELECT v FROM kv WHERE k='ads:key'").get(); }
  return r.v;
}
// Basic Auth для розкладу HTTPS у Google Ads (логін/пароль лише в адмінці, розділ «Налаштування»)
function auth() {
  let r = db.prepare("SELECT v FROM kv WHERE k='ads:auth'").get();
  if (!r) { db.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES('ads:auth', ?)").run(JSON.stringify({ user: 'ads-' + crypto.randomBytes(3).toString('hex'), pass: crypto.randomBytes(15).toString('base64url') })); r = db.prepare("SELECT v FROM kv WHERE k='ads:auth'").get(); }
  return JSON.parse(r.v);
}
function authOk(req) {
  const a = auth(), h = String(req.get('Authorization') || '');
  if (!h.startsWith('Basic ')) return false;
  const exp = Buffer.from(a.user + ':' + a.pass), got = Buffer.from(h.slice(6), 'base64');
  return got.length === exp.length && crypto.timingSafeEqual(got, exp);
}
function deny(res) { res.set('WWW-Authenticate', 'Basic realm="ads"').status(401).end(); }
const ACQ = 0.013;
// Київ: формат часу для файлу Google Ads - "yyyy-MM-dd HH:mm:ss" + часовий пояс у Parameters
function kyiv(ts) {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const local = f.format(new Date(ts)).replace(',', '');
  // 1.01: зміщення в самому рядку (+0200 / +0300 влітку) - не залежимо від назви поясу в Google Ads
  const off = Math.round((Date.parse(local.replace(' ', 'T') + 'Z') - Math.floor(ts / 1000) * 1000) / 60000), a = Math.abs(off);
  return local + (off >= 0 ? '+' : '-') + String(Math.floor(a / 60)).padStart(2, '0') + String(a % 60).padStart(2, '0');
}
const dayKyiv = (ts) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date(ts));
const csvq = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

function profit(site, o) {
  const items = J(o.items, []);
  const cost = db.prepare('SELECT cost FROM products WHERE site=? AND sku=?');
  let c = 0, known = true;
  for (const i of items) { const r = cost.get(site, i.article); if (r && r.cost != null) c += r.cost * (i.qty || 1); else known = false; }
  return { value: Math.max(0, Math.round((o.amount - c - o.amount * ACQ) * 100) / 100), known };
}

function rows(site, since, withRefunds) {
  return db.prepare(`SELECT * FROM orders WHERE site=? AND paid_at IS NOT NULL AND paid_at>? AND (gclid IS NOT NULL OR utm LIKE '%braid%') ${withRefunds ? "AND status='refunded'" : "AND status IN ('paid','issued')"} ORDER BY number`).all(site, since);
}
function ids(o) { const u = J(o.utm, {}); return { gclid: o.gclid || '', gbraid: u.gbraid || '', wbraid: u.wbraid || '' }; }

module.exports = function (app) {
  app.get('/ads/conv/:k.csv', (req, res) => {
    if (req.params.k !== key()) return res.status(404).end();
    if (!authOk(req)) return deny(res);
    const site = req.site, name = site.cfg.adsConvName || 'Прибуток (сервер)';
    const out = ['Google Click ID,GBRAID,WBRAID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency,Order ID'];
    for (const o of rows(site.id, Date.now() - 60 * 864e5, false)) {
      const id = ids(o); if (!id.gclid && !id.gbraid && !id.wbraid) continue;
      const p = profit(site.id, o);
      if (!p.known) continue; // собівартість невідома - не віддаємо виручку як прибуток
      out.push([id.gclid, id.gclid ? '' : id.gbraid, id.gclid || id.gbraid ? '' : id.wbraid, name, kyiv(o.paid_at), p.value, 'UAH', `${site.id}-${o.number}`].map(csvq).join(','));
    }
    res.type('text/csv').set('Cache-Control', 'no-store').send(out.join('\n') + '\n');
  });
  app.get('/ads/adj/:k.csv', (req, res) => {
    if (req.params.k !== key()) return res.status(404).end();
    if (!authOk(req)) return deny(res);
    const site = req.site, name = site.cfg.adsConvName || 'Прибуток (сервер)';
    const out = ['Order ID,Conversion Name,Adjustment Time,Adjustment Type'];
    for (const o of rows(site.id, Date.now() - 60 * 864e5, true)) if (profit(site.id, o).known) out.push([`${site.id}-${o.number}`, name, kyiv(o.refunded_at || Date.now()), 'RETRACT'].map(csvq).join(','));
    res.type('text/csv').set('Cache-Control', 'no-store').send(out.join('\n') + '\n');
  });
};

// ---------- 1.01 (Вадим «так»): витрати Google Ads зі скрипту кабінету і звіт по кампаніях ----------
db.exec(`CREATE TABLE IF NOT EXISTS ads_spend (site TEXT NOT NULL, date TEXT NOT NULL, campaign_id TEXT NOT NULL, name TEXT, cost REAL NOT NULL DEFAULT 0, clicks INTEGER, impr INTEGER, updated_at INTEGER, PRIMARY KEY (site, date, campaign_id))`);
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9а-яіїєґ]+/g, '');
// кампанія оплаченого замовлення: utm_id -> cfg.adsCampaignIds[назва] -> назва з витрат (остання за датою)
function campOf(site, u, byName) {
  if (/^\d{6,}$/.test(String(u.utm_id || ''))) return String(u.utm_id);
  if (/^\d{6,}$/.test(String(u.utm_campaign || ''))) return String(u.utm_campaign);
  const m = (site.cfg.adsCampaignIds || {})[u.utm_campaign || '']; if (m) return String(m);
  return byName[norm(u.utm_campaign)] || '';
}
module.exports.campOf = campOf;
function report(site, from, to) {
  const sp = db.prepare('SELECT date, campaign_id, name, cost, clicks, impr FROM ads_spend WHERE site=? AND date>=? AND date<=? ORDER BY date').all(site.id, from, to);
  const byName = {}; for (const r of db.prepare('SELECT campaign_id, name FROM ads_spend WHERE site=? ORDER BY date').all(site.id)) if (r.name) byName[norm(r.name)] = r.campaign_id;
  const names = {}; const days = {};
  const D = (d) => (days[d] = days[d] || {});
  const C = (d, id) => (D(d)[id] = D(d)[id] || { spend: 0, clicks: 0, impr: 0, orders: 0, revenue: 0, profit: 0, numbers: [] });
  for (const r of sp) { if (r.name) names[r.campaign_id] = r.name; const c = C(r.date, r.campaign_id); c.spend = r.cost; c.clicks = r.clicks || 0; c.impr = r.impr || 0; }
  const since = Date.parse(from + 'T00:00:00+02:00') - 864e5;
  const cost = db.prepare('SELECT cost FROM products WHERE site=? AND sku=?');
  for (const o of db.prepare("SELECT number, amount, items, utm, paid_at FROM orders WHERE site=? AND paid_at>? AND status IN ('paid','issued')").all(site.id, since)) {
    const d = dayKyiv(o.paid_at); if (d < from || d > to) continue;
    const u = J(o.utm, {}); const id = campOf(site, u, byName) || (u.utm_source ? 'other:' + u.utm_source : 'none');
    const c = C(d, id); c.orders++; c.revenue += o.amount; c.numbers.push(o.number);
    let g = 0; for (const i of J(o.items, [])) { const r = cost.get(site.id, i.article); g += ((r && r.cost) || 0) * (i.qty || 1); }
    c.profit += o.amount - g - o.amount * ACQ;
  }
  for (const d of Object.values(days)) for (const c of Object.values(d)) c.profit = Math.round(c.profit * 100) / 100;
  return { site: site.id, from, to, vat: 0.2, acq: ACQ, names, days, note: 'spend - кабінет без ПДВ, грн; profit = сума - собівартість - еквайринг (без реклами); orders/revenue - лише оплачені за датою оплати (Київ)' };
}
module.exports.report = report;
module.exports.mountSpend = function (app) {
  const express = require('express');
  // скрипт Google Ads: POST /ads/spend/<ключ> з Basic Auth, тіло {date:"YYYY-MM-DD", campaigns:[{id, name, cost, clicks, impressions}]}
  // повторне надсилання того самого дня ЗАМІНЮЄ весь день (не додає)
  app.post('/ads/spend/:k', express.json({ limit: '200kb' }), (req, res) => {
    if (req.params.k !== key()) return res.status(404).end();
    if (!authOk(req)) return deny(res);
    const b = req.body || {}, date = String(b.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(b.campaigns)) return res.status(400).json({ error: 'потрібні date (YYYY-MM-DD) і campaigns[]' });
    const rows = b.campaigns.map((c) => ({ id: String(c.id || '').trim(), name: String(c.name || '').slice(0, 200), cost: +c.cost, clicks: Math.round(+c.clicks || 0), impr: Math.round(+c.impressions || +c.impr || 0) }))
      .filter((c) => /^\d{5,}$/.test(c.id) && isFinite(c.cost) && c.cost >= 0);
    db.transaction(() => {
      db.prepare('DELETE FROM ads_spend WHERE site=? AND date=?').run(req.site.id, date);
      const ins = db.prepare('INSERT INTO ads_spend(site,date,campaign_id,name,cost,clicks,impr,updated_at) VALUES (?,?,?,?,?,?,?,?)');
      for (const c of rows) ins.run(req.site.id, date, c.id, c.name, Math.round(c.cost * 100) / 100, c.clicks, c.impr, Date.now());
    })();
    res.json({ ok: true, date, campaigns: rows.length, total: Math.round(rows.reduce((a, c) => a + c.cost, 0) * 100) / 100 });
  });
  // звіт: GET /ads/report/<ключ>.json?from=YYYY-MM-DD&to=YYYY-MM-DD (Basic Auth); без номерів телефонів і пошт
  app.get('/ads/report/:k.json', (req, res) => {
    if (req.params.k !== key()) return res.status(404).end();
    if (!authOk(req)) return deny(res);
    const today = dayKyiv(Date.now()), from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : '2026-12-22', to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : today;
    res.set('Cache-Control', 'no-store').json(report(req.site, from, to));
  });
};
module.exports.key = key;
module.exports.auth = auth;
module.exports.profit = profit;
