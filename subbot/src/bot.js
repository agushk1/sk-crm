// Логіка бота: меню, картки, замовлення, оплата, видача, підтримка, друг, адмін-команди.
const crypto = require('crypto');
const tg = require('./tg');
const C = require('./catalog');
const shop = require('./shop');
const { T } = require('./texts');
const { db, J, event } = require('./db');

const { kb, btn, url, esc } = tg;
const DAY = 864e5;
const ADMIN_CHAT = () => Number(process.env.ADMIN_CHAT_ID || 0);
const ADMINS = () => String(process.env.ADMIN_IDS || process.env.ADMIN_CHAT_ID || '').split(',').map((s) => Number(s.trim())).filter(Boolean);
const isAdmin = (id) => ADMINS().includes(Number(id));
const FRIEND_PROMO = () => process.env.REF_FRIEND_PROMO || 'SMART10';
const FRIEND_PCT = () => Number(process.env.REF_FRIEND_PERCENT || 10);
const REWARD_PCT = () => Number(process.env.REF_REWARD_PERCENT || 15);
const REWARD_TEXT = () => `знижку ${REWARD_PCT()}% на наступну підписку`;
// Підписка з автосписанням mono: лише для артикулів зі списку (у магазині в них має бути sub_interval)
const AUTOPAY = () => String(process.env.AUTOPAY_SKUS || '').split(',').map((s) => s.trim()).filter(Boolean);
const SUB_DISCOUNT = () => Number(process.env.SUB_DISCOUNT || 10);
const strict = () => !shop.TEST();
const mono = (amount) => Math.round(amount * 0.013);

// та сама формула, що в магазині (extra.js discounted): ціна зі знижкою, закінчується на 9
const discounted = (price, pct) => { const x = Math.round(price * (1 - pct / 100)); return Math.max(9, x % 10 === 9 ? x : Math.floor(x / 10) * 10 - 1); };
const addMonths = (ms, n) => { const d = new Date(ms); d.setMonth(d.getMonth() + n); return d.getTime(); };

const admin = async (text, keyboard) => { if (ADMIN_CHAT()) return tg.send(ADMIN_CHAT(), text, keyboard).catch((e) => console.error('admin', e.message)); };
const getUser = (id) => db.prepare('SELECT * FROM users WHERE id=?').get(id);
const getOrder = (id) => db.prepare('SELECT * FROM orders WHERE id=?').get(id);
const who = (u) => (u.username ? '@' + u.username : esc(u.first_name || '')) + ` (id ${u.id})`;

// ---------- користувач і мітка джерела ----------
// /start <payload>: ref_<id> - запросив друг; будь-що інше (ad_xxx, as_ukrps ...) - мітка рекламного каналу
function touch(from, payload) {
  let u = getUser(from.id);
  const now = Date.now();
  let src = null, ref = null;
  if (payload) {
    const m = payload.match(/^ref_(\d+)$/);
    if (m) ref = Number(m[1]); else src = payload.replace(/[^\w-]/g, '').slice(0, 60) || null;
  }
  if (!u) {
    db.prepare('INSERT INTO users(id,username,first_name,src_first,src_last,ref_by,created_at,last_seen) VALUES (?,?,?,?,?,?,?,?)')
      .run(from.id, from.username || null, from.first_name || null, src || (ref ? 'ref' : null), src || (ref ? 'ref' : null), ref && ref !== from.id && getUser(ref) ? ref : null, now, now);
    u = getUser(from.id);
    event(u.id, 'new_user', u.src_first);
  } else {
    db.prepare('UPDATE users SET username=?, first_name=?, last_seen=?, blocked=0, src_last=COALESCE(?, src_last) WHERE id=?').run(from.username || null, from.first_name || null, now, src, from.id);
    u = getUser(from.id);
  }
  return u;
}

// ---------- екрани ----------
const mainKb = () => kb([[btn(T.menu.catalog, 'c'), btn(T.menu.my, 'my')], [btn(T.menu.support, 'sup'), btn(T.menu.ref, 'ref')]]);
const backKb = (to = 'm') => kb([[btn(T.menu.back, to)]]);
const firstPurchase = (u) => !db.prepare("SELECT 1 FROM orders WHERE user_id=? AND status IN ('paid','issued')").get(u.id);
// яка знижка діє для людини: особистий бонус за друга або знижка запрошеного на першу покупку
function promoFor(u) {
  if (u.promo) return { code: u.promo, pct: REWARD_PCT() };
  if (u.ref_by && firstPurchase(u)) return { code: FRIEND_PROMO(), pct: FRIEND_PCT() };
  return null;
}

