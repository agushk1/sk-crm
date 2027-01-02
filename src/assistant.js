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

function context(convId, before) {
  const conv = db.prepare('SELECT * FROM conversations WHERE id=?').get(convId);
  const cl = conv.client_id ? db.prepare('SELECT * FROM clients WHERE id=?').get(conv.client_id) : null;
  const orders = cl ? db.prepare('SELECT shop,number,product,amount,status,created_at FROM orders WHERE client_id=? ORDER BY created_at DESC LIMIT 15').all(cl.id) : [];
  const msgs = db.prepare('SELECT direction,text,ts,author FROM messages WHERE conv_id=? AND ts<=? ORDER BY ts DESC LIMIT 30').all(convId, before || 9e15).reverse();
  return { conv, cl, orders, msgs };
}


// Claude Code за підпискою Вадима: без API-ключа, без інструментів, лише текст
function viaCli(system, user) {
  return new Promise((resolve, reject) => {
    const dir = path.join(__dirname, '..', 'data', 'claude-run'); fs.mkdirSync(dir, { recursive: true });
    const p = spawn('claude', ['-p', '--model', cfg.get('CLAUDE_MODEL') || 'opus', '--output-format', 'text', '--append-system-prompt', system, '--allowedTools', 'Read', '--add-dir', require('./media').DIR, '--disallowedTools', 'Bash,Edit,Write,Glob,Grep,WebFetch,WebSearch,Task,NotebookEdit,TodoWrite'],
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

// Відгук клієнта словами в чаті -> сайт, на перевірку (approved=0)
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
  // Вадим 2.01: не через бот (той публікував одразу 5 зірок), а на сайт на перевірку - публікує Claude після перегляду
  if (!id) { db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(key, String(Date.now())); console.log('[review]', convId, 'без номера замовлення'); return; }
  const dom = site === 'BK' ? 'buykey.com.ua' : 'smart-keys.com.ua';
  const r = await fetch(`https://${dom}/api/review-mail`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat: 1, nonce: require('./nonce').issue(), n: id, text, author: (cl && cl.name || '').split(/\s+/)[0] }) });
  db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(key, String(Date.now()));
  console.log('[review]', convId, site, id, r.status);
}

// Замовлення з таблиці бота автовидачі (Apps Script): за номерами з листування і поштою клієнта
const COLS = ['сайт', 'номер', 'дата', 'імʼя', 'пошта', 'телефон', 'артикул', 'товар', 'к-сть', 'к-сть2', 'сума', 'статус', 'ключі/дані', 'нотатка', 'оплачено', 'видано', 'оплата'];
async function sheetRows(ids, email, phone) {
  const url = cfg.get('REVIEW_URL');
  // Вмикається лише після того, як у боті автовидачі є обробник crm_order (інакше запит падає Вадиму як «нове замовлення»)
  if (cfg.get('ORDERS_LOOKUP') !== '1' || !url || (!ids.length && !email && !phone)) return [];
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow',
      body: JSON.stringify({ t: 'crm_order', nonce: require('./nonce').issue(), ids, email, phone: phone ? String(phone).replace(/\D/g, '').slice(-9) : '' }) });
    const j = JSON.parse(await r.text());
    return (j.rows || []).slice(0, 8).map(r => ({ v: Array.isArray(r) ? r : (r.v || []), products: r.products || '' }));
  } catch (e) { console.error('[orders]', e.message); return []; }
}
const rowLine = r => r.v.slice(0, COLS.length).map((x, i) => x === '' || x == null ? null : `${COLS[i]}: ${String(x).slice(0, 300)}`).filter(Boolean).join('; ') + (r.products ? `; товари: ${r.products}` : '');
async function sheetOrders(ids, email, phone) { return (await sheetRows(ids, email, phone)).map(rowLine); }

