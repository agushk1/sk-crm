// Claude готує чернетку відповіді на кожне нове повідомлення клієнта.
// Чернетка йде Вадиму в Telegram (бот CRM) з кнопками; клієнту - лише після натискання «Надіслати».
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const cfg = require('./config');
const db = require('./db');
const hub = require('./hub');

const LABEL = { telegram: 'Telegram', whatsapp: 'WhatsApp', viber: 'Viber', email: 'Пошта' };
const KNOW_DIR = path.join(__dirname, '..', 'knowledge');
const timers = new Map();
let client = null; // Anthropic SDK (якщо є ANTHROPIC_API_KEY)
let mode = null;   // 'cli' - Claude Code за підпискою (CLAUDE_CODE_OAUTH_TOKEN), 'api' - API-ключ

function knowledge() {
  return fs.readdirSync(KNOW_DIR).filter(f => f.endsWith('.md')).sort()
    .map(f => fs.readFileSync(path.join(KNOW_DIR, f), 'utf8')).join('\n\n');
}

function context(convId) {
  const conv = db.prepare('SELECT * FROM conversations WHERE id=?').get(convId);
  const cl = conv.client_id ? db.prepare('SELECT * FROM clients WHERE id=?').get(conv.client_id) : null;
  const orders = cl ? db.prepare('SELECT shop,number,product,amount,status,created_at FROM orders WHERE client_id=? ORDER BY created_at DESC LIMIT 10').all(cl.id) : [];
  const msgs = db.prepare('SELECT direction,text,ts FROM messages WHERE conv_id=? ORDER BY ts DESC LIMIT 30').all(convId).reverse();
  return { conv, cl, orders, msgs };
}


// Claude Code за підпискою Вадима: без API-ключа, без інструментів, лише текст
function viaCli(system, user) {
  return new Promise((resolve, reject) => {
    const dir = path.join(__dirname, '..', 'data', 'claude-run'); fs.mkdirSync(dir, { recursive: true });
    const p = spawn('claude', ['-p', '--output-format', 'text', '--append-system-prompt', system, '--allowedTools', 'Read', '--add-dir', require('./media').DIR, '--disallowedTools', 'Bash,Edit,Write,Glob,Grep,WebFetch,WebSearch,Task,NotebookEdit,TodoWrite'],
      { cwd: dir, env: { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: cfg.get('CLAUDE_CODE_OAUTH_TOKEN'), ANTHROPIC_API_KEY: '' } });
    let out = '', err = ''; const t = setTimeout(() => p.kill('SIGKILL'), 5 * 60e3);
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    p.on('close', code => { clearTimeout(t); code === 0 ? resolve(out) : reject(new Error(`claude exit ${code}: ${err.slice(-300)}`)); });
    p.on('error', reject);
    p.stdin.end(user);
  });
}

async function viaApi(system, user) {
  const res = await client.beta.messages.create({
    model: process.env.CLAUDE_MODEL || 'claude-opus-5-5', max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: process.env.CLAUDE_EFFORT || 'medium' },
    system: [{ type: 'text', cache_control: { type: 'ephemeral' }, text: system }],
    messages: [{ role: 'user', content: user }],
  });
  if (res.stop_reason === 'refusal') return '';
  return res.content.filter(b => b.type === 'text').map(b => b.text).join('');
}