async function showMain(u, msgId, extra = '') {
  const text = T.welcome(u.first_name) + extra;
  return tg.edit(u.id, msgId, text, mainKb());
}

async function showCatalog(u, msgId) {
  const rows = C.visible(strict()).map((it) => [btn(`${it.name} - від ${C.fmt(Math.min(...it.terms.map(C.priceOf)))} грн`, `i:${it.id}`)]);
  rows.push([btn(T.menu.back, 'm')]);
  return tg.edit(u.id, msgId, T.catalog, kb(rows));
}

async function showItem(u, msgId, itemId, sku) {
  const it = C.visible(strict()).find((x) => x.id === itemId);
  if (!it) return showCatalog(u, msgId);
  const t = it.terms.find((x) => x.sku === sku) || it.terms[0];
  const price = C.priceOf(t);
  const pr = promoFor(u);
  event(u.id, 'view', u.src_last, { sku: t.sku });
  const rows = [];
  if (it.terms.length > 1) rows.push(it.terms.map((x) => btn((x.sku === t.sku ? '· ' : '') + `${x.months} міс`, `i:${it.id}:${x.sku}`)));
  rows.push([btn(`Купити за ${C.fmt(pr ? price - Math.floor((price * pr.pct) / 100) : price)} грн`, `b:${t.sku}`)]);
  if (AUTOPAY().includes(t.sku)) rows.push([btn(`Щомісяця автоматично - ${C.fmt(discounted(price, SUB_DISCOUNT()))} грн`, `ap:${t.sku}`)]);
  rows.push([btn('До списку', 'c')]);
  return tg.edit(u.id, msgId, T.item(it, t, price, !!pr, pr && pr.pct), kb(rows));
}

async function askEmail(u, msgId, sku, autopay) {
  const it = C.bySku[sku] && C.bySku[sku].item;
  if (!it) return showCatalog(u, msgId);
  const tag = `${sku}${autopay ? ':ap' : ''}`;
  if (u.email) return tg.edit(u.id, msgId, T.sameEmail(u.email), kb([[btn('Так', `e:y:${tag}`), btn('Інша пошта', `e:n:${tag}`)], [btn(T.menu.back, `i:${it.id}:${sku}`)]]));
  db.prepare('UPDATE users SET state=? WHERE id=?').run('email:' + tag, u.id);
  return tg.edit(u.id, msgId, T.askEmail(it), backKb(`i:${it.id}:${sku}`));
}

// ---------- замовлення ----------
async function createOrder(u, sku, email, { autopay = false, renewOf = null } = {}) {
  const ref = C.bySku[sku];
  if (!ref) return tg.send(u.id, T.payFail);
  const { item, term } = ref;
  const price = C.priceOf(term);
  const pr = autopay ? null : promoFor(u);
  const amount = autopay ? discounted(price, SUB_DISCOUNT()) : pr ? price - Math.floor((price * pr.pct) / 100) : price;
  const title = `${item.name} - ${C.monthsLabel(term.months)}`;
  let r;
  try {
    r = await shop.checkout({ sku, email, name: u.first_name, promo: pr && pr.code, autopay, src: u.src_last, user: u });
  } catch (e) {
    console.error('checkout', e.message);
    event(u.id, 'checkout_fail', u.src_last, { sku, err: e.message });
    return tg.send(u.id, T.payFail, kb([[btn(T.menu.support, 'sup'), btn(T.menu.home, 'm')]]));
  }
  const info = db.prepare(`INSERT INTO orders(user_id,sku,title,months,price,amount,cost,promo,autopay,email,src,renew_of,shop_number,shop_token,pay_url,status,test,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'awaiting_payment',?,?)`).run(u.id, sku, title, term.months, price, amount, term.cost, pr ? pr.code : null, autopay ? 1 : 0, email, u.src_last, renewOf, r.number, r.token, r.redirect || null, shop.TEST() ? 1 : 0, Date.now());
  const o = getOrder(info.lastInsertRowid);
  event(u.id, 'order', u.src_last, { id: o.id, sku, amount });
  await tg.send(u.id, T.pay(o) + (o.test ? T.payTest : ''), payKb(o));
  admin(`Нове замовлення №${o.shop_number} з бота: ${esc(title)}, ${C.fmt(amount)} грн${o.promo ? ' (' + esc(o.promo) + ')' : ''}${o.autopay ? ', автосписання' : ''}\nКлієнт: ${who(u)}, ${esc(email)}\nКанал: ${esc(o.src || 'без мітки')}${o.test ? '\nТЕСТ' : ''}`);
  return o;
}

