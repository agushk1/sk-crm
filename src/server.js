require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const db = require('./db');
const hub = require('./hub');

const app = express();
app.use('/hooks/viber', express.json({ limit: '25mb' })); // фото з Viber Desktop
app.use(express.json({ limit: '2mb' }));

// ---- вхід паролем (CRM_PASSWORD), кука на 30 днів
const SECRET = process.env.SESSION_SECRET || (() => { // стабільний між перезапусками
  const r = db.prepare("SELECT value FROM settings WHERE key='session_secret'").get(); if (r) return r.value;
  const v = crypto.randomBytes(32).toString('hex'); db.prepare("INSERT INTO settings (key,value) VALUES ('session_secret',?)").run(v); return v; })();
const sign = v => v + '.' + crypto.createHmac('sha256', SECRET).update(v).digest('hex').slice(0, 32);
const authed = req => {
  const c = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('crm='));
  if (!c) return false; const v = decodeURIComponent(c.slice(4)); const [u, exp] = v.split('.')[0].split(':');
  return sign(v.split('.')[0]) === v && Number(exp) > Date.now() && u;
};
app.post('/login', express.urlencoded({ extended: false }), (req, res) => {
  const users = JSON.parse(process.env.CRM_USERS || '{}'); // {"Вадим":"пароль","Менеджер":"..."}
  const name = Object.keys(users).find(n => users[n] && users[n] === req.body.password);
  if (!name) return res.redirect('/login.html?e=1');
  const v = sign(`${encodeURIComponent(name)}:${Date.now() + 30 * 864e5}`);
  res.setHeader('Set-Cookie', `crm=${encodeURIComponent(v)}; HttpOnly; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${process.env.PUBLIC_URL?.startsWith('https') ? '; Secure' : ''}`);
  res.redirect('/');
});
app.get('/logout', (req, res) => { res.setHeader('Set-Cookie', 'crm=; Path=/; Max-Age=0'); res.redirect('/login.html'); });
app.get('/login.html', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'login.html')));

// ---- API для бота автовидачі (ключ API_KEY), без кукі
const apiKey = (req, res, next) => (req.get('X-Api-Key') === process.env.API_KEY && process.env.API_KEY ? next() : res.sendStatus(403));

// Замовлення: бот шле після створення/оплати/видачі. Повторний виклик оновлює.
// {shop:"SK", number:"2701", product:"Windows 11 Pro", amount:599, status:"Видано", email, phone, name, client_status?}
app.post('/api/orders', apiKey, (req, res) => {
  const o = req.body || {};
  if (!o.number) return res.status(400).json({ error: 'number' });
  const clientId = hub.findOrCreateClient('order', { email: o.email, phone: o.phone, name: o.name });
  db.prepare(`INSERT INTO orders (client_id,shop,number,product,amount,status,email,phone,name,created_at,raw)
              VALUES (@client_id,@shop,@number,@product,@amount,@status,@email,@phone,@name,@t,@raw)
              ON CONFLICT(shop,number) DO UPDATE SET status=IFNULL(excluded.status,status), product=IFNULL(excluded.product,product),
              amount=IFNULL(excluded.amount,amount), raw=excluded.raw`)
    .run({ client_id: clientId, shop: o.shop || 'SK', number: String(o.number), product: o.product || null, amount: o.amount ?? null,
           status: o.status || null, email: hub.normEmail(o.email), phone: hub.normPhone(o.phone), name: o.name || null, t: Date.now(), raw: JSON.stringify(o) });
  const st = o.client_status || ({ 'Оплачено': 'Оплачено', 'Видано': 'Видано', 'Повернення': 'Повернення' })[o.status];
  if (st) db.prepare('UPDATE clients SET status=?, updated_at=? WHERE id=?').run(st, Date.now(), clientId);
  hub.bus.emit('update', {});
  res.json({ ok: true, client_id: clientId });
});

require('./channels/viber')(app); // webhook Viber - теж без кукі

