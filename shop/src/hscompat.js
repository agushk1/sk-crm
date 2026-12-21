// Сумісність з ботом відгуків (воркер Cloudflare sk-reviews і Apps Script), який писав відгуки у форму Хорошопу.
// Воркер: шукає картку через /katalog/search/?q= (JSON article/title/url), бере зі сторінки CSRFToken і token AjaxComments,
// шле POST /_widget/ajax_comments/submit/ (form[title], form[text], form[rate]) і чекає {"status":"OK"}.
// Тут той самий протокол, щоб бот і CRM публікували відгуки на новому сайті без змін у воркері.
const express = require('express');
const crypto = require('crypto');
const { db, J } = require('./db');

function key() {
  let r = db.prepare("SELECT v FROM kv WHERE k='hscompat:key'").get();
  if (!r) { db.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES('hscompat:key', ?)").run(crypto.randomBytes(24).toString('hex')); r = db.prepare("SELECT v FROM kv WHERE k='hscompat:key'").get(); }
  return r.v;
}
const mac = (site, p, kind) => crypto.createHmac('sha256', key()).update(`${site}|${kind}|${p}`).digest('hex').slice(0, 32);
const reviewPath = (p) => /^(\/ru)?\/[a-z0-9-]+\/$/.test(p);

module.exports = function (app, C) {
  // мітки форми в кінці HTML сторінок (неактивний текст, користувач їх не бачить)
  app.use((req, res, next) => {
    if (req.method !== 'GET' || !reviewPath(req.path) && !/^(\/ru)?\/katalog\/search\/$/.test(req.path)) return next();
    const send = res.send.bind(res);
    res.send = (body) => {
      if (typeof body === 'string' && body.includes('</body>') && res.statusCode === 200) {
        let add = '';
        if (/katalog\/search\/$/.test(req.path)) {
          const q = String(req.query.q || '').trim().slice(0, 80);
          const items = (q ? C.X.search(req.site, q, 30) : []).map((r) => C.productRow(req.site, r.sku, 'uk')).filter((p) => p && p.path)
            .map((p) => ({ article: p.sku, title: p.name_uk, url: `https://${req.site.domain}${p.path}` }));
          add = `<script type="application/json" id="hs-products">${JSON.stringify({ products: items }).replace(/</g, '\\u003c')}</script>`;
        } else {
          const p = req.path.replace(/^\/ru\//, '/');
          add = `<script type="text/plain" id="hs-c">$("form").append($("<input>",{type:"hidden",name: "CSRFToken"}).val("${mac(req.site.id, p, 'c')}"); $("#form-uid-rv"); AjaxComments.getInstance("${mac(req.site.id, p, 't')}")</script>`;
        }
        body = body.replace('</body>', add + '</body>');
      }
      return send(body);
    };
    next();
  });

  const hits = new Map();
  app.post('/_widget/ajax_comments/submit/', express.urlencoded({ extended: false, limit: '20kb' }), (req, res) => {
    const site = req.site, b = req.body || {};
    const ip = req.ip, now = Date.now();
    const h = (hits.get(ip) || []).filter((t) => now - t < 3600e3); h.push(now); hits.set(ip, h);
    if (h.length > 60) return res.status(429).json({ status: 'TOO_MANY' });
    let p = '';
    try { p = new URL(req.get('Referer') || '').pathname; } catch { /* */ }
    p = p.replace(/^\/ru\//, '/');
    if (!reviewPath(p) || b.token !== mac(site.id, p, 't') || b.CSRFToken !== mac(site.id, p, 'c')) return res.json({ status: 'VALIDATION_ERROR', errors: { token: 'bad' } });
    const author = String(b['form[title]'] || '').trim().slice(0, 60);
    const text = String(b['form[text]'] || '').trim().slice(0, 3000);
    if (!author || !text) return res.json({ status: 'VALIDATION_ERROR', errors: { text: 'empty' } });
    let sku = null;
    if (p !== '/store-reviews/') {
      const pg = db.prepare("SELECT sku FROM pages WHERE site=? AND path=? AND type='product'").get(site.id, p);
      if (!pg) return res.json({ status: 'VALIDATION_ERROR', errors: { page: 'not product' } });
      sku = pg.sku;
    }
    const rating = Math.max(1, Math.min(5, parseInt(b['form[rate]'], 10) || 5));
    const dup = db.prepare('SELECT 1 FROM reviews WHERE site=? AND sku IS ? AND author=? AND text=?').get(site.id, sku, author, text);
    if (!dup) db.prepare('INSERT INTO reviews(site,sku,lang,author,rating,text,created_at,approved) VALUES(?,?,?,?,?,?,?,1)').run(site.id, sku, 'uk', author, rating, text, new Date().toISOString());
    res.json({ status: 'OK' });
  });
};
