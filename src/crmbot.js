// Бот CRM у Telegram (окремий бот від @BotFather, щоб не чіпати бота автовидачі).
const cfg = require('./config');
// Шле Вадиму: нагадування про чати без відповіді і чернетки Claude з кнопками.
const db = require('./db');
const hub = require('./hub');
const LABEL = { telegram: 'Telegram', whatsapp: 'WhatsApp', viber: 'Viber', email: 'Пошта' };

const TOKEN = () => cfg.get('CRM_BOT_TOKEN');
const ADMINS = () => (cfg.get('CRM_ADMIN_IDS') || '').split(',').map(s => s.trim()).filter(Boolean);
const state = { running: false, username: null, error: null, admins: 0 };
const editWait = new Map(); // id повідомлення «напиши свій текст» -> draftId

async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json(); if (!j.ok) throw new Error(`${method}: ${j.description}`); return j.result;
}

async function notify(text, extra = {}) {
  if (!TOKEN() || !ADMINS().length) return console.log('[bot]', text);
  const out = [];
  for (const chat of ADMINS()) {
    let r = null;
    for (let i = 0; i < 4 && !r; i++) { // мережа/Telegram збоїть (21.12 «fetch failed» - чернетка Christian не дійшла) - повторюємо
      if (i) await new Promise(ok => setTimeout(ok, [0, 5e3, 20e3, 60e3][i]));
      r = await tg('sendMessage', { chat_id: chat, text, disable_web_page_preview: true, ...extra }).catch(e => { console.error('[bot]', e.message); return null; });
    }
    out.push(r);
  }
  return out;
}

function head(convId) {
  const c = db.prepare('SELECT c.*, cl.name AS client_name FROM conversations c LEFT JOIN clients cl ON cl.id=c.client_id WHERE c.id=?').get(convId);
  // Лише останнє повідомлення клієнта, без цитати нашого листа і без ключів (щоб не плутати з нашим текстом)
  const raw = (db.prepare(`SELECT text FROM messages WHERE conv_id=? AND direction='in' ORDER BY ts DESC LIMIT 1`).get(convId) || {}).text || '';
  const lastIn = raw.split(/\n[^\n]*\d{4}[^\n]*(?:Від|від|От|от|From|from|пише|писал|wrote)[^\n]*/)[0]
    .replace(/^Тема:[^\n]*\n?/, '').replace(/\b([A-Z0-9]{5}-){4}[A-Z0-9]{5}\b/g, '[ключ]').trim() || '(лише вкладення або цитата)';
  const url = cfg.get('PUBLIC_URL') ? `\n${cfg.get('PUBLIC_URL')}/#c${convId}` : '';
  const other = c.client_id ? db.prepare('SELECT channel, title FROM conversations WHERE client_id=? AND id<>?').all(c.client_id, convId) : [];
  const info = [c.client_id ? require('./clients').purchases(c.client_id) : '', other.length ? 'Також пише: ' + other.map(o => `${LABEL[o.channel] || o.channel} ${o.title}`).join(', ') : ''].filter(Boolean).join('\n');
  return `${LABEL[c.channel]} · ${c.client_name || c.title}${url}${info ? '\n' + info : ''}\nКлієнт написав: «${lastIn.slice(0, 400)}»`;
}

async function offerDraft(draftId) {
  const d = db.prepare('SELECT * FROM drafts WHERE id=?').get(draftId);
  const { clientPart } = require('./assistant');
  const note = (d.text.split(/\n*ДЛЯ ВАДИМА:/)[1] || '').trim();
  const sent = await notify(`${head(d.conv_id)}\n\nЧернетка клієнту:\n${clientPart(d.text)}`, { reply_markup: { inline_keyboard: [[
    { text: 'Надіслати', callback_data: `send:${d.id}` }, { text: 'Змінити', callback_data: `edit:${d.id}` }, { text: 'Пропустити', callback_data: `skip:${d.id}` }],
    [{ text: 'Надіслати і далі веде Claude', callback_data: `auto:${d.id}` }]] } });
  const first = (sent || []).find(Boolean);
  if (first) db.prepare('UPDATE drafts SET tg_message_id=? WHERE id=?').run(first.message_id, d.id);
  if (note) await notify(`Для тебе (клієнт цього не побачить):\n${note}`);
}

// Відправка тексту клієнту: у месенджерах кожен абзац окремим повідомленням
// Відправка тексту клієнту одним повідомленням; лише команди (cmd/slmgr/ospp/reg/DISM) - окремими, щоб їх легко копіювати.
// Пауза 2,5 с між повідомленнями (Вадим 21.12: «5 повідомлень за 3 секунди» - не можна)
const CMD = /^(cd |cscript |slmgr |reg |dism |DISM |sfc |powershell |irm |winget |msiexec )/i;
const typingMs = t => Math.min(60e3, Math.max(3e3, String(t).length / 4.5 * 1000 * (0.8 + Math.random() * 0.4)));
async function sendParts(convId, text, who, opt = {}) {
  const c = db.prepare('SELECT channel FROM conversations WHERE id=?').get(convId);
  let parts = [text];
  if (c && c.channel !== 'email') {
    parts = []; let buf = [];
    for (const line of text.split('\n')) {
      if (CMD.test(line.trim())) { if (buf.join('\n').trim()) parts.push(buf.join('\n').trim()); buf = []; parts.push(line.trim()); }
      else buf.push(line);
    }
    if (buf.join('\n').trim()) parts.push(buf.join('\n').trim());
    // Автовідповідь (Вадим 31.12: «злилось»): кожен абзац - окремим повідомленням, як пише людина
    if (opt.human) parts = parts.flatMap(p => p.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean));
  }
  for (let i = 0; i < parts.length; i++) {
    // автовідповідь (Вадим 30.12: «ніби людина це пише») - «друкує...» стільки, скільки людина набирала б цей текст:
    // ~4,5 знака/с ±20%, 3-60 с; першу частину вже «набрано» під час очікування першої відповіді. Інакше пауза 2,5 с.
    if (opt.human && i) await hub.typeFor(convId, typingMs(parts[i]));
    else if (i) await new Promise(r => setTimeout(r, 2500));
    await hub.send(convId, parts[i], who);
  }
}
async function sendDraft(d, text, who) {
  await sendParts(d.conv_id, text, who);
  db.prepare(`UPDATE drafts SET status='sent' WHERE id=?`).run(d.id);
}

