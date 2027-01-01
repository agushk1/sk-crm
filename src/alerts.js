// Сторож: жоден чат не висить мовчки. Клієнт чекає ALERT_MINUTES (10) -> ОДНЕ зведення Вадиму в бот з усіма, хто чекає,
// з готовими чернетками і кнопками; повтор кожні ALERT_REPEAT_MINUTES (20), доки є хтось без відповіді.
// Якщо чернетки немає (збій, перезапуск) - запускаємо її тут.
const cfg = require('./config');
const db = require('./db');
const LABEL = { telegram: 'Telegram', whatsapp: 'WhatsApp', viber: 'Viber', email: 'Пошта' };
const KEY = 'alerts_last_summary';

const notify = (t, extra) => require('./crmbot').notify(t, extra);
// Вадим 22.12: «лише ті, хто зараз пише» - у зведення лише свіжі вхідні (ALERT_HOURS, за замовч. 12 год)
const waiting = (minAge, hours = Number(cfg.get('ALERT_HOURS') || 12)) => db.prepare(`
  SELECT c.*, cl.name AS client_name FROM conversations c LEFT JOIN clients cl ON cl.id=c.client_id
  WHERE c.ignored=0 AND c.last_in_at IS NOT NULL AND c.last_in_at > IFNULL((SELECT MAX(ts) FROM messages WHERE conv_id=c.id AND direction='out' AND IFNULL(author,'') <> 'Claude (веде сам, перевіряє)'),0) AND c.last_in_at > IFNULL(c.last_out_at,0) - CASE WHEN EXISTS(SELECT 1 FROM messages WHERE conv_id=c.id AND author='Claude (веде сам, перевіряє)' AND ts>=c.last_in_at) THEN 1e15 ELSE 0 END
    AND c.last_in_at < ? AND c.last_in_at > ? ORDER BY c.last_in_at`).all(Date.now() - minAge, Date.now() - hours * 3600e3);

function otherChats(c) {
  if (!c.client_id) return '';
  const o = db.prepare('SELECT channel, title FROM conversations WHERE client_id=? AND id<>? AND ignored=0').all(c.client_id, c.id);
  return o.length ? ` (також пише: ${o.map(x => `${LABEL[x.channel] || x.channel} ${x.title}`).join(', ')})` : '';
}

const drafting = new Set();
function ensureDraft(c) { // чернетки немає і вона не пишеться - запускаємо
  if (drafting.has(c.id) || db.prepare(`SELECT 1 FROM drafts WHERE conv_id=? AND status='new'`).get(c.id)) return;
  drafting.add(c.id);
  require('./assistant').draft(c.id).catch(e => console.error('[alerts] draft', e.message)).finally(() => drafting.delete(c.id));
}

async function tick() {
  const minutes = Number(cfg.get('ALERT_MINUTES') || 10), repeat = Number(cfg.get('ALERT_REPEAT_MINUTES') || 20);
  // чернетки для всіх, хто чекає >2 хв без чернетки (таймер міг загубитися при перезапуску)
  for (const c of waiting(2 * 60e3, 6)) if (!c.autopilot && drafting.size < 2) ensureDraft(c);
  // Чати, передані гілці підтримки (handoff), перші 30 хв у зведення Вадиму не йдуть
  // (підтримка опитує чергу кожні 3 хв удень і раз на годину вночі 23-07 Києва - тоді чекаємо 70 хв)
  const h = Number(new Date().toLocaleString('en-US', { timeZone: 'Europe/Kyiv', hour: 'numeric', hour12: false })) % 24;
  const hold = (h >= 23 || h < 7 ? 70 : 30) * 60e3;
  const rows = waiting(minutes * 60e3).filter(c => !db.prepare(`SELECT 1 FROM auto_log WHERE conv_id=? AND kind='handoff' AND ts>?`).get(c.id, Date.now() - hold));
  if (!rows.length) return;
  const last = Number((db.prepare('SELECT value FROM settings WHERE key=?').get(KEY) || {}).value || 0);
  const fresh = rows.some(c => !c.alerted_at || c.alerted_at < c.last_in_at); // новий чекаючий - не чекати повтору
  if (!fresh && Date.now() - last < repeat * 60e3) return;
  const url = cfg.get('PUBLIC_URL') || '';
  const lines = [], kb = [];
  rows.slice(0, 12).forEach((c, i) => {
    const mins = Math.round((Date.now() - c.last_in_at) / 60e3);
    const d = db.prepare(`SELECT * FROM drafts WHERE conv_id=? AND status='new' ORDER BY id DESC LIMIT 1`).get(c.id);
    const name = c.client_name || c.title;
    const draft = d ? require('./assistant').clientPart(d.text) : '';
    lines.push(`${i + 1}. ${LABEL[c.channel] || c.channel} · ${name} - чекає ${mins >= 120 ? Math.round(mins / 60) + ' год' : mins + ' хв'}${otherChats(c)}${c.autopilot ? ' [веде Claude]' : ''}\n` +
      `Клієнт: «${(c.last_text || '').replace(/^Тема:[^\n]*\n?/, '').slice(0, 160)}»\n` +
      (d ? `Чернетка: ${draft === '-' ? '(відповідь не потрібна)' : draft.slice(0, 500)}` : 'Чернетка ще готується') + (url ? `\n${url}/#c${c.id}` : ''));
    if (d) kb.push([{ text: `${i + 1}. Надіслати`, callback_data: `send:${d.id}` }, { text: 'Змінити', callback_data: `edit:${d.id}` }, { text: 'Пропустити', callback_data: `skip:${d.id}` }]);
  });
  const more = rows.length > 12 ? `\n\n…і ще ${rows.length - 12}` : '';
  const text = `⏰ Без відповіді ${rows.length}:\n\n${lines.join('\n\n')}${more}`.slice(0, 4000);
  await notify(text, kb.length ? { reply_markup: { inline_keyboard: kb } } : {});
  const t = Date.now();
  db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(KEY, String(t));
  for (const c of rows) db.prepare('UPDATE conversations SET alerted_at=? WHERE id=?').run(t, c.id);
}

function start() { setInterval(() => tick().catch(e => console.error('[alerts]', e.message)), 60e3); }
module.exports = { start, notify, tick };
