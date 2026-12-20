// MonoPay (API еквайрингу monobank) + передача замовлень у CRM і бот автовидачі
const crypto = require('crypto');
const { db, J } = require('./db');

const MONO = 'https://api.monobank.ua';

// Токен мерчанта для сайту: змінна середовища MONO_TOKEN_SK / MONO_TOKEN_BK (вводить Вадим на сервері)
const monoToken = (site) => process.env['MONO_TOKEN_' + site.toUpperCase()] || '';

async function createInvoice(site, order, baseUrl) {
  const token = monoToken(site.id);
  if (!token) throw new Error('MONO_TOKEN не налаштований для ' + site.id);
  const items = J(order.items, []);
  const body = {
    amount: order.amount * 100,
    ccy: 980,
    merchantPaymInfo: {
      reference: `${site.id}-${order.number}`,
      // Той самий формат призначення, що й на Хорошопі: бот автовидачі шукає номер за ним
      destination: `${site.domain} Замовлення №${order.number}`,
      basketOrder: items.map((i) => ({ name: i.title.slice(0, 128), qty: i.qty, sum: i.price * 100, code: i.article, unit: 'шт.' })),
    },
    redirectUrl: `${baseUrl}/order/${order.number}/${order.token}/`,
    webHookUrl: `${baseUrl}/api/mono/webhook`,
    validity: 24 * 3600,
  };
  const r = await fetch(MONO + '/api/merchant/invoice/create', {
    method: 'POST', headers: { 'X-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.invoiceId) throw new Error('mono invoice: ' + r.status + ' ' + JSON.stringify(j).slice(0, 300));
  return j; // { invoiceId, pageUrl }
}

// Публічний ключ для перевірки X-Sign кешуємо на добу, при невдалій перевірці - оновлюємо раз
const pubkeys = {};
async function monoPubkey(siteId, force) {
  const c = pubkeys[siteId];
  if (!force && c && Date.now() - c.at < 864e5) return c.key;
  const r = await fetch(MONO + '/api/merchant/pubkey', { headers: { 'X-Token': monoToken(siteId) } });
  const j = await r.json();
  pubkeys[siteId] = { key: j.key, at: Date.now() };
  return j.key;
}

function verify(rawBody, signB64, keyB64) {
  try {
    const pem = Buffer.from(keyB64, 'base64').toString('utf8');
    const v = crypto.createVerify('SHA256');
    v.update(rawBody);
    return v.verify(pem, Buffer.from(signB64, 'base64'));
  } catch { return false; }
}

async function verifyWebhook(siteId, rawBody, sign) {
  if (!sign) return false;
  if (verify(rawBody, sign, await monoPubkey(siteId))) return true;
  return verify(rawBody, sign, await monoPubkey(siteId, true));
}

// ---------- CRM ----------
const CRM = process.env.CRM_URL || 'https://crm.smart-keys.com.ua';
async function crmPost(path, body) {
  const key = process.env.CRM_SHOP_KEY;
  if (!key) return { skipped: true };
  const r = await fetch(CRM + path, { method: 'POST', headers: { 'X-Shop-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status };
}

function crmOrder(site, o) {
  const utm = J(o.utm, {});
  return {
    shop: site.id.toUpperCase(), number: o.number, created_at: o.created_at, status: o.status, amount: o.amount, currency: 'UAH',
    payment_method: o.payment_method, paid_at: o.paid_at || undefined, name: o.name, email: o.email, phone: o.phone,
    utm_source: utm.utm_source, utm_medium: utm.utm_medium, utm_campaign: utm.utm_campaign, utm_term: utm.utm_term, utm_content: utm.utm_content,
    gclid: o.gclid, items: J(o.items, []), note: o.comment, lang: o.lang, promo_code: o.promo_code, discount: o.discount,
    mono_invoice_id: o.mono_invoice_id, referrer: o.referrer, landing_page: o.landing_page,
  };
}

async function syncOrder(site, o) {
  try {
    const r = await crmPost('/api/shop/orders', crmOrder(site, o));
    if (r.status === 200 || r.status === 201) db.prepare('UPDATE orders SET crm_synced=1 WHERE site=? AND number=?').run(site.id, o.number);
    return r;
  } catch (e) { console.error('crm sync', e.message); }
}

async function syncStatus(site, o) {
  try {
    return await crmPost(`/api/shop/orders/${site.id.toUpperCase()}/${o.number}/status`, { status: o.status, paid_at: o.paid_at || undefined, payment_method: o.payment_method, mono_invoice_id: o.mono_invoice_id || undefined });
  } catch (e) { console.error('crm status', e.message); }
}

// ---------- Бот автовидачі (Apps Script) - той самий формат, що слав скрипт Хорошопу ----------
async function notifyBot(site, o) {
  const ep = site.cfg.botEndpoint || process.env.BOT_ENDPOINT;
  if (!ep) return;
  const items = J(o.items, []);
  const body = {
    t: 'sk_order', site: site.domain, order_id: String(o.number), name: o.name || '', email: o.email || '', phone: o.phone || '',
    total: o.amount, pay: o.payment_method === 'fop' ? 'fop' : 'mono',
    products: items.map((i) => ({ article: i.article, title: i.title, quantity: i.qty, price: i.price })),
  };
  try { await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body), redirect: 'manual' }); }
  catch (e) { console.error('bot', e.message); }
}

module.exports = { createInvoice, verifyWebhook, syncOrder, syncStatus, notifyBot, monoToken };
