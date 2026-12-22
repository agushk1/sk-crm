// Пошта support@ через IMAP (вхідні) і SMTP (відповіді). Для Google Workspace - пароль застосунку.
const cfg = require('../config');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const nodemailer = require('nodemailer');
const hub = require('../hub');
const db = require('../db');
const media = require('../media');

module.exports = async function startEmail() {
  const MAIL_USER = cfg.get('MAIL_USER'), MAIL_PASS = cfg.get('MAIL_PASS');
  const OWN = /^support@(smart-keys\.com\.ua|buykey\.com\.ua)$/i;
  if (!MAIL_USER || !MAIL_PASS) return console.log('[email] не налаштовано, пропускаю');
  const host = cfg.get('MAIL_IMAP_HOST') || 'imap.gmail.com';
  const smtp = nodemailer.createTransport({ host: cfg.get('MAIL_SMTP_HOST') || 'smtp.gmail.com', port: 465, secure: true, auth: { user: MAIL_USER, pass: MAIL_PASS } });
  // Не показувати службові листи (Хорошоп, бот, банки) - список через кому в MAIL_IGNORE
  const ignore = (cfg.get('MAIL_IGNORE') || 'noreply,no-reply,mailer-daemon,horoshop,monobank,google.com').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

  const client = new ImapFlow({ host, port: 993, secure: true, auth: { user: MAIL_USER, pass: MAIL_PASS }, logger: false });
  await client.connect();
  console.log('[email] підключено', MAIL_USER);

  // Відрізати цитату попереднього листа (Gmail укр/рос/англ, Outlook, ukr.net)
  const stripQuote = t => String(t || '').split(/\n>|\nOn .+wrote:|\n.+пише:|\n.+писал[аи]?:|\n[^\n]*\d{4}[^\n]*(?:Від|від|От|от|From|from)\s[^\n]*@[^\n]*:|\n-{2,}\s*(?:Original Message|Исходное сообщение|Оригінальне повідомлення)|\n_{5,}|\nFrom:\s/)[0].trim();

  // Листи, які Вадим відправив з Gmail (папка «Надіслані»), - у ту саму розмову, щоб Claude бачив, що вже відповіли.
  // Лише в розмови, які вже є в CRM (бот автовидачі шле з цієї ж пошти листи з ключами всім покупцям).
  const sentKey = 'email_sent_last_uid';
  let sentPath = null;
  try { sentPath = (await client.list()).find(b => b.specialUse === '\\Sent')?.path || null; } catch (e) { console.error('[email] list', e.message); }
  async function pollSent() {
    if (!sentPath) return;
    const lock = await client.getMailboxLock(sentPath);
    try {
      let last = Number((db.prepare('SELECT value FROM settings WHERE key=?').get(sentKey) || {}).value || 0);
      if (!last) {
        const uids = await client.search({ since: new Date(Date.now() - 2 * 864e5) }, { uid: true });
        last = uids.length ? Math.min(...uids) - 1 : (client.mailbox.uidNext - 1);
      }
      for await (const msg of client.fetch(`${last + 1}:*`, { uid: true, source: true }, { uid: true })) {
        if (msg.uid <= last) continue;
        last = msg.uid;
        const p = await simpleParser(msg.source);
        for (const to of (p.to?.value || []).map(a => (a.address || '').toLowerCase()).filter(a => a && !OWN.test(a))) {
          const conv = db.prepare("SELECT id FROM conversations WHERE channel='email' AND external_id=?").get(to);
          if (!conv) continue;
          hub.ingest('email', to, null, { direction: 'out', text: `${p.subject ? 'Тема: ' + p.subject + '\n' : ''}${stripQuote(p.text)}`,
            ts: (p.date || new Date()).getTime(), externalId: p.messageId, author: 'пошта (Gmail)' });
        }
      }
      db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(sentKey, String(last));
    } finally { lock.release(); }
  }

  const key = 'email_last_uid';
  async function poll() {
    const lock = await client.getMailboxLock('INBOX');
    try {
      let last = Number((db.prepare('SELECT value FROM settings WHERE key=?').get(key) || {}).value || 0);
      if (!last) { // перший запуск - лише листи за останні 3 дні
        const since = new Date(Date.now() - 3 * 864e5);
        const uids = await client.search({ since }, { uid: true });
        last = uids.length ? Math.min(...uids) - 1 : (client.mailbox.uidNext - 1);
      }
      for await (const msg of client.fetch(`${last + 1}:*`, { uid: true, source: true }, { uid: true })) {
        if (msg.uid <= last) continue;
        last = msg.uid;
        const p = await simpleParser(msg.source);
        const from = p.from?.value?.[0] || {};
        const addr = (from.address || '').toLowerCase();
        if (!addr || addr === MAIL_USER.toLowerCase() || OWN.test(addr) || ignore.some(i => addr.includes(i))) continue;
        // На яку нашу адресу писав клієнт - з неї ж і відповідаємо (SK - support@smart-keys.com.ua, BK - support@buykey.com.ua)
        const ours = [...(p.to?.value || []), ...(p.cc?.value || [])].map(a => (a.address || '').toLowerCase()).find(a => OWN.test(a));
        const text = `${p.subject ? 'Тема: ' + p.subject + '\n' : ''}${stripQuote(p.text)}`;
        const files = (p.attachments || []).filter(a => a.contentDisposition !== 'inline' || media.isImage(a.contentType, a.filename)).slice(0, 8)
          .map(a => media.save('email', a.filename || 'image.png', a.content)).filter(Boolean);
        const cid = hub.ingest('email', addr, { email: addr, name: from.name || addr }, {
          direction: 'in', text, ts: (p.date || new Date()).getTime(), externalId: p.messageId,
          meta: { subject: p.subject, messageId: p.messageId, to: ours || null, files },
        });
        // Розсилки й службові листи (є List-Unsubscribe / Precedence: bulk / Auto-Submitted) - у «Не клієнти», якщо ми цій адресі ще не писали
        const h = n => String(p.headers.get(n) || '').toLowerCase();
        if (cid && (h('list-unsubscribe') || h('list-id') || /bulk|list|junk/.test(h('precedence')) || (h('auto-submitted') && h('auto-submitted') !== 'no')))
          db.prepare('UPDATE conversations SET ignored=1 WHERE id=? AND last_out_at IS NULL').run(cid);
      }
      db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(key, String(last));
    } finally { lock.release(); }
  }
  await poll().catch(e => console.error('[email]', e.message));
  client.on('exists', () => poll().catch(e => console.error('[email]', e.message)));
  setInterval(() => poll().then(pollSent).catch(e => console.error('[email]', e.message)), 60e3);
  pollSent().catch(e => console.error('[email] sent', e.message));
  client.idle?.().catch(() => {});

  hub.channels.email = {
    async send(conv, text, opts = {}) {
      const lastIn = db.prepare(`SELECT meta FROM messages WHERE conv_id=? AND direction='in' AND meta IS NOT NULL ORDER BY ts DESC LIMIT 1`).get(conv.id);
      const meta = lastIn ? JSON.parse(lastIn.meta) : {};
      const subj = opts.subject ? opts.subject : meta.subject ? (/^re:/i.test(meta.subject) ? meta.subject : 'Re: ' + meta.subject) : 'Smart Keys';
      const info = await smtp.sendMail({
        from: `Роман · онлайн-підтримка <${meta.to || cfg.get("MAIL_FROM") || "support@smart-keys.com.ua"}>`, to: conv.external_id, subject: subj, text,
        inReplyTo: meta.messageId, references: meta.messageId,
      });
      return info.messageId;
    },
    // Новий лист від магазину (кошик, підписка, відгук, замовлення) - лист і відповідь клієнта йдуть у його розмову
    async sendNew({ from, to, subject, html, text, kind }) {
      const info = await smtp.sendMail({ from: `Роман · Smart Keys <${from}>`, to, subject, html, text,
        headers: kind === 'order' ? {} : { 'List-Unsubscribe': `<mailto:${from}?subject=unsubscribe>` } });
      hub.ingest('email', to, { email: to }, { direction: 'out', text: `Тема: ${subject}\n${text || String(html || '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim()}`, externalId: info.messageId,
        author: `магазин:${kind}`, meta: { subject, messageId: info.messageId, to: from } });
      return info.messageId;
    },
  };
};
