// Звірка оплат з випискою mono: замовлення сайту стає «оплачено», навіть якщо людина заплатила
// за іншим рахунком на той самий номер (наприклад, з листа-нагадування бота). Тоді рахунок сайту закриваємо,
// щоб не було подвійної оплати. Лише бойовий режим (SHOP_LIVE=1).
const { db } = require('./db');
const pay = require('./pay');
const MONO = 'https://api.monobank.ua';

let S = null, running = false;
async function tick() {
  if (running || process.env.SHOP_LIVE !== '1') return; running = true;
  try {
    for (const site of Object.values(S().byId)) {
      if (site.cfg.staging) continue;
      const rows = db.prepare("SELECT * FROM orders WHERE site=? AND status='awaiting_payment' AND payment_method='mono' AND sub_id IS NULL AND created_at > ?").all(site.id, Date.now() - 3 * 864e5);
      if (!rows.length) continue;
      const token = pay.monoToken(site.id); if (!token) continue;
      const from = Math.floor(Math.min(...rows.map((o) => o.created_at)) / 1000) - 60;
      const r = await fetch(`${MONO}/api/merchant/statement?from=${from}`, { headers: { 'X-Token': token }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      const list = ((await r.json().catch(() => ({}))).list || []).filter((x) => x.status === 'success');
      for (const o of rows) {
        const re = new RegExp(`${site.domain.replace(/\./g, '\\.')}\\s+Замовлення\\s*№\\s*${o.number}(?!\\d)`);
        const hit = list.find((x) => re.test(x.destination || '') && x.amount >= o.amount * 100);
        if (!hit) continue;
        db.prepare("UPDATE orders SET status='paid', paid_at=? WHERE site=? AND number=? AND status='awaiting_payment'").run(Date.parse(hit.date) || Date.now(), site.id, o.number);
        const n = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(site.id, o.number);
        console.log('reconcile paid', site.id, o.number, hit.invoiceId === o.mono_invoice_id ? 'own' : 'other invoice');
        pay.syncStatus(site, n); pay.serverConversion(site, n);
        if (o.mono_invoice_id && hit.invoiceId !== o.mono_invoice_id) {
          fetch(`${MONO}/api/merchant/invoice/remove`, { method: 'POST', headers: { 'X-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ invoiceId: o.mono_invoice_id }) }).catch(() => {});
        }
      }
    }
  } catch (e) { console.error('reconcile', e.message); } finally { running = false; }
}
function start(sites) {
  S = sites;
  if (process.env.SHOP_JOBS === '0') return;
  setTimeout(tick, 60e3).unref();
  setInterval(tick, 5 * 60e3).unref();
}
module.exports = { start, tick };
