// Пошта support@ через IMAP (вхідні) і SMTP (відповіді). Для Google Workspace - пароль застосунку.
const cfg = require('../config');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const nodemailer = require('nodemailer');
const hub = require('../hub');
const db = require('../db');
const media = require('../media');

module.exports = startEmail;
async function startEmail() {
  const MAIL_USER = cfg.get('MAIL_USER'), MAIL_PASS = cfg.get('MAIL_PASS');
  const OWN = /^support@(smart-keys\.com\.ua|buykey\.com\.ua)$/i;
  if (!MAIL_USER || !MAIL_PASS) return console.log('[email] не налаштовано, пропускаю');
  const host = cfg.get('MAIL_IMAP_HOST') || 'imap.gmail.com';
  const smtp = nodemailer.createTransport({ host: cfg.get('MAIL_SMTP_HOST') || 'smtp.gmail.com', port: 465, secure: true, auth: { user: MAIL_USER, pass: MAIL_PASS } });
  // Не показувати службові листи (Хорошоп, бот, банки) - список через кому в MAIL_IGNORE
  const ignore = (cfg.get('MAIL_IGNORE') || 'noreply,no-reply,mailer-daemon,horoshop,monobank,google.com').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

  const client = new ImapFlow({ host, port: 993, secure: true, auth: { user: MAIL_USER, pass: MAIL_PASS }, logger: false });
  let timer = null;
  client.on('error', e => console.error('[email] imap', e.message));
  client.on('close', () => { console.error('[email] з\'єднання закрито, перепідключення через 30 с'); clearInterval(timer); setTimeout(() => startEmail().catch(e => console.error('[email]', e.message)), 30e3); });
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

  // Наш перший лист цій адресі з номером замовлення в темі («Замовлення №N | Ваші ключі» від бота) - за 10 днів
  // Окреме коротке з'єднання: основне буває зайняте IDLE або перепідключається («Connection not available», тест 31.12)
  async function findSent(addr, number) {
    if (!sentPath) return null;
    const c = new ImapFlow({ host, port: 993, secure: true, auth: { user: MAIL_USER, pass: MAIL_PASS }, logger: false });
    c.on('error', e => console.error('[email] thread imap', e.message));
    await c.connect();
    const lock = await c.getMailboxLock(sentPath);
    try {
      const uids = await c.search({ to: addr, subject: String(number), since: new Date(Date.now() - 10 * 864e5) }, { uid: true });
      if (!uids.length) return null;
      for await (const msg of c.fetch(String(Math.min(...uids)), { uid: true, envelope: true }, { uid: true }))
        if (msg.envelope && msg.envelope.messageId && new RegExp('\\b' + number + '\\b').test(msg.envelope.subject || '')) return { messageId: msg.envelope.messageId, subject: msg.envelope.subject };
      return null;
    } finally { lock.release(); await c.logout().catch(() => {}); }
  }

  // Нова розмова з поштою - дотягнути наші листи цій адресі з «Надісланих» за 14 днів (лист міг піти раніше, ніж клієнт написав)
  async function backfillSent(addr) {
    if (!sentPath) return;
    const lock = await client.getMailboxLock(sentPath);
    try {
      const uids = await client.search({ to: addr, since: new Date(Date.now() - 14 * 864e5) }, { uid: true });
      if (!uids.length) return;
      for await (const msg of client.fetch(uids.slice(-10).join(','), { uid: true, source: true }, { uid: true })) {
        const p = await simpleParser(msg.source);
        hub.ingest('email', addr, null, { direction: 'out', text: `${p.subject ? 'Тема: ' + p.subject + '\n' : ''}${stripQuote(p.text)}`,
          ts: (p.date || new Date()).getTime(), externalId: p.messageId, author: 'пошта (Gmail)', history: true });
      }
    } finally { lock.release(); }
  }

  // Відповідь на лист «Усе запрацювало?»: клієнт натиснув зірку (mailto з «Оцінка: N з 5») і дописав текст (Вадим 31.12).
  // Вадим 2.01: відгук іде на сайт НА ПЕРЕВІРКУ (approved=0), публікує Claude після перегляду; 1-3 зірки - сповіщення Вадиму. Ключ review:... не дає CRM опублікувати це ще раз.
  async function starReview(cid, p, ours) {
    const body = String(p.text || '');
    const m = body.match(/Оцінка:\s*([1-5])\s*з\s*5/);
    const num = String(p.subject || '').match(/№\s*(\d{3,6})/) || body.match(/замовлення\s*№\s*(\d{3,6})/i);
    if (!m || !num) return;
    const rating = +m[1], n = num[1], shop = /buykey/i.test(ours || '') ? 'BK' : 'SK';
    const text = stripQuote(body).split(/\n-- ?\n|\n--\n|\n(?:З повагою|С уважением|Best regards|Regards)[,\s]/)[0].split('\n').filter(l => !/Оцінка:\s*[1-5]\s*з\s*5/.test(l)).join('\n')
      .replace(/^\s*(Ваш відгук|Відгук)[^:\n]*:\s*/im, '').replace(/^\s*\(?кілька слів\)?:?\s*/im, '').trim().slice(0, 1500);
    const last = db.prepare(`SELECT id FROM messages WHERE conv_id=? AND direction='in' ORDER BY ts DESC LIMIT 1`).get(cid);
    if (last) db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run('review:' + cid + ':' + last.id, String(Date.now()));
    const domain = shop === 'BK' ? 'buykey.com.ua' : 'smart-keys.com.ua';
    const addr = (p.from?.value?.[0]?.address || '').toLowerCase();
    const r = await fetch(`https://${domain}/api/review-mail`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ nonce: require('../nonce').issue(), n, email: addr, rating, text, author: String(p.from?.value?.[0]?.name || '').trim().split(/\s+/)[0].slice(0, 40) }) });
    const j = await r.json().catch(() => ({}));
    console.log('[star-review]', shop, n, rating, r.status, JSON.stringify(j).slice(0, 120));
    if (rating <= 3) {
      const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
      await require('../crmbot').notify(`${stars} Відгук ${shop} №${n} з пошти - ${rating} з 5${j.ok ? ', чекає перевірки' : ' (на сайт не вийшов: ' + (j.error || r.status) + ')'}\n${text || '(без тексту)'}\nКлієнт: ${addr} (розмова в CRM)`);
    }
  }

  const key = 'email_last_uid';
  async function poll() {
    const fresh = new Set();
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
        if (!db.prepare("SELECT 1 FROM conversations WHERE channel='email' AND external_id=?").get(addr)) fresh.add(addr);
        const cid = hub.ingest('email', addr, { email: addr, name: from.name || addr }, {
          direction: 'in', text, ts: (p.date || new Date()).getTime(), externalId: p.messageId,
          meta: { subject: p.subject, messageId: p.messageId, to: ours || null, files },
        });
        if (cid) await starReview(cid, p, ours).catch(e => console.error('[email] star-review', e.message));
        // Розсилки й службові листи (є List-Unsubscribe / Precedence: bulk / Auto-Submitted) - у «Не клієнти», якщо ми цій адресі ще не писали
        const h = n => String(p.headers.get(n) || '').toLowerCase();
        if (cid && (h('list-unsubscribe') || h('list-id') || /bulk|list|junk/.test(h('precedence')) || (h('auto-submitted') && h('auto-submitted') !== 'no')))
          db.prepare('UPDATE conversations SET ignored=1 WHERE id=? AND last_out_at IS NULL').run(cid);
      }
      db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(key, String(last));
    } finally { lock.release(); }
    for (const a of fresh) await backfillSent(a).catch(e => console.error('[email] backfill', e.message));
  }
  await poll().catch(e => console.error('[email]', e.message));
  client.on('exists', () => poll().catch(e => console.error('[email]', e.message)));
  timer = setInterval(() => poll().catch(e => console.error('[email]', e.message)).then(pollSent).catch(e => console.error('[email] sent', e.message)), 60e3);
  pollSent().catch(e => console.error('[email] sent', e.message));
  // На старті - дотягнути «Надіслані» для поштових розмов останніх 3 днів (дублі відсікає external_id)
  (async () => { for (const c of db.prepare("SELECT external_id FROM conversations WHERE channel='email' AND last_in_at > ?").all(Date.now() - 3 * 864e5))
    await backfillSent(c.external_id).catch(e => console.error('[email] backfill', e.message)); })();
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
    async sendNew({ from, to, subject, html, text, kind, ref }) {
      // «Усе запрацювало?» (Вадим 31.12) - у ту саму лінію листування, що й лист бота з ключем: Gmail покаже його в розмові,
      // у «Вхідних», а не в «Промоакціях». Тому й без List-Unsubscribe (посилання відписки є в самому листі).
      let thread = null;
      if (kind === 'review' && ref) thread = await findSent(to, ref).catch(e => { console.error('[email] thread', e.message); return null; });
      const headers = kind === 'order' || kind === 'review' ? {} : { 'List-Unsubscribe': `<mailto:${from}?subject=unsubscribe>` };
      if (thread) subject = /^re:/i.test(thread.subject) ? thread.subject : 'Re: ' + thread.subject;
      const info = await smtp.sendMail({ from: `Роман · Smart Keys <${from}>`, to, subject, html, text, headers,
        ...(thread ? { inReplyTo: thread.messageId, references: thread.messageId } : {}) });
      hub.ingest('email', to, { email: to }, { direction: 'out', text: `Тема: ${subject}\n${text || String(html || '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim()}`, externalId: info.messageId,
        author: `магазин:${kind}`, meta: { subject, messageId: info.messageId, to: from } });
      return info.messageId;
    },
  };
};
