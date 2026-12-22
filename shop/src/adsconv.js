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
  return f.format(new Date(ts)).replace(',', '');
}
const csvq = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

function profit(site, o) {
  const items = J(o.items, []);
  const cost = db.prepare('SELECT cost FROM products WHERE site=? AND sku=?');
  let c = 0, known = true;
  for (const i of items) { const r = cost.get(site, i.article); if (r && r.cost != null) c += r.cost * (i.qty || 1); else known = false; }
  return { value: Math.max(0, Math.round((o.amount - c - o.amount * ACQ) * 100) / 100), known };
}

function rows(site, since, withRefunds) {
  return db.prepare(`SELECT * FROM orders WHERE site=? AND paid_at IS NOT NULL AND paid_at>? AND (gclid IS NOT NULL OR utm LIKE '%braid%') ${withRefunds ? "AND status='refunded'" : ''} ORDER BY number`).all(site, since);
}
function ids(o) { const u = J(o.utm, {}); return { gclid: o.gclid || '', gbraid: u.gbraid || '', wbraid: u.wbraid || '' }; }

module.exports = function (app) {
  app.get('/ads/conv/:k.csv', (req, res) => {
    if (req.params.k !== key()) return res.status(404).end();
    if (!authOk(req)) return deny(res);
    const site = req.site, name = site.cfg.adsConvName || 'Прибуток (сервер)';
    const out = ['Parameters:TimeZone=Europe/Kyiv', 'Google Click ID,GBRAID,WBRAID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency,Order ID'];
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
    const out = ['Parameters:TimeZone=Europe/Kyiv', 'Order ID,Conversion Name,Adjustment Time,Adjustment Type'];
    for (const o of rows(site.id, Date.now() - 60 * 864e5, true)) if (profit(site.id, o).known) out.push([`${site.id}-${o.number}`, name, kyiv(o.refunded_at || Date.now()), 'RETRACT'].map(csvq).join(','));
    res.type('text/csv').set('Cache-Control', 'no-store').send(out.join('\n') + '\n');
  });
};
module.exports.key = key;
module.exports.auth = auth;
module.exports.profit = profit;
