// Фонові задачі: стан оплат/видачі з магазину, нагадування про оплату і продовження, ціни з магазину.
const tg = require('./tg');
const C = require('./catalog');
const shop = require('./shop');
const B = require('./bot');
const { T } = require('./texts');
const { db, J, event } = require('./db');

const DAY = 864e5, MIN = 6e4;
const last = new Map(); // id замовлення -> час останньої перевірки

// Чим старше замовлення, тим рідше питаємо магазин
const every = (age) => (age < 30 * MIN ? 15e3 : age < 6 * 3600e3 ? MIN : 10 * MIN);

async function pollOrders() {
  const now = Date.now();
  const os = db.prepare("SELECT * FROM orders WHERE test=0 AND status IN ('awaiting_payment','paid') AND created_at>?").all(now - 7 * DAY);
  for (const o of os) {
    if (o.status === 'awaiting_payment' && now - o.created_at > 26 * 3600e3) continue; // рахунок давно протух
    if (now - (last.get(o.id) || 0) < every(now - o.created_at)) continue;
    last.set(o.id, now);
    await B.refresh(o).catch((e) => console.error('poll', o.id, e.message));
  }
}

// Одне м'яке нагадування в Telegram через 20 хв після неоплаченого замовлення
async function nudges() {
  const now = Date.now();
  const os = db.prepare("SELECT * FROM orders WHERE status='awaiting_payment' AND nudged=0 AND created_at<? AND created_at>?").all(now - 20 * MIN, now - 6 * 3600e3);
  for (const o of os) {
    db.prepare('UPDATE orders SET nudged=1 WHERE id=?').run(o.id);
    const newer = db.prepare("SELECT 1 FROM orders WHERE user_id=? AND id>? AND status IN ('awaiting_payment','paid','issued')").get(o.user_id, o.id);
    if (newer) continue;
    await tg.send(o.user_id, T.nudge(o), B.payKb(o)).catch(() => {});
    event(o.user_id, 'nudge', o.src, { id: o.id });
  }
}

// Нагадування про кінець строку: <12 міс - за 3 і 1 день, від 12 міс - за 30, 7, 1
async function reminders() {
  const now = Date.now();
  const os = db.prepare("SELECT * FROM orders WHERE status='issued' AND expires_at>? AND expires_at<?").all(now, now + 31 * DAY);
  for (const o of os) {
    const renewed = db.prepare("SELECT 1 FROM orders WHERE renew_of=? AND status IN ('paid','issued')").get(o.id)
      || db.prepare("SELECT 1 FROM orders WHERE user_id=? AND sku=? AND id>? AND status IN ('paid','issued')").get(o.user_id, o.sku, o.id);
    if (renewed) continue;
    const stages = o.months >= 12 ? [30, 7, 1] : [3, 1];
    const left = Math.ceil((o.expires_at - now) / DAY);
    const s = stages.filter((x) => left <= x).sort((a, b) => a - b)[0];
    if (!s) continue;
    const done = J(o.reminded, []);
    if (done.includes(s)) continue;
    db.prepare('UPDATE orders SET reminded=? WHERE id=?').run(JSON.stringify([...new Set([...done, ...stages.filter((x) => x >= s)])]), o.id);
    const ref = C.bySku[o.sku];
    const price = ref ? C.priceOf(ref.term) : o.price;
    await tg.send(o.user_id, T.remind(o, left), tg.kb([[tg.btn(`Продовжити - ${C.fmt(price)} грн`, `rn:${o.id}`)], ref && ref.item.terms.length > 1 ? [tg.btn('Інший строк', `i:${ref.item.id}`)] : null])).catch(() => {});
    event(o.user_id, 'remind', o.src, { id: o.id, stage: s });
  }
}

async function prices() {
  try { C.applyLive(await shop.products()); } catch (e) { console.error('prices', e.message); }
}

function start() {
  const loop = (fn, ms) => { let busy = false; const run = async () => { if (busy) return; busy = true; try { await fn(); } finally { busy = false; } }; run(); return setInterval(run, ms); };
  return [loop(prices, 10 * MIN), loop(pollOrders, 5e3), loop(nudges, MIN), loop(reminders, 15 * MIN)];
}

module.exports = { start, pollOrders, nudges, reminders, prices };