function payKb(o) {
  if (o.test) return kb([[btn(`Оплатити (тест) - ${C.fmt(o.amount)} грн`, `tp:${o.id}`)], [btn('Скасувати', `x:${o.id}`)]]);
  return kb([o.pay_url ? [url(`Оплатити ${C.fmt(o.amount)} грн`, o.pay_url)] : null, [btn('Я оплатив - перевірити', `ck:${o.id}`)], [btn('Скасувати', `x:${o.id}`)]]);
}

// Оплата зафіксована (вебхук магазину -> стан, або тест)
async function markPaid(o, st) {
  if (['paid', 'issued'].includes(o.status)) return;
  db.prepare("UPDATE orders SET status='paid', paid_at=? WHERE id=?").run(Date.now(), o.id);
  o = getOrder(o.id);
  const u = getUser(o.user_id);
  const it = C.bySku[o.sku] && C.bySku[o.sku].item;
  const manual = st ? !!st.manual : it && it.delivery === 'manual';
  event(u.id, 'paid', o.src, { id: o.id, amount: o.amount });
  await tg.send(u.id, manual ? T.paidManual(o, (st && st.wait) || (it && it.wait) || '15-60 хвилин') : T.paidAuto(o), kb([[btn(T.menu.my, 'my'), btn(T.menu.support, 'sup')]])).catch(() => {});
  admin(`Оплачено №${o.shop_number}: ${esc(o.title)}, ${C.fmt(o.amount)} грн. Канал: ${esc(o.src || 'без мітки')}${o.test ? ' (ТЕСТ)' : ''}` + (manual ? `\nВидача вручну. Якщо доступ не прийде з бота автовидачі: /issue ${o.id} дані` : ''));
  // бонус за друга: перша оплата запрошеного
  if (u.ref_by && !o.ref_rewarded && db.prepare("SELECT COUNT(*) n FROM orders WHERE user_id=? AND status IN ('paid','issued')").get(u.id).n === 1) {
    db.prepare('UPDATE orders SET ref_rewarded=1 WHERE id=?').run(o.id);
    rewardInviter(u).catch((e) => console.error('ref', e.message));
  }
  // використаний особистий бонус - гасимо
  if (o.promo && u.promo && o.promo === u.promo) {
    db.prepare('UPDATE users SET promo=NULL WHERE id=?').run(u.id);
    shop.deletePromo(o.promo).catch(() => {});
  }
}

async function rewardInviter(friend) {
  const inv = getUser(friend.ref_by);
  if (!inv || inv.promo) return;
  const code = 'TG' + crypto.randomBytes(3).toString('hex').toUpperCase();
  await shop.createPromo(code, REWARD_PCT(), 60);
  db.prepare('UPDATE users SET promo=? WHERE id=?').run(code, inv.id);
  event(inv.id, 'ref_reward', null, { friend: friend.id, code });
  await tg.send(inv.id, T.refReward(friend.first_name, code, REWARD_TEXT()), kb([[btn(T.menu.catalog, 'c')]])).catch(() => {});
}

function normKeys(k) {
  if (!k) return '';
  if (Array.isArray(k)) return k.map(normKeys).filter(Boolean).join('\n');
  if (typeof k === 'object') return Object.values(k).map(normKeys).filter(Boolean).join('\n');
  return String(k);
}

