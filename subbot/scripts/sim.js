// Симуляція бота без Telegram і без грошей: проганяє сценарії, перевіряє результат і малює екрани в HTML.
//   node scripts/sim.js            - сценарії + екрани у data/sim-screens.html
//   node scripts/sim.js --check    - лише перевірки (для тестів)
//   node scripts/sim.js --out F    - куди писати HTML
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'subbot-sim-'));
process.env.SUBBOT_DB = path.join(tmp, 'sim.sqlite');
process.env.SUBBOT_DATA = tmp;
process.env.PAY_MODE = 'test';
process.env.ADMIN_CHAT_ID = '1000';
process.env.ADMIN_IDS = '1000';
process.env.TG_BOT_USERNAME = 'SmartKeysSubsBot';
process.env.TEST_ISSUE_DELAY_MS = '0';
process.env.AUTOPAY_SKUS = 'netflix4k,canvapro';

const tg = require('../src/tg');
const bot = require('../src/bot');
const jobs = require('../src/jobs');
const { db } = require('../src/db');

// ---------- підробний Telegram ----------
let mid = 100;
const chats = {}; // chat -> [{id, text, kb}]
const log = []; // усе, що бачать люди, у порядку появи
tg.setTransport(async (method, p) => {
  if (method === 'sendMessage') {
    const m = { id: ++mid, text: p.text, kb: p.reply_markup };
    (chats[p.chat_id] ||= []).push(m);
    log.push({ chat: p.chat_id, kind: 'msg', ...m });
    return { message_id: m.id };
  }
  if (method === 'editMessageText') {
    const m = (chats[p.chat_id] || []).find((x) => x.id === p.message_id);
    if (!m) throw new Error('message to edit not found');
    m.text = p.text; m.kb = p.reply_markup;
    log.push({ chat: p.chat_id, kind: 'edit', id: m.id, text: p.text, kb: p.reply_markup });
    return true;
  }
  if (method === 'copyMessage') {
    const src = (chats['in' + p.from_chat_id] || []).find((x) => x.id === p.message_id) || (chats[p.from_chat_id] || []).find((x) => x.id === p.message_id);
    const m = { id: ++mid, text: src ? src.text : '(копія)', kb: null };
    (chats[p.chat_id] ||= []).push(m);
    log.push({ chat: p.chat_id, kind: 'msg', ...m });
    return { message_id: m.id };
  }
  if (method === 'answerCallbackQuery') { if (p.text) log.push({ chat: 'alert', kind: 'alert', text: p.text }); return true; }
  if (method === 'getMe') return { username: 'SmartKeysSubsBot' };
  return true;
});

let uid = 0;
const lastBotMsg = (chat) => (chats[chat] || []).slice(-1)[0];
async function say(user, text, opt = {}) {
  const m = { message_id: ++mid, from: user, chat: { id: opt.chat || user.id, type: opt.chat ? 'group' : 'private' }, text, reply_to_message: opt.reply ? { message_id: opt.reply } : undefined };
  (chats['in' + m.chat.id] ||= []).push({ id: m.message_id, text });
  log.push({ chat: m.chat.id, kind: 'user', text });
  await bot.onUpdate({ update_id: ++uid, message: m });
}
async function tap(user, label, msg) {
  msg = msg || lastBotMsg(user.id);
  const b = (msg.kb && msg.kb.inline_keyboard || []).flat().find((x) => (label.startsWith('=') ? x.callback_data === label.slice(1) : x.text.includes(label)));
  assert(b, `кнопки «${label}» немає в: ${msg.text.slice(0, 60)} / ${JSON.stringify(msg.kb)}`);
  log.push({ chat: user.id, kind: 'tap', text: b.text });
  await bot.onUpdate({ update_id: ++uid, callback_query: { id: 'q' + uid, from: user, message: { message_id: msg.id, chat: { id: user.id } }, data: b.callback_data } });
}
const tick = () => new Promise((r) => setTimeout(r, 20));

