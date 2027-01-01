// Особистий Telegram «Роман» через офіційний API (MTProto, GramJS).
const cfg = require('../config');
// Потрібні TG_API_ID, TG_API_HASH (my.telegram.org) і TG_SESSION (скрипт scripts/tg-login.js).
const { TelegramClient, Api } = require('telegram');
const { StringSession } = require('telegram/sessions');
const { NewMessage } = require('telegram/events');
let EditedMessage; try { ({ EditedMessage } = require('telegram/events/EditedMessage')); } catch { EditedMessage = null; }
const hub = require('../hub');
const db = require('../db');
const media = require('../media');

// «Відповідь на» - цитата повідомлення, на яке відповів співрозмовник (з нашої бази)
function quoteOf(convExt, m) {
  const rid = m.replyTo && m.replyTo.replyToMsgId;
  if (!rid) return '';
  const q = db.prepare("SELECT m.text FROM messages m JOIN conversations c ON c.id=m.conv_id WHERE c.channel='telegram' AND c.external_id=? AND m.external_id=?").get(String(convExt), String(rid));
  return q ? `↪ у відповідь на: «${String(q.text).replace(/\s+/g, ' ').slice(0, 120)}»\n` : '';
}
const QRCode = require('qrcode');
const login = { status: 'idle', qr: null, needPassword: false, error: null, _pw: null };

// Вхід QR-кодом зі сторінки налаштувань: Telegram на телефоні → Налаштування → Пристрої → Підключити пристрій
async function loginQr() {
  const apiId = Number(cfg.get('TG_API_ID')), apiHash = cfg.get('TG_API_HASH');
  if (!apiId || !apiHash) throw new Error('Спершу збережи TG_API_ID і TG_API_HASH');
  if (login.status === 'waiting') return;
  Object.assign(login, { status: 'waiting', qr: null, needPassword: false, error: null });
  const client = new TelegramClient(new StringSession(''), apiId, apiHash, { connectionRetries: 5 });
  await client.connect();
  client.signInUserWithQrCode({ apiId, apiHash }, {
    qrCode: async ({ token }) => { login.qr = await QRCode.toDataURL('tg://login?token=' + token.toString('base64url')); },
    password: async () => { login.needPassword = true; login.qr = null; return new Promise(r => { login._pw = r; }); },
    onError: async (e) => { login.error = e.message; return false; },
  }).then(async () => {
    cfg.set('TG_SESSION', client.session.save());
    Object.assign(login, { status: 'connected', qr: null, needPassword: false });
    await startTelegram(client);
  }).catch(e => Object.assign(login, { status: 'error', error: e.message }));
}

const groups = () => String(cfg.get('TG_GROUPS') || '-5486922418').split(',').map(x => x.trim()).filter(Boolean);