async function markIssued(o, data) {
  if (o.status === 'issued') return;
  const now = Date.now();
  // строк рахуємо від оплати; продовження - від кінця попередньої підписки, якщо вона ще діє
  const prev = o.renew_of && getOrder(o.renew_of);
  const start = prev && prev.expires_at && prev.expires_at > (o.paid_at || now) ? prev.expires_at : o.paid_at || now;
  const exp = o.months ? addMonths(start, o.months) : null;
  db.prepare("UPDATE orders SET status='issued', issued_at=?, data=?, expires_at=?, paid_at=COALESCE(paid_at,?) WHERE id=?").run(now, data || null, exp, now, o.id);
  o = getOrder(o.id);
  const it = C.bySku[o.sku] && C.bySku[o.sku].item;
  event(o.user_id, 'issued', o.src, { id: o.id });
  await tg.send(o.user_id, T.issued(o, data, it), kb([[btn('Не працює', `br:${o.id}`)], [btn(T.menu.my, 'my'), btn(T.menu.home, 'm')]])).catch(() => {});
}

// Перевірити стан в магазині (опитування і кнопка «Я оплатив»)
async function refresh(o) {
  if (o.test) return o;
  const st = await shop.status(o.shop_number, o.shop_token);
  if (!st) return o;
  if (st.paid && !['paid', 'issued'].includes(o.status)) await markPaid(o, st);
  o = getOrder(o.id);
  if (st.issued && o.status !== 'issued') await markIssued(o, normKeys(st.keys));
  if (st.status === 'refunded' || st.status === 'cancelled') db.prepare('UPDATE orders SET status=? WHERE id=?').run(st.status, o.id);
  return getOrder(o.id);
}

async function showMy(u, msgId) {
  const os = db.prepare("SELECT * FROM orders WHERE user_id=? AND status IN ('awaiting_payment','paid','issued') ORDER BY id DESC LIMIT 10").all(u.id);
  const rows = [];
  for (const o of os) {
    if (o.status === 'issued') rows.push([btn(`Продовжити ${o.title.split(' - ')[0]}`, `rn:${o.id}`), btn('Не працює', `br:${o.id}`)]);
    if (o.status === 'awaiting_payment') rows.push([btn(`Оплатити №${o.shop_number}`, `pay:${o.id}`)]);
  }
  rows.push([btn(T.menu.home, 'm')]);
  return tg.edit(u.id, msgId, T.my(os.map(T.myRow)), kb(rows));
}

// ---------- адмін ----------
function stats(days) {
  const since = Date.now() - days * DAY;
  const by = {};
  const g = (s) => (by[s || 'без мітки'] ||= { starts: 0, users: 0, orders: 0, paid: 0, sum: 0, margin: 0 });
  for (const r of db.prepare("SELECT src, type, COUNT(*) n FROM events WHERE at>=? AND type IN ('start','new_user') GROUP BY src, type").all(since)) {
    if (r.type === 'start') g(r.src).starts += r.n; else g(r.src).users += r.n;
  }
  for (const o of db.prepare('SELECT * FROM orders WHERE created_at>=? AND test=0').all(since)) {
    const s = g(o.src); s.orders++;
    if (['paid', 'issued'].includes(o.status)) { s.paid++; s.sum += o.amount; s.margin += o.amount - (o.cost || 0) - mono(o.amount); }
  }
  const lines = Object.entries(by).sort((a, b) => b[1].sum - a[1].sum || b[1].starts - a[1].starts)
    .map(([k, v]) => `${esc(k)} - старти ${v.starts}, нових ${v.users}, замовлень ${v.orders}, оплачено ${v.paid} на ${C.fmt(v.sum)} грн, маржа ~${C.fmt(v.margin)}`);
  return `<b>Бот за ${days} дн. по мітках</b>\n\n` + (lines.join('\n') || 'Даних ще немає');
}

async function onAdmin(msg, text) {
  const [cmd, ...rest] = text.trim().split(/\s+/);
  if (cmd === '/stats') return tg.send(msg.chat.id, stats(Math.max(1, Math.min(365, parseInt(rest[0], 10) || 7))));
  if (cmd === '/issue') {
    const o = getOrder(Number(rest[0]));
    if (!o) return tg.send(msg.chat.id, 'Немає такого замовлення. /issue ID дані');
    if (!['paid', 'issued'].includes(o.status)) await markPaid(o);
    await markIssued(getOrder(o.id), rest.slice(1).join(' ') || null);
    return tg.send(msg.chat.id, `Видано №${o.shop_number}.`);
  }
  if (cmd === '/orders') {
    const os = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 15').all();
    return tg.send(msg.chat.id, os.map((o) => `${o.id}. №${o.shop_number} ${esc(o.title)} ${C.fmt(o.amount)} грн - ${o.status}${o.test ? ' (тест)' : ''}, ${esc(o.src || '-')}`).join('\n') || 'Порожньо');
  }
  return null;
}

