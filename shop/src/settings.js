// Налаштування сайту, які Вадим міняє в адмінці (не в git): оплата, апсел, листи, тексти «Дякую».
// Конфіг sites/<id>.json перезаписується з git щохвилини, тому все змінюване живе тут, у kv.
const { db, J } = require('./db');

const DEFAULTS = {
  upsellPercent: 20,        // знижка на пропозицію на «Дякую» (купити ще один товар в 1 клік)
  upsellHours: 24,          // скільки годин після оплати діє пропозиція
  nextPromoPercent: 7,      // персональний промокод на наступну покупку
  nextPromoDays: 60,
  subDiscount: 10,          // знижка за підписку з автосписанням, %
  expiryDays: 7,            // за скільки днів до закінчення нагадувати
  cartMailMinutes: 60,      // лист про незавершене замовлення через N хв
  reviewMailHours: 24,      // прохання про відгук через N год після оплати
  mails: { cart: true, expiry: true, review: true, stock: true },
  autoWait: { uk: 'Зазвичай ключ з’являється тут за 1-5 хвилин.', ru: 'Обычно ключ появляется здесь за 1-5 минут.' },
  manualWait: { uk: 'Цей товар видаємо вручну: зазвичай протягом 15-60 хвилин, уночі - зранку. Ми напишемо на пошту.', ru: 'Этот товар выдаём вручную: обычно в течение 15-60 минут, ночью - утром. Мы напишем на почту.' },
  fopText: null,            // {uk, ru} - реквізити ФОП для оплати переказом (якщо null - з конфігу сайту)
  upsellMap: {},            // { "розділ або артикул": ["артикул", ...] } - ручні пари для апселу
  ga4Secret: '',            // GA4 Measurement Protocol api_secret (серверна конверсія purchase)
  roasEndpoint: '',         // Apps Script збору конверсій Google Ads (як скрипт Хорошопу)
};

const cache = new Map();
function get(siteId) {
  const c = cache.get(siteId);
  if (c && Date.now() - c.at < 3000) return c.v;
  const row = db.prepare('SELECT v FROM kv WHERE k=?').get('set:' + siteId);
  const v = { ...DEFAULTS, ...J(row && row.v, {}) };
  v.mails = { ...DEFAULTS.mails, ...(v.mails || {}) };
  cache.set(siteId, { at: Date.now(), v });
  return v;
}
function set(siteId, patch) {
  const cur = J((db.prepare('SELECT v FROM kv WHERE k=?').get('set:' + siteId) || {}).v, {});
  const allowed = Object.keys(DEFAULTS);
  for (const k of Object.keys(patch || {})) if (allowed.includes(k)) cur[k] = patch[k];
  db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run('set:' + siteId, JSON.stringify(cur));
  cache.delete(siteId);
  return get(siteId);
}

// Токен мерчанта MonoPay: лише запис і перевірка, назад у браузер не віддається
const monoKey = (siteId) => 'mono:' + siteId;
function monoToken(siteId) {
  const row = db.prepare('SELECT v FROM kv WHERE k=?').get(monoKey(siteId));
  return (row && row.v) || process.env['MONO_TOKEN_' + siteId.toUpperCase()] || '';
}
function setMonoToken(siteId, token) {
  if (!token) db.prepare('DELETE FROM kv WHERE k=?').run(monoKey(siteId));
  else db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(monoKey(siteId), token);
}

module.exports = { get, set, DEFAULTS, monoToken, setMonoToken };
