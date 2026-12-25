// Один клієнт - одна картка: зведення каналів (той самий телефон/пошта) і історія покупок.
const db = require('./db');

// Перенести все з картки drop у keep і видалити drop. Порожні поля keep доповнюються, нічого не затирається.
function merge(keep, drop) {
  if (!keep || !drop || keep === drop) return;
  const k = db.prepare('SELECT * FROM clients WHERE id=?').get(keep), d = db.prepare('SELECT * FROM clients WHERE id=?').get(drop);
  if (!k || !d) return;
  db.transaction(() => {
    db.prepare('UPDATE conversations SET client_id=? WHERE client_id=?').run(keep, drop);
    db.prepare('UPDATE orders SET client_id=? WHERE client_id=?').run(keep, drop);
    // унікальні ключі каналів спершу знімаємо з drop, потім ставимо в keep
    const cols = ['name', 'phone', 'email', 'tg_id', 'tg_username', 'wa_id', 'viber_id'].filter(c => !k[c] && d[c]);
    const vals = Object.fromEntries(cols.map(c => [c, d[c]]));
    db.prepare('DELETE FROM clients WHERE id=?').run(drop);
    for (const c of cols) db.prepare(`UPDATE clients SET ${c}=? WHERE id=?`).run(vals[c], keep);
    if (d.notes && d.notes !== k.notes) db.prepare('UPDATE clients SET notes=? WHERE id=?').run([k.notes, d.notes].filter(Boolean).join('\n'), keep);
    if (k.status === 'Новий' && d.status && d.status !== 'Новий') db.prepare('UPDATE clients SET status=? WHERE id=?').run(d.status, keep);
    db.prepare('UPDATE clients SET updated_at=? WHERE id=?').run(Date.now(), keep);
  })();
  console.log('[clients] обʼєднано', drop, '->', keep);
}

// Знайти дублікати за телефоном і поштою (усіх або однієї картки) і зʼєднати
function dedupe(clientId) {
  let n = 0;
  for (const col of ['phone', 'email']) {
    const where = clientId ? `AND ${col}=(SELECT ${col} FROM clients WHERE id=${Number(clientId)})` : '';
    const groups = db.prepare(`SELECT ${col} v, GROUP_CONCAT(id) ids FROM clients WHERE ${col} IS NOT NULL AND ${col}<>'' ${where} GROUP BY ${col} HAVING COUNT(*)>1`).all();
    for (const g of groups) {
      const ids = g.ids.split(',').map(Number).sort((a, b) => a - b);
      for (const id of ids.slice(1)) { merge(ids[0], id); n++; }
    }
  }
  return n;
}

// Коротко про покупки: «Купував 3 рази на 2 497 грн; останнє 19.12.2026 - Windows 11 Pro (SK №2886)»
function purchases(clientId) {
  if (!clientId) return '';
  const o = db.prepare(`SELECT shop, number, product, amount, status, created_at FROM orders WHERE client_id=? ORDER BY created_at DESC`).all(clientId)
    .filter(x => !/скас|повер|cancel|refund|^new$|awaiting|не оплач|очіку/i.test(x.status || ''));
  if (!o.length) return 'Покупок ще не знайдено';
  const sum = o.reduce((s, x) => s + (Number(x.amount) || 0), 0), l = o[0];
  const d = l.created_at ? new Date(l.created_at).toLocaleDateString('uk', { timeZone: 'Europe/Kyiv' }) : '';
  return `Купував ${o.length} раз${o.length === 1 ? '' : o.length < 5 ? 'и' : 'ів'}${sum ? ` на ${Math.round(sum).toLocaleString('uk')} грн` : ''}; останнє ${d} - ${l.product || '?'} (${l.shop} №${l.number})`;
}

// Фоново: раз на 2 хв одна картка з поштою (активна за 90 днів, не перевірена добу) - усі її замовлення з таблиці бота
async function enrich(c) {
  db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run('enrich:' + c.id, String(Date.now()));
  const a = require('./assistant');
  const ids = [...new Set(db.prepare(`SELECT m.text FROM messages m JOIN conversations v ON v.id=m.conv_id WHERE v.client_id=? AND m.direction='in' ORDER BY m.ts DESC LIMIT 200`).all(c.id).map(m => a.orderIds(m.text)).flat())].slice(0, 6);
  if (!c.email && !ids.length) return 0;
  a.linkFinance(c, ids);
  const rows = await a.sheetRows(ids, c.email, c.phone);
  if (rows.length) a.linkOrders(c, rows);
  return rows.length;
}
function startEnrich() {
  setInterval(async () => {
    try {
      const c = db.prepare(`SELECT cl.* FROM clients cl WHERE EXISTS (SELECT 1 FROM conversations v WHERE v.client_id=cl.id AND v.ignored=0 AND v.last_in_at > ?)
        AND NOT EXISTS (SELECT 1 FROM settings s WHERE s.key='enrich:'||cl.id AND CAST(s.value AS INTEGER) > ?) ORDER BY cl.updated_at DESC LIMIT 1`)
        .get(Date.now() - 90 * 864e5, Date.now() - 864e5);
      if (c) await enrich(c);
    } catch (e) { console.error('[clients] enrich', e.message); }
  }, 60e3);
}
module.exports = { merge, dedupe, purchases, startEnrich, enrich };