// Знайдені в таблиці замовлення - в картку клієнта (панель «Замовлення»), порожні пошта/телефон клієнта - з замовлення
function linkOrders(cl, rows) {
  if (!cl || !rows.length) return;
  const dt = s => { const m = /(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})/.exec(String(s || '')); return m ? new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00+02:00`).getTime() : Date.now(); };
  for (const { v, products } of rows) {
    const status = v[15] ? 'видано' : v[14] ? 'оплачено' : (v[11] || '');
    db.prepare(`INSERT INTO orders (client_id,shop,number,product,amount,status,email,phone,name,created_at,raw) VALUES (?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(shop,number) DO UPDATE SET client_id=excluded.client_id, product=excluded.product, amount=excluded.amount, status=excluded.status, raw=excluded.raw`)
      .run(cl.id, String(v[0] || 'SK'), String(v[1]), products || String(v[7] || ''), Number(v[10]) || null, status, v[4] || null, v[5] ? String(v[5]) : null, v[3] || null, dt(v[2]), JSON.stringify(v.slice(0, 12)));
  }
  // Пошту/телефон беремо із замовлень лише якщо всі знайдені рядки одного покупця (інакше це, напр., чат постачальника з чужими номерами)
  if (new Set(rows.map(r => String(r.v[4] || '').trim().toLowerCase()).filter(Boolean)).size !== 1) { hub.bus.emit('update', {}); return; }
  const o = rows[rows.length - 1].v;
  if (!cl.email && o[4]) db.prepare('UPDATE clients SET email=? WHERE id=?').run(hub.normEmail(o[4]), cl.id);
  if (!cl.phone && o[5]) db.prepare('UPDATE clients SET phone=? WHERE id=?').run(hub.normPhone(String(o[5])), cl.id);
  require('./clients').dedupe(cl.id); // та сама пошта/телефон у іншому каналі - одна картка
  hub.bus.emit('update', {});
}

// «Веде Claude»: відповідь іде клієнту одразу, Вадиму - копія в бот
// Людський темп (Вадим 30.12): перша відповідь до 3 хв (не миттєво, залежно від довжини), між повідомленнями - пауза за довжиною.
// Коди підтвердження - без затримки (живуть ~10 хв).
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function humanWait(conv, body) {
  if (/(код|code|cid|підтвердження)/i.test(body) && /\b\d{4,8}\b/.test(body)) return true;
  const lastIn = db.prepare(`SELECT id, ts FROM messages WHERE conv_id=? AND direction='in' ORDER BY ts DESC LIMIT 1`).get(conv.id);
  if (!lastIn) return true;
  // ~20-40 с «прочитати й подумати» + час набору першого повідомлення (останні його секунди - з «друкує...»), разом не більше 2:50
  const lines = body.split('\n'), k = lines.findIndex(l => require('./crmbot').CMD.test(l.trim()));
  const first = (k > 0 ? lines.slice(0, k) : lines).join('\n');
  const typing = require('./crmbot').typingMs(first);
  // Розмова вже йде (наша відповідь за 10 хв) - без паузи «прочитати», лише час набору (Вадим 01.01: далі до 1 хв)
  const active = db.prepare(`SELECT 1 FROM messages WHERE conv_id=? AND direction='out' AND ts>?`).get(conv.id, Date.now() - 10 * 60e3);
  const target = Math.min(170e3, (active ? 3e3 + Math.random() * 5e3 : 20e3 + Math.random() * 20e3) + typing);
  const wait = target - (Date.now() - lastIn.ts);
  if (wait > typing) await sleep(wait - typing);
  if (wait > 0) await hub.typeFor(conv.id, Math.min(wait, typing));
  // Поки чекали: хтось уже відповів або клієнт дописав (на нове повідомлення буде нова відповідь) - не надсилати цю
  const last = db.prepare("SELECT id, direction FROM messages WHERE conv_id=? AND IFNULL(author,'') <> ? ORDER BY ts DESC LIMIT 1").get(conv.id, HOLD_AUTHOR);
  return last && last.direction === 'in' && last.id === lastIn.id;
}
async function autoSend(conv, text, finished) {
  const bot = require('./crmbot');
  const note = (text.split(/\n*ДЛЯ ВАДИМА:/)[1] || '').trim();
  const body = clientPart(text);
  if (body && body !== '-' && !(await humanWait(conv, body))) return false;
  if (body && body !== '-') {
    try { await bot.sendParts(conv.id, body, 'Claude (веде сам)', { human: true }); }
    catch (e) { await bot.notify(`${bot.head(conv.id)}\n\nClaude не зміг надіслати: ${e.message}\nТекст:\n${body}`); return false; }
  } else db.prepare('UPDATE conversations SET last_out_at=MAX(IFNULL(last_out_at,0),IFNULL(last_in_at,0)), alerted_at=NULL, unread=0 WHERE id=?').run(conv.id);
  if (finished) db.prepare('UPDATE conversations SET autopilot=0 WHERE id=?').run(conv.id);
  hub.bus.emit('update', { convId: conv.id });
  const msg = [body && body !== '-' ? `Claude відповів:\n${body}` : '', note ? `Потрібна твоя дія:\n${note}` : '', finished ? 'Питання вирішено - Claude більше не веде цю розмову.' : ''].filter(Boolean).join('\n\n');
  // Копії автовідповідей - без звуку; зі звуком лише коли потрібна дія Вадима (Вадим 01.01: писати, коли треба допомога)
  if (msg) await bot.notify(`${note ? '🙋' : '🤖'} ${bot.head(conv.id)}\n\n${msg}`, note ? {} : { disable_notification: true });
  return true;
}

// Номери замовлень у тексті: «№2886», «Замовлення N2886», «заказ #3101», «order 3101» або просто «3062»
const orderIds = t => [...[...String(t || '').matchAll(/(?:№|#|замовлення|заказ|order)\s*(?:[#№]|no\.?|n)?\s*(\d{3,6})/gi)].map(x => x[1]), ...(/^\s*№?\s*(\d{4,5})\s*$/.exec(t || '') || []).slice(1)];
function linkFinance(cl, ids) { if (cl) for (const n of ids) { const o = db.prepare('SELECT id FROM orders WHERE number=? AND client_id IS NULL').all(String(n)); if (o.length === 1) db.prepare('UPDATE orders SET client_id=? WHERE id=?').run(cl.id, o[0].id); } }
async function draft(convId, opt = {}) {
  const { conv, cl, orders, msgs } = context(convId, opt.dry ? opt.before : 0);
  const realMsgs = msgs.filter(m => m.author !== HOLD_AUTHOR);
  if (!opt.dry && (!realMsgs.length || realMsgs[realMsgs.length - 1].direction !== 'in' || conv.ignored)) return;
  const card = cl ? `${require('./clients').purchases(cl.id)}. Клієнт: ${cl.name || '-'}, тел. ${cl.phone || '-'}, пошта ${cl.email || '-'}, статус «${cl.status}». Нотатки: ${cl.notes || '-'}. Поля: ${cl.fields}` : 'Клієнт невідомий';
  const ids = [...new Set(msgs.map(m => orderIds(m.text)).flat())].slice(-5);
  const mailIds = msgs.map(m => (m.text || '').match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || []).flat();
  const rows = opt.rows || await sheetRows([...new Set([...ids, ...(opt.ids || [])])], opt.email || (cl && cl.email) || mailIds[mailIds.length - 1], (cl && cl.phone) || opt.phone);
  if (!opt.dry) linkOrders(cl, rows);
  if (!opt.dry) linkFinance(cl, ids);
  const sheet = rows.map(rowLine);
  const files = db.prepare(`SELECT meta FROM messages WHERE conv_id=? AND direction='in' AND meta LIKE '%files%' ORDER BY ts DESC LIMIT 6`).all(convId)
    .flatMap(m => { try { return JSON.parse(m.meta).files || []; } catch { return []; } }).filter(f => fs.existsSync(f) && /\.(png|jpe?g|gif|webp|pdf)$/i.test(f)).slice(0, 4);
  const ord0 = orders.length ? orders.map(o => `${o.shop} №${o.number}: ${o.product || ''} ${o.amount ?? ''} грн, ${o.status || ''}, ${new Date(o.created_at).toLocaleDateString('uk')}`).join('\n') : '';
  const ord = ord0 + (sheet.length ? '\nЗ таблиці бота автовидачі:\n' + sheet.join('\n') : '');
  const chat = msgs.map(m => `${m.direction === 'in' ? 'КЛІЄНТ' : 'МИ'} (${new Date(m.ts).toLocaleString('uk', { timeZone: 'Europe/Kyiv' })}): ${m.text}`).join('\n');

  const keys = ['OFFICE_KEY_2024', 'OFFICE_KEY_2021'].filter(k => cfg.get(k)).map(k => `${k === 'OFFICE_KEY_2024' ? 'Office 2024 Pro Plus' : 'Office 2021 Pro Plus'}: ${cfg.get(k)}`);
  const system = 'Ти - Роман, живий консультант підтримки інтернет-магазину ліцензійних ключів Smart Keys (smart-keys.com.ua, buykey.com.ua). ' +
    'Готуєш чернетку відповіді; власник Вадим натисне «Надіслати» і вона піде клієнту як є. Тому пиши так, як написав би досвідчений Вадим: ' +
    'коротко, по-людськи, з готовим рішенням, а не з розпитуванням. Поверни ЛИШЕ текст для клієнта, без лапок і пояснень.\n' +
    'ТИ - Роман, чоловік: про себе лише в чоловічому роді («зрозумів», «перевірив»), ніколи «зрозуміла/рада». ' +
    'ТОН (Вадим 30.12: «не прям френдлі»): тепло, живо, як уважний продавець, який радий клієнту, а не інструкція. Не пиши «дякуємо, що знову до нас/завітали». ' +
    'Клієнт уже купував у нас (рядок «Покупки») понад 7 днів тому, і в розмові НЕМАЄ скарги, повернення чи проблеми - один раз за розмову, мимохідь, спитай, як працює попередня покупка (напр. «До речі, як там Office, все працює?»), щоб людина бачила, що ми її пам\'ятаємо. Не питай повторно і не питай, якщо клієнт прийшов з проблемою. ' +
    'Хоче купити - ОДРАЗУ в першій відповіді дай пряме посилання на потрібний товар і ціну з блоку «Товари на сайті» (не головну сторінку, не «знайдіть на сайті»). ' +
    '«Якщо щось буде незрозуміло - пишіть» - не частіше одного разу за розмову. Побажання гарного дня/вечора - лише коли розмова справді завершується (подякував, все працює, попрощався), не посеред розмови. ' +
    'На «ок, зараз оформлю» - коротко й тепло, напр.: «Чудово, чекаю». Строк видачі («за кілька хвилин», «одразу») НЕ обіцяй, якщо блок «Наявність» не підтверджує, що товар є і видається автоматично - тоді просто «після оплати надішлемо на пошту». Товар позначено в «Наявності» як закінчений - ПЕРЕДАТИ ВАДИМУ.\n' +
    'Смайли-емодзі в тексті НЕ став. Дужку «)» в кінці дружньої фрази можна, як Вадим (не в кожному повідомленні і не в проблемних ситуаціях). ' +
    'Можна поставити реакцію на повідомлення клієнта (напр. на «дякую», «оплатив», «все працює») - окремим рядком у самому кінці «РЕАКЦІЯ: 👍» (лише 👍, ❤, 🙏, 🔥), не частіше разу на кілька повідомлень.\n' +
    'ВІДСТУПИ (Вадим 31.12: «відступи, а не слитно», «злилось»): у месенджерах ОДНА думка або ОДИН крок = один абзац (1-2 короткі речення), між абзацами ПОРОЖНІЙ рядок; усе йде ОДНИМ повідомленням, але кілька думок ніколи не зливаються в один абзац. Логін, пароль, ключ, посилання - окремим абзацом. Не більше 3-4 абзаців. Ніколи не пиши суцільною стіною тексту.\n' +
    'Формат: у Telegram/WhatsApp/Viber - кілька коротких абзаців через порожній рядок (кожен абзац піде окремим повідомленням), без підпису, без канцеляриту. ' +
    'Пошта - звертання на початку і підпис «З повагою,\nРоман Smart Keys».\n' +
    'Рядок «ДЛЯ ВАДИМА: ...» в кінці - лише коли потрібна його дія або ти не впевнений (1-2 речення, по суті). ' +
    'Клієнт подякував, написав «працює», «все вийшло», «ок» чи попрощався - ЗАВЖДИ відповідай коротко (Вадим 29.12), напр.: «Дякуємо вам! Гарного та тихого дня» «Супер) Гарного та тихого дня», «Чудово, дякую) Гарного дня». НЕ пиши «Радий, що все вийшло/запрацювало», «Радий допомогти» (Вадим 02.01: не подобається) і НЕ переказуй клієнту те, що він сам щойно написав («Office активовано, все працює»). Формулювання міняй, не пиши всім однаково. Одним повідомленням, без смайлів, без нових пропозицій. ' +
    '«-» замість відповіді - лише коли це постачальник, спам, службовий лист, або ми вже побажали гарного дня, а клієнт просто відповів «і вам»/емодзі. ' +
    'Уважно переглянь кожне фото/PDF клієнта (квитанції, листи, помилки, сторінки замовлення) і дій за тим, що там видно: код помилки - дай готове рішення; квитанція чи сторінка замовлення - відповідай про це замовлення. ' +
    'Якщо з фото чи тексту видно номер замовлення, пошту, телефон або суму й час оплати, яких немає в блоці «Замовлення» - додай в самому кінці рядок «ДАНІ: замовлення N; пошта X; телефон Y; оплата СУМА ДД.ММ.РРРР ГГ:ХХ» (лише те, що бачиш). ' +
    'Рядок «ВІДГУК: <слова клієнта як є>» в самому кінці - лише якщо клієнт написав щось позитивне про покупку чи підтримку словами (не голе «дякую» чи емодзі); якщо відгуку немає - рядка ВІДГУК не пиши взагалі.\n' +
    (keys.length ? 'Актуальні СПІЛЬНІ ключі для заміни, коли старий вичерпав ліміт або заблокований (давати одразу, без питань): ' + keys.join('; ') + '\n' : '') +
    (cfg.get('STOCK_NOTE') ? 'Наявність зараз: ' + cfg.get('STOCK_NOTE') + '\n' : '') +
    '\n' + knowledge();
  const autoAll = !conv.autopilot && (opt.dry ? !!opt.auto : autoAllowed(conv, msgs));
  const handoff = autoAll ? 'РЕЖИМ АВТОВІДПОВІДІ (Вадим 30.12): твій текст піде клієнту ОДРАЗУ, без перегляду. ' +
    'ПЕРЕДАЙ ВАДИМУ (першим рядком «ПЕРЕДАТИ ВАДИМУ: <причина кількома словами>», далі звичайна чернетка) лише те, що вирішує тільки він: повернення грошей або номер картки; закупка, товару немає в наявності; опт, знижка, торг, ціна не з сайту. ' +
    'ПЕРЕДАЙ ПІДТРИМЦІ (першим рядком «ПЕРЕДАТИ: <причина>», далі чернетка) - клієнт просить замінити ключ на інший тип (напр. Office «корпоративний/LTSC/volume», хоче Retail - не сперечайся, команд не давай, повернення не пропонуй); складне чи нестандартне, де треба перевірити замовлення, видати чи замінити ключ, якого немає в блоці спільних ключів, розібрати незвичну помилку; скарга, конфлікт, клієнт злий; підписка/спільний акаунт перестав працювати; ти не впевнений у фактах. ' +
    'Інакше (активація, де ключ, як встановити, ціни з сайту, коди, подяки, звичайні питання) - відповідай сам. ' +
    'ФОРМА: одна коротка відповідь (2-3 речення) на останнє повідомлення клієнта і ЛИШЕ ОДИН наступний крок. Не давай кілька варіантів наперед, не повторюй уже сказане. Команда - окремим рядком.\n' : '';
  const auto = conv.autopilot && !opt.dry ? 'РЕЖИМ «ВЕДЕ CLAUDE»: Вадим доручив тобі вести цю розмову самому - твій текст піде клієнту ОДРАЗУ, без перегляду. Веди клієнта до результату максимально швидко: конкретні кроки, команди, рішення. ' +
    'Не обіцяй того, що може зробити лише Вадим (новий ключ, якого немає в блоці спільних ключів, повернення, знижку, ціну, якої не знаєш) - напиши клієнту «Зараз перевірю і повернуся», а в «ДЛЯ ВАДИМА» - яка дія потрібна. ' +
    'ФОРМА: одна коротка відповідь (2-3 речення) на останнє повідомлення клієнта і ЛИШЕ ОДИН наступний крок, потім чекай його відповіді. Не давай кілька варіантів чи запасних планів наперед, не повторюй уже сказане, не пиши «я тут», «не хвилюйтеся». Команда - окремим рядком. ' +
    'Якщо за 2-3 спроби крок не виходить або клієнт розгубився - не ганяй його далі: напиши, що зараз підготуєш простіший варіант, і в «ДЛЯ ВАДИМА» опиши ситуацію. ' +
    'Коли клієнт підтвердив, що все працює, і питань більше немає - коротко подякуй і побажай гарного та тихого дня, а окремим рядком «ГОТОВО».\n' : '';
  const grp = String(conv.external_id).startsWith('-') ? 'УВАГА: це робоча група Telegram з маркетологом Дімою (Google Ads), а не клієнт. Відповідай коротко від Романа, фактами й цифрами, без підпису; змін у рекламі, бюджетів і стратегій не погоджуй - рішення за Вадимом. Рядок ВІДГУК тут не додавай.\n' : '';
  const goods = await require('./catalog').match(msgs.slice(-8).map(m => m.text).join('\n') + ' ' + orders.map(o => o.product || '').join(' ')).catch(() => []);
  // Уже побажали гарного дня/свят нещодавно - вдруге не повторювати (31.12: двічі за 5 хв однаково)
  const wished = msgs.some(m => m.direction === 'out' && m.ts > Date.now() - 6 * 3600e3 && /гарного|тихого (дня|вечора|ночі)|з наступаючим|з новим роком/i.test(m.text || ''));
  const noRepeat = wished ? 'Ми ВЖЕ побажали клієнту гарного дня/свят у цій розмові - НЕ повторюй побажання. На подяку - коротко, напр. «Будь ласка)» або «Звертайтесь)».\n' : '';
  const greeted = msgs.some(m => m.direction === 'out' && m.ts > Date.now() - 3 * 3600e3);
  const noGreet = greeted ? 'Ми вже спілкуємось у цій розмові - НЕ вітайся знову («Доброго дня!», «Вітаю!»), одразу по суті.\n' : '';
  const hi = autoAll && !opt.dry ? handedInfo(convId, msgs) : (opt.dry && opt.auto ? handedInfo(convId, msgs) : null);
  const overTxt = opt.overdue && hi && hi.kind !== 'handoff_vadym' ? `ПІДТРИМКА НЕ ВІДПОВІЛА КЛІЄНТУ ВЖЕ ${opt.overdue} ХВ (розмову передали: ${hi.reason || '-'}). Клієнт не має чекати. Якщо можеш відповісти сам за знаннями й правилами (інструкція, крок, уточнення, типова помилка з розділу ситуацій) - відповідай по суті, одним кроком, не суперечачи тому, що вже написано вище. ` +
    'Якщо без людини справді не обійтися (ключ треба видати/замінити, а спільного ключа в блоці немає; перевірити оплату чи замовлення, якого не видно) - «ПЕРЕДАТИ: <що саме треба>». Гроші, закупки, опт, знижки - як і раніше, «ПЕРЕДАТИ ВАДИМУ».\n' : '';
  const handedTxt = overTxt ? overTxt : hi ? `ЦЮ РОЗМОВУ ЗАРАЗ ВЕДЕ ${hi.kind === 'handoff_vadym' ? 'ВАДИМ' : 'ПІДТРИМКА'} (причина: ${hi.reason || '-'}). Відповідай сам ЛИШЕ на просте, де відповідь очевидна з листування: подяка, привітання, коротке уточнення, на яке вже є відповідь вище. ` +
    'Якщо клієнт просто чекає або підтверджує («ок», «добре», «чекаю», «зрозумів») і відповідь по суті ще за нами - поверни «-». Усе, що стосується самої проблеми (нове фото, помилка, дані, питання по суті), - знову «ПЕРЕДАТИ: <коротко що нового>», сам по суті не відповідай і не суперечь тому, що вже написала підтримка.\n' : '';
  // Пошту веде гілка підтримки (Вадим 01.01: «візьми спілкування на пошті під свій контроль») - чернетка їй, Вадиму лише його питання
  // + розмови з винятків автовідповіді (AUTO_EXCLUDE): чернетка теж гілці підтримки, не Вадиму (01.01 Ілля 218 - «ключ не приймає» пішов Вадиму)
  const inList = (k, v) => String(cfg.get(k) || '').split(',').map(x => x.trim()).includes(String(v));
  const excluded = conv.channel !== 'email' && !String(conv.external_id).startsWith('-') && (inList('AUTO_EXCLUDE', conv.id) || (conv.client_id && inList('AUTO_EXCLUDE_CLIENTS', conv.client_id)));
  const mailSup = !conv.autopilot && !autoAll && cfg.get('AUTO_REPLY') === '1' && !conv.ignored && !inList('DRAFT_TO_VADYM', conv.id) &&
    (conv.channel === 'email' ? cfg.get('MAIL_TO_SUPPORT') === '1' : excluded);
  const mailTxt = mailSup ? 'ЦЮ ЧЕРНЕТКУ перегляне і надішле підтримка (не Вадим). Якщо питання вирішує ЛИШЕ Вадим (повернення грошей або номер картки, закупка, товару немає, опт, знижка, торг) - першим рядком «ПЕРЕДАТИ ВАДИМУ: <причина кількома словами>», далі чернетка. Усе інше (заміна ключа, що не активується, Retail, питання до покупки, помилки, скарги) - НЕ Вадиму: без префікса або «ПЕРЕДАТИ: <причина>». Розсилка, лист сервісу, бота автовидачі чи постачальника, не клієнт - «-».\n' : '';
  // Різні фінальні фрази, щоб не писати всім однаково (Вадим 02.01)
  const BYE = ['Супер) Гарного та тихого дня', 'Чудово, дякую) Гарного дня', 'Дякуємо вам! Гарного та тихого дня', 'Клас) Гарного та спокійного дня', 'Дякую) Звертайтесь, якщо що'];
  const byeTxt = `Якщо клієнт лише дякує, пише що все працює чи прощається - цього разу відповідай у дусі: «${BYE[Math.floor(Math.random() * BYE.length)]}» (під час доби - вечора/ночі).\n`;
  const user = auto + handoff + handedTxt + mailTxt + byeTxt + noRepeat + noGreet + grp + `Канал: ${LABEL[conv.channel]}\n${card}\nЗамовлення:\n${ord}\n${goods.length ? '\nТовари на сайті, що стосуються розмови (давай пряме посилання саме звідси):\n' + goods.join('\n') + '\n' : ''}\nЛистування:\n${chat}\n\nНапиши відповідь на останні повідомлення клієнта.${files.length ? '\n\nФото/скріншоти від клієнта (переглянь кожне інструментом Read перед відповіддю):\n' + files.join('\n') : ''}`;
  let text = (mode === 'cli' ? await viaCli(system, user) : await viaApi(system, user)).trim();
  const dm = text.match(/\n?ДАНІ:\s*([^\n]*)/);
  if (dm) {
    text = (text.slice(0, dm.index) + text.slice(dm.index + dm[0].length)).trim();
    const d = dm[1], nid = [...d.matchAll(/замовлення\s*[№#]?\s*(\d{3,6})/gi)].map(x => x[1]);
    const em = (d.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [])[0], ph = ((d.match(/телефон\s*([+\d][\d\s()-]{8,})/i) || [])[1] || '').replace(/\D/g, '');
    // Нові дані з фото - знайти замовлення і переписати чернетку вже з ним (один раз)
    if (!opt.second && (nid.some(x => !ids.includes(x)) || (em && !(cl && cl.email)) || (ph && !(cl && cl.phone)))) {
      const more = await sheetRows(nid, em, ph);
      if (more.length) return draft(convId, { ...opt, second: true, rows: more });
    }
  }
  text = text.replace(/\n*ВІДГУК:\s*$/, '').trim();
  const rm = text.match(/\n?\s*РЕАКЦІЯ:\s*(👍|❤️?|🙏|🔥)\s*$/);
  if (rm) text = text.slice(0, rm.index).trim();
  let pmMail = null;
  if (mailSup) { pmMail = text.match(/^\s*ПЕРЕДАТИ(\s+ВАДИМУ)?:?\s*([^\n]*)\n*/); if (pmMail) { text = text.slice(pmMail[0].length).trim(); pmMail.vadym = !!pmMail[1]; pmMail.reason = (opt.overdue ? `ПРОСТРОЧЕНО ${opt.overdue} хв: ` : '') + pmMail[2]; } }
  const pm = autoAll && text.match(/^\s*ПЕРЕДАТИ(\s+ВАДИМУ)?:?\s*([^\n]*)\n*/);
  if (pm) { text = text.slice(pm[0].length).trim(); pm.vadym = !!pm[1]; pm.reason = (opt.overdue ? `ПРОСТРОЧЕНО ${opt.overdue} хв: ` : '') + pm[2]; }
  if (rm && !opt.dry && (conv.autopilot || (autoAll && !pm))) react(convId, rm[1]).catch(e => console.error('[react]', e.message));
  if (opt.dry && mailSup) return (pmMail && pmMail.vadym ? `[ПОШТА -> ВАДИМУ: ${pmMail.reason}]\n` : '[ПОШТА -> ПІДТРИМЦІ]\n') + text;
  if (opt.dry) return autoAll ? (pm ? `[ПЕРЕДАТИ ${pm.vadym ? 'ВАДИМУ' : 'ПІДТРИМЦІ'}: ${pm.reason}]\n` : '[АВТО]\n') + text : text;
  const rv = text.match(/\n?ВІДГУК:\s*([\s\S]+)$/);
  if (rv) { text = text.slice(0, rv.index).trim(); await review(convId, rv[1].trim()).catch(e => console.error('[review]', e.message)); }
  const finished = /(^|\n)\s*ГОТОВО\s*$/.test(text);
  text = text.replace(/\n?\s*ГОТОВО\s*$/, '').trim();
  if (conv.autopilot && !opt.dry) return autoSend(conv, text, finished);
  if (autoAll && !pm) {
    // Поки думали, хтось уже відповів - не дублювати
    const last = db.prepare("SELECT direction FROM messages WHERE conv_id=? AND IFNULL(author,'') <> ? ORDER BY ts DESC LIMIT 1").get(convId, HOLD_AUTHOR);
    if (last && last.direction !== 'in') return;
    // у журнал - лише справді надіслане (поки чекали, клієнт міг дописати - тоді відповідає наступна чернетка)
    if (await autoSend(conv, text, false)) autoLog(convId, 'auto', '', clientPart(text));
    return;
  }
  if (autoAll && pm) { autoLog(convId, pm.vadym ? 'handoff_vadym' : 'handoff', pm.reason, clientPart(text)); holdMsg(conv).catch(e => console.error('[hold]', e.message)); }
  // Відповідати не треба (подякував тощо) - не нагадувати про цей чат до нового повідомлення
  if (!text || text === '-') { db.prepare('UPDATE conversations SET last_out_at=MAX(IFNULL(last_out_at,0),IFNULL(last_in_at,0)), alerted_at=NULL, unread=0 WHERE id=?').run(convId); hub.bus.emit('update', { convId }); return; }
  const lastIn = db.prepare(`SELECT id FROM messages WHERE conv_id=? AND direction='in' ORDER BY ts DESC LIMIT 1`).get(convId);
  db.prepare(`UPDATE drafts SET status='old' WHERE conv_id=? AND status='new'`).run(convId);
  const r = db.prepare('INSERT INTO drafts (conv_id,text,created_at,for_msg_id) VALUES (?,?,?,?)').run(convId, text, Date.now(), lastIn?.id);
  hub.bus.emit('update', { convId });
  if (mailSup) {
    const v = pmMail && pmMail.vadym;
    autoLog(convId, v ? 'handoff_vadym' : 'handoff', v ? pmMail.reason : `лист${pmMail && pmMail.reason ? ': ' + pmMail.reason : ''}`, clientPart(text));
    if (!v) return;
    await require('./crmbot').offerDraft(r.lastInsertRowid);
    await require('./crmbot').notify(`🙋 Потрібен ти: ${require('./crmbot').head(convId)}\nПричина: ${pmMail.reason || '-'}. Чернетка вище.`).catch(() => {});
    return;
  }
  // Складне (не гроші/закупки) - веде гілка підтримки Claude, Вадиму не сигналимо (Вадим 30.12: «там же треба ти»).
  // Вона бере такі чати з GET /api/agent/handoffs; якщо за 30 хв ніхто не відповів - звичайне зведення Вадиму.
  if (autoAll && pm && !pm.vadym) return;
  // Розмову вже передано підтримці (напр. форма гарантії) - чернетка лише для неї, Вадиму в бот не шлемо
  if (cfg.get('AUTO_REPLY') === '1' && db.prepare(`SELECT 1 FROM auto_log WHERE conv_id=? AND kind='handoff' AND ts>?`).get(convId, Date.now() - 6 * 3600e3)) return;
  await require('./crmbot').offerDraft(r.lastInsertRowid);
  if (autoAll && pm) await require('./crmbot').notify(`🙋 Потрібен ти: ${require('./crmbot').head(convId)}\nПричина: ${pm.reason || 'не впевнений'}. Чернетка вище.`).catch(() => {});
}

// Автовідповідь для всіх (cfg AUTO_REPLY=1): канали AUTO_CHANNELS, крім груп, AUTO_EXCLUDE (id розмов через кому)
// і розмов, де за останні 20 хв писали вручну з телефону (Вадим веде сам)
function autoAllowed(conv, msgs) {
  if (cfg.get('AUTO_REPLY') !== '1' || conv.ignored) return false;
  if (!String(cfg.get('AUTO_CHANNELS') || 'telegram,whatsapp,viber').split(',').includes(conv.channel)) return false;
  if (String(conv.external_id).startsWith('-')) return false;
  if (String(cfg.get('AUTO_EXCLUDE') || '').split(',').map(x => x.trim()).includes(String(conv.id))) return false;
  // Клієнт цілком (усі його канали, і нові теж) - AUTO_EXCLUDE_CLIENTS, id клієнтів через кому
  if (conv.client_id && String(cfg.get('AUTO_EXCLUDE_CLIENTS') || '').split(',').map(x => x.trim()).includes(String(conv.client_id))) return false;
  // Людина/гілка підтримки щойно писала сама (телефон, Telegram Web, «погоджено Вадимом») - 20 хв не втручатися
  // 01.01 (Вадим «5-8 ок»): пауза лише після Вадима з телефону/TG Web; після гілки підтримки і після передачі CRM не мовчить -
  // просте відповідає сама, складне знову передає (див. handedInfo у промпті)
  const manual = msgs.some(m => m.direction === 'out' && /^телефон\//.test(m.author || '') && !/^Вітаю!\s*Це Роман/.test(m.text || '') && m.ts > Date.now() - 20 * 60e3);
  return !manual;
}
const HOLD_AUTHOR = 'Claude (веде сам, перевіряє)';
// Розмову веде людина/підтримка: передача за 6 год або відповідь підтримки за 2 год
function handedInfo(convId, msgs) {
  const h = db.prepare(`SELECT kind, reason FROM auto_log WHERE conv_id=? AND kind LIKE 'handoff%' AND ts>? ORDER BY id DESC LIMIT 1`).get(convId, Date.now() - 6 * 3600e3);
  const sup = msgs.some(m => m.direction === 'out' && /^Claude \(погоджено/.test(m.author || '') && m.ts > Date.now() - 2 * 3600e3);
  return h || sup ? { kind: h ? h.kind : 'handoff', reason: h ? h.reason : 'веде підтримка' } : null;
}
// «Зараз перевірю і напишу» при передачі - одразу, але не двічі поспіль і не коли підтримка щойно писала
async function holdMsg(conv) {
  const last = db.prepare(`SELECT author, ts FROM messages WHERE conv_id=? AND direction='out' ORDER BY ts DESC LIMIT 1`).get(conv.id);
  if (last && (last.author === HOLD_AUTHOR || (/^(Claude \(погоджено|телефон\/)/.test(last.author || '') && last.ts > Date.now() - 5 * 60e3))) return;
  if (db.prepare(`SELECT 1 FROM messages WHERE conv_id=? AND author=? AND ts>?`).get(conv.id, HOLD_AUTHOR, Date.now() - 30 * 60e3)) return;
  const body = 'Хвилинку, зараз перевірю і напишу';
  if (!(await humanWait(conv, body))) return;
  await require('./crmbot').sendParts(conv.id, body, HOLD_AUTHOR, { human: true }).catch(e => console.error('[hold]', e.message));
}
// Реакція на останнє вхідне (Telegram, WhatsApp) - лише в автовідповіді/«Веде Claude»
async function react(convId, emo) {
  const conv = db.prepare('SELECT * FROM conversations WHERE id=?').get(convId);
  if (!conv || !(conv.autopilot || cfg.get('AUTO_REPLY') === '1')) return;
  const ch = hub.channels[conv.channel]; if (!ch || !ch.react) return;
  const m = db.prepare(`SELECT external_id FROM messages WHERE conv_id=? AND direction='in' AND external_id IS NOT NULL ORDER BY ts DESC LIMIT 1`).get(convId);
  if (m) await ch.react(conv, m.external_id, emo === '❤' ? '❤️' : emo);
}
function autoLog(convId, kind, reason, text) {
  try { db.prepare('INSERT INTO auto_log (conv_id,ts,kind,reason,text) VALUES (?,?,?,?,?)').run(convId, Date.now(), kind, reason || null, text || null); } catch (e) { console.error('[auto]', e.message); }
}

function start() {
  if (cfg.get('CLAUDE_CODE_OAUTH_TOKEN')) mode = 'cli';
  else if (process.env.ANTHROPIC_API_KEY) { mode = 'api'; client = new (require('@anthropic-ai/sdk'))(); }
  else return console.log('[claude] немає CLAUDE_CODE_OAUTH_TOKEN - чернетки вимкнено');
  // чекаємо 40 с тиші: клієнти часто пишуть кількома повідомленнями
  hub.bus.on('incoming', ({ convId, live }) => {
    if (!live) return;
    clearTimeout(timers.get(convId));
    const ch = (db.prepare('SELECT channel FROM conversations WHERE id=?').get(convId) || {}).channel;
    const ap = (db.prepare('SELECT autopilot FROM conversations WHERE id=?').get(convId) || {}).autopilot || (cfg.get('AUTO_REPLY') === '1' && ch !== 'email');
    timers.set(convId, setTimeout(() => draft(convId).catch(e => console.error('[claude]', e.message)), (ch === 'email' ? (ap ? 60 : 150) : ap ? 15 : Number(cfg.get('DRAFT_DELAY_SEC') || process.env.DRAFT_DELAY_SEC || 40)) * 1000));
  });
  hub.bus.on('outgoing', ({ convId, live }) => { if (live) clearTimeout(timers.get(convId)); });
  // Страховка (01.01, Ілля 218 чекав 52 хв): передача в месенджері без відповіді 5 хв - CRM пробує відповісти сама,
  // інакше повторна передача з позначкою «ПРОСТРОЧЕНО» (гілка підтримки бачить її в handoffs)
  const tried = new Map();
  setInterval(() => {
    if (cfg.get('AUTO_REPLY') !== '1') return;
    const rows = db.prepare(`SELECT DISTINCT c.id, c.last_in_at FROM auto_log a JOIN conversations c ON c.id=a.conv_id
      WHERE a.kind='handoff' AND a.ts>? AND c.channel<>'email' AND c.autopilot=0 AND c.last_in_at BETWEEN ? AND ?`).all(Date.now() - 12 * 3600e3, Date.now() - 3 * 3600e3, Date.now() - 5 * 60e3);
    for (const r of rows) {
      if (tried.get(r.id) === r.last_in_at) continue;
      const lastReal = (db.prepare(`SELECT MAX(ts) t FROM messages WHERE conv_id=? AND direction='out' AND IFNULL(author,'') <> ?`).get(r.id, HOLD_AUTHOR) || {}).t || 0;
      const last = db.prepare('SELECT direction FROM messages WHERE conv_id=? ORDER BY ts DESC LIMIT 1').get(r.id);
      if (lastReal >= r.last_in_at || !last || (last.direction !== 'in' && !db.prepare('SELECT 1 FROM messages WHERE conv_id=? AND author=? AND ts>=?').get(r.id, HOLD_AUTHOR, r.last_in_at))) { tried.set(r.id, r.last_in_at); continue; }
      tried.set(r.id, r.last_in_at);
      draft(r.id, { overdue: Math.round((Date.now() - r.last_in_at) / 60e3) }).catch(e => console.error('[overdue]', e.message));
    }
  }, 60e3);
  console.log('[claude] чернетки увімкнено, режим', mode);
}

// Текст чернетки без примітки для Вадима
const clientPart = t => t.split(/\n*ДЛЯ ВАДИМА:/)[0].trim();
const status = () => ({ mode });
module.exports = { HOLD_AUTHOR, start, draft, clientPart, status, sheetOrders, sheetRows, linkOrders, orderIds, linkFinance };
