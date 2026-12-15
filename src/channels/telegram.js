// Особистий Telegram «Роман» через офіційний API (MTProto, GramJS).
const cfg = require('../config');
// Потрібні TG_API_ID, TG_API_HASH (my.telegram.org) і TG_SESSION (скрипт scripts/tg-login.js).
const { TelegramClient, Api } = require('telegram');
const { StringSession } = require('telegram/sessions');
const { NewMessage } = require('telegram/events');
const hub = require('../hub');
const media = require('../media');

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
    const peer = await m.getChat().catch(() => null);
    if (!peer || peer.bot) return;
    const who = {
      id: String(peer.id),
      name: [peer.firstName, peer.lastName].filter(Boolean).join(' ') || peer.username,
      username: peer.username, phone: peer.phone,
    };
    let text = m.message || '';
    if (m.media) text = (text ? text + '\n' : '') + '[вкладення]';
    let files = [];
    if (!m.out && m.photo) { try { const b = await client.downloadMedia(m, {}); const f = media.save('telegram', `${m.id}.jpg`, b); if (f) files = [f]; } catch (e) { console.error('[telegram] фото', e.message); } }
    hub.ingest('telegram', who.id, who, {
      direction: m.out ? 'out' : 'in', text, ts: m.date * 1000, externalId: m.id,
      author: m.out ? 'телефон/Telegram' : who.name, meta: files.length ? { files } : undefined,
    });
  };
  client.addEventHandler(handle, new NewMessage({}));

  hub.channels.telegram = {
    async send(conv, text) {
      const bigInt = require('big-integer');
      let peer;
      try { peer = await client.getInputEntity(bigInt(conv.external_id)); }
      catch { await client.getDialogs({ limit: 200 }); peer = await client.getInputEntity(bigInt(conv.external_id)); }
      const sent = await client.sendMessage(peer, { message: text });
      return sent.id;
    },
    client,
  };

  // Підтягнути останні діалоги при старті (щоб не губити те, що прийшло, поки сервер стояв)
  const dialogs = await client.getDialogs({ limit: 50 });
  for (const d of dialogs) {
    if (!d.isUser || d.entity.bot) continue;
    const msgs = await client.getMessages(d.entity, { limit: 20 });
    for (const m of msgs.reverse()) {
      const e = d.entity;
      const who = { id: String(e.id), name: [e.firstName, e.lastName].filter(Boolean).join(' ') || e.username, username: e.username, phone: e.phone };
      hub.ingest('telegram', who.id, who, {
        direction: m.out ? 'out' : 'in', text: (m.message || '') + (m.media ? ' [вкладення]' : ''),
        ts: m.date * 1000, externalId: m.id, author: m.out ? 'телефон/Telegram' : who.name, history: true,
      });
    }
  }
}
module.exports = startTelegram;
module.exports.loginQr = loginQr;
module.exports.loginState = () => ({ status: login.status, qr: login.qr, needPassword: login.needPassword, error: login.error });
module.exports.submitPassword = (pw) => { if (login._pw) { login._pw(pw); login._pw = null; login.needPassword = false; } };
