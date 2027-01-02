// Те, чого не було на Хорошопі (21.12): нова «Дякую» з ключем, апсел в 1 клік, підписки mono,
// персональний промокод, відгук після покупки, «повідомити про наявність», розумний пошук,
// перевірка замовлення, листи (через пошту CRM), швидкість сторінок (RUM), PWA.
const crypto = require('crypto');
const { db, J } = require('./db');
const R = require('./render');
const pay = require('./pay');
const settings = require('./settings');
const mail = require('./mail');

const LIVE = () => process.env.SHOP_LIVE === '1';
const isEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || ''));
const uk2 = (p) => R.langPath(p || '', 'uk');

// Строк дії товару в днях: з поля term_days або з назви («12 місяців», «1 рік», «7 днів»)
function termDays(p) {
  if (p.term_days) return p.term_days;
  const n = String(p.name_uk || '');
  if (/безстроков/i.test(n)) return null;
  const ms = require('./kinds').monthsFromSku(p.sku); if (ms) return ms * 30;
  let m = n.match(/(\d+)\s*(місяц|міс\b|месяц)/i); if (m) return +m[1] * 30;
  m = n.match(/(\d+)\s*(рок|рік|год)/i); if (m) return +m[1] * 365;
  m = n.match(/(\d+)\s*(дн|день)/i); if (m) return +m[1];
  return null;
}
// Ціна зі знижкою, закінчується на 9 (як усі ціни SK)
const discounted = (price, pct) => { const x = Math.round(price * (1 - pct / 100)); return Math.max(9, x % 10 === 9 ? x : Math.floor(x / 10) * 10 - 1); };

