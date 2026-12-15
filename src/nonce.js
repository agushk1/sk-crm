// Одноразові коди для запитів CRM -> бот автовидачі (Apps Script).
// Бот перевіряє код зворотним запитом GET /hooks/crm-verify/:code - спільного секрету немає.
const crypto = require('crypto');
const live = new Map();
function issue() {
  const now = Date.now();
  for (const [k, t] of live) if (t < now) live.delete(k);
  const n = crypto.randomBytes(24).toString('hex');
  live.set(n, now + 120e3);
  return n;
}
function check(n) {
  const t = live.get(n);
  live.delete(n);
  return !!t && t > Date.now();
}
module.exports = { issue, check };