(async () => {
  const anna = { id: 501, first_name: 'Анна', username: 'anna_k' };
  const oleh = { id: 502, first_name: 'Олег' };
  const adminU = { id: 1000, first_name: 'Вадим' };

  // 1. Прийшла з посіву AdSell (мітка as_ukrps), Netflix, ручна видача
  await say(anna, '/start as_ukrps');
  assert.match(lastBotMsg(anna.id).text, /магазин підписок/);
  await tap(anna, 'Підписки');
  await tap(anna, 'Netflix 4K');
  await tap(anna, '3 міс');
  assert.match(lastBotMsg(anna.id).text, /3 місяці - 649 грн/);
  await tap(anna, 'Купити за 649');
  assert.match(lastBotMsg(anna.id).text, /На яку пошту/);
  await say(anna, 'anna@gmail');
  assert.match(lastBotMsg(anna.id).text, /помилка/);
  await say(anna, 'Anna.K@gmail.com');
  assert.match(lastBotMsg(anna.id).text, /До сплати: <b>649 грн/);
  await tap(anna, 'Оплатити (тест)');
  assert.match(lastBotMsg(anna.id).text, /видаємо вручну/);
  const o1 = db.prepare('SELECT * FROM orders WHERE user_id=?').get(anna.id);
  assert.equal(o1.src, 'as_ukrps'); assert.equal(o1.status, 'paid');
  await say(adminU, `/issue ${o1.id} логін: user123@mail.com пароль: Abc123`, { chat: 1000 });
  assert.match(lastBotMsg(anna.id).text, /Ваш доступ: Netflix 4K/);
  assert.equal(bot.getOrder(o1.id).status, 'issued');

  // 2. Canva - автовидача, пошта вже відома
  await tap(anna, 'Меню');
  await tap(anna, 'Підписки');
  await tap(anna, 'Canva Pro');
  await tap(anna, 'Купити за 149');
  assert.match(lastBotMsg(anna.id).text, /Використати пошту anna.k@gmail.com/);
  await tap(anna, 'Так');
  await tap(anna, 'Оплатити (тест)');
  await tick();
  assert.match(lastBotMsg(anna.id).text, /Ваш доступ: Canva Pro[\s\S]*Запрошення надіслано/);

  // 3. Запросити друга: Олег приходить за посиланням Анни, знижка 10%, Анна отримує бонус
  await tap(anna, 'Меню');
  await tap(anna, 'Запросити друга');
  assert.match(lastBotMsg(anna.id).text, /start=ref_501/);
  await say(oleh, '/start ref_501');
  assert.match(lastBotMsg(oleh.id).text, /знижка 10%/);
  await tap(oleh, 'Підписки');
  await tap(oleh, 'Microsoft 365 Personal');
  assert.match(lastBotMsg(oleh.id).text, /знижкою 10% - 540 грн/);
  await tap(oleh, 'Купити за 540');
  await say(oleh, 'oleh@ukr.net');
  assert.match(lastBotMsg(oleh.id).text, /SMART10[\s\S]*540 грн/);
  await tap(oleh, 'Оплатити (тест)');
  await tick();
  assert.match(lastBotMsg(anna.id).text, /Ваш друг Олег зробив першу покупку[\s\S]*TG[0-9A-F]{6}/);
  assert.match(lastBotMsg(oleh.id).text, /Ваш доступ: Microsoft 365 Personal/);

  // 4. Нагадування про продовження: Netflix Анни закінчується за 2 дні
  db.prepare('UPDATE orders SET expires_at=? WHERE id=?').run(Date.now() + 2.5 * 864e5, o1.id);
  await jobs.reminders();
  assert.match(lastBotMsg(anna.id).text, /закінчується через 3 дні/);
  await jobs.reminders(); // вдруге той самий етап не шле
  const remindCount = log.filter((x) => x.chat === anna.id && /закінчується/.test(x.text || '')).length;
  assert.equal(remindCount, 1);
  await tap(anna, 'Продовжити');
  assert.match(lastBotMsg(anna.id).text, /15% знижка|Знижка за промокодом TG/);

  // 5. Не працює -> підтримка -> відповідь адміна реплаєм
  await tap(anna, 'Скасувати');
  await say(anna, '/my');
  await tap(anna, `=br:${o1.id}`);
  await say(anna, 'Netflix просить код');
  assert.match(lastBotMsg(1000).text, /Netflix просить код/);
  assert.match(log.filter((x) => x.chat === 1000).slice(-2)[0].text, /Netflix 4K - 3 місяці/);
  await say(adminU, 'Код входу: 4821, діє 15 хвилин', { chat: 1000, reply: lastBotMsg(1000).id });
  assert.match(lastBotMsg(anna.id).text, /Код входу: 4821/);

  // 6. Неоплачене замовлення -> одне нагадування
  await tap(oleh, 'Мої підписки', { id: lastBotMsg(oleh.id).id, kb: lastBotMsg(oleh.id).kb, text: '' });
  await say(oleh, '/menu');
  await tap(oleh, 'Підписки');
  await tap(oleh, 'CapCut Pro');
  await tap(oleh, 'Купити за 449');
  await tap(oleh, 'Так');
  db.prepare("UPDATE orders SET created_at=? WHERE status='awaiting_payment' AND user_id=?").run(Date.now() - 25 * 6e4, oleh.id);
  await jobs.nudges();
  assert.match(lastBotMsg(oleh.id).text, /ще чекає оплати/);

  // 7. Статистика по мітках - тест-замовлення в неї не йдуть, тож рахуємо їх як бойові
  db.prepare('UPDATE orders SET test=0').run();
  await say(adminU, '/stats 7', { chat: 1000 });
  const st = lastBotMsg(1000).text;
  assert.match(st, /as_ukrps - старти \d+, нових 1, замовлень 3, оплачено 2 на 798 грн/);
  assert.match(st, /ref - старти 1, нових 1, замовлень 2, оплачено 1 на 540 грн/);

  console.log('Сценарії пройдено: 7 з 7');
  if (process.argv.includes('--check')) return;

  // ---------- HTML з екранами ----------
  const oi = process.argv.indexOf('--out');
  const out = oi > 0 ? process.argv[oi + 1] : path.join(__dirname, '..', 'data', 'sim-screens.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, render());
  console.log('Екрани:', out);
})().catch((e) => { console.error(e); process.exit(1); });

function render() {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const tgHtml = (t) => esc(t).replace(/&lt;(\/?)(b|i|code)&gt;/g, '<$1$2>').replace(/\n/g, '<br>');
  const kbHtml = (kb) => (kb && kb.inline_keyboard || []).map((r) => `<div class="row">${r.map((b) => `<span class="b">${esc(b.text)}${b.url ? ' ↗' : ''}</span>`).join('')}</div>`).join('');
  const titles = { 501: 'Анна - прийшла з посіву (мітка as_ukrps)', 502: 'Олег - запрошений другом', 1000: 'Чат Вадима (адмін)' };
  const cols = [501, 502, 1000].map((c) => {
    const items = log.filter((x) => x.chat === c).map((x) => {
      if (x.kind === 'user') return `<div class="u">${esc(x.text)}</div>`;
      if (x.kind === 'tap') return `<div class="tap">натиснуто «${esc(x.text)}»</div>`;
      return `<div class="m${x.kind === 'edit' ? ' ed' : ''}">${x.kind === 'edit' ? '<div class="note">те саме повідомлення оновилось</div>' : ''}${tgHtml(x.text)}${x.kb ? `<div class="kb">${kbHtml(x.kb)}</div>` : ''}</div>`;
    }).join('');
    return `<section><h2>${titles[c]}</h2><div class="chat">${items}</div></section>`;
  }).join('');
  return `<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Бот підписок Smart Keys - екрани (тест)</title>
<style>body{font:15px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;background:#e7ebf0;margin:0;padding:20px;color:#000}
h1{font-size:20px;margin:0 0 4px}p.s{margin:0 0 16px;color:#555}
.wrap{display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap}section{flex:1 1 360px;max-width:440px}
h2{font-size:15px;margin:0 0 8px}.chat{background:#cfdbe6;border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px}
.m{background:#fff;border-radius:12px 12px 12px 4px;padding:8px 10px;max-width:92%;box-shadow:0 1px 1px #0002}.m.ed{border-left:3px solid #8bb4e0}
.u{align-self:flex-end;background:#effdde;border-radius:12px 12px 4px 12px;padding:8px 10px;max-width:80%}
.tap{align-self:flex-end;font-size:12px;color:#456;background:#fff8;border-radius:8px;padding:2px 8px}
.note{font-size:11px;color:#789;margin-bottom:4px}.kb{margin-top:8px;display:flex;flex-direction:column;gap:4px}
.row{display:flex;gap:4px}.b{flex:1;text-align:center;background:#f0f4f8;border-radius:8px;padding:7px 4px;font-size:13px;color:#2a6cb0;font-weight:500}
code{background:#f3f3f3;padding:1px 4px;border-radius:4px}</style></head><body>
<h1>Бот підписок Smart Keys - як це виглядає</h1><p class="s">Тестовий режим: справжніх оплат немає, «Оплатити (тест)» замість monobank. У бойовому режимі кнопка веде на сторінку оплати mono, а доступ приходить з бота автовидачі.</p>
<div class="wrap">${cols}</div></body></html>`;
}