// Відповідь адміна на переслане повідомлення клієнта (reply у чаті адміна)
async function adminReply(msg) {
  const map = db.prepare('SELECT * FROM support WHERE admin_msg_id=?').get(msg.reply_to_message.message_id);
  if (!map) return false;
  await tg.call('copyMessage', { chat_id: map.user_id, from_chat_id: msg.chat.id, message_id: msg.message_id });
  event(map.user_id, 'support_reply', null);
  return true;
}

async function toSupport(u, msg, orderId) {
  if (!ADMIN_CHAT()) return;
  const o = orderId && getOrder(orderId);
  const head = await tg.send(ADMIN_CHAT(), `Підтримка від ${who(u)}${o ? `, №${o.shop_number} ${esc(o.title)}` : ''}${u.email ? ', ' + esc(u.email) : ''}. Відповідайте реплаєм.`);
  const copy = await tg.call('copyMessage', { chat_id: ADMIN_CHAT(), from_chat_id: u.id, message_id: msg.message_id });
  const ins = db.prepare('INSERT OR REPLACE INTO support(admin_msg_id,user_id,order_id,at) VALUES (?,?,?,?)');
  ins.run(head.message_id, u.id, orderId || null, Date.now());
  ins.run(copy.message_id, u.id, orderId || null, Date.now());
}

// ---------- вхід ----------
const isEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(String(e || '').trim());

async function onMessage(msg) {
  if (!msg.from || msg.from.is_bot) return;
  const text = msg.text || '';
  // чат адміна
  if (ADMIN_CHAT() && msg.chat.id === ADMIN_CHAT()) {
    if (msg.reply_to_message && (await adminReply(msg))) return;
    if (text.startsWith('/') && isAdmin(msg.from.id)) await onAdmin(msg, text);
    return;
  }
  if (msg.chat.type !== 'private') return;
  if (text.startsWith('/') && isAdmin(msg.from.id) && (await onAdmin(msg, text))) return;

  const payload = (text.match(/^\/start(?:@\w+)?\s+(\S+)/) || [])[1];
  if (/^\/start\b/.test(text)) {
    const fresh = !getUser(msg.from.id);
    const u = touch(msg.from, payload);
    db.prepare('UPDATE users SET state=NULL WHERE id=?').run(u.id);
    event(u.id, 'start', u.src_last, { payload: payload || null });
    return showMain(u, null, fresh && u.ref_by ? T.welcomeRef(FRIEND_PCT()) : '');
  }
  const u = touch(msg.from, null);
  if (text === '/menu') return showMain(u, null);
  if (text === '/my') return showMy(u, null);
  if (text === '/help' || text === '/support') return tg.send(u.id, T.support(), backKb());

  const st = u.state || '';
  if (st.startsWith('email:')) {
    const [, sku, ap] = st.split(':');
    if (!isEmail(text)) return tg.send(u.id, T.badEmail);
    const email = text.trim().toLowerCase();
    db.prepare('UPDATE users SET email=?, state=NULL WHERE id=?').run(email, u.id);
    return createOrder(getUser(u.id), sku, email, { autopay: ap === 'ap' });
  }
  if (st.startsWith('broken:')) db.prepare('UPDATE users SET state=NULL WHERE id=?').run(u.id);
  // будь-яке інше повідомлення - у підтримку
  await toSupport(u, msg, st.startsWith('broken:') ? Number(st.split(':')[1]) : null);
  return tg.send(u.id, T.supportSent);
}