// ---- API для Claude (перевірки за розкладом і на прохання Вадима), ключ AGENT_KEY
const agentKey = (req, res, next) => {
  const k = req.get('X-Api-Key') || '';
  const ok = (process.env.AGENT_KEY && k === process.env.AGENT_KEY) ||
    (process.env.AGENT_KEY_SHA256 && crypto.createHash('sha256').update(k).digest('hex') === process.env.AGENT_KEY_SHA256);
  return ok ? next() : res.sendStatus(403);
};
// Логи службових скриптів (scripts/ops) і стан сервісу
// Одноразове посилання входу (10 хв), щоб Claude відкрив CRM у браузері Вадима без пароля
const loginLinks = new Map();
app.post('/api/agent/login-link', agentKey, (req, res) => {
  const t = crypto.randomBytes(24).toString('hex'); loginLinks.set(t, { user: req.body?.user || 'Вадим', exp: Date.now() + 10 * 60e3 });
  res.json({ url: `${process.env.PUBLIC_URL || ''}/login/once?t=${t}` });
});
app.get('/login/once', (req, res) => {
  const l = loginLinks.get(String(req.query.t || '')); loginLinks.delete(String(req.query.t || ''));
  if (!l || l.exp < Date.now()) return res.redirect('/login.html?e=1');
  const v = sign(`${encodeURIComponent(l.user)}:${Date.now() + 30 * 864e5}`);
  res.setHeader('Set-Cookie', `crm=${encodeURIComponent(v)}; HttpOnly; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${process.env.PUBLIC_URL?.startsWith('https') ? '; Secure' : ''}`);
  res.redirect('/settings.html');
});
app.get('/api/agent/ops', agentKey, (req, res) => {
  const fs = require('fs'); const dir = path.join(__dirname, '..', 'data', 'ops'); const out = {};
  try { for (const f of fs.readdirSync(dir)) out[f] = fs.readFileSync(path.join(dir, f), 'utf8').slice(-20000); } catch {}
  res.json({ uptime: process.uptime(), channels: Object.keys(hub.channels), bot: require('./crmbot').status(), claude: require('./assistant').status(), logs: out });
});
app.get('/api/agent/waiting', agentKey, (req, res) => {
  res.json(db.prepare(`SELECT c.id, c.channel, c.title, c.last_text, c.last_in_at, c.last_out_at, cl.id AS client_id, cl.name, cl.status,
    (SELECT COUNT(*) FROM drafts d WHERE d.conv_id=c.id AND d.status='new') AS has_draft
    FROM conversations c LEFT JOIN clients cl ON cl.id=c.client_id
    WHERE c.ignored=0 AND (c.last_in_at > IFNULL((SELECT MAX(ts) FROM messages WHERE conv_id=c.id AND direction='out' AND IFNULL(author,'') <> 'Claude (веде сам, перевіряє)'),0) AND (c.last_in_at > IFNULL(c.last_out_at,0) OR EXISTS(SELECT 1 FROM messages WHERE conv_id=c.id AND author='Claude (веде сам, перевіряє)' AND ts>=c.last_in_at))) ORDER BY c.last_in_at`).all());
});
app.get('/api/agent/conv/:id', agentKey, (req, res) => {
  const c = db.prepare('SELECT * FROM conversations WHERE id=?').get(req.params.id); if (!c) return res.sendStatus(404);
  const cl = c.client_id ? db.prepare('SELECT * FROM clients WHERE id=?').get(c.client_id) : null;
  res.json({ conv: c, client: cl, orders: cl ? db.prepare('SELECT * FROM orders WHERE client_id=? ORDER BY created_at DESC').all(cl.id) : [],
    purchases: cl ? require('./clients').purchases(cl.id) : '', channels: cl ? db.prepare('SELECT id,channel,title,last_in_at,last_out_at FROM conversations WHERE client_id=? AND id<>?').all(cl.id, c.id) : [],
    messages: db.prepare('SELECT direction,text,ts,author,meta FROM messages WHERE conv_id=? ORDER BY ts DESC LIMIT ?').all(c.id, Number(req.query.limit || 40)).reverse() });
});
app.get('/api/agent/search', agentKey, (req, res) => {
  const q = `%${req.query.q || ''}%`;
  res.json(db.prepare(`SELECT c.id AS conv_id, c.channel, cl.* FROM clients cl LEFT JOIN conversations c ON c.client_id=cl.id
    WHERE cl.name LIKE ? OR cl.phone LIKE ? OR cl.email LIKE ? OR cl.tg_username LIKE ? LIMIT 30`).all(q, q, q, q));
});
// Чернетки за період + що реально пішло клієнту після них (для розбору якості)
app.get('/api/agent/drafts', agentKey, (req, res) => {
  const since = Number(req.query.since || Date.now() - 3 * 864e5);
  const ds = db.prepare('SELECT d.*, c.channel, c.title FROM drafts d JOIN conversations c ON c.id=d.conv_id WHERE d.created_at>=? ORDER BY d.created_at').all(since);
  res.json(ds.map(d => ({ ...d,
    before: db.prepare("SELECT direction,text,ts FROM messages WHERE conv_id=? AND ts<=? ORDER BY ts DESC LIMIT 6").all(d.conv_id, d.created_at).reverse(),
    after: db.prepare("SELECT direction,text,ts,author FROM messages WHERE conv_id=? AND ts>? ORDER BY ts LIMIT 6").all(d.conv_id, d.created_at) })));
});
// Пробна чернетка без збереження і без бота (перевірка якості)
// Журнал автовідповідей для щоденного звіту: auto - відповіла сама, handoff - передала Вадиму
app.get('/api/agent/auto-log', agentKey, (req, res) => res.json(db.prepare(`SELECT a.*, c.channel, c.title FROM auto_log a LEFT JOIN conversations c ON c.id=a.conv_id WHERE a.ts>=? ORDER BY a.ts`).all(Number(req.query.since) || Date.now() - 864e5)));
// Передані підтримці (Claude) і ще без відповіді: чернетка, причина, скільки чекає
app.get('/api/agent/handoffs', agentKey, (req, res) => res.json(db.prepare(`SELECT a.conv_id, a.ts, a.reason, a.text AS draft, c.channel, c.title, c.last_text, c.last_in_at
  FROM auto_log a JOIN conversations c ON c.id=a.conv_id WHERE a.kind='handoff' AND a.ts>? AND (c.last_in_at > IFNULL((SELECT MAX(ts) FROM messages WHERE conv_id=c.id AND direction='out' AND IFNULL(author,'') <> 'Claude (веде сам, перевіряє)'),0) AND (c.last_in_at > IFNULL(c.last_out_at,0) OR EXISTS(SELECT 1 FROM messages WHERE conv_id=c.id AND author='Claude (веде сам, перевіряє)' AND ts>=c.last_in_at)))
  AND a.id=(SELECT MAX(id) FROM auto_log WHERE conv_id=a.conv_id AND kind='handoff') ORDER BY a.ts`).all(Date.now() - 12 * 3600e3)));