// Відгук клієнта -> бот автовидачі (Apps Script) робить чернетку з кнопками ⭐ і публікує на сайт лише після натискання Вадима
async function review(convId, text) {
  const url = cfg.get('REVIEW_URL');
  if (!url || text.length < 8) return;
  const conv = db.prepare('SELECT * FROM conversations WHERE id=?').get(convId);
  const key = 'review:' + convId + ':' + (db.prepare(`SELECT id FROM messages WHERE conv_id=? AND direction='in' ORDER BY ts DESC LIMIT 1`).get(convId) || {}).id;
  if (db.prepare('SELECT 1 FROM settings WHERE key=?').get(key)) return;
  // номер замовлення: з теми листа / листування, інакше останнє замовлення клієнта
  const all = db.prepare('SELECT text, meta FROM messages WHERE conv_id=? ORDER BY ts DESC LIMIT 40').all(convId);
  let id = null, site = null;
  for (const m of all) { const n = (m.text || '').match(/(?:Замовлення|замовлення|заказ|Заказ|№)\s*[#№]?\s*(\d{3,6})/); if (n) { id = n[1]; break; } }
  const meta = all.map(m => { try { return JSON.parse(m.meta || '{}'); } catch { return {}; } }).find(x => x.to);
  if (meta) site = /buykey/i.test(meta.to) ? 'BK' : 'SK';
  if (!id && conv.client_id) { const o = db.prepare('SELECT shop, number FROM orders WHERE client_id=? ORDER BY created_at DESC LIMIT 1').get(conv.client_id); if (o) { id = o.number; site = site || o.shop; } }
  const cl = conv.client_id ? db.prepare('SELECT name FROM clients WHERE id=?').get(conv.client_id) : null;
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow',
    body: JSON.stringify({ t: 'crm_review', nonce: require('./nonce').issue(), site, id, name: (cl && cl.name || '').split(/\s+/)[0], text }) });
  db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(key, String(Date.now()));
  console.log('[review]', convId, site, id, r.status);
}

// Замовлення з таблиці бота автовидачі (Apps Script): за номерами з листування і поштою клієнта
const COLS = ['сайт', 'номер', 'дата', 'імʼя', 'пошта', 'телефон', 'артикул', 'товар', 'к-сть', 'к-сть2', 'сума', 'статус', 'ключі/дані', 'нотатка', 'оплачено', 'видано', 'оплата'];
async function sheetOrders(ids, email) {
  const url = cfg.get('REVIEW_URL');
  // Вмикається лише після того, як у боті автовидачі є обробник crm_order (інакше запит падає Вадиму як «нове замовлення»)
  if (cfg.get('ORDERS_LOOKUP') !== '1' || !url || (!ids.length && !email)) return [];
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow',
      body: JSON.stringify({ t: 'crm_order', nonce: require('./nonce').issue(), ids, email }) });
    const j = JSON.parse(await r.text());
    return (j.rows || []).slice(0, 8).map(r => { const v = Array.isArray(r) ? r : (r.v || []); return v.slice(0, COLS.length).map((x, i) => x === '' || x == null ? null : `${COLS[i]}: ${String(x).slice(0, 300)}`).filter(Boolean).join('; ')
      + (r.products ? `; товари: ${r.products}` : ''); });
  } catch (e) { console.error('[orders]', e.message); return []; }
}

