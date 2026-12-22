// Нова Пошта API 2.0: пошук міст, відділень і поштоматів для оформлення, статус ТТН.
// Ключ API - в адмінці (kv np:key:<site>) або NP_KEY_<SITE>; довідники НП відповідають і без ключа,
// тому оформлення працює ще до того, як Вадим додасть ключ. Відповіді кешуємо на годину.
const { db } = require('../db');

const URL = 'https://api.novaposhta.ua/v2.0/json/';
const key = (siteId) => (db.prepare('SELECT v FROM kv WHERE k=?').get('np:key:' + siteId) || {}).v || process.env['NP_KEY_' + siteId.toUpperCase()] || '';

const cache = new Map();
async function call(siteId, modelName, calledMethod, methodProperties, ttl = 3600e3) {
  const ck = JSON.stringify([modelName, calledMethod, methodProperties]);
  const c = cache.get(ck);
  if (c && Date.now() - c.at < ttl) return c.data;
  const r = await fetch(URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ apiKey: key(siteId), modelName, calledMethod, methodProperties }),
  });
  const j = await r.json();
  if (!j.success) throw new Error('NP ' + calledMethod + ': ' + (j.errors || []).join('; '));
  if (cache.size > 2000) cache.clear();
  cache.set(ck, { at: Date.now(), data: j.data });
  return j.data;
}

// Міста й села з відділеннями: [{ name: "м. Бровари, Київська обл.", ref: DeliveryCity }]
async function cities(siteId, q) {
  const data = await call(siteId, 'AddressGeneral', 'searchSettlements', { CityName: q, Limit: '20', Page: '1' });
  const list = (data[0] && data[0].Addresses) || [];
  return list.filter((a) => a.DeliveryCity && +a.Warehouses > 0).map((a) => ({ name: a.Present, ref: a.DeliveryCity }));
}

// Відділення або поштомати міста: [{ name, ref, number, postomat }]
const isPostomat = (w) => /postomat/i.test(w.CategoryOfWarehouse || '') || /поштомат/i.test(w.Description || '');
async function warehouses(siteId, cityRef, q, type) {
  const props = { CityRef: cityRef, Limit: '50', Page: '1', Language: 'UA' };
  if (q) props.FindByString = q;
  const data = await call(siteId, 'AddressGeneral', 'getWarehouses', props);
  // Якщо ввели номер: спершу точний збіг (№ 1), потім номери, що з нього починаються (10, 11...), далі решта
  const num = /^\s*№?\s*(\d+)\s*$/.exec(q || '');
  const rank = (w) => (!num ? 0 : String(w.Number) === num[1] ? 0 : String(w.Number).startsWith(num[1]) ? 1 : 2);
  return data.filter((w) => (type === 'postomat' ? isPostomat(w) : type === 'branch' ? !isPostomat(w) : true))
    .map((w, i) => ({ w, i, r: rank(w) })).sort((a, b) => a.r - b.r || (a.r === 1 ? +a.w.Number - +b.w.Number : a.i - b.i))
    .map(({ w }) => ({ name: w.Description, ref: w.Ref, number: w.Number, postomat: isPostomat(w) }));
}

// Статус посилки за ТТН (потрібен ключ). Повертає { code, text, ...} або null
async function track(siteId, ttn, phone) {
  if (!key(siteId)) return null;
  const data = await call(siteId, 'TrackingDocument', 'getStatusDocuments', { Documents: [{ DocumentNumber: ttn, Phone: phone || '' }] }, 10 * 60e3);
  const d = data && data[0];
  return d ? { code: d.StatusCode, text: d.Status, date: d.ScheduledDeliveryDate || d.ActualDeliveryDate || '', cod: d.AfterpaymentOnGoodsCost || null } : null;
}

module.exports = { cities, warehouses, track, key };
