// Відправка у Viber через Viber Desktop на віртуальному екрані :99 (особистий номер підтримки).
// Вхідні приходять зі сповіщень Viber (scripts/viber/notify.py -> /hooks/viber), розмова = ім'я чату у Viber.
// Перед відправкою OCR перевіряє, що відкрито саме той чат, і що пошук не дав кількох однакових.
const { execFile, spawn } = require('child_process');
const env = { ...process.env, DISPLAY: ':99' };
const run = (cmd, args, opt = {}) => new Promise((ok, no) => execFile(cmd, args, { env, timeout: 20000, ...opt }, (e, out) => e ? no(e) : ok(out)));
const xdo = (...a) => run('xdotool', a.map(String));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const paste = text => new Promise((ok, no) => {
  const p = spawn('xclip', ['-selection', 'clipboard'], { env, stdio: ['pipe', 'ignore', 'ignore'] });
  p.on('error', no); p.on('close', () => xdo('key', '--clearmodifiers', 'ctrl+v').then(ok, no)); p.stdin.end(text);
});
// Текст з ділянки екрана (tesseract, укр+англ)
async function ocr(x, y, w, h) {
  const img = await run('import', ['-window', 'root', '-crop', `${w}x${h}+${x}+${y}`, '-resize', '300%', 'png:-'], { encoding: 'buffer', maxBuffer: 20e6 });
  return new Promise((ok, no) => {
    const p = spawn('tesseract', ['stdin', 'stdout', '-l', 'ukr+eng', '--psm', '6'], { env, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = ''; p.stdout.on('data', d => out += d); p.on('close', () => ok(out)); p.on('error', no); p.stdin.end(img);
  });
}
const LAT = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', i: 'і', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', u: 'и', x: 'х', y: 'у' };
const fold = s => norm(s).replace(/[a-z]/g, ch => LAT[ch] || ch);
const norm = s => String(s || '').toLowerCase().replace(/[^a-zа-яіїєґ0-9]/gi, '');

// Після відправки - закрити пошук і відкрити закріплений чат ChatGPT, щоб чат клієнта не лишався відкритим
// (відкритий чат не дає сповіщень про нові повідомлення в ньому)
async function park() {
  // Без «сліпих» кліків: 22.12 клік по 476,85 при порожньому пошуку натиснув «новий чат» і створив посилання на дзвінок
  await prep();
  await xdo('mousemove', 370, 85, 'click', 1); await sleep(300);
  await xdo('key', 'ctrl+a'); await xdo('key', 'BackSpace'); await sleep(300); await xdo('key', 'Escape'); await sleep(700);
  if (/chatgpt/.test(norm(await ocr(275, 245, 160, 26)))) { await xdo('mousemove', 360, 277, 'click', 1); await sleep(300); }
}
let chain = Promise.resolve();
function send(conv, text) {
  const job = chain.then(() => doSend(conv, text));
  chain = job.catch(() => {});
  return job;
}
// Невидимі символи напрямку тексту (U+2066-2069, U+200E/F) - Viber додає їх у сповіщення, а в пошуку вони ламають збіг
const clean = s => String(s || '').replace(/[\u2066-\u2069\u200e\u200f\u202a-\u202e]/g, '').trim();
// Спливаючі вікна Viber («Give images a new look» тощо) блокують кліки - закрити перед роботою
async function prep() {
  await xdo('key', 'Escape'); await sleep(250); await xdo('key', 'Escape'); await sleep(250);
  const t = norm(await ocr(560, 560, 380, 80));
  if (/gotit|ok|зрозуміло|закрити/.test(t)) { await xdo('mousemove', 750, 604, 'click', 1); await sleep(400); }
}
// Знайти й відкрити чат; повертає ім'я з шапки. Кидає помилку, якщо не впевнений.
async function openChat(conv, lastIn) {
  const name = clean(conv.title || conv.external_id);
  await prep();
  await xdo('mousemove', 370, 85, 'click', 1); await sleep(300);
  await xdo('key', 'ctrl+a'); await paste(name); await sleep(1800);
  const second = norm(await ocr(275, 290, 220, 30));
  if (second && second.includes(norm(name).slice(0, 4))) {
    // Кілька чатів з таким ім'ям: шукаємо в загальному списку (свіжі зверху) рядок з цим ім'ям І текстом останнього повідомлення клієнта
    // OCR плутає кирилицю з латиницею («Bu рекламуєте») - зводимо схожі літери і шукаємо хоч одне довге слово з повідомлення
    const words = [...new Set(clean(lastIn).split(/\s+/).map(fold).filter(w => w.length >= 5))].slice(0, 16);
    if (!words.length) throw new Error(`у Viber кілька чатів «${name}» - надішли вручну`);
    await xdo('key', 'ctrl+a'); await xdo('key', 'BackSpace'); await sleep(300); await xdo('key', 'Escape'); await sleep(700);
    let hit = null;
    for (let i = 0; i < 8 && !hit; i++) {
      const y = 257 + 73 * i;
      const nm = norm(await ocr(275, y - 12, 160, 26)), pv = norm(await ocr(275, y + 8, 215, 42));
      if (fold(nm).includes(fold(name).slice(0, 4)) && words.some(w => fold(pv).includes(w))) hit = y + 20;
    }
    if (!hit) throw new Error(`у Viber кілька чатів «${name}», серед свіжих не знайшов з текстом «${clean(lastIn).slice(0, 30)}» - надішли вручну`);
    await xdo('mousemove', 360, hit, 'click', 1); await sleep(1800);
  } else { await xdo('mousemove', 360, 247, 'click', 1); await sleep(1800); }
  await prep();
  // шапка чату вантажиться не одразу (після перезапуску Viber - кілька секунд): чекаємо до ~6 с
  let head = '';
  for (let i = 0; i < 8; i++) {
    head = norm(await ocr(580, 112, 200, 32));
    if (head && (head.includes(norm(name)) || norm(name).includes(head))) break;
    await sleep(800);
  }
  if (!head || !(head.includes(norm(name)) || norm(name).includes(head))) {
    await park();
    throw new Error(`у Viber відкрився не той чат (бачу «${head}», треба «${name}») - не надсилаю`);
  }
  return head;
}
// Текст для впізнавання рядка в списку чатів: останнє повідомлення будь-якої сторони + останнє вхідне (у списку видно найсвіжіше)
const lastInOf = conv => { try { const q = d => require('../db').prepare(`SELECT text FROM messages WHERE conv_id=? ${d} AND text NOT LIKE 'Photo message%' ORDER BY ts DESC LIMIT 1`).get(conv.id) || {};
  return [q('').text, q("AND direction='in'").text].filter(Boolean).join(' '); } catch { return ''; } };
async function doSend(conv, text) {
  // Повтор лише відкриття чату (до 3 спроб) - текст ще не вставлено, тож дубля бути не може
  for (let i = 1; ; i++) {
    try { await openChat(conv, lastInOf(conv)); break; }
    catch (e) { if (i >= 3 || /кілька чатів/.test(e.message)) throw e; await sleep(3000); }
  }
  await xdo('mousemove', 770, 813, 'click', 1); await sleep(300);
  await paste(text); await sleep(400);
  await xdo('key', 'Return'); await sleep(1200);
  await park();
  return 'vd-' + Date.now();
}
// Перевірка без відправки: відкрити чат, перевірити шапку, «запаркувати»
function probe(conv) {
  const job = chain.then(async () => { const head = await openChat(conv, lastInOf(conv)); await park(); return head; });
  chain = job.catch(() => {});
  return job;
}
module.exports = { send, ocr, park, probe, clean };
