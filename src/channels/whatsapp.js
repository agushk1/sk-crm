// WhatsApp на номер +380967363663 (Baileys, вхід QR-кодом як WhatsApp Web).
const cfg = require('../config');
// Лише відповіді клієнтам, без розсилок - так ризик блоку мінімальний.
const path = require('path');
const QRCode = require('qrcode');
const hub = require('../hub');
const media = require('../media');

let state = { qr: null, connected: false };
let started = false;
module.exports = async function startWhatsApp(force) {
  if (!force && cfg.get('WA_ENABLED') !== '1') return console.log('[whatsapp] вимкнено (увімкнути на сторінці налаштувань)');
  if (started) return; started = true;
  const baileys = await import('@whiskeysockets/baileys');
  const makeWASocket = baileys.default;
  const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = baileys;
  const authDir = path.join(__dirname, '..', '..', 'data', 'wa-auth');

  async function connect() {
    const { state: auth, saveCreds } = await useMultiFileAuthState(authDir);
    const { version } = await fetchLatestBaileysVersion();
    const sock = makeWASocket({ version, auth, printQRInTerminal: false, syncFullHistory: false, markOnlineOnConnect: false });
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', async (u) => {
      if (u.qr) { state.qr = await QRCode.toDataURL(u.qr); console.log('[whatsapp] потрібен QR: відкрий /wa-qr у CRM'); }
      if (u.connection === 'open') { state = { qr: null, connected: true }; console.log('[whatsapp] підключено'); }
      if (u.connection === 'close') {
        state.connected = false;
        const code = u.lastDisconnect?.error?.output?.statusCode;
        if (code !== DisconnectReason.loggedOut) setTimeout(connect, 5000);
        else console.log('[whatsapp] вийшли з акаунта - треба новий QR');
      }
    });
    // Редагування в новіших версіях приходить як messages.update
    sock.ev.on('messages.update', (ups) => {
      for (const u of ups || []) {
        const ed = u.update && u.update.message && (u.update.message.editedMessage?.message || u.update.message.protocolMessage?.editedMessage);
        const et = ed && (ed.conversation || ed.extendedTextMessage?.text);
        if (!et || !u.key || u.key.fromMe) continue;
        const raw = u.key.remoteJid || '', alt = [u.key.remoteJidAlt, u.key.senderPn].find(j => j && j.endsWith('@s.whatsapp.net'));
        hub.edit('whatsapp', raw.endsWith('@lid') && alt ? alt : raw, u.key.id, et);
      }
    });
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify' && type !== 'append') return;
      if (process.env.WA_DEBUG) for (const m of messages) console.log('[whatsapp] upsert', type, JSON.stringify(m.key));
      for (const m of messages) {
        // Нові чати WhatsApp приходять з @lid (прихований id) - справжній номер у remoteJidAlt/senderPn
        const raw = m.key.remoteJid || '';
        if (!raw.endsWith('@s.whatsapp.net') && !raw.endsWith('@lid')) continue; // без груп і статусів
        const alt = [m.key.remoteJidAlt, m.key.senderPn, m.key.participantPn].find(j => j && j.endsWith('@s.whatsapp.net'));
        const jid = raw.endsWith('@lid') && alt ? alt : raw;
        const msg = m.message || {};
        let text = msg.conversation || msg.extendedTextMessage?.text || msg.imageMessage?.caption || msg.documentMessage?.fileName || '';
        if (msg.imageMessage || msg.documentMessage || msg.audioMessage || msg.videoMessage) text = (text ? text + ' ' : '') + '[вкладення]';
        // Редагування: приходить protocolMessage з editedMessage - оновлюємо старе повідомлення
        const ed = msg.protocolMessage && msg.protocolMessage.editedMessage;
        if (ed) { const et = ed.conversation || ed.extendedTextMessage?.text || ''; if (et && msg.protocolMessage.key) hub.edit('whatsapp', jid, msg.protocolMessage.key.id, et); continue; }
        const qm = msg.extendedTextMessage?.contextInfo?.quotedMessage;
        if (qm) { const qt = qm.conversation || qm.extendedTextMessage?.text || qm.imageMessage?.caption || '[вкладення]'; text = `↪ у відповідь на: «${String(qt).replace(/\s+/g, ' ').slice(0, 120)}»\n` + text; }
        if (!text) continue;
        const phone = jid.endsWith('@s.whatsapp.net') ? jid.split('@')[0] : null;
        let files = [];
        const mm = msg.imageMessage || msg.documentMessage || msg.audioMessage || msg.videoMessage;
        if (mm && Number(mm.fileLength || 0) <= 15e6) {
          try { const b = await baileys.downloadMediaMessage(m, 'buffer', {}); const f = media.save('whatsapp', mm.fileName || `${m.key.id}${msg.imageMessage ? '.jpg' : media.ext(mm.mimetype)}`, b); if (f) files = [f]; } catch (e) { console.error('[whatsapp] файл', e.message); }
        }
        hub.ingest('whatsapp', jid, { id: jid, phone, name: m.pushName }, {
          direction: m.key.fromMe ? 'out' : 'in', text, ts: Number(m.messageTimestamp) * 1000,
          externalId: m.key.id, author: m.key.fromMe ? 'телефон/WhatsApp' : m.pushName, meta: files.length ? { files } : undefined,
        });
      }
    });
    hub.channels.whatsapp = {
      async send(conv, text) { const r = await sock.sendMessage(conv.external_id, { text }); sock.sendPresenceUpdate('paused', conv.external_id).catch(() => {}); return r.key.id; },
      // «друкує...» для автовідповіді
      async react(conv, msgId, text) { await sock.sendMessage(conv.external_id, { react: { text, key: { remoteJid: conv.external_id, fromMe: false, id: String(msgId) } } }); },
      async typing(conv) { await sock.sendPresenceUpdate('available').catch(() => {}); await sock.sendPresenceUpdate('composing', conv.external_id); },
    };
  }
  await connect();
};
module.exports.state = () => state;
