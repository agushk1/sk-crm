// Центр: усі канали складають сюди вхідні/вихідні повідомлення.
const db = require('./db');
const { EventEmitter } = require('events');
const bus = new EventEmitter();
bus.setMaxListeners(100);
const channels = {}; // name -> { send(conv, text) }

const now = () => Date.now();
const normPhone = p => (p ? String(p).replace(/\D/g, '').replace(/^0(\d{9})$/, '380$1') : null) || null;
const normEmail = e => (e ? String(e).trim().toLowerCase() : null) || null;

function findOrCreateClient(channel, who) {
  const phone = normPhone(who.phone), email = normEmail(who.email);
  const key = { telegram: 'tg_id', whatsapp: 'wa_id', viber: 'viber_id' }[channel];
  let c = null;
  if (key && who.id) c = db.prepare(`SELECT * FROM clients WHERE ${key}=?`).get(String(who.id));
  if (!c && phone) c = db.prepare('SELECT * FROM clients WHERE phone=?').get(phone);
  if (!c && email) c = db.prepare('SELECT * FROM clients WHERE email=?').get(email);
  if (!c) {
    const r = db.prepare('INSERT INTO clients (name,phone,email,created_at,updated_at) VALUES (?,?,?,?,?)')
      .run(who.name || null, phone, email, now(), now());
    c = db.prepare('SELECT * FROM clients WHERE id=?').get(r.lastInsertRowid);
  }
  // доповнюємо відсутні дані, нічого не затираємо
  const upd = {};
  if (key && who.id && !c[key]) upd[key] = String(who.id);
  if (channel === 'telegram' && who.username && !c.tg_username) upd.tg_username = who.username;
  if (phone && !c.phone) upd.phone = phone;
  if (email && !c.email) upd.email = email;
  if (who.name && !c.name) upd.name = who.name;
  if (Object.keys(upd).length) {
    const sets = Object.keys(upd).map(k => `${k}=@${k}`).join(',');
    try { db.prepare(`UPDATE clients SET ${sets}, updated_at=@t WHERE id=@id`).run({ ...upd, t: now(), id: c.id }); } catch (e) { console.error('[clients]', e.message); }
    if (upd.phone || upd.email) require('./clients').dedupe(c.id);
  }
  const cur = db.prepare('SELECT id FROM clients WHERE id=?').get(c.id);
  if (!cur) { const k = (upd.phone && db.prepare('SELECT id FROM clients WHERE phone=?').get(upd.phone)) || (upd.email && db.prepare('SELECT id FROM clients WHERE email=?').get(upd.email)); if (k) return k.id; }
  return c.id;
}

function getConv(channel, externalId, who) {
  let conv = db.prepare('SELECT * FROM conversations WHERE channel=? AND external_id=?').get(channel, String(externalId));
  if (!conv) {
    const clientId = findOrCreateClient(channel, who || {});
    const r = db.prepare('INSERT INTO conversations (client_id,channel,external_id,title) VALUES (?,?,?,?)')
      .run(clientId, channel, String(externalId), (who && (who.name || who.username || who.email)) || String(externalId));
    conv = db.prepare('SELECT * FROM conversations WHERE id=?').get(r.lastInsertRowid);
  }
  return conv;
}