async function onCallback(q) {
  const u = touch(q.from, null);
  const mid = q.message && q.message.message_id;
  const [a, b, c, d] = String(q.data || '').split(':');
  let note = null;
  try {
    if (a === 'm') await showMain(u, mid);
    else if (a === 'c') await showCatalog(u, mid);
    else if (a === 'i') await showItem(u, mid, b, c);
    else if (a === 'b') await askEmail(u, mid, b, false);
    else if (a === 'ap') await askEmail(u, mid, b, true);
    else if (a === 'e') {
      if (b === 'y') { await tg.edit(u.id, mid, T.sameEmail(u.email) + '\nТак.', null); await createOrder(u, c, u.email, { autopay: d === 'ap' }); }
      else { db.prepare('UPDATE users SET state=? WHERE id=?').run(`email:${c}${d === 'ap' ? ':ap' : ''}`, u.id); await tg.edit(u.id, mid, T.askEmail(C.bySku[c].item), backKb('c')); }
    } else if (a === 'tp') {
      const o = getOrder(Number(b));
      if (o && o.user_id === u.id && o.test) {
        await markPaid(o);
        const it = C.bySku[o.sku].item;
        if (it.delivery === 'auto') setTimeout(() => markIssued(getOrder(o.id), 'ТЕСТ-' + crypto.randomBytes(3).toString('hex').toUpperCase()).catch(console.error), Number(process.env.TEST_ISSUE_DELAY_MS || 3000));
      }
    } else if (a === 'ck') {
      let o = getOrder(Number(b));
      if (o && o.user_id === u.id) {
        o = await refresh(o).catch(() => o);
        if (o.status === 'awaiting_payment') note = 'Оплату ще не бачимо. Якщо щойно оплатили - зачекайте хвилину.';
      }
    } else if (a === 'pay') {
      let o = getOrder(Number(b));
      if (o && o.user_id === u.id && o.status === 'awaiting_payment') {
        if (!o.test && Date.now() - o.created_at > 23 * 3600e3) {
          const r = await shop.repay(o.shop_number, o.shop_token).catch(() => null);
          if (r && r.redirect) db.prepare('UPDATE orders SET pay_url=? WHERE id=?').run(r.redirect, o.id);
          o = getOrder(o.id);
        }
        await tg.send(u.id, T.pay(o) + (o.test ? T.payTest : ''), payKb(o));
      }
    } else if (a === 'x') {
      const o = getOrder(Number(b));
      if (o && o.user_id === u.id && o.status === 'awaiting_payment') {
        db.prepare("UPDATE orders SET status='cancelled' WHERE id=?").run(o.id);
        await tg.edit(u.id, mid, `Замовлення №${o.shop_number} скасовано.`, kb([[btn(T.menu.catalog, 'c'), btn(T.menu.home, 'm')]]));
      }
    } else if (a === 'rn') {
      const o = getOrder(Number(b));
      if (o && o.user_id === u.id) {
        event(u.id, 'renew_click', o.src, { id: o.id });
        await createOrder(u, o.sku, o.email || u.email, { renewOf: o.id });
      }
    } else if (a === 'br') {
      const o = getOrder(Number(b));
      if (o && o.user_id === u.id) {
        db.prepare('UPDATE users SET state=? WHERE id=?').run('broken:' + o.id, u.id);
        event(u.id, 'broken', o.src, { id: o.id });
        await tg.send(u.id, T.broken(o));
      }
    } else if (a === 'my') await showMy(u, mid);
    else if (a === 'sup') await tg.edit(u.id, mid, T.support(), backKb());
    else if (a === 'ref') {
      const me = await botUsername();
      await tg.edit(u.id, mid, T.ref(`https://t.me/${me}?start=ref_${u.id}`, FRIEND_PCT(), REWARD_TEXT()), backKb());
    }
  } finally {
    tg.call('answerCallbackQuery', { callback_query_id: q.id, text: note || undefined, show_alert: !!note }).catch(() => {});
  }
}

let _me = process.env.TG_BOT_USERNAME || null;
async function botUsername() {
  if (!_me) _me = (await tg.call('getMe', {})).username;
  return _me;
}

async function onUpdate(up) {
  try {
    if (up.message) return await onMessage(up.message);
    if (up.callback_query) return await onCallback(up.callback_query);
  } catch (e) { console.error('update', e.stack || e.message); }
}

module.exports = { onUpdate, refresh, markPaid, markIssued, stats, getOrder, getUser, payKb, discounted };
