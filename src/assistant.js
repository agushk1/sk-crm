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
    const p = spawn('claude', ['-p', '--output-format', 'text', '--append-system-prompt', system, '--disallowedTools', 'Bash,Edit,Write,Read,Glob,Grep,WebFetch,WebSearch,Task,NotebookEdit,TodoWrite'],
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

async function draft(convId) {
  const { conv, cl, orders, msgs } = context(convId);
  if (!msgs.length || msgs[msgs.length - 1].direction !== 'in' || conv.ignored) return;
  const card = cl ? `Клієнт: ${cl.name || '-'}, тел. ${cl.phone || '-'}, пошта ${cl.email || '-'}, статус «${cl.status}». Нотатки: ${cl.notes || '-'}. Поля: ${cl.fields}` : 'Клієнт невідомий';
  const ord = orders.length ? orders.map(o => `${o.shop} №${o.number}: ${o.product || ''} ${o.amount ?? ''} грн, ${o.status || ''}, ${new Date(o.created_at).toLocaleDateString('uk')}`).join('\n') : 'Замовлень у CRM немає';
  const chat = msgs.map(m => `${m.direction === 'in' ? 'КЛІЄНТ' : 'МИ'} (${new Date(m.ts).toLocaleString('uk', { timeZone: 'Europe/Kyiv' })}): ${m.text}`).join('\n');

  const system = 'Ти - Роман, підтримка інтернет-магазину ліцензійних ключів Smart Keys (smart-keys.com.ua, buykey.com.ua). ' +
    'Готуєш чернетку відповіді клієнту; її перегляне власник Вадим перед відправкою. ' +
    'Поверни ЛИШЕ текст відповіді клієнту, без лапок і пояснень. Якщо треба щось сказати Вадиму (не впевнений у факті, потрібна його дія), ' +
    'додай після тексту рядок, що починається з «ДЛЯ ВАДИМА:». Якщо відповідати не треба (клієнт подякував, попрощався) - поверни лише «-».\n\n' + knowledge();
  const user = `Канал: ${LABEL[conv.channel]}\n${card}\nЗамовлення:\n${ord}\n\nЛистування:\n${chat}\n\nНапиши відповідь на останні повідомлення клієнта.`;
  const text = (mode === 'cli' ? await viaCli(system, user) : await viaApi(system, user)).trim();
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
module.exports = { start, draft, clientPart, status };
