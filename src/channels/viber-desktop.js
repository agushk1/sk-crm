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
const norm = s => String(s || '').toLowerCase().replace(/[^a-zа-яіїєґ0-9]/gi, '');

// Після відправки - закрити пошук і відкрити закріплений чат ChatGPT, щоб чат клієнта не лишався відкритим
// (відкритий чат не дає сповіщень про нові повідомлення в ньому)
async function park() {
  await xdo('mousemove', 476, 85, 'click', 1); await sleep(600);
  await xdo('mousemove', 360, 277, 'click', 1); await sleep(300);
}
let chain = Promise.resolve();
function send(conv, text) {
  const job = chain.then(() => doSend(conv, text));
  chain = job.catch(() => {});
  return job;
}
async function doSend(conv, text) {
  const name = conv.title || conv.external_id;
  await xdo('mousemove', 370, 85, 'click', 1); await sleep(300);
  await xdo('key', 'ctrl+a'); await paste(name); await sleep(1800);
  // другий рядок результатів - чи немає кількох чатів з таким ім'ям
  const second = norm(await ocr(275, 290, 220, 30));
  if (second && second.includes(norm(name).slice(0, 4))) throw new Error(`у Viber кілька чатів «${name}» - надішли вручну`);
  await xdo('mousemove', 360, 247, 'click', 1); await sleep(1800);
  const head = norm(await ocr(580, 112, 200, 32));
  if (!head || !(head.includes(norm(name)) || norm(name).includes(head))) {
    await park();
    throw new Error(`у Viber відкрився не той чат (бачу «${head}», треба «${name}») - не надсилаю`);
  }
  await xdo('mousemove', 770, 813, 'click', 1); await sleep(300);
  await paste(text); await sleep(400);
  await xdo('key', 'Return'); await sleep(1200);
  await park();
  return 'vd-' + Date.now();
}
module.exports = { send, ocr, park };