async function onUpdate(u) {
  if (u.callback_query) {
    const q = u.callback_query; const from = String(q.from.id);
    if (!ADMINS().includes(from)) return;
    const [act, id] = q.data.split(':'); const d = db.prepare('SELECT * FROM drafts WHERE id=?').get(id);
    const done = async (t) => {
      await tg('answerCallbackQuery', { callback_query_id: q.id, text: t }).catch(() => {});
      await tg('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
      await tg('sendMessage', { chat_id: q.message.chat.id, text: t, reply_to_message_id: q.message.message_id }).catch(() => {});
    };
    if (!d) return done('Чернетку не знайдено');
    if (d.status !== 'new') return done(d.status === 'sent' ? 'Вже надіслано' : 'Чернетка застаріла: клієнту вже відповіли або він написав ще');
    if (act === 'send') {
      try { await sendDraft(d, require('./assistant').clientPart(d.text), q.from.first_name); await done('Надіслано клієнту'); }
      catch (e) { await done('Не надіслано: ' + e.message); }
    } else if (act === 'auto') {
      try { await sendDraft(d, require('./assistant').clientPart(d.text), q.from.first_name);
        db.prepare('UPDATE conversations SET autopilot=1 WHERE id=?').run(d.conv_id); hub.bus.emit('update', { convId: d.conv_id });
        await done('Надіслано. Далі цю розмову веде Claude сам (вимкнути - кнопка в CRM)'); }
      catch (e) { await done('Не надіслано: ' + e.message); }
    } else if (act === 'skip') { db.prepare(`UPDATE drafts SET status='skipped' WHERE id=?`).run(d.id);
      db.prepare('UPDATE conversations SET last_out_at=MAX(IFNULL(last_out_at,0),IFNULL(last_in_at,0)), alerted_at=NULL, unread=0 WHERE id=?').run(d.conv_id); hub.bus.emit('update', { convId: d.conv_id }); await done('Пропущено, чат прибрано з «Без відповіді»'); }
    else if (act === 'edit') {
      await tg('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
      const m = await tg('sendMessage', { chat_id: q.message.chat.id, text: 'Напиши свій текст відповіддю на це повідомлення - я надішлю його клієнту.', reply_markup: { force_reply: true } });
      editWait.set(m.message_id, d.id);
    }
    return;
  }
  const m = u.message; if (!m || !m.text) return;
  // Перший, хто напише /start, поки адмінів немає, стає адміном (налаштування без пошуку свого id)
  if (!ADMINS().length && m.text === '/start' && m.chat.type === 'private') {
    cfg.set('CRM_ADMIN_IDS', String(m.from.id));
    return tg('sendMessage', { chat_id: m.chat.id, text: `Готово, ти адмін CRM (id ${m.from.id}). Сюди приходитимуть чернетки й нагадування.` });
  }
  if (m.text === '/id') return tg('sendMessage', { chat_id: m.chat.id, text: `Твій id: ${m.from.id}` });
  if (!ADMINS().includes(String(m.from.id))) return;
  if (m.text === '/start' || m.text === '/id') return tg('sendMessage', { chat_id: m.chat.id, text: `CRM на зв'язку. Твій id: ${m.from.id}` });
  const draftId = m.reply_to_message && editWait.get(m.reply_to_message.message_id);
  if (draftId) {
    const d = db.prepare('SELECT * FROM drafts WHERE id=?').get(draftId);
    try { await sendDraft(d, m.text, m.from.first_name); editWait.delete(m.reply_to_message.message_id); await tg('sendMessage', { chat_id: m.chat.id, text: 'Надіслано клієнту' }); }
    catch (e) { await tg('sendMessage', { chat_id: m.chat.id, text: 'Не надіслано: ' + e.message }); }
  }
}

async function poll() {
  let offset = 0;
  await tg('deleteWebhook', {}).catch(() => {});
  try { state.username = (await tg('getMe', {})).username; } catch (e) { state.error = e.message; }
  for (;;) {
    try {
      const ups = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] });
      for (const u of ups) { offset = u.update_id + 1; await onUpdate(u).catch(e => console.error('[bot]', e.message)); }
      state.error = null;
    } catch (e) { state.error = e.message; console.error('[bot]', e.message); await new Promise(r => setTimeout(r, 5000)); }
  }
}

function start() {
  if (!TOKEN()) return console.log('[bot] CRM_BOT_TOKEN немає - нагадування лише в лог');
  state.running = true; poll(); console.log('[bot] запущено');
}
const status = () => ({ ...state, token: !!TOKEN(), admins: ADMINS().length });
module.exports = { start, notify, offerDraft, status, sendParts, head, typingMs, CMD };
