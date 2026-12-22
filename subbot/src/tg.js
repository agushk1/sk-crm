// Мінімальний клієнт Telegram Bot API без залежностей. Транспорт можна підмінити (симуляція, тести).
let transport = async (method, params) => {
  const token = process.env.TG_BOT_TOKEN;
  if (!token) throw new Error('TG_BOT_TOKEN не задано');
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params || {}),
    signal: AbortSignal.timeout(method === 'getUpdates' ? 65000 : 20000),
  });
  const j = await r.json().catch(() => ({ ok: false, description: 'HTTP ' + r.status }));
  if (!j.ok) {
    const e = new Error(`${method}: ${j.description}`); e.code = j.error_code; throw e;
  }
  return j.result;
};

const setTransport = (fn) => { transport = fn; };
const call = (method, params) => transport(method, params);

const kb = (rows) => ({ inline_keyboard: rows.filter(Boolean).map((r) => r.filter(Boolean)) });
const btn = (text, data) => ({ text, callback_data: data });
const url = (text, u) => ({ text, url: u });

async function send(chat_id, text, keyboard, extra = {}) {
  try {
    return await call('sendMessage', { chat_id, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: keyboard, ...extra });
  } catch (e) {
    if (e.code === 403) require('./db').db.prepare('UPDATE users SET blocked=1 WHERE id=?').run(chat_id);
    throw e;
  }
}
// Редагуємо те саме повідомлення (навігація по меню без засмічення чату); не вдалося - шлемо нове
async function edit(chat_id, message_id, text, keyboard) {
  if (!message_id) return send(chat_id, text, keyboard);
  try {
    return await call('editMessageText', { chat_id, message_id, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: keyboard });
  } catch (e) {
    if (/not modified/.test(e.message)) return null;
    return send(chat_id, text, keyboard);
  }
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

module.exports = { call, setTransport, send, edit, kb, btn, url, esc };