app.get('/api/agent/tg/export', agentKey, async (req, res) => {
  try { const t = hub.channels.telegram; if (!t) return res.status(503).json({ error: 'telegram' });
    res.json(await t.exportHistory({ dialogs: Math.min(800, Number(req.query.dialogs) || 400), per: Math.min(400, Number(req.query.per) || 150), before: Number(req.query.before) || Date.now() }));
  } catch (e) { res.status(500).json({ error: e.message }); }
});
// Питання Вадиму від гілки підтримки: окреме повідомлення в бот зі звуком «🙋 Потрібен ти» (01.01)
app.post('/api/agent/ask', agentKey, async (req, res) => {
  const b = req.body || {}, text = String(b.text || '').trim().slice(0, 3500);
  if (!text) return res.status(400).json({ error: 'text' });
  const bot = require('./crmbot'), convId = Number(b.conv_id) || null;
  const r = await bot.notify(`🙋 Потрібен ти${convId ? ': ' + bot.head(convId) : ''}\n\n${text}`);
  res.json({ ok: !!(r && r.some(Boolean)) });
});
app.post('/api/agent/try-draft/:id', agentKey, async (req, res) => { try { res.json({ text: await require('./assistant').draft(Number(req.params.id), { dry: true, auto: req.query.auto === '1', before: Number(req.query.before) || 0, overdue: Number(req.query.overdue) || 0 }) }); } catch (e) { res.status(500).json({ error: e.message }); } });
// Чернетка від Claude -> Вадиму в бот з кнопками «Надіслати / Змінити / Пропустити»
app.post('/api/agent/draft', agentKey, async (req, res) => {
  const { conv_id, text } = req.body || {}; if (!conv_id || !text) return res.status(400).json({ error: 'conv_id, text' });
  db.prepare(`UPDATE drafts SET status='old' WHERE conv_id=? AND status='new'`).run(conv_id);
  const r = db.prepare('INSERT INTO drafts (conv_id,text,created_at) VALUES (?,?,?)').run(conv_id, text, Date.now());
  hub.bus.emit('update', { convId: conv_id });
  try { await require('./crmbot').offerDraft(r.lastInsertRowid); res.json({ ok: true, draft_id: r.lastInsertRowid }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
// Надіслати клієнту напряму - лише коли Вадим уже погодив текст (його слово в розмові з Claude)
app.post('/api/agent/send', agentKey, async (req, res) => {
  // CRM щойно сама відповіла на останнє повідомлення клієнта - не дублювати (force:true - надіслати все одно)
  const lo = db.prepare(`SELECT direction, author, ts FROM messages WHERE conv_id=? ORDER BY ts DESC LIMIT 1`).get(Number(req.body.conv_id));
  if (!req.body.force && lo && lo.direction === 'out' && lo.author === 'Claude (веде сам)' && lo.ts > Date.now() - 10 * 60e3) return res.status(409).json({ error: 'CRM вже відповіла на останнє повідомлення клієнта. Перечитай розмову; надіслати все одно - force:true' });
  try { await hub.send(Number(req.body.conv_id), String(req.body.text || '').trim(), 'Claude (погоджено Вадимом)', { subject: req.body.subject }); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
// Відкрити розмову, якої ще немає в CRM (напр. WhatsApp за номером): {channel, external_id, name, phone}
app.post('/api/agent/open', agentKey, (req, res) => {
  const { channel, external_id, name, phone } = req.body || {};
  if (!channel || !external_id) return res.status(400).json({ error: 'channel, external_id' });
  const conv = hub.getConv(channel, external_id, { id: external_id, name, phone });
  res.json({ conv_id: conv.id });
});
// Службові налаштування, які Claude може змінити сам (без секретів у git)
// Замовлення з таблиці бота автовидачі: ?ids=2790,2814&email=...
app.get('/api/agent/orders', agentKey, async (req, res) => res.json({ rows: await require('./assistant').sheetOrders(String(req.query.ids || '').split(',').map(x => x.trim()).filter(Boolean), String(req.query.email || '') || null) }));
app.put('/api/agent/config', agentKey, (req, res) => {
  const allowed = ['REVIEW_URL', 'REVIEW_SECRET', 'ORDERS_LOOKUP', 'ALERT_MINUTES', 'ALERT_REPEAT_MINUTES', 'DRAFT_DELAY_SEC', 'CLAUDE_MODEL', 'OFFICE_KEY_2024', 'OFFICE_KEY_2021', 'STOCK_NOTE', 'SHOP_KEY_SHA256', 'AUTO_REPLY', 'AUTO_CHANNELS', 'AUTO_EXCLUDE', 'AUTO_EXCLUDE_CLIENTS', 'MAIL_TO_SUPPORT', 'DRAFT_TO_VADYM'];
  const { key, value } = req.body || {};
  if (!allowed.includes(key)) return res.status(400).json({ error: 'key' });
  require('./config').set(key, value); res.json({ ok: true });
});
app.put('/api/agent/client/:id', agentKey, (req, res) => {
  const b = req.body || {};
  for (const k of ['name', 'phone', 'email', 'status', 'notes']) if (k in b) db.prepare(`UPDATE clients SET ${k}=? WHERE id=?`).run(k === 'phone' ? hub.normPhone(b[k]) : k === 'email' ? hub.normEmail(b[k]) : b[k], req.params.id);
  if (b.fields) { const c = db.prepare('SELECT fields FROM clients WHERE id=?').get(req.params.id);
    db.prepare('UPDATE clients SET fields=? WHERE id=?').run(JSON.stringify({ ...JSON.parse(c?.fields || '{}'), ...b.fields }), req.params.id); }
  db.prepare('UPDATE clients SET updated_at=? WHERE id=?').run(Date.now(), req.params.id);
  hub.bus.emit('update', {}); res.json({ ok: true });
});

// Бот автовидачі перевіряє, що запит crm_order/crm_review справді від CRM
app.get('/hooks/crm-verify/:n', (req, res) => res.json({ ok: require('./nonce').check(String(req.params.n)) }));

// ---- Viber Desktop на віртуальному екрані :99 (налаштування й діагностика)
const viberShot = (req, res) => require('child_process').execFile('import', ['-window', 'root', 'png:-'], { env: { ...process.env, DISPLAY: ':99' }, encoding: 'buffer', maxBuffer: 20e6 },
  (e, out) => e ? res.status(500).send(String(e.message)) : res.type('png').send(out));
app.get('/api/agent/viber/screen', agentKey, viberShot);
app.post('/api/agent/viber/probe/:id', agentKey, async (req, res) => { // відкрити чат і перевірити шапку, без відправки
  const conv = db.prepare('SELECT * FROM conversations WHERE id=?').get(req.params.id);
  try { res.json({ ok: true, head: await require('./channels/viber-desktop').probe(conv) }); } catch (e) { res.json({ ok: false, error: e.message }); }
});
app.post('/api/agent/viber/paste', agentKey, (req, res) => {
  const p = require('child_process').spawn('xclip', ['-selection', 'clipboard'], { env: { ...process.env, DISPLAY: ':99' }, stdio: ['pipe', 'ignore', 'ignore'] });
  p.on('close', () => require('child_process').execFile('xdotool', ['key', '--clearmodifiers', 'ctrl+v'], { env: { ...process.env, DISPLAY: ':99' } }, e => res.json({ ok: !e })));
  p.stdin.end(String(req.body && req.body.text || ''));
});
app.post('/api/agent/viber/ocr', agentKey, async (req, res) => { const b = req.body || {}; try { res.json({ text: await require('./channels/viber-desktop').ocr(+b.x, +b.y, +b.w, +b.h) }); } catch (e) { res.status(500).json({ error: e.message }); } });
app.get('/api/agent/media', agentKey, (req, res) => {
  const DIR = require('./media').DIR; const p = path.resolve(String(req.query.p || ''));
  if (!p.startsWith(DIR + path.sep) || !require('fs').existsSync(p)) return res.sendStatus(404);
  res.sendFile(p);
});
app.post('/api/agent/transcribe/:msgId', agentKey, (req, res) => { // розшифрувати голосове в уже збереженому повідомленні
  const m = db.prepare('SELECT * FROM messages WHERE id=?').get(req.params.msgId);
  let files = []; try { files = JSON.parse(m.meta || '{}').files || []; } catch {}
  if (!m || !files.length) return res.status(404).json({ error: 'немає файлів' });
  require('./transcribe').enqueue(m.id, files); res.json({ ok: true, queued: files.filter(f => require('./transcribe').AUDIO.test(f)).length });
});
// Старі замовлення (з фінансів, до власних сайтів): лише додати відсутні, нічого не перезаписувати
app.post('/api/agent/orders/import', agentKey, (req, res) => {
  const ins = db.prepare(`INSERT OR IGNORE INTO orders (shop,number,product,amount,status,created_at,source) VALUES (?,?,?,?,?,?,'finance')`);
  let n = 0; db.transaction(() => { for (const o of req.body || []) n += ins.run(String(o.shop).toUpperCase(), String(o.number), o.product || null, o.amount ?? null, o.status || null, o.created_at || null).changes; })();
  res.json({ ok: true, added: n });
});
app.post('/api/agent/enrich/:clientId', agentKey, async (req, res) => { const c = db.prepare('SELECT * FROM clients WHERE id=?').get(req.params.clientId); if (!c) return res.sendStatus(404);
  try { res.json({ ok: true, rows: await require('./clients').enrich(c), purchases: require('./clients').purchases(c.id) }); } catch (e) { res.status(500).json({ error: e.message }); } });
app.post('/api/agent/merge', agentKey, (req, res) => { require('./clients').merge(+req.body.keep, +req.body.drop); hub.bus.emit('update', {}); res.json({ ok: true }); });
app.post('/api/agent/done/:id', agentKey, (req, res) => { // «Відповів в іншому місці» - прибрати з «Без відповіді»
  const r = db.prepare('UPDATE conversations SET last_out_at=MAX(IFNULL(last_out_at,0),IFNULL(last_in_at,0),?), unread=0, alerted_at=NULL WHERE id=?').run(Date.now(), req.params.id);
  db.prepare(`UPDATE drafts SET status='old' WHERE conv_id=? AND status='new'`).run(req.params.id);
  hub.bus.emit('update', {}); res.json({ ok: !!r.changes });
});
app.post('/api/agent/autopilot/:id', agentKey, (req, res) => { db.prepare('UPDATE conversations SET autopilot=? WHERE id=?').run(req.body.on ? 1 : 0, req.params.id); hub.bus.emit('update', {}); res.json({ ok: true }); });
app.post('/api/agent/viber/xdo', agentKey, (req, res) => {
  const args = (req.body && req.body.args || []).map(String);
  require('child_process').execFile('xdotool', args, { env: { ...process.env, DISPLAY: ':99' }, timeout: 15000 }, (e, out, err) => res.json({ ok: !e, out: String(out), err: String(err || (e && e.message) || '') }));
});

// ---- Власний магазин -> CRM: замовлення і статуси оплати (заголовок X-Shop-Key, на сервері лише хеш у cfg SHOP_KEY_SHA256)
const shopKey = (req, res, next) => {
  const h = require('./config').get('SHOP_KEY_SHA256');
  return h && crypto.createHash('sha256').update(req.get('X-Shop-Key') || '').digest('hex') === h ? next() : res.sendStatus(403);
};
const ORDER_STATUSES = ['new', 'awaiting_payment', 'paid', 'issued', 'refunded', 'cancelled'];
const ORDER_FIELDS = ['created_at', 'status', 'amount', 'currency', 'payment_method', 'paid_at', 'issued_at', 'name', 'email', 'phone', 'utm_source', 'utm_medium',
  'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'note', 'lang', 'promo_code', 'discount', 'mono_invoice_id', 'referrer', 'landing_page'];
function shopClient(o) {
  const email = hub.normEmail(o.email), phone = hub.normPhone(o.phone);
  let c = (email && db.prepare('SELECT * FROM clients WHERE email=?').get(email)) || (phone && db.prepare('SELECT * FROM clients WHERE phone=?').get(phone));
  if (!c && (email || phone)) {
    const r = db.prepare('INSERT INTO clients (name,phone,email,created_at,updated_at) VALUES (?,?,?,?,?)').run(o.name || null, phone || null, email || null, Date.now(), Date.now());
    c = { id: r.lastInsertRowid };
  }
  return c ? c.id : null;
}
app.post('/api/shop/orders', shopKey, (req, res) => {
  const o = req.body || {};
  if (!o.shop || !o.number) return res.status(400).json({ error: 'shop, number' });
  if (o.status && !ORDER_STATUSES.includes(o.status)) return res.status(400).json({ error: 'status: ' + ORDER_STATUSES.join('|') });
  const row = { shop: String(o.shop).toUpperCase(), number: String(o.number), client_id: shopClient(o), source: 'shop', updated_at: Date.now(),
    items: o.items ? JSON.stringify(o.items) : null, product: (o.items || []).map(i => i.title + (i.qty > 1 ? ' x' + i.qty : '')).join(', ') || o.product || null };
  for (const k of ORDER_FIELDS) if (k in o) row[k] = o[k];
  if (!row.created_at) row.created_at = Date.now();
  const cols = Object.keys(row);
  db.prepare(`INSERT INTO orders (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})
    ON CONFLICT(shop,number) DO UPDATE SET ${cols.filter(c => !['shop', 'number'].includes(c)).map(c => `${c}=excluded.${c}`).join(',')}`).run(...cols.map(c => row[c]));
  hub.bus.emit('update', {}); res.json({ ok: true });
});
app.post('/api/shop/orders/:shop/:number/status', shopKey, (req, res) => {
  const b = req.body || {};
  if (!ORDER_STATUSES.includes(b.status)) return res.status(400).json({ error: 'status: ' + ORDER_STATUSES.join('|') });
  const r = db.prepare(`UPDATE orders SET status=?, paid_at=COALESCE(?,paid_at), issued_at=COALESCE(?,issued_at), payment_method=COALESCE(?,payment_method),
    mono_invoice_id=COALESCE(?,mono_invoice_id), updated_at=? WHERE shop=? AND number=?`)
    .run(b.status, b.paid_at || null, b.issued_at || null, b.payment_method || null, b.mono_invoice_id || null, Date.now(), req.params.shop.toUpperCase(), req.params.number);
  if (!r.changes) return res.sendStatus(404);
  hub.bus.emit('update', {}); res.json({ ok: true });
});

// Сторінка «Дякую» магазину: чи оплачено/видано і ключ з таблиці бота. Кеш 5 с на замовлення, не більше 40 запитів до Apps Script за хвилину.
const deliveryCache = new Map(); let deliveryHits = [];
app.get('/api/shop/orders/:shop/:number/delivery', shopKey, async (req, res) => {
  const shop = String(req.params.shop).toUpperCase(), number = String(req.params.number).replace(/\D/g, ''), email = String(req.query.email || '').trim().toLowerCase();
  if (!number || !email) return res.status(400).json({ error: 'number, email' });
  if (require('./config').get('ORDERS_LOOKUP') !== '1') return res.status(503).json({ error: 'lookup off' });
  const ck = `${shop}|${number}|${email}`, c = deliveryCache.get(ck);
  if (c && Date.now() - c.t < 5000) return res.json(c.v);
  const now = Date.now(); deliveryHits = deliveryHits.filter(t => now - t < 60000);
  if (deliveryHits.length >= 40) return res.status(429).set('Retry-After', '10').json({ error: 'busy' });
  deliveryHits.push(now);
  const rows = await require('./assistant').sheetRows([number], '', '');
  const r = rows.find(({ v }) => String(v[0] || '').toUpperCase() === shop && String(v[1]) === number && String(v[4] || '').trim().toLowerCase() === email);
  const v = r ? { found: true, paid: !!r.v[14], issued: !!r.v[15], keys: r.v[15] && r.v[12] ? String(r.v[12]) : null, status: r.v[11] || null } : { found: false };
  deliveryCache.set(ck, { t: Date.now(), v });
  for (const [k, x] of deliveryCache) if (Date.now() - x.t > 60000) deliveryCache.delete(k);
  res.json(v);
});

// Форма «Ключ не працює» на сайті (31.12): звернення -> поштова розмова клієнта + черга підтримки (handoffs)
app.post('/api/shop/claim', shopKey, (req, res) => {
  const b = req.body || {}, shop = String(b.shop || 'SK').toUpperCase(), email = hub.normEmail(b.email), n = String(b.order_id || '').replace(/\D/g, '').slice(0, 8);
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || n.length < 3) return res.status(400).json({ error: 'bad' });
  const subject = `Замовлення №${n} | Звернення: ключ не працює`;
  const text = `Тема: ${subject}\n[Форма гарантії на сайті]\nЗамовлення: ${shop} №${n}\nПроблема: ${String(b.problem || '-').slice(0, 120)}\n` +
    (b.error ? `Помилка/опис: ${String(b.error).slice(0, 1500)}\n` : '') + (b.contact ? `Зв'язок: ${String(b.channel || '')} ${String(b.contact).slice(0, 100)}\n` : '') + 'Клієнт просить відповідь на пошту.';
  const convId = hub.ingest('email', email, { email, name: email }, { direction: 'in', text, externalId: 'claim-' + shop + n + '-' + Date.now(),
    author: email, meta: { subject, to: SHOP_FROM[shop] || SHOP_FROM.SK, claim: true } });
  if (convId) db.prepare('INSERT INTO auto_log (conv_id,ts,kind,reason,text) VALUES (?,?,?,?,?)').run(convId, Date.now(), 'handoff', `форма гарантії: ${String(b.problem || '').slice(0, 80)}`, null);
  res.json({ ok: true, conv_id: convId });
});

// Чи писав клієнт нам сам (будь-який канал) після оплати - тоді лист «Усе запрацювало?» не шлемо: йому вже допомогли або питання відкрите
app.get('/api/shop/contact', shopKey, (req, res) => {
  const email = hub.normEmail(req.query.email || ''), phone = String(req.query.phone || '').replace(/\D/g, '').slice(-9), since = Number(req.query.since) || Date.now() - 7 * 864e5;
  const ids = new Set();
  if (email) db.prepare('SELECT id FROM clients WHERE lower(email)=?').all(email).forEach(r => ids.add(r.id));
  if (phone.length === 9) db.prepare("SELECT id FROM clients WHERE replace(replace(phone,'+',''),' ','') LIKE ?").all('%' + phone).forEach(r => ids.add(r.id));
  const convs = new Set();
  for (const id of ids) db.prepare('SELECT id FROM conversations WHERE client_id=?').all(id).forEach(r => convs.add(r.id));
  if (email) db.prepare("SELECT id FROM conversations WHERE channel='email' AND external_id=?").all(email).forEach(r => convs.add(r.id));
  let talked = false;
  for (const c of convs) if (db.prepare("SELECT 1 FROM messages WHERE conv_id=? AND direction='in' AND ts>=? AND IFNULL(text,'') NOT LIKE '%Оцінка: _ з 5%'").get(c, since - 3600e3)) { talked = true; break; }
  res.json({ talked, convs: convs.size });
});

// Відгук з листа «Усе запрацювало?» / сторінки «Дякую» (Вадим 31.12): на сайті він чекає перевірки (Вадим 2.01).
// 1-3 зірки - сповіщення Вадиму в бот і розмова з клієнтом у CRM (як вхідний лист), щоб одразу допомогти.
app.post('/api/shop/review', shopKey, async (req, res) => {
  const b = req.body || {}, shop = String(b.shop || 'SK').toUpperCase(), email = hub.normEmail(b.email);
  const rating = Math.max(1, Math.min(5, parseInt(b.rating, 10) || 5)), n = String(b.number || '').replace(/\D/g, '').slice(0, 8);
  const text = String(b.text || '').trim().slice(0, 1500), author = String(b.author || '').slice(0, 40), product = String(b.product || '').slice(0, 200);
  console.log('[shop-review]', shop, n, rating);
  if (rating > 3) return res.json({ ok: true });
  const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
  let convId = null;
  if (email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    const subject = `Замовлення №${n} | Відгук ${rating} з 5`;
    convId = hub.ingest('email', email, { email, name: author || email }, { direction: 'in', ts: Date.now(),
      text: `Тема: ${subject}\n[Відгук на сайті, чекає перевірки] ${rating} з 5 зірок, ${shop} №${n} (${product})\n${text || '(без тексту)'}`,
      externalId: `review-${shop}${n}-${Date.now()}`, author: email, meta: { subject, to: SHOP_FROM[shop] || SHOP_FROM.SK, review: rating } });
  }
  await require('./crmbot').notify(`${stars} Відгук ${shop} №${n} - ${rating} з 5, чекає перевірки\n${author ? author + ': ' : ''}${text || '(без тексту)'}\n${product}\nКлієнт: ${email || '-'}${convId ? ' (розмова в CRM)' : ''}`, { disable_notification: true }).catch(e => console.error('[shop-review]', e.message));
  res.json({ ok: true, conv_id: convId });
});

// Листи магазину через пошту CRM: не більше 60 на годину і 3 на адресу за добу (рахуємо з бази, переживає перезапуск)
const MAIL_KINDS = ['cart', 'expiry', 'review', 'order'], SHOP_FROM = { SK: 'support@smart-keys.com.ua', BK: 'support@buykey.com.ua' };
app.post('/api/shop/mail', shopKey, async (req, res) => {
  const b = req.body || {}, shop = String(b.shop || '').toUpperCase(), to = hub.normEmail(b.to);
  if (!SHOP_FROM[shop] || !to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to) || !b.subject || !(b.html || b.text) || !MAIL_KINDS.includes(b.kind))
    return res.status(400).json({ error: 'shop SK|BK, to, subject, html|text, kind ' + MAIL_KINDS.join('|') });
  const ch = hub.channels.email;
  if (!ch || !ch.sendNew) return res.status(503).json({ error: 'пошта не підключена' });
  const n = (since, extra = '', ...a) => db.prepare(`SELECT COUNT(*) n FROM messages m JOIN conversations c ON c.id=m.conv_id
    WHERE m.direction='out' AND m.author LIKE 'магазин:%' AND m.ts>? ${extra}`).get(since, ...a).n;
  if (n(Date.now() - 3600e3) >= 60) return res.status(429).json({ error: 'ліміт 60 листів на годину' });
  if (n(Date.now() - 86400e3, "AND c.channel='email' AND c.external_id=?", to) >= 3) return res.status(429).json({ error: 'ліміт 3 листи на адресу за добу' });
  try {
    const id = await ch.sendNew({ from: SHOP_FROM[shop], to, subject: String(b.subject).slice(0, 200), html: b.html || undefined, text: b.text || undefined, kind: b.kind, ref: b.ref ? String(b.ref).replace(/\D/g, '').slice(0, 10) : '' });
    console.log('[shop-mail]', shop, b.kind, b.ref || '', id);
    res.json({ ok: true, id });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

// ---- далі лише для залогінених
app.use((req, res, next) => {
  const u = authed(req);
  if (u) { req.user = decodeURIComponent(u); return next(); }
  if (req.path.startsWith('/api/')) return res.sendStatus(401);
  res.redirect('/login.html');
});
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/api/viber/screen', viberShot);
// Фото/файли клієнтів з data/media (лише для залогінених)
app.get('/api/media', (req, res) => {
  const DIR = require('./media').DIR; const p = path.resolve(DIR, path.relative(DIR, path.resolve(String(req.query.p || ''))));
  if (!p.startsWith(DIR + path.sep) || !require('fs').existsSync(p)) return res.sendStatus(404);
  res.sendFile(p);
});

app.get('/api/me', (req, res) => res.json({ user: req.user, channels: Object.keys(hub.channels) }));
app.get('/api/statuses', (req, res) => res.json(db.prepare('SELECT * FROM statuses ORDER BY sort').all()));
app.post('/api/statuses', (req, res) => {
  const { name, color } = req.body; if (!name) return res.sendStatus(400);
  db.prepare('INSERT OR IGNORE INTO statuses (name,color,sort) VALUES (?,?,(SELECT IFNULL(MAX(sort),0)+1 FROM statuses))').run(name, color || '#888');
  res.json({ ok: true });
});

app.get('/api/conversations', (req, res) => {
  const { filter = 'all', q = '', channel = '' } = req.query;
  let where = ['1=1']; const p = {};
  if (filter === 'unanswered') where.push('c.last_in_at > IFNULL(c.last_out_at,0) AND c.ignored=0');
  if (filter === 'ignored') where.push('c.ignored=1'); else where.push('c.ignored=0');
  if (channel) { where.push('c.channel=@channel'); p.channel = channel; }
  if (q) { where.push('(cl.name LIKE @q OR cl.phone LIKE @q OR cl.email LIKE @q OR c.title LIKE @q OR cl.tg_username LIKE @q)'); p.q = `%${q}%`; }
  if (req.query.status) { where.push('cl.status=@status'); p.status = req.query.status; }
  res.json(db.prepare(`SELECT c.*, cl.name AS client_name, cl.status AS client_status
    FROM conversations c LEFT JOIN clients cl ON cl.id=c.client_id WHERE ${where.join(' AND ')}
    ORDER BY MAX(IFNULL(c.last_in_at,0),IFNULL(c.last_out_at,0)) DESC LIMIT 300`).all(p));
});
app.get('/api/conversations/:id/messages', (req, res) => {
  db.prepare('UPDATE conversations SET unread=0 WHERE id=?').run(req.params.id);
  res.json(db.prepare('SELECT * FROM messages WHERE conv_id=? ORDER BY ts, id').all(req.params.id));
});
app.post('/api/conversations/:id/send', async (req, res) => {
  try { await hub.send(Number(req.params.id), String(req.body.text || '').trim(), req.user); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/conversations/:id/done', (req, res) => { // «відповів в іншому місці»
  db.prepare('UPDATE conversations SET last_out_at=?, unread=0, alerted_at=NULL WHERE id=?').run(Date.now(), req.params.id);
  hub.bus.emit('update', {}); res.json({ ok: true });
});
app.post('/api/conversations/:id/autopilot', async (req, res) => { // «Веде Claude»
  const on = req.body.on ? 1 : 0;
  db.prepare('UPDATE conversations SET autopilot=? WHERE id=?').run(on, req.params.id);
  hub.bus.emit('update', { convId: +req.params.id }); res.json({ ok: true });
  // якщо клієнт чекає відповіді - Claude відповідає одразу
  const c = db.prepare('SELECT last_in_at, last_out_at FROM conversations WHERE id=?').get(req.params.id);
  if (on && c && c.last_in_at > (c.last_out_at || 0)) require('./assistant').draft(+req.params.id).catch(e => console.error('[claude]', e.message));
});
app.post('/api/conversations/:id/ignore', (req, res) => {
  db.prepare('UPDATE conversations SET ignored=? WHERE id=?').run(req.body.ignored ? 1 : 0, req.params.id);
  hub.bus.emit('update', {}); res.json({ ok: true });
});
app.post('/api/conversations/:id/link', (req, res) => { // прив'язати розмову до іншого клієнта (об'єднання)
  const target = Number(req.body.client_id); const conv = db.prepare('SELECT * FROM conversations WHERE id=?').get(req.params.id);
  if (!conv || !db.prepare('SELECT id FROM clients WHERE id=?').get(target)) return res.sendStatus(404);
  db.transaction(() => {
    const old = conv.client_id;
    db.prepare('UPDATE conversations SET client_id=? WHERE id=?').run(target, conv.id);
    if (old && old !== target && !db.prepare('SELECT 1 FROM conversations WHERE client_id=?').get(old)) {
      const o = db.prepare('SELECT * FROM clients WHERE id=?').get(old); const t = db.prepare('SELECT * FROM clients WHERE id=?').get(target);
      for (const k of ['name', 'phone', 'email', 'tg_id', 'tg_username', 'wa_id', 'viber_id']) if (!t[k] && o[k]) db.prepare(`UPDATE clients SET ${k}=? WHERE id=?`).run(o[k], target);
      db.prepare('UPDATE orders SET client_id=? WHERE client_id=?').run(target, old);
      db.prepare('DELETE FROM clients WHERE id=?').run(old);
    }
  })();
  hub.bus.emit('update', {}); res.json({ ok: true });
});

app.get('/api/clients', (req, res) => {
  const q = `%${req.query.q || ''}%`;
  res.json(db.prepare('SELECT * FROM clients WHERE name LIKE ? OR phone LIKE ? OR email LIKE ? ORDER BY updated_at DESC LIMIT 50').all(q, q, q));
});
app.get('/api/clients/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM clients WHERE id=?').get(req.params.id); if (!c) return res.sendStatus(404);
  c.fields = JSON.parse(c.fields || '{}');
  c.orders = db.prepare('SELECT * FROM orders WHERE client_id=? ORDER BY created_at DESC').all(c.id);
  c.conversations = db.prepare('SELECT id,channel,title FROM conversations WHERE client_id=?').all(c.id);
  c.purchases = require('./clients').purchases(c.id);
  res.json(c);
});
app.put('/api/clients/:id', (req, res) => {
  const b = req.body, allowed = ['name', 'phone', 'email', 'status', 'notes'];
  for (const k of allowed) if (k in b) db.prepare(`UPDATE clients SET ${k}=? WHERE id=?`).run(k === 'phone' ? hub.normPhone(b[k]) : k === 'email' ? hub.normEmail(b[k]) : b[k], req.params.id);
  if (b.fields) db.prepare('UPDATE clients SET fields=? WHERE id=?').run(JSON.stringify(b.fields), req.params.id);
  db.prepare('UPDATE clients SET updated_at=? WHERE id=?').run(Date.now(), req.params.id);
  hub.bus.emit('update', {}); res.json({ ok: true });
});

app.get('/api/conversations/:id/draft', (req, res) => {
  const d = db.prepare(`SELECT * FROM drafts WHERE conv_id=? AND status='new' ORDER BY id DESC LIMIT 1`).get(req.params.id);
  res.json(d || null);
});
app.post('/api/conversations/:id/redraft', async (req, res) => {
  try { await require('./assistant').draft(Number(req.params.id)); res.json({ ok: true }); } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/templates', (req, res) => res.json(db.prepare('SELECT * FROM templates ORDER BY title').all()));
app.post('/api/templates', (req, res) => { db.prepare('INSERT INTO templates (title,text) VALUES (?,?)').run(req.body.title, req.body.text); res.json({ ok: true }); });
app.delete('/api/templates/:id', (req, res) => { db.prepare('DELETE FROM templates WHERE id=?').run(req.params.id); res.json({ ok: true }); });

// ---- Налаштування (сторінка /settings.html)
const cfg = require('./config');
const SETUP_KEYS = ['PUBLIC_URL', 'CRM_BOT_TOKEN', 'CRM_ADMIN_IDS', 'ALERT_MINUTES', 'TG_API_ID', 'TG_API_HASH', 'MAIL_USER', 'MAIL_PASS', 'MAIL_IGNORE', 'VIBER_SEND_URL', 'VIBER_API_KEY'];
const SECRET_KEYS = ['CRM_BOT_TOKEN', 'TG_API_HASH', 'MAIL_PASS', 'VIBER_API_KEY'];
app.get('/api/setup', (req, res) => {
  const values = {}; for (const k of SETUP_KEYS) { const v = cfg.get(k) || ''; values[k] = SECRET_KEYS.includes(k) && v ? '••••••' + v.slice(-3) : v; }
  res.json({ values, status: {
    telegram: require('./channels/telegram').loginState(), whatsapp: require('./channels/whatsapp').state(),
    email: !!hub.channels.email, viber: !!hub.channels.viber, bot: !!cfg.get('CRM_BOT_TOKEN'),
    viber_webhook: (cfg.get('PUBLIC_URL') || '') + '/hooks/viber?key=' + (process.env.HOOK_KEY || '') } });
});
app.post('/api/setup', (req, res) => {
  for (const [k, v] of Object.entries(req.body || {})) if (SETUP_KEYS.includes(k) && !String(v).startsWith('••••••')) cfg.set(k, String(v).trim());
  res.json({ ok: true, restarting: true });
  setTimeout(() => process.exit(0), 500); // systemd підніме з новими налаштуваннями
});
app.post('/api/setup/tg/qr', async (req, res) => { try { await require('./channels/telegram').loginQr(); res.json({ ok: true }); } catch (e) { res.status(400).json({ error: e.message }); } });
app.post('/api/setup/tg/password', (req, res) => { require('./channels/telegram').submitPassword(String(req.body.password || '')); res.json({ ok: true }); });
app.post('/api/setup/wa/start', async (req, res) => { cfg.set('WA_ENABLED', '1'); require('./channels/whatsapp')(true).catch(e => console.error('[whatsapp]', e.message)); res.json({ ok: true }); });

app.get('/api/wa-qr', (req, res) => res.json(require('./channels/whatsapp').state()));

// живі оновлення сторінки
app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' }); res.flushHeaders();
  const f = d => res.write(`data: ${JSON.stringify(d)}\n\n`);
  hub.bus.on('update', f); const ka = setInterval(() => res.write(': ka\n\n'), 25e3);
  req.on('close', () => { hub.bus.off('update', f); clearInterval(ka); });
});

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`CRM на порту ${PORT}`));

(async () => {
  // Канали стартують паралельно і не блокують бота й нагадування
  for (const [n, f] of [['telegram', './channels/telegram'], ['whatsapp', './channels/whatsapp'], ['email', './channels/email']]) {
    Promise.resolve().then(() => require(f)()).catch(e => console.error(`[${n}] помилка запуску:`, e.message));
  }
  // Telegram налаштовано, але за 4 хв не підключився (мережа після перезавантаження, завислий connect) - перезапуск процесу
  setTimeout(() => {
    if (require('./config').get('TG_SESSION') && !hub.channels.telegram) { console.error('[telegram] не підключився за 4 хв - перезапуск'); process.exit(1); }
  }, 4 * 60e3);
  require('./alerts').start();
  try { console.log('[clients] дублікатів зведено:', require('./clients').dedupe()); } catch (e) { console.error('[clients]', e.message); }
  require('./clients').startEnrich();
  require('./crmbot').start();
  require('./assistant').start();
})();
