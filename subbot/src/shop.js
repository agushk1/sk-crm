// Зв'язок з магазином SK (shop/ у цьому репозиторії). Бот НЕ має власної оплати:
// замовлення створює магазин (/api/checkout або /api/subscribe), він же робить рахунок mono,
// шле замовлення в CRM і бот автовидачі, приймає вебхук. Бот лише питає стан (/api/order/.../status).
// PAY_MODE=test - нічого не йде в магазин: замовлення локальні, оплата кнопкою «Тест».
const C = require('./catalog');

const TEST = () => (process.env.PAY_MODE || 'test') !== 'live';
const BASE = () => (process.env.SHOP_URL || 'https://smart-keys.com.ua').replace(/\/$/, '');

async function http(method, path, body) {
  const r = await fetch(BASE() + path, {
    method, headers: { 'Content-Type': 'application/json', 'User-Agent': 'sk-subbot/0.1' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}

// Ціни і наявність
async function products() {
  if (TEST()) return [];
  const skus = C.allSkus();
  const out = [];
  for (let i = 0; i < skus.length; i += 50) out.push(...(await http('GET', '/api/products?lang=uk&skus=' + encodeURIComponent(skus.slice(i, i + 50).join(',')))));
  return out;
}

// Створити замовлення. o: { sku, email, name, promo, autopay, src, user }
async function checkout(o) {
  if (TEST()) {
    const n = 900000 + Math.floor(Math.random() * 99999);
    return { number: n, token: 'test' + n, redirect: null, test: true };
  }
  const utm = { utm_source: 'telegram', utm_medium: 'bot', utm_campaign: o.src || 'organic' };
  const comment = `Telegram-бот: ${o.user.username ? '@' + o.user.username : o.user.first_name || ''} (id ${o.user.id})${o.src ? ', канал ' + o.src : ''}`;
  const common = { lang: 'uk', email: o.email, name: o.name || o.email.split('@')[0], utm, referrer: 'telegram-bot', landing: 'tg://subbot' + (o.src ? '/' + o.src : ''), comment };
  if (o.autopay) return http('POST', '/api/subscribe', { ...common, sku: o.sku });
  return http('POST', '/api/checkout', { ...common, quick: true, pay: 'mono', channel: 'email', promo: o.promo || undefined, items: [{ sku: o.sku, qty: 1 }] });
}

// Стан: { paid, issued, keys, manual, wait, texts }
async function status(number, token) {
  if (TEST()) return null; // у тесті стан веде сам бот
  return http('GET', `/api/order/${number}/${token}/status`);
}

// Нове посилання на оплату, якщо старе протерміноване (рахунок mono живе 24 год)
async function repay(number, token) {
  if (TEST()) return { redirect: null };
  return http('POST', `/api/order/${number}/${token}/pay`, {});
}

// Персональні промокоди (бонус за друга) - через адмін-API магазину, якщо задано SHOP_ADMIN_KEY
async function adminCall(method, path, body) {
  const key = process.env.SHOP_ADMIN_KEY;
  if (!key) throw new Error('SHOP_ADMIN_KEY не задано');
  const r = await fetch(BASE() + '/admin' + path, { method, headers: { 'X-Admin-Key': key, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('admin ' + r.status);
  return r.json();
}
async function createPromo(code, percent, days) {
  if (TEST()) return { ok: true, test: true };
  const expires = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  return adminCall('POST', '/api/promo', { code, percent, expires });
}
async function deletePromo(code) {
  if (TEST()) return { ok: true };
  return adminCall('DELETE', '/api/promo/' + encodeURIComponent(code));
}

module.exports = { products, checkout, status, repay, createPromo, deletePromo, TEST };
