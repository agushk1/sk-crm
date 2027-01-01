// MonoPay (API еквайрингу monobank) + передача замовлень у CRM і бот автовидачі
const crypto = require('crypto');
const { db, J } = require('./db');

const MONO = 'https://api.monobank.ua';

const settings = require('./settings');
// Токен мерчанта: Вадим вводить в адмінці (вкладка «Оплата»), запасний варіант - MONO_TOKEN_SK / MONO_TOKEN_BK
const monoToken = (site) => settings.monoToken(site);

// Перевірка токена: дані мерчанта (назва, ЄДРПОУ) - без жодних платежів
async function merchantDetails(token) {
  const r = await fetch(MONO + '/api/merchant/details', { headers: { 'X-Token': token }, signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j && (j.errText || j.errorDescription)) || 'HTTP ' + r.status);
  return j; // { merchantId, merchantName, edrpou }
}

// картинка товару для кошика на сторінці mono (замість сірої заглушки)
function iconOf(site, sku) { try { const p = db.prepare('SELECT images FROM products WHERE site=? AND sku=?').get(site.id, sku); return p ? J(p.images, [])[0] || '' : ''; } catch (e) { return ''; } }

async function createInvoice(site, order, baseUrl, opt = {}) {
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
      basketOrder: items.map((i) => { const b = { name: i.title.slice(0, 128), qty: i.qty, sum: i.price * 100, code: i.article, unit: 'шт.' }; const im = i.image || iconOf(site, i.article); if (im) b.icon = /^https?:/.test(im) ? im : `${baseUrl}${im}`; return b; }),
    },
    redirectUrl: `${baseUrl}/order/${order.number}/${order.token}/`,
    webHookUrl: `${baseUrl}/api/mono/webhook`,
    validity: 24 * 3600,
  };
  if (opt.paymentType) body.paymentType = opt.paymentType;
  const send = () => fetch(MONO + '/api/merchant/invoice/create', {
    method: 'POST', headers: { 'X-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  let r = await send();
  let j = await r.json().catch(() => ({}));
  // картинка - лише прикраса: якщо mono не прийняв рахунок з нею, створюємо без картинок
  if ((!r.ok || !j.invoiceId) && body.merchantPaymInfo.basketOrder.some((x) => x.icon)) {
    body.merchantPaymInfo.basketOrder.forEach((x) => { delete x.icon; });
    r = await send(); j = await r.json().catch(() => ({}));
  }
  if (!r.ok || !j.invoiceId) throw new Error('mono invoice: ' + r.status + ' ' + JSON.stringify(j).slice(0, 300));
  return j; // { invoiceId, pageUrl }
}

// Підписка з автосписанням (регулярний платіж mono). Перший платіж - на сторінці mono, далі mono списує сам
// і шле вебхук на chargeUrl про кожне списання. interval: 1m | 3m | 1y
async function createSubscription(site, order, sub, baseUrl) {
  const token = monoToken(site.id);
  if (!token) throw new Error('MONO_TOKEN не налаштований для ' + site.id);
  const body = {
    amount: sub.amount * 100, ccy: 980, interval: sub.interval,
    redirectUrl: `${baseUrl}/order/${order.number}/${order.token}/`,
    webHookUrls: { chargeUrl: `${baseUrl}/api/mono/sub-webhook`, statusUrl: `${baseUrl}/api/mono/sub-webhook` },
    validity: 24 * 3600,
  };
  const r = await fetch(MONO + '/api/merchant/subscription/create', { method: 'POST', headers: { 'X-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.pageUrl) throw new Error('mono subscription: ' + r.status + ' ' + JSON.stringify(j).slice(0, 300));
  return j; // { subscriptionId, pageUrl }
}
async function subscriptionStatus(siteId, id) {
  const r = await fetch(MONO + '/api/merchant/subscription/status?subscriptionId=' + encodeURIComponent(id), { headers: { 'X-Token': monoToken(siteId) } });
  return r.json();
}
async function removeSubscription(siteId, id) {
  const r = await fetch(MONO + '/api/merchant/subscription/remove', { method: 'POST', headers: { 'X-Token': monoToken(siteId), 'Content-Type': 'application/json' }, body: JSON.stringify({ subscriptionId: id }) });
  return r.ok;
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

async function crmGet(path) {
  const key = process.env.CRM_SHOP_KEY;
  if (!key) return null;
  const r = await fetch(CRM + path, { headers: { 'X-Shop-Key': key }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) return { error: r.status };
  return r.json();
}
async function crmMail(body) {
  const key = process.env.CRM_SHOP_KEY;
  if (!key) return { skipped: true };
  const r = await fetch(CRM + '/api/shop/mail', { method: 'POST', headers: { 'X-Shop-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ...j };
}

function crmOrder(site, o) {
  const utm = J(o.utm, {});
  return {
    shop: site.id.toUpperCase(), number: o.number, created_at: o.created_at, status: o.status, amount: o.amount, currency: 'UAH',
    payment_method: o.payment_method, paid_at: o.paid_at || undefined, name: o.name, email: o.email, phone: o.phone,
    utm_source: utm.utm_source, utm_medium: utm.utm_medium, utm_campaign: utm.utm_campaign, utm_term: utm.utm_term, utm_content: utm.utm_content,
    gclid: o.gclid, items: J(o.items, []), note: o.comment, lang: o.lang, promo_code: o.promo_code, discount: o.discount,
    mono_invoice_id: o.mono_invoice_id, referrer: o.referrer, landing_page: o.landing_page,
    channel: o.channel || 'email', upsell_of: o.upsell_of || undefined, subscription_id: o.sub_id || undefined,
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
    total: o.amount, pay: o.payment_method === 'fop' ? 'fop' : 'mono', delivery: o.channel || 'email',
    products: items.map((i) => ({ article: i.article, title: require('./kinds').titleWithTerm(i.article, i.title), quantity: i.qty, price: i.price })),
  };
  if (o.pay_url) { body.payUrl = o.pay_url; body.payUrlAt = o.pay_url_at; }
  try { await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body), redirect: 'manual' }); }
  catch (e) { console.error('bot', e.message); }
}

// ---------- серверні конверсії purchase (не залежать від блокувальників реклами і закритої вкладки) ----------
// 1) Apps Script збору конверсій Google Ads - той самий формат, що слав скрипт Хорошопу
// 2) GA4 Measurement Protocol, якщо в адмінці задано api_secret
async function serverConversion(site, o) {
  const st = settings.get(site.id);
  const utm = J(o.utm, {});
  const tasks = [];
  const roas = st.roasEndpoint || site.cfg.roasEndpoint;
  if (roas) {
    tasks.push(fetch(roas, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, redirect: 'manual', body: JSON.stringify({
      site: site.domain, order_id: String(o.number), value: o.amount, currency: 'UAH', gclid: o.gclid || '', gbraid: utm.gbraid || '', wbraid: utm.wbraid || '',
      utm_source: utm.utm_source || '', utm_medium: utm.utm_medium || '', utm_campaign: utm.utm_campaign || '', utm_id: utm.utm_id || (site.cfg.adsCampaignIds || {})[utm.utm_campaign || ''] || '', utm_content: utm.utm_content || '', utm_term: utm.utm_term || '',
      click_ts: utm.ts || '', landing: o.landing_page || '', page: '/order/', server: 1,
    }) }));
  }
  const ga4 = (site.cfg.tags || {}).ga4;
  if (st.ga4Secret && ga4) {
    const cid = (utm.ga_cid || `${o.number}.${Math.floor(o.created_at / 1000)}`);
    tasks.push(fetch(`https://www.google-analytics.com/mp/collect?measurement_id=${ga4}&api_secret=${encodeURIComponent(st.ga4Secret)}`, { method: 'POST', body: JSON.stringify({
      client_id: cid, events: [{ name: 'purchase', params: { transaction_id: String(o.number), value: o.amount, currency: 'UAH', items: J(o.items, []).map((i) => ({ item_id: i.article, item_name: i.title, price: i.price, quantity: i.qty })) } }],
    }) }));
  }
  await Promise.allSettled(tasks);
}

module.exports = { createInvoice, createSubscription, subscriptionStatus, removeSubscription, merchantDetails, verifyWebhook, syncOrder, syncStatus, notifyBot, monoToken, serverConversion, crmGet, crmMail, crmPost };