async function draft(convId) {
  const { conv, cl, orders, msgs } = context(convId);
  if (!msgs.length || msgs[msgs.length - 1].direction !== 'in' || conv.ignored) return;
  const card = cl ? `Клієнт: ${cl.name || '-'}, тел. ${cl.phone || '-'}, пошта ${cl.email || '-'}, статус «${cl.status}». Нотатки: ${cl.notes || '-'}. Поля: ${cl.fields}` : 'Клієнт невідомий';
  const ids = [...new Set(msgs.map(m => [...(m.text || '').matchAll(/(?:№|#|Замовлення|замовлення|заказ)\s*[#№]?\s*(\d{3,6})/g)].map(x => x[1])).flat())].slice(-5);
  const sheet = await sheetOrders(ids, cl && cl.email);
  const files = db.prepare(`SELECT meta FROM messages WHERE conv_id=? AND direction='in' AND meta LIKE '%files%' ORDER BY ts DESC LIMIT 6`).all(convId)
    .flatMap(m => { try { return JSON.parse(m.meta).files || []; } catch { return []; } }).filter(f => fs.existsSync(f)).slice(0, 4);
  const ord0 = orders.length ? orders.map(o => `${o.shop} №${o.number}: ${o.product || ''} ${o.amount ?? ''} грн, ${o.status || ''}, ${new Date(o.created_at).toLocaleDateString('uk')}`).join('\n') : '';
  const ord = ord0 + (sheet.length ? '\nЗ таблиці бота автовидачі:\n' + sheet.join('\n') : '');
  const chat = msgs.map(m => `${m.direction === 'in' ? 'КЛІЄНТ' : 'МИ'} (${new Date(m.ts).toLocaleString('uk', { timeZone: 'Europe/Kyiv' })}): ${m.text}`).join('\n');

  const system = 'Ти - Роман, підтримка інтернет-магазину ліцензійних ключів Smart Keys (smart-keys.com.ua, buykey.com.ua). ' +
    'Готуєш чернетку відповіді клієнту; її перегляне власник Вадим перед відправкою. ' +
    'Поверни ЛИШЕ текст відповіді клієнту, без лапок і пояснень. Ніколи не пиши клієнту про CRM, таблиці чи «не знаходимо замовлення», не проси номер замовлення, якщо він є в темі листа чи листуванні, і не пиши, що скріншот не дійшов, якщо фото є нижче. Якщо даних про замовлення бракує - відповідай по суті, а прогалину опиши лише в рядку для Вадима. Якщо треба щось сказати Вадиму (не впевнений у факті, потрібна його дія), ' +
    'додай після тексту рядок, що починається з «ДЛЯ ВАДИМА:». Якщо відповідати не треба (клієнт подякував, попрощався) - поверни лише «-». ' +
    'Якщо в останніх повідомленнях клієнт пише щось схоже на відгук (будь-що позитивне про покупку, ключ, швидкість чи підтримку, навіть коротке «дякую, все працює» чи «дякую, ключ підійшов»; не додавай лише для голого «дякую» чи емодзі без слів), ' +
    'додай в самому кінці окремий рядок «ВІДГУК: <слова клієнта як є, без привітання, підпису і цитат листа, мовою клієнта>». Відгук додавай і тоді, коли відповідь «-».\n\n' + knowledge();
  const grp = String(conv.external_id).startsWith('-') ? 'УВАГА: це робоча група Telegram з маркетологом Дімою (Google Ads), а не клієнт. Відповідай коротко від Романа, фактами й цифрами, без підпису; змін у рекламі, бюджетів і стратегій не погоджуй - рішення за Вадимом. Рядок ВІДГУК тут не додавай.\n' : '';
  const user = grp + `Канал: ${LABEL[conv.channel]}\n${card}\nЗамовлення:\n${ord}\n\nЛистування:\n${chat}\n\nНапиши відповідь на останні повідомлення клієнта.${files.length ? '\n\nФото/скріншоти від клієнта (переглянь кожне інструментом Read перед відповіддю):\n' + files.join('\n') : ''}`;
  let text = (mode === 'cli' ? await viaCli(system, user) : await viaApi(system, user)).trim();
  const rv = text.match(/\n?ВІДГУК:\s*([\s\S]+)$/);
  if (rv) { text = text.slice(0, rv.index).trim(); await review(convId, rv[1].trim()).catch(e => console.error('[review]', e.message)); }
  // Відповідати не треба (подякував тощо) - не нагадувати про цей чат до нового повідомлення
  if (!text || text === '-') { db.prepare('UPDATE conversations SET alerted_at=?, unread=0 WHERE id=?').run(9e15, convId); hub.bus.emit('update', { convId }); return; }
  const lastIn = db.prepare(`SELECT id FROM messages WHERE conv_id=? AND direction='in' ORDER BY ts DESC LIMIT 1`).get(convId);
  db.prepare(`UPDATE drafts SET status='old' WHERE conv_id=? AND status='new'`).run(convId);
  const r = db.prepare('INSERT INTO drafts (conv_id,text,created_at,for_msg_id) VALUES (?,?,?,?)').run(convId, text, Date.now(), lastIn?.id);
  hub.bus.emit('update', { convId });
  await require('./crmbot').offerDraft(r.lastInsertRowid);
}

function start() {
  if (cfg.get('CLAUDE_CODE_OAUTH_TOKEN')) mode = 'cli';
  else if (process.env.ANTHROPIC_API_KEY) { mode = 'api'; client = new (require('@anthropic-ai/sdk'))(); }
  else return console.log('[claude] немає CLAUDE_CODE_OAUTH_TOKEN - чернетки вимкнено');
  // чекаємо 40 с тиші: клієнти часто пишуть кількома повідомленнями
  hub.bus.on('incoming', ({ convId, live }) => {
    if (!live) return;
    clearTimeout(timers.get(convId));
    timers.set(convId, setTimeout(() => draft(convId).catch(e => console.error('[claude]', e.message)), Number(process.env.DRAFT_DELAY_SEC || 40) * 1000));
  });
  hub.bus.on('outgoing', ({ convId }) => clearTimeout(timers.get(convId)));
  console.log('[claude] чернетки увімкнено, режим', mode);
}

// Текст чернетки без примітки для Вадима
const clientPart = t => t.split(/\n*ДЛЯ ВАДИМА:/)[0].trim();
const status = () => ({ mode });
module.exports = { start, draft, clientPart, status, sheetOrders };
