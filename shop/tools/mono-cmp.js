// лише читання: чи токени SK і BK однакові (без значень) і що каже mono про мерчанта
const settings = require('/opt/shop/shop/src/settings');
const pay = require('/opt/shop/shop/src/pay');
(async () => {
  const s = settings.monoToken('sk'), b = settings.monoToken('bk');
  console.log('same token:', s === b, 'len sk/bk:', s.length, b.length);
  for (const [n, t] of [['sk', s], ['bk', b]]) {
    try { const d = await pay.merchantDetails(t); const x = { ...d }; for (const k of Object.keys(x)) if (/token|key/i.test(k)) delete x[k]; console.log(n, JSON.stringify(x)); } catch (e) { console.log(n, 'err', e.message); }
  }
})();
