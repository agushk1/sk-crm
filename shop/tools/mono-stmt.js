// лише читання: виписка mono за 6 год для токенів SK і BK (без токенів у виводі)
const settings = require('/opt/shop/shop/src/settings');
(async () => {
  for (const id of ['sk', 'bk']) {
    const t = settings.monoToken(id); const from = Math.floor(Date.now() / 1000) - 8 * 3600;
    try {
      const r = await fetch('https://api.monobank.ua/api/merchant/statement?from=' + from, { headers: { 'X-Token': t } });
      const j = await r.json();
      console.log(id, r.status, (j.list || []).map((x) => [x.date && x.date.slice(11, 16), x.status, x.amount / 100, x.reference, (x.destination || '').slice(0, 40), x.maskedPan ? 'card' : ''].join(' ')).join('\n   ') || JSON.stringify(j).slice(0, 200));
    } catch (e) { console.log(id, 'err', e.message); }
  }
})();