// direction: 'in' (клієнт написав) або 'out' (ми відповіли, у т.ч. з телефону)
function ingest(channel, externalId, who, msg) {
  // Номери карток клієнтів у CRM не зберігаємо (Вадим 15.12) - лише останні 4 цифри; оригінал лишається в месенджері/пошті
  if (msg.text) msg = { ...msg, text: String(msg.text).replace(/\b\d{4}([ -]?)\d{4}\1\d{4}\1(\d{4})\b/g, '**** $2') };
  const conv = getConv(channel, externalId, who);
  const ts = msg.ts || now();
  const r = db.prepare(`INSERT OR IGNORE INTO messages (conv_id,direction,text,ts,external_id,author,meta)
                        VALUES (?,?,?,?,?,?,?)`)
    .run(conv.id, msg.direction, msg.text || '', ts, msg.externalId ? String(msg.externalId) : null,
         msg.author || null, msg.meta ? JSON.stringify(msg.meta) : null);
  if (!r.changes) return null;
  if (msg.meta && msg.meta.files && msg.direction === 'in') require('./transcribe').enqueue(r.lastInsertRowid, msg.meta.files);
  if (msg.direction === 'in') {
    db.prepare(`UPDATE conversations SET last_in_at=MAX(IFNULL(last_in_at,0),?), last_text=?, unread=unread+1,
                archived=0, alerted_at=NULL WHERE id=?`).run(ts, msg.text || '', conv.id);
  } else {
    db.prepare(`UPDATE conversations SET last_out_at=MAX(IFNULL(last_out_at,0),?), last_text=?, unread=0, alerted_at=NULL
                WHERE id=?`).run(ts, msg.text || '', conv.id);
    db.prepare(`UPDATE drafts SET status='old' WHERE conv_id=? AND status='new'`).run(conv.id);
  }
  bus.emit('update', { convId: conv.id });
  bus.emit(msg.direction === 'in' ? 'incoming' : 'outgoing', { convId: conv.id, live: !msg.history });
  return conv.id;
}

async function send(convId, text, author, opts = {}) {
  const conv = db.prepare('SELECT * FROM conversations WHERE id=?').get(convId);
  if (!conv) throw new Error('Розмову не знайдено');
  const ch = channels[conv.channel];
  if (!ch) throw new Error(`Канал ${conv.channel} не підключено`);
  const extId = await ch.send(conv, text, opts);
  ingest(conv.channel, conv.external_id, null, { direction: 'out', text, externalId: extId || ('local-' + now()), author });
}

// Клієнт відредагував повідомлення (01.01: «h v» -> «@hvhbx4», а CRM бачила старе). Оновлюємо текст з позначкою;
// якщо ми вже відповіли після нього - додаємо вхідне-примітку, щоб розмова знову чекала й відповідь врахувала зміну.
function edit(channel, externalId, msgExtId, newText) {
  const conv = db.prepare('SELECT * FROM conversations WHERE channel=? AND external_id=?').get(channel, String(externalId));
  if (!conv) return;
  const m = db.prepare('SELECT * FROM messages WHERE conv_id=? AND external_id=?').get(conv.id, String(msgExtId));
  if (!m) return;
  const clean = String(m.text || '').replace(/\n\(змінено, було: «[\s\S]*»\)$/, '');
  if (clean.replace(/^↪[^\n]*\n/, '') === newText || clean === newText) return;
  const quote = (clean.match(/^↪[^\n]*\n/) || [''])[0];
  db.prepare('UPDATE messages SET text=? WHERE id=?').run(`${quote}${newText}\n(змінено, було: «${clean.replace(/^↪[^\n]*\n/, '').slice(0, 200)}»)`, m.id);
  if (m.direction !== 'in') { bus.emit('update', { convId: conv.id }); return; }
  const later = db.prepare(`SELECT 1 FROM messages WHERE conv_id=? AND direction='out' AND ts>?`).get(conv.id, m.ts);
  if (later) ingest(channel, externalId, null, { direction: 'in', text: `[клієнт змінив своє повідомлення: «${clean.replace(/^↪[^\n]*\n/, '').slice(0, 200)}» → «${newText}»]`, externalId: `edit-${msgExtId}-${now()}`, author: m.author });
  else { bus.emit('update', { convId: conv.id }); bus.emit('incoming', { convId: conv.id, live: true }); }
}

// Показати «друкує...» на ms мілісекунд (якщо канал уміє), потім повернутись
async function typeFor(convId, ms) {
  const conv = db.prepare('SELECT * FROM conversations WHERE id=?').get(convId);
  const ch = conv && channels[conv.channel];
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ch && ch.typing) await ch.typing(conv).catch(() => {});
    await new Promise(r => setTimeout(r, Math.min(4500, Math.max(0, end - Date.now()))));
  }
}

module.exports = { edit, typeFor, bus, channels, ingest, send, getConv, findOrCreateClient, normPhone, normEmail };