async function startTelegram(existing) {
  const TG_API_ID = cfg.get('TG_API_ID'), TG_API_HASH = cfg.get('TG_API_HASH'), TG_SESSION = cfg.get('TG_SESSION');
  if (!existing && (!TG_API_ID || !TG_SESSION)) return console.log('[telegram] не налаштовано, пропускаю');
  const client = existing || new TelegramClient(new StringSession(TG_SESSION), Number(TG_API_ID), TG_API_HASH, { connectionRetries: 10 });
  if (!existing) await client.connect();
  login.status = 'connected';
  const me = await client.getMe();
  console.log('[telegram] підключено як', me.username || me.firstName);

  // Фото, документи, голосові (до 15 МБ) - на диск, щоб показувати в CRM і давати Claude
  async function grab(m) {
    if (!m.media) return [];
    try {
      const doc = m.document; const size = Number(doc && doc.size || 0);
      if (size > 15e6) return [];
      const name = (doc && (doc.attributes || []).find(a => a.fileName)?.fileName) || `${m.id}${m.photo ? '.jpg' : media.ext(doc && doc.mimeType) || ''}`;
      const b = await client.downloadMedia(m, {});
      const f = b && media.save('telegram', name, b); return f ? [f] : [];
    } catch (e) { console.error('[telegram] файл', e.message); return []; }
  }

  const handle = async (event) => {
    const m = event.message;
    // Групи - лише з білого списку TG_GROUPS (id через кому, напр. -5486922418 «Smart Keys – ADS»)
    if (!m.isPrivate) {
      const gid = String(m.chatId);
      if (!groups().includes(gid)) return;
      const chat = await m.getChat().catch(() => null);
      const sender = await m.getSender().catch(() => null);
      const sname = sender ? ([sender.firstName, sender.lastName].filter(Boolean).join(' ') || sender.username || sender.title) : '';
      let gt = m.message || ''; if (m.media) gt = (gt ? gt + '\n' : '') + '[вкладення]';
      hub.ingest('telegram', gid, { id: gid, name: (chat && chat.title) || 'Група' }, {
        direction: m.out ? 'out' : 'in', text: m.out ? gt : `${sname}: ${gt}`, ts: m.date * 1000, externalId: m.id,
        author: m.out ? 'телефон/Telegram' : sname,
      });
      return;
    }
    // Новий співрозмовник (не в контактах, ще не в кеші) - getChat() може повернути null; 23.12 так пропустили першого клієнта.
    // Тоді беремо сутність окремо, а якщо й так ні - пишемо хоча б за id, щоб повідомлення не губилось.
    let peer = await m.getChat().catch(() => null);
    if (!peer) peer = await client.getEntity(m.chatId || m.peerId).catch(() => null);
    if (!peer) { await client.getDialogs({ limit: 30 }).catch(() => {}); peer = await client.getEntity(m.chatId || m.peerId).catch(() => null); }
    if (!peer) {
      const id = String(m.chatId || (m.peerId && m.peerId.userId) || '');
      if (!id) return console.error('[telegram] повідомлення без співрозмовника', m.id);
      console.error('[telegram] сутність не знайдено, пишу за id', id);
      peer = { id, firstName: 'Telegram ' + id };
    }
    if (peer.bot) return;
    const who = {
      id: String(peer.id),
      name: [peer.firstName, peer.lastName].filter(Boolean).join(' ') || peer.username,
      username: peer.username, phone: peer.phone,
    };
    let text = m.message || '';
    if (m.media) text = (text ? text + '\n' : '') + '[вкладення]';
    text = quoteOf(who.id, m) + text;
    const files = await grab(m);
    hub.ingest('telegram', who.id, who, {
      direction: m.out ? 'out' : 'in', text, ts: m.date * 1000, externalId: m.id,
      author: m.out ? 'телефон/Telegram' : who.name, meta: files.length ? { files } : undefined,
    });
  };
  client.addEventHandler(handle, new NewMessage({}));
  // Відредаговані повідомлення (особисті чати)
  if (EditedMessage) client.addEventHandler(async (event) => {
    const m = event.message;
    if (!m || !m.isPrivate) return;
    hub.edit('telegram', String(m.chatId), String(m.id), (m.message || '') + (m.media ? '\n[вкладення]' : ''));
  }, new EditedMessage({}));

  hub.channels.telegram = {
    async send(conv, text) {
      const bigInt = require('big-integer');
      let peer;
      try { peer = await client.getInputEntity(bigInt(conv.external_id)); }
      catch { await client.getDialogs({ limit: 200 }); peer = await client.getInputEntity(bigInt(conv.external_id)); }
      const sent = await client.sendMessage(peer, { message: text });
      return sent.id;
    },
    // «друкує...» (Telegram тримає ~5 с, тому викликаємо повторно)
    async react(conv, msgId, emoticon) {
      const bigInt = require('big-integer');
      const peer = await client.getInputEntity(bigInt(conv.external_id));
      await client.invoke(new Api.messages.SendReaction({ peer, msgId: Number(msgId), reaction: [new Api.ReactionEmoji({ emoticon })] }));
    },
    async typing(conv) {
      const bigInt = require('big-integer');
      const peer = await client.getInputEntity(bigInt(conv.external_id));
      await client.invoke(new Api.messages.SetTyping({ peer, action: new Api.SendMessageTypingAction() }));
    },
    // Вивантаження історії особистих діалогів підтримки для розбору стилю Вадима (31.12). Пропускає ботів, групи,
    // збережені контакти (особисті) і робочу групу. Повертає пари «клієнт написав -> ми відповіли» до дати before.
    async exportHistory({ dialogs = 400, per = 150, before = Date.now() } = {}) {
      const out = [];
      const ds = await client.getDialogs({ limit: dialogs });
      for (const d of ds) {
        if (!d.isUser || !d.entity || d.entity.bot || d.entity.contact || d.entity.self) continue;
        const msgs = (await client.getMessages(d.entity, { limit: per })).reverse();
        out.push({ chat: String(d.entity.id), msgs: msgs.filter(m => m.date * 1000 < before && (m.message || m.media)).map(m => ({ out: !!m.out, ts: m.date * 1000, t: m.message || '[вкладення]' })) });
        await new Promise(r => setTimeout(r, 300));
      }
      return out;
    },
    client,
  };

  // Підтягнути останні діалоги при старті і далі кожні 5 хв (страховка, якщо подію нового повідомлення пропущено)
  // Сторож зв'язку (30.12: після перезавантаження сервера мережа ще не піднялась, GramJS завис - Telegram мовчав годинами).
  // 3 невдалі перевірки поспіль (кожні 2 хв) - вихід процесу, systemd перезапускає CRM і Telegram підключається наново.
  let fails = 0;
  setInterval(async () => {
    try { await Promise.race([client.getMe(), new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 30e3))]); fails = 0; }
    catch (e) { console.error('[telegram] перевірка зв\'язку:', e.message); if (++fails >= 3) { console.error('[telegram] немає зв\'язку - перезапуск'); process.exit(1); } }
  }, 2 * 60e3);
  await sync(50, 20, true).catch(e => console.error('[telegram] стартова звірка', e.message));
  setInterval(() => sync(30, 10, false).catch(e => console.error('[telegram] sync', e.message)), 5 * 60e3);
  async function sync(nd, nm, startup) {
  const dialogs = await client.getDialogs({ limit: nd });
  for (const d of dialogs) {
    if (!d.isUser || d.entity.bot) continue;
    const msgs = await client.getMessages(d.entity, { limit: nm });
    for (const m of msgs.reverse()) {
      const e = d.entity;
      const who = { id: String(e.id), name: [e.firstName, e.lastName].filter(Boolean).join(' ') || e.username, username: e.username, phone: e.phone };
      const row = db.prepare("SELECT m.id, m.meta FROM messages m JOIN conversations c ON c.id=m.conv_id WHERE c.channel='telegram' AND c.external_id=? AND m.external_id=?").get(who.id, String(m.id));
      // Дозавантажити вкладення за останні 7 днів, якщо раніше не зберегли
      const want = m.media && m.date * 1000 > Date.now() - 7 * 864e5 && (startup ? !(row && row.meta && row.meta.includes('files')) : !row);
      const files = want ? await grab(m) : [];
      if (row) {
        if (files.length) db.prepare('UPDATE messages SET meta=? WHERE id=?').run(JSON.stringify({ ...JSON.parse(row.meta || '{}'), files }), row.id);
        // лише свіжі правки (≤10 хв) - щоб старі відредаговані повідомлення не будили розмови при старті
        if (m.editDate && !m.out && m.editDate * 1000 > Date.now() - 10 * 60e3) hub.edit('telegram', who.id, String(m.id), (m.message || '') + (m.media ? '\n[вкладення]' : ''));
        continue;
      }
      const recent = m.date * 1000 > Date.now() - 30 * 60e3; // свіже пропущене - як живе, щоб сторож написав чернетку
      if (!startup && !m.out) console.error('[telegram] дотягнуто пропущене', who.id, who.name, new Date(m.date * 1000).toISOString());
      hub.ingest('telegram', who.id, who, {
        direction: m.out ? 'out' : 'in', text: quoteOf(who.id, m) + (m.message || '') + (m.media ? ' [вкладення]' : ''),
        ts: m.date * 1000, externalId: m.id, author: m.out ? 'телефон/Telegram' : who.name, history: !(recent && !startup),
        meta: files.length ? { files } : undefined,
      });
    }
  }
}
}
module.exports = startTelegram;
module.exports.loginQr = loginQr;
module.exports.loginState = () => ({ status: login.status, qr: login.qr, needPassword: login.needPassword, error: login.error });
module.exports.submitPassword = (pw) => { if (login._pw) { login._pw(pw); login._pw = null; login.needPassword = false; } };