module.exports = function (app, C) {
  const prodBySku = (site, sku, lang = 'uk') => C.productRow(site, sku, lang);

  // ---------- апсел: що запропонувати після покупки ----------
  function upsellFor(site, order, lang, max = 2) {
    const st = settings.get(site.id);
    const items = J(order.items, []);
    const bought = new Set(items.map((i) => i.article));
    const cfgU = site.cfg.upsell || {};
    let cand = [];
    for (const i of items) {
      const p = prodBySku(site, i.article); if (!p) continue;
      cand.push(...(st.upsellMap[i.article] || []), ...(st.upsellMap[uk2(p.category_path)] || []), ...(cfgU[uk2(p.category_path)] || []));
    }
    const s = [...bought].join(' ');
    const hasWin = /win\d|windows/.test(s), hasOff = /office|m365/.test(s);
    if (hasWin && !hasOff) cand.push(...(cfgU.windows || ['office2024proplus', 'office2021proplus']));
    if (hasOff && !hasWin) cand.push(...(cfgU.office || ['win11pro', 'win10pro']));
    cand.push(...(cfgU.default || ['esetessential', 'win11pro', 'office2024proplus']));
    if (max > 2) { const h = db.prepare("SELECT data FROM pages WHERE site=? AND path='/'").get(site.id); cand.push(...(J(h && h.data, {}).hits || [])); }
    const out = [];
    for (const sku of [...new Set(cand)]) {
      if (bought.has(sku) || out.length >= max) continue;
      const p = prodBySku(site, sku, lang);
      if (!p || !p.in_stock || !p.path) continue;
      out.push({ sku, name: (lang === 'ru' ? p.name_ru : p.name_uk) || p.name_uk, price: p.price, newPrice: discounted(p.price, st.upsellPercent), image: J(p.images, [])[0] || '', path: p.path });
    }
    return out;
  }

  // ---------- персональний промокод на наступну покупку ----------
  function ensureNextPromo(site, o) {
    if (o.next_promo) return o.next_promo;
    const st = settings.get(site.id);
    if (!st.nextPromoPercent) return null;
    const code = 'SK' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const exp = new Date(Date.now() + st.nextPromoDays * 864e5).toISOString().slice(0, 10);
    db.prepare('INSERT OR IGNORE INTO promo_codes(site,code,percent,active,expires,email,max_uses,note) VALUES (?,?,?,1,?,?,1,?)').run(site.id, code, st.nextPromoPercent, exp, o.email, `після №${o.number}`);
    db.prepare('UPDATE orders SET next_promo=? WHERE site=? AND number=?').run(code, site.id, o.number);
    return code;
  }

  const getOrder = (site, n, token) => db.prepare('SELECT * FROM orders WHERE site=? AND number=? AND token=?').get(site.id, +n, String(token || ''));
  const isPaid = (o) => ['paid', 'issued'].includes(o.status);

  // стан видачі з CRM (аркуш бота): кеш 8 с у самому замовленні
  async function delivery(site, o) {
    const d = J(o.delivery, null);
    if (d && (d.issued || Date.now() - d.at < 8000)) return d;
    if (!process.env.CRM_SHOP_KEY) return d;
    try {
      const r = await pay.crmGet(`/api/shop/orders/${site.id.toUpperCase()}/${o.number}/delivery?email=${encodeURIComponent(o.email)}`);
      if (!r || r.error) return d;
      const nd = { found: !!r.found, paid: !!r.paid, issued: !!r.issued, keys: r.keys || null, status: r.status || '', at: Date.now() };
      db.prepare('UPDATE orders SET delivery=? WHERE site=? AND number=?').run(JSON.stringify(nd), site.id, o.number);
      // оплату бот бачить раніше за вебхук (переказ ФОП, оплата в боті)
      if ((nd.paid || nd.issued) && !isPaid(o)) db.prepare("UPDATE orders SET status=?, paid_at=COALESCE(paid_at,?) WHERE site=? AND number=?").run(nd.issued ? 'issued' : 'paid', Date.now(), site.id, o.number);
      return nd;
    } catch { return d; }
  }

  // ---------- стан замовлення для сторінки «Дякую» (опитування кожні 3-5 с) ----------
  app.get('/api/order/:n/:token/status', async (req, res) => {
    const site = req.site;
    let o = getOrder(site, req.params.n, req.params.token);
    if (!o) return res.status(404).json({ error: 'not found' });
    const lang = o.lang === 'ru' ? 'ru' : 'uk';
    const d = await delivery(site, o);
    o = getOrder(site, req.params.n, req.params.token);
    const paid = isPaid(o) || !!(d && (d.paid || d.issued));
    const issued = o.status === 'issued' || !!(d && d.issued);
    const st = settings.get(site.id);
    const items = J(o.items, []).map((i) => { const p = prodBySku(site, i.article); return { title: i.title, qty: i.qty, manual: !p || p.delivery === 'manual' || require('./stock').out(site, i.article, i.qty || 1) }; });
    // ручна видача: товар ручний, бот позначив «вручну» (немає вільного ключа) або оплачено >5 хв, а ключа ще нема - чесно кажемо, без вічної смуги
    const late = paid && !issued && Date.now() - (o.paid_at || o.created_at) > 5 * 60e3;
    const manual = items.some((i) => i.manual) || !!(d && /вручн|manual/i.test(d.status || '')) || late;
    const out = { number: o.number, status: o.status, paid, issued, keys: issued ? (d && d.keys) || null : null, manual, method: o.payment_method, channel: o.channel || 'email', email: o.email.replace(/^(.).*(@.*)$/, '$1***$2') };
    const K = require('./kinds'); const kind = K.orderKind(site, J(o.items, []));
    const tx = K.texts(kind, lang);
    // власні тексти з адмінки - лише для ключів (вони про ключ)
    out.kind = kind;
    out.texts = { paid: manual ? tx.paidM : tx.paid, issued: tx.issued, sent: tx.sent, note: tx.note, sentBody: tx.sentBody };
    out.wait = kind === 'key' ? (manual ? st.manualWait : st.autoWait)[lang] : (manual ? tx.waitM : tx.wait);
    if (paid) {
      out.promo = ensureNextPromo(site, o);
      out.promoPercent = st.nextPromoPercent;
      const within = Date.now() - (o.paid_at || o.created_at) < st.upsellHours * 3600e3;
      out.upsell = within && !o.upsell_of ? upsellFor(site, o, lang) : [];
      out.upsellPercent = st.upsellPercent;
      out.reviewed = !!J(o.mailed, {}).reviewed;
    }
    res.json(out);
  });

  // Повторна оплата: покупець закрив сторінку mono - новий рахунок на те саме замовлення
  app.post('/api/order/:n/:token/pay', async (req, res) => {
    const o = getOrder(req.site, req.params.n, req.params.token);
    if (!o || isPaid(o) || o.status === 'cancelled') return res.status(400).json({ error: 'Замовлення вже оплачене або скасоване' });
    try {
      const inv = await pay.createInvoice(req.site, o, `https://${req.hostname}`);
      db.prepare("UPDATE orders SET mono_invoice_id=?, payment_method='mono', status='awaiting_payment' WHERE site=? AND number=?").run(inv.invoiceId, req.site.id, o.number);
      res.json({ redirect: inv.pageUrl });
    } catch (e) { console.error(e.message); res.status(503).json({ error: o.lang === 'ru' ? 'Оплата временно недоступна, напишите нам' : 'Оплата тимчасово недоступна, напишіть нам' }); }
  });

  // ---------- апсел в 1 клік: нове замовлення на ті ж дані зі знижкою, одразу на оплату ----------
  app.post('/api/upsell', async (req, res) => {
    const b = req.body || {};
    const o = getOrder(req.site, b.n, b.token);
    if (!o || !isPaid(o)) return res.status(400).json({ error: 'Пропозиція недоступна' });
    const lang = o.lang === 'ru' ? 'ru' : 'uk';
    const st = settings.get(req.site.id);
    if (Date.now() - (o.paid_at || o.created_at) > st.upsellHours * 3600e3) return res.status(400).json({ error: lang === 'ru' ? 'Предложение истекло' : 'Пропозиція вже не діє' });
    const u = upsellFor(req.site, o, lang).find((x) => x.sku === String(b.sku));
    if (!u) return res.status(400).json({ error: 'Пропозиція недоступна' });
    const lines = [{ article: u.sku, title: u.name, qty: 1, price: u.price }];
    const r = await C.placeOrder(req, { lines, total: u.newPrice, discount: u.price - u.newPrice, promo: null, method: 'mono', lang, name: o.name, email: o.email, phone: o.phone, channel: o.channel, comment: `Пропозиція після №${o.number} (−${st.upsellPercent}%)`, utm: J(o.utm, {}), gclid: o.gclid, upsell_of: o.number, landing: o.landing_page, referrer: o.referrer });
    res.json(r);
  });

  // ---------- підписка з автосписанням (mono) ----------
  app.post('/api/subscribe', async (req, res) => {
    const b = req.body || {}, site = req.site;
    const lang = b.lang === 'ru' ? 'ru' : 'uk';
    const email = String(b.email || '').trim();
    if (!isEmail(email)) return res.status(400).json({ error: lang === 'ru' ? 'Проверьте e-mail' : 'Перевірте e-mail' });
    const p = prodBySku(site, String(b.sku), lang);
    if (!p || !p.in_stock || !p.sub_interval) return res.status(400).json({ error: lang === 'ru' ? 'Подписка недоступна' : 'Підписка недоступна' });
    const st = settings.get(site.id);
    const amount = discounted(p.price, st.subDiscount);
    const lines = [{ article: p.sku, title: (lang === 'ru' ? p.name_ru : p.name_uk) || p.name_uk, qty: 1, price: p.price }];
    const r = await C.placeOrder(req, { lines, total: amount, discount: p.price - amount, method: 'mono_sub', sub: { sku: p.sku, amount, interval: p.sub_interval }, lang, name: String(b.name || '').trim() || email.split('@')[0], email, phone: b.phone, channel: b.channel, comment: `Підписка ${p.sub_interval} з автосписанням`, utm: b.utm, gclid: b.gclid, landing: b.landing, referrer: b.referrer });
    res.json(r);
  });

  // Вебхук регулярних платежів mono: перше списання - оплата першого замовлення, наступні - нові замовлення
  app.post('/api/mono/sub-webhook', async (req, res) => {
    const b = req.body || {};
    const sid = String(b.subscriptionId || b.subscription_id || '');
    const sub = sid && db.prepare('SELECT * FROM subscriptions WHERE id=?').get(sid);
    if (!sub) return res.status(200).end();
    const site = C.sites().byId[sub.site];
    if (!(await pay.verifyWebhook(site.id, req.raw, req.get('X-Sign')))) return res.status(400).end();
    const st = String(b.status || '').toLowerCase();
    if (['cancelled', 'canceled', 'removed', 'deleted', 'inactive'].includes(st)) db.prepare("UPDATE subscriptions SET status='cancelled', raw=? WHERE id=?").run(JSON.stringify(b), sid);
    if (st === 'success' || st === 'paid' || (b.invoiceId && st === 'success')) {
      const charge = b.invoiceId || b.chargeId || String(Date.now());
      const seen = db.prepare("SELECT 1 FROM orders WHERE site=? AND sub_id=? AND mono_invoice_id=?").get(sub.site, sid, String(charge));
      if (!seen) {
        let o;
        if (!sub.charges) {
          db.prepare("UPDATE orders SET status='paid', paid_at=?, mono_invoice_id=? WHERE site=? AND number=?").run(Date.now(), String(charge), sub.site, sub.order_number);
          o = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(sub.site, sub.order_number);
        } else {
          const first = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(sub.site, sub.order_number);
          const number = C.nextNumber(sub.site, site.cfg.orderStart || 0);
          o = { ...first, number, created_at: Date.now(), status: 'paid', paid_at: Date.now(), mono_invoice_id: String(charge), token: crypto.randomBytes(12).toString('hex'), comment: `Автосписання підписки (${sub.charges + 1}-й платіж), перше замовлення №${sub.order_number}`, next_promo: null, delivery: null, mailed: '{}', crm_synced: 0 };
          const cols = Object.keys(o);
          db.prepare(`INSERT INTO orders (${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`).run(o);
          if (LIVE() && !site.cfg.staging) pay.notifyBot(site, o);
        }
        db.prepare("UPDATE subscriptions SET status='active', charges=charges+1, last_charge_at=? WHERE id=?").run(Date.now(), sid);
        if (LIVE() && !site.cfg.staging) { pay.syncOrder(site, o); pay.syncStatus(site, o); pay.serverConversion(site, o); }
      }
    }
    res.status(200).end();
  });

  // Скасування підписки покупцем - за посиланням з листа (токен першого замовлення)
  app.post('/api/subscription/cancel', async (req, res) => {
    const b = req.body || {};
    const o = getOrder(req.site, b.n, b.token);
    if (!o || !o.sub_id) return res.status(404).json({ error: 'not found' });
    try { await pay.removeSubscription(req.site.id, o.sub_id); } catch (e) { console.error(e.message); }
    db.prepare("UPDATE subscriptions SET status='cancelled' WHERE id=?").run(o.sub_id);
    res.json({ ok: true });
  });

  // ---------- незавершене замовлення: пошта введена, оплати ще нема ----------
  app.post('/api/cart-draft', (req, res) => {
    const b = req.body || {};
    const email = String(b.email || '').trim().toLowerCase();
    const items = (b.items || []).slice(0, 30).map((i) => ({ sku: String(i.sku).slice(0, 80), qty: Math.max(1, Math.min(99, parseInt(i.qty, 10) || 1)) }));
    if (!isEmail(email) || !items.length) return res.json({ ok: false });
    const now = Date.now();
    db.prepare(`INSERT INTO carts(site,email,name,lang,items,created_at,updated_at) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(site,email) DO UPDATE SET items=excluded.items, name=COALESCE(excluded.name, carts.name), lang=excluded.lang, updated_at=excluded.updated_at,
        mailed_at=CASE WHEN carts.recovered IS NOT NULL THEN NULL ELSE carts.mailed_at END, recovered=NULL`)
      .run(req.site.id, email, String(b.name || '').slice(0, 120) || null, b.lang === 'ru' ? 'ru' : 'uk', JSON.stringify(items), now, now);
    res.json({ ok: true });
  });

  // ---------- «Повідомити, коли з'явиться» ----------
  app.post('/api/stock-watch', (req, res) => {
    const b = req.body || {};
    const email = String(b.email || '').trim().toLowerCase();
    if (!isEmail(email) || !prodBySku(req.site, String(b.sku))) return res.status(400).json({ error: 'e-mail' });
    db.prepare('INSERT OR IGNORE INTO stock_watch(site,sku,email,lang,created_at) VALUES (?,?,?,?,?)').run(req.site.id, String(b.sku), email, b.lang === 'ru' ? 'ru' : 'uk', Date.now());
    res.json({ ok: true });
  });

  // ---------- відгук після покупки (з «Дякую» або з листа) ----------
  app.post('/api/review', (req, res) => {
    const b = req.body || {};
    const o = getOrder(req.site, b.n, b.token);
    if (!o || !isPaid(o)) return res.status(400).json({ error: 'Відгук можна залишити після оплати' });
    const m = J(o.mailed, {});
    if (m.reviewed) return res.json({ ok: true, again: true });
    const rating = Math.max(1, Math.min(5, parseInt(b.rating, 10) || 5));
    const text = String(b.text || '').trim().slice(0, 2000);
    const items = J(o.items, []);
    const author = String(b.author || o.name || '').trim().split(/\s+/)[0].slice(0, 40) || 'Покупець';
    // 4-5 зірок - одразу на сайт (Вадим: відгуків «максимально багато»), 1-3 - на перевірку в адмінці
    // Вадим 31.12: усі відгуки, і 1-3 зірки теж, одразу на сайт («хай клієнт знає, що тут все реально»), без вигаданих слів;
    // про 1-3 зірки (і будь-яку оцінку з текстом) CRM повідомляє Вадима і заводить розмову з клієнтом
    // Вадим 2.01: усі відгуки спершу перевіряє Claude (адмінка /admin/api/reviews, approved=0 -> 1), погані оцінки не ховати
    const approved = 0;
    db.prepare('INSERT INTO reviews(site,sku,lang,author,rating,text,created_at,approved) VALUES (?,?,?,?,?,?,?,?)')
      .run(req.site.id, items[0] ? items[0].article : null, o.lang || 'uk', author, rating, text, new Date().toISOString(), approved);
    if (b.store) db.prepare('INSERT INTO reviews(site,sku,lang,author,rating,text,created_at,approved) VALUES (?,?,?,?,?,?,?,?)').run(req.site.id, null, o.lang || 'uk', author, rating, text, new Date().toISOString(), approved);
    m.reviewed = Date.now();
    db.prepare('UPDATE orders SET mailed=? WHERE site=? AND number=?').run(JSON.stringify(m), req.site.id, o.number);
    pay.crmPost('/api/shop/review', { shop: req.site.id.toUpperCase(), number: o.number, email: o.email, author, rating, text, product: items.map((i) => i.title).join(', ') }).catch((e) => console.error('crm review', e.message));
    res.json({ ok: true, published: !!approved });
  });
  // Відгук з пошти: клієнт натиснув зірку в листі «Усе запрацювало?», дописав текст і надіслав (Вадим 31.12).
  // CRM розбирає лист і шле сюди; справжність - одноразовий код, який перевіряємо зворотним запитом у CRM.
  app.post('/api/review-mail', async (req, res) => {
    const b = req.body || {};
    try {
      const v = await fetch((process.env.CRM_URL || 'https://crm.smart-keys.com.ua') + '/hooks/crm-verify/' + encodeURIComponent(String(b.nonce || '')), { signal: AbortSignal.timeout(8000) }).then((r) => r.json());
      if (!v || !v.ok) return res.status(403).json({ error: 'nonce' });
    } catch { return res.status(503).json({ error: 'crm' }); }
    const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(req.site.id, parseInt(b.n, 10) || 0);
    // chat: відгук словами з чату CRM (Telegram/Viber/пошта без зірки) - пошта може не збігатися, оцінки може не бути
    if (!o || (!b.chat && String(o.email).toLowerCase() !== String(b.email || '').toLowerCase())) return res.status(404).json({ error: 'order/email' });
    if (!isPaid(o)) return res.status(400).json({ error: 'not paid' });
    const m = J(o.mailed, {});
    if (m.reviewed) return res.json({ ok: true, again: true });
    const rating = Math.max(1, Math.min(5, parseInt(b.rating, 10) || 5));
    const text = String(b.text || '').trim().slice(0, 2000);
    const items = J(o.items, []);
    // ім'я з підпису листа клієнта; ім'я із замовлення часто лише префікс пошти (коротка форма)
    const nm = String(o.name || '').trim().split(/\s+/)[0];
    const author = (String(b.author || '').trim().slice(0, 40) || (nm && !String(o.email).toLowerCase().startsWith(nm.toLowerCase()) ? nm.slice(0, 40) : '') || 'Покупець');
    const at = new Date().toISOString();
    db.prepare('INSERT INTO reviews(site,sku,lang,author,rating,text,created_at,approved) VALUES (?,?,?,?,?,?,?,0)').run(req.site.id, items[0] ? items[0].article : null, o.lang || 'uk', author, rating, text, at);
    db.prepare('INSERT INTO reviews(site,sku,lang,author,rating,text,created_at,approved) VALUES (?,?,?,?,?,?,?,0)').run(req.site.id, null, o.lang || 'uk', author, rating, text, at);
    m.reviewed = Date.now();
    db.prepare('UPDATE orders SET mailed=? WHERE site=? AND number=?').run(JSON.stringify(m), req.site.id, o.number);
    res.json({ ok: true, published: false, pending: true });
  });
  app.get('/review/:n/:token/', (req, res, next) => {
    const o = getOrder(req.site, req.params.n, req.params.token);
    if (!o) return next();
    const lang = o.lang === 'ru' ? 'ru' : 'uk';
    res.send(R.reviewPage(req.site, { lang, path: lang === 'ru' ? '/ru/' : '/', title: lang === 'ru' ? 'Отзыв о покупке' : 'Відгук про покупку', canonical: '', robots: 'noindex, nofollow' }, o, +req.query.r || 0));
  });

  // ---------- перевірка замовлення: номер + пошта -> сторінка замовлення з ключем ----------
  app.get(['/order-status/', '/ru/order-status/'], (req, res) => {
    const lang = req.path.startsWith('/ru/') ? 'ru' : 'uk';
    res.send(R.orderLookupPage(req.site, { lang, path: req.path, title: lang === 'ru' ? 'Проверить заказ' : 'Перевірити замовлення', h1: lang === 'ru' ? 'Проверить заказ и получить ключ' : 'Перевірити замовлення і отримати ключ', robots: 'noindex, follow', canonical: '' }));
  });
  const lookTries = new Map();
  app.post('/api/order-lookup', (req, res) => {
    const ip = req.ip, now = Date.now();
    const t = (lookTries.get(ip) || []).filter((x) => now - x < 600e3); t.push(now); lookTries.set(ip, t);
    if (t.length > 20) return res.status(429).json({ error: 'Забагато спроб, спробуйте за 10 хвилин' });
    const b = req.body || {};
    const o = db.prepare('SELECT number, token, email FROM orders WHERE site=? AND number=?').get(req.site.id, parseInt(b.number, 10) || 0);
    if (!o || o.email.toLowerCase() !== String(b.email || '').trim().toLowerCase()) return res.status(404).json({ error: b.lang === 'ru' ? 'Заказ с такой почтой не найден' : 'Замовлення з такою поштою не знайдено' });
    res.json({ url: `/order/${o.number}/${o.token}/` });
  });

  // ---------- розумний пошук: розкладка (ghjuhfvf -> програма), транслітерація, кілька слів ----------
  const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`", UK = 'йцукенгшщзхїфівапролджєячсмитьбюʼ', RU = 'йцукенгшщзхъфывапролджэячсмитьбюё';
  const swap = (s, from, to) => s.split('').map((c) => { const i = from.indexOf(c); return i >= 0 ? to[i] : c; }).join('');
  const TR = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ye', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'yu', я: 'ya', ы: 'y', э: 'e', ё: 'yo', ъ: '' };
  const tr = (s) => s.split('').map((c) => (TR[c] ?? c)).join('');
  // часті кириличні назви брендів
  const ALIAS = { віндовс: 'windows', виндовс: 'windows', офіс: 'office', офис: 'office', ворд: 'word', ексель: 'excel', эксель: 'excel', ексел: 'excel', паверпоінт: 'powerpoint', гемінай: 'gemini', гемини: 'gemini', джеміні: 'gemini', есет: 'eset', нод: 'nod32', автокад: 'autocad', фотошоп: 'photoshop', канва: 'canva', нетфлікс: 'netflix', нетфликс: 'netflix', аваст: 'avast', касперський: 'kaspersky', касперский: 'kaspersky', ютуб: 'youtube', чатгпт: 'chatgpt', візіо: 'visio', визио: 'visio', енідеск: 'anydesk', энидеск: 'anydesk' };
  // синоніми (24.12, як блок «SK UX v1» на Хорошопі 16.12: ворд/excel -> Office, чатгпт -> ШІ-сервіси)
  const AV = ['eset', 'nod32', 'avast premium', 'avast ultimate', 'avast pro', 'avast internet', 'avast one', 'avast mobile', 'security', 'mcafee', 'norton', 'bitdefender', 'malwarebytes', 'kaspersky', 'panda', 'trend micro', '360 total', 'antivirus', 'антивірус', 'антивирус'];
  const AI = ['chatgpt', 'gemini', 'grok', 'perplexity', 'claude', 'elevenlabs', 'lovable', 'midjourney'];
  // синонім - лише з початку слова (щоб «word» не знаходив 1Password)
  const atWord = (hay, x) => { for (let i = hay.indexOf(x); i >= 0; i = hay.indexOf(x, i + 1)) if (i === 0 || !/[\p{L}\d]/u.test(hay[i - 1])) return true; return false; };
  const SYN = { word: ['word', 'office'], excel: ['excel', 'office'], powerpoint: ['powerpoint', 'office'], outlook: ['outlook', 'office'], office: ['office', 'microsoft 365'], антивірус: AV, антивирус: AV, антивіруси: AV, антивирусы: AV, antivirus: AV, chatgpt: AI, gemini: AI, ші: AI, ии: AI, ai: AI };
  const norm = (s) => String(s || '').toLowerCase().replace(/[’'`ʼ]/g, '').replace(/ё/g, 'е');
  let idx = { at: 0, site: null, rows: [] };
  function index(site) {
    if (idx.site === site.id && Date.now() - idx.at < 60e3) return idx.rows;
    const hits = new Set((J((C.pageAt(site, '/') || {}).data, {}).hits) || []);
    const rows = db.prepare("SELECT p.sku, p.name_uk, p.name_ru, p.price, p.in_stock, p.images, p.brand FROM products p WHERE p.site=? AND EXISTS (SELECT 1 FROM pages pg WHERE pg.site=p.site AND pg.sku=p.sku AND pg.type='product' AND pg.published=1)").all(site.id)
      .map((p) => ({ ...p, hay: norm([p.name_uk, p.name_ru, p.sku, p.brand].join(' ')) + ' ' + tr(norm(p.name_uk)), hit: hits.has(p.sku) }));
    idx = { at: Date.now(), site: site.id, rows };
    return rows;
  }
  function search(site, q, limit = 60) {
    q = norm(q).trim().slice(0, 80);
    if (!q) return [];
    const rows = index(site);
    const variants = [...new Set([q, swap(q, EN, UK), swap(q, EN, RU), swap(q, UK, EN), swap(q, RU, EN), tr(q)])];
    let best = [], bestQ = '';
    for (const v of variants) {
      const words = v.split(/\s+/).filter(Boolean).map((w) => ALIAS[w] || w);
      // слово збігається, якщо в назві є воно або будь-який його синонім (ворд -> Office, антивірус -> бренди)
      const found = rows.filter((r) => words.every((w) => (SYN[w] ? SYN[w].some((x) => atWord(r.hay, x)) : r.hay.includes(w))));
      if (found.length > best.length) { best = found; bestQ = words.join(' '); }
    }
    // точна назва («windows 11 pro» -> сам Windows 11 Pro, не комплект) першою; далі в наявності, хіти, коротші назви
    const head = (r) => (bestQ && norm(r.name_uk).startsWith(bestQ + ' ') ? 1 : 0);
    return best.sort((a, b) => (b.in_stock - a.in_stock) || (head(b) - head(a)) || (b.hit - a.hit) || (a.name_uk.length - b.name_uk.length)).slice(0, limit);
  }
  C.search = search;
  app.get('/api/suggest', (req, res) => {
    const lang = req.query.lang === 'ru' ? 'ru' : 'uk';
    const list = search(req.site, req.query.q, 8).map((r) => {
      const p = prodBySku(req.site, r.sku, lang);
      return p && p.path ? { name: (lang === 'ru' ? p.name_ru : p.name_uk) || p.name_uk, price: p.price, path: p.path, image: J(p.images, [])[0] || '', in_stock: !!p.in_stock } : null;
    }).filter(Boolean);
    res.set('Cache-Control', 'public, max-age=60').json(list);
  });

  // ---------- швидкість сторінок у реальних покупців (LCP, CLS, INP) ----------
  app.post('/api/rum', (req, res) => {
    const b = req.body || {};
    const m = ['LCP', 'CLS', 'INP', 'FCP', 'TTFB'].includes(b.metric) ? b.metric : null;
    if (m && Number.isFinite(+b.value)) db.prepare('INSERT INTO rum(site,path,metric,value,device,at) VALUES (?,?,?,?,?,?)').run(req.site.id, String(b.path || '').slice(0, 200), m, +b.value, b.device === 'm' ? 'm' : 'd', Date.now());
    res.status(204).end();
  });

  // ---------- власна воронка (не залежить від GA4/Clarity) ----------
  const FN = ['pv', 'add', 'co', 'fs', 'sub', 'inv', 'err', 'pay', 'q', 'qpay'];
  app.post('/api/fn', (req, res) => {
    const b = req.body || {};
    if (FN.includes(b.step)) db.prepare('INSERT INTO fn(site,step,device,ad,x,s,at) VALUES (?,?,?,?,?,?,?)').run(req.site.id, b.step, b.d === 'm' ? 'm' : 'd', b.ad ? 1 : 0, String(b.x || '').replace(/[^\w\-а-яіїєґ .:]/gi, '').slice(0, 60), String(b.s || '').replace(/\W/g, '').slice(0, 16), Date.now());
    res.status(204).end();
  });

  // ---------- Форма «Ключ не працює» (сторінка «Обмін та повернення») -> бот автовидачі, як на Хорошопі (t: sk_claim) ----------
  const claimHits = new Map();
  app.post('/api/claim', async (req, res) => {
    const b = req.body || {};
    const o = String(b.order_id || '').replace(/\D/g, '').slice(0, 8), e = String(b.email || '').trim().slice(0, 120);
    if (b.web || o.length < 3 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return res.status(400).json({ ok: false });
    const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim(), now = Date.now();
    const h = (claimHits.get(ip) || []).filter((t) => now - t < 3600e3); if (h.length >= 5) return res.status(429).json({ ok: false }); h.push(now); claimHits.set(ip, h);
    const ep = req.site.cfg.botEndpoint || process.env.BOT_ENDPOINT;
    const body = { t: 'sk_claim', site: req.site.domain, order_id: o, email: e, problem: String(b.problem || '').slice(0, 120), error: String(b.error || '').slice(0, 1500), channel: String(b.channel || '').slice(0, 20), contact: String(b.contact || '').slice(0, 100), lang: b.lang === 'ru' ? 'ru' : 'uk' };
    // паралельно - звернення в CRM (поштова розмова в черзі підтримки); помилка CRM форму не ламає
    const crm = (async () => {
      const key = process.env.CRM_SHOP_KEY;
      if (!key || !['sk', 'bk'].includes(req.site.id) || req.site.cfg.staging) return null;
      const r = await fetch((process.env.CRM_URL || 'https://crm.smart-keys.com.ua') + '/api/shop/claim', { method: 'POST', headers: { 'X-Shop-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ shop: req.site.id.toUpperCase(), order_id: o, email: e, problem: body.problem, error: body.error, channel: body.channel, contact: body.contact }), signal: AbortSignal.timeout(12000) });
      console.log('claim crm', req.site.id, o, r.status);
      return r.ok;
    })().catch((x) => { console.error('claim crm', x.message); return false; });
    const bot = (async () => {
      const r = await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body), redirect: 'manual' });
      console.log('claim', req.site.id, o, r.status);
      return r.status < 400;
    })().catch((x) => { console.error('claim', x.message); return false; });
    const [okBot, okCrm] = await Promise.all([bot, crm]);
    if (okBot || okCrm) return res.json({ ok: true });
    res.status(502).json({ ok: false });
  });

  // ---------- PWA: іконка на головний екран телефона ----------
  app.get('/manifest.webmanifest', (req, res) => {
    const c = req.site.cfg;
    res.type('application/manifest+json').send(JSON.stringify({
      name: req.site.name, short_name: req.site.name, start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: (c.theme && c.theme.brand) || '#534ab7',
      icons: [{ src: c.icon192 || c.favicon || '/assets/favicon.ico', sizes: '192x192' }],
    }));
  });

  // ---------- відписка від листів ----------
  app.get('/u/:email/:sig/', (req, res) => {
    const email = String(req.params.email).toLowerCase();
    if (mail.sig(email) !== req.params.sig) return res.status(400).send('Посилання недійсне');
    db.prepare('INSERT OR REPLACE INTO unsub(email, at) VALUES (?,?)').run(email, Date.now());
    res.send(R.simplePage(req.site, 'uk', 'Відписка', 'Готово: більше не надсилатимемо вам нагадувань і пропозицій. Листи про ваші замовлення приходитимуть як і раніше.'));
  });

  mail.start(C, { termDays, upsellFor, ensureNextPromo, discounted });
  require('./reconcile').start(C.sites); // звірка оплат з випискою mono (оплата за рахунком бота теж закриває замовлення)
  return { search, upsellFor, termDays };
};
module.exports.termDays = termDays;
module.exports.discounted = discounted;
