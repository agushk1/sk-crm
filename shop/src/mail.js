// Листи покупцям: незавершене замовлення, нагадування про закінчення, відгук + промокод, «товар з'явився».
// Відправка - через пошту CRM (POST /api/shop/mail): відповідь клієнта падає в його розмову в CRM.
// Поки магазин не бойовий (SHOP_LIVE!=1), листи лише складаються і видні в адмінці як «чернетка».
// Правила Вадима: клієнтам лише українською, без смайлів, підпис Романа.
const crypto = require('crypto');
const { db, J } = require('./db');
const pay = require('./pay');
const settings = require('./settings');

function secret() {
  let r = db.prepare("SELECT v FROM kv WHERE k='mail:secret'").get();
  if (!r) { const v = crypto.randomBytes(24).toString('hex'); db.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES('mail:secret',?)").run(v); r = { v }; }
  return r.v;
}
const sig = (email) => crypto.createHmac('sha256', secret()).update(String(email).toLowerCase()).digest('hex').slice(0, 20);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' грн';

function layout(site, email, body, opt = {}) {
  const c = site.cfg.contacts || {};
  const base = `https://${site.domain}`;
  const unsub = opt.noUnsub ? '' : `<p style="font-size:12px;color:#888">Не хочете отримувати такі листи? <a href="${base}/u/${encodeURIComponent(email)}/${sig(email)}/" style="color:#888">Відписатися</a></p>`;
  return `<!DOCTYPE html><html><body style="margin:0;background:#f4f4f8;font-family:Arial,Helvetica,sans-serif;color:#26215c">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f8;padding:24px 0"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;padding:28px">
<tr><td><a href="${base}/"><img src="${base}${esc(site.cfg.logo || '')}" alt="${esc(site.name)}" width="140" style="display:block;margin-bottom:18px"></a>
${body}
<p style="margin-top:28px">З повагою, Роман<br>${esc(site.name)}</p>
<p style="font-size:13px;color:#555">Telegram: <a href="${esc(c.telegram || 'https://t.me/roman_support_ua')}">t.me/roman_support_ua</a><br>Viber/WhatsApp: ${esc(c.phone || '+380967363663')}</p>
${unsub}</td></tr></table></td></tr></table></body></html>`;
}
const btn = (href, text) => `<p style="margin:22px 0"><a href="${href}" style="background:#534ab7;color:#fff;text-decoration:none;padding:13px 26px;border-radius:8px;font-weight:bold;display:inline-block">${text}</a></p>`;
const toText = (html) => html.replace(/<br\s*\/?>/g, '\n').replace(/<\/p>/g, '\n\n').replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, '$2 ($1)').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

// Один лист на (вид, ref): повторно не шлемо. Відписані не отримують нічого, крім листів про замовлення.
async function send(site, kind, ref, email, subject, html, opt = {}) {
  email = String(email || '').toLowerCase();
  // opt.force (ручна відправка зі списку): стара «чернетка» (dry) не заважає, лише справді надісланий лист
  const dupSt = opt.force ? ['sent', 'sent'] : ['sent', 'dry'];
  if (db.prepare('SELECT 1 FROM mail_log WHERE site=? AND kind=? AND ref=? AND status IN (?,?)').get(site.id, kind, String(ref), ...dupSt)) return 'dup';
  if (kind !== 'order' && db.prepare('SELECT 1 FROM unsub WHERE email=?').get(email)) return 'unsub';
  // Справжня відправка - лише з SHOP_MAIL_LIVE=1 (тексти й частоту погоджує Вадим), інакше «чернетка» в адмінці
  const live = process.env.SHOP_LIVE === '1' && process.env.SHOP_MAIL_LIVE === '1' && !site.cfg.staging && process.env.CRM_SHOP_KEY;
  let status = 'dry', error = null;
  if (live) {
    try {
      const r = await pay.crmMail({ shop: site.id.toUpperCase(), to: email, subject, html, text: toText(html), kind, ref: String(ref) });
      if (r.ok) status = 'sent';
      else if (r.status === 429) return 'later'; // ліміт CRM - спробуємо наступного разу
      else { status = 'error'; error = JSON.stringify(r).slice(0, 300); }
    } catch (e) { status = 'error'; error = e.message; }
  }
  db.prepare('INSERT INTO mail_log(site,kind,ref,email,subject,html,status,error,created_at) VALUES (?,?,?,?,?,?,?,?,?)').run(site.id, kind, String(ref), email, subject, html, status, error, Date.now());
  return status;
}

let H = null, C = null;
const cartLink = (site, items, promo) => `https://${site.domain}/cart/?add=${encodeURIComponent(items.map((i) => `${i.sku || i.article}:${i.qty || 1}`).join(','))}${promo ? `&promo=${encodeURIComponent(promo)}` : ''}`;

// ---------- 1. незавершене замовлення ----------
async function cartJob(site, st, now) {
  const rows = db.prepare('SELECT * FROM carts WHERE site=? AND recovered IS NULL AND mailed_at IS NULL AND updated_at < ? AND updated_at > ? LIMIT 20').all(site.id, now - st.cartMailMinutes * 60e3, now - 3 * 864e5);
  for (const c of rows) {
    // уже купив цю ж пошту після кошика (наприклад, в 1 клік на іншому пристрої)
    if (db.prepare('SELECT 1 FROM orders WHERE site=? AND email=? COLLATE NOCASE AND created_at > ?').get(site.id, c.email, c.created_at - 60e3)) { db.prepare('UPDATE carts SET recovered=-1 WHERE site=? AND email=?').run(site.id, c.email); continue; }
    const items = J(c.items, []);
    const lines = items.map((i) => { const p = C.productRow(site, i.sku, 'uk'); return p && p.in_stock ? { ...i, name: p.name_uk, price: p.price } : null; }).filter(Boolean);
    if (!lines.length) { db.prepare('UPDATE carts SET mailed_at=? WHERE site=? AND email=?').run(now, site.id, c.email); continue; }
    const name = c.name ? esc(c.name.split(' ')[0]) : '';
    const html = layout(site, c.email, `<p>Вітаю${name ? ', ' + name : ''}!</p>
<p>Ви почали оформлювати замовлення, але не завершили його. Товари чекають у кошику:</p>
<ul>${lines.map((l) => `<li>${esc(l.name)}${l.qty > 1 ? ` × ${l.qty}` : ''} - ${money(l.price * l.qty)}</li>`).join('')}</ul>
<p>Після оплати ключ приходить на пошту автоматично, зазвичай за кілька хвилин.</p>
${btn(cartLink(site, lines), 'Завершити замовлення')}
<p>Якщо щось не вийшло з оплатою або є питання - просто дайте відповідь на цей лист.</p>`);
    const r = await send(site, 'cart', `${c.email}:${c.updated_at}`, c.email, 'Ваше замовлення чекає в кошику', html);
    if (r !== 'later') db.prepare('UPDATE carts SET mailed_at=? WHERE site=? AND email=?').run(now, site.id, c.email);
  }
}

// ---------- 2. «Усе запрацювало?» + відгук (макет погоджено Вадимом 31.12: зірки, без промокоду) ----------
// Шлемо лише вдень за Києвом (10:00-20:00), щоб лист не приходив уночі.
const kyivHour = (t) => +new Date(t).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Kyiv' });
function reviewHtml(site, o) {
  const B = `https://${site.domain}`, c = site.cfg.contacts || {};
  const items = J(o.items, []), first = items[0] || {};
  const p = first.article ? C.productRow(site, first.article, 'uk') : null;
  const img = p ? J(p.images, [])[0] : null;
  const title = (p && p.name_uk || first.title || '').split(' - ')[0];
  const base = `${B}/review/${o.number}/${o.token}/`;
  // Зірки й лого - картинками: темний режим Gmail перефарбовує текст (зірки ставали коричневими) і ховав темне лого на темному тлі (тест 31.12)
  // Вадим 31.12: зірка відкриває відповідь у пошті клієнта з уже вписаною оцінкою - клієнт дописує слова і надсилає; CRM публікує сама.
  // Для тих, у кого mailto нічого не відкриває (комп'ютер без поштової програми), під зірками - «або оцініть на сайті».
  const sup = (c.email) || ('support@' + site.domain);
  const mt = (n) => `mailto:${sup}?subject=${encodeURIComponent(`Відгук до замовлення №${o.number}`)}&body=${encodeURIComponent(`Оцінка: ${n} з 5\n\nВаш відгук: `)}`;
  const star = (n) => `<td align="center" style="padding:0 3px"><a href="${mt(n)}" style="text-decoration:none"><img src="${B}/static/mail/star-empty.png" width="44" height="44" alt="${n}&#9734;" style="display:block;border:0"></a></td>`;
  const email = String(o.email).toLowerCase();
  return `<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Усе запрацювало?</title></head>
<body style="margin:0;padding:0;background:#f2f1f8;font-family:Arial,Helvetica,sans-serif;color:#26215c">
<div style="display:none;max-height:0;overflow:hidden">Перевіримо, чи все гаразд із ${esc(title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f1f8"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px">
<tr><td style="padding:22px 28px 0">${site.id === 'sk' ? `<img src="${B}/static/mail/logo-mail.png" width="140" height="48" alt="${esc(site.name)}" style="display:block;border:0">` : `<img src="${B}${esc(site.cfg.logo || '')}" width="120" alt="${esc(site.name)}" style="display:block;border:0">`}</td></tr>
<tr><td align="center" style="padding:22px 28px 0"><h1 style="margin:0;font-size:26px;line-height:32px;color:#26215c">Усе запрацювало?</h1>
<p style="margin:10px 0 0;font-size:16px;line-height:24px;color:#4a4670">Дякуємо за покупку в ${esc(site.name)}! Хочемо переконатися, що з ${items.length > 1 ? 'вашим замовленням' : esc(title)} усе гаразд.</p></td></tr>
<tr><td align="center" style="padding:20px 28px 4px"><table role="presentation" cellpadding="0" cellspacing="0" style="background:#f6f5fc;border-radius:12px;width:100%"><tr>
${img ? `<td width="72" style="padding:12px"><img src="${B}${esc(img)}" width="60" height="60" alt="" style="display:block;border-radius:8px"></td>` : ''}
<td style="padding:12px;font-size:15px;line-height:20px"><b>${esc(title)}</b>${items.length > 1 ? ` <span style="color:#8a87a6">та ще ${items.length - 1}</span>` : ''}<br><span style="color:#8a87a6;font-size:13px">Замовлення №${o.number}</span></td></tr></table></td></tr>
<tr><td align="center" style="padding:8px 24px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${[1, 2, 3, 4, 5].map(star).join('')}</tr></table>
<p style="margin:6px 0 0;font-size:13px;color:#8a87a6">Натисніть на зірку - відкриється відповідь з вашою оцінкою, допишіть пару слів і надішліть. Додамо у відгуки на сайті.</p>
<p style="margin:8px 0 0;font-size:13px"><a href="${base}" style="color:#534ab7">Або оцініть на сайті</a></p></td></tr>
<tr><td style="padding:24px 28px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e8e6f3"><tr><td style="padding-top:18px;font-size:15px;line-height:22px;color:#26215c"><b>Щось не вийшло?</b> Напишіть нам - допоможемо швидко, а за потреби безкоштовно замінимо ключ.</td></tr></table></td></tr>
<tr><td align="center" style="padding:14px 28px 0">
<a href="${esc(c.telegram || 'https://t.me/roman_support_ua')}" style="display:inline-block;background:#534ab7;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 22px;border-radius:10px;margin:4px">Написати в Telegram</a>
<a href="viber://chat?number=%2B380967363663" style="display:inline-block;background:#ffffff;color:#534ab7;border:2px solid #534ab7;text-decoration:none;font-weight:bold;font-size:15px;padding:10px 20px;border-radius:10px;margin:4px">Viber</a></td></tr>
<tr><td style="padding:26px 28px 24px;font-size:14px;line-height:21px;color:#4a4670">З повагою, Роман<br>${esc(site.name)}<br><span style="color:#8a87a6">Viber/WhatsApp: ${esc(c.phone || '+380967363663')}</span></td></tr>
</table>
<p style="font-size:12px;color:#a09dbb;margin:14px 0 0">Ви отримали цей лист, бо купили на ${esc(site.domain)}. <a href="${B}/u/${encodeURIComponent(email)}/${sig(email)}/" style="color:#a09dbb">Не надсилати таких листів</a></p>
</td></tr></table></body></html>`;
}
// Чи варто питати: той самий покупець уже отримав такий лист за 30 днів, уже лишав відгук, або щойно говорив з нами (CRM) - не пишемо
async function reviewSkip(site, o, now) {
  const email = String(o.email || '').toLowerCase();
  if (db.prepare("SELECT 1 FROM mail_log WHERE site=? AND kind='review' AND status='sent' AND email=? AND created_at>?").get(site.id, email, now - 30 * 864e5)) return 'asked';
  if (db.prepare("SELECT 1 FROM orders WHERE site=? AND email=? COLLATE NOCASE AND mailed LIKE '%\"reviewed\"%' AND paid_at>?").get(site.id, email, now - 60 * 864e5)) return 'reviewed';
  // видано й не повернено (аркуш бота через CRM); ще не видано - «notissued», спитаємо пізніше
  try {
    const d = await pay.crmGet(`/api/shop/orders/${site.id.toUpperCase()}/${o.number}/delivery?email=${encodeURIComponent(email)}`);
    if (d && !d.error) { if (/поверн|скасов|refund/i.test(d.status || '')) return 'refund'; if (!d.issued) return 'notissued'; }
  } catch {}
  try {
    const r = await pay.crmGet(`/api/shop/contact?email=${encodeURIComponent(email)}&phone=${encodeURIComponent(o.phone || '')}&since=${o.paid_at || o.created_at}`);
    if (r && r.talked) return 'chat';
  } catch {}
  return null;
}
// Ручний список (Вадим 1.01: «завтра по тим, хто останній тиждень... на ручну»): [{n, at}] у kv review:queue:<site>, листи розтягнуті в часі
async function reviewQueueJob(site, now) {
  const k = 'review:queue:' + site.id;
  const q = J((db.prepare('SELECT v FROM kv WHERE k=?').get(k) || {}).v, []);
  if (!q.length || process.env.SHOP_MAIL_LIVE !== '1' || process.env.SHOP_LIVE !== '1') return; // ручний список - лише справжня відправка
  const rest = [];
  for (const it of q) {
    if (it.at > now) { rest.push(it); continue; }
    const o = db.prepare('SELECT * FROM orders WHERE site=? AND number=?').get(site.id, +it.n);
    const m = o ? J(o.mailed, {}) : {};
    if (!o || !['paid', 'issued'].includes(o.status) || m.reviewed) continue;
    const r = await send(site, 'review', o.number, o.email, `Усе запрацювало? Замовлення №${o.number}`, reviewHtml(site, o), { force: true });
    if (r === 'later') { rest.push({ ...it, at: now + 10 * 60e3 }); continue; }
    m.review = now; m.reviewManual = r; db.prepare('UPDATE orders SET mailed=? WHERE site=? AND number=?').run(JSON.stringify(m), site.id, o.number);
    console.log('[review-queue]', site.id, o.number, r);
  }
  db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(rest));
}
async function reviewJob(site, st, now) {
  const h = kyivHour(now);
  if (h < 10 || h >= 20) return;
  await reviewQueueJob(site, now);
  const rows = db.prepare("SELECT * FROM orders WHERE site=? AND status IN ('paid','issued') AND paid_at < ? AND paid_at > ? AND (upsell_of IS NULL) LIMIT 40").all(site.id, now - st.reviewMailHours * 3600e3, now - 7 * 864e5);
  let sent = 0;
  for (const o of rows) {
    if (sent >= 4) return; // не більше 4 листів за 5 хв - розтягуємо, щоб не виглядати розсилкою
    const m = J(o.mailed, {});
    if (m.review || m.reviewed) continue;
    const skip = await reviewSkip(site, o, now);
    if (skip === 'notissued') continue;
    if (skip) { m.review = now; m.reviewSkip = skip; db.prepare('UPDATE orders SET mailed=? WHERE site=? AND number=?').run(JSON.stringify(m), site.id, o.number); continue; }
    // ім'я не ставимо: з замовлення воно в називному відмінку («Олена, усе...»), а кличний автоматом виходить з помилками
    const r = await send(site, 'review', o.number, o.email, `Усе запрацювало? Замовлення №${o.number}`, reviewHtml(site, o));
    if (r === 'later') return;
    if (r === 'sent') sent++;
    m.review = now; db.prepare('UPDATE orders SET mailed=? WHERE site=? AND number=?').run(JSON.stringify(m), site.id, o.number);
  }
}

// ---------- 3. строк дії закінчується: продовжити в 1 клік ----------
async function expiryJob(site, st, now) {
  const rows = db.prepare("SELECT * FROM orders WHERE site=? AND status IN ('paid','issued') AND sub_id IS NULL AND paid_at > ?").all(site.id, now - 800 * 864e5);
  let k = 0;
  for (const o of rows) {
    const m = J(o.mailed, {});
    const due = [];
    for (const i of J(o.items, [])) {
      const p = C.productRow(site, i.article, 'uk'); if (!p) continue;
      const days = H.termDays(p); if (!days || days < 28) continue;
      const end = o.paid_at + days * 864e5;
      if (now >= end - st.expiryDays * 864e5 && now < end + 3 * 864e5 && !m['exp_' + i.article]) due.push({ ...i, p, end });
    }
    if (!due.length) continue;
    const promo = H.ensureNextPromo(site, o);
    const inStock = due.filter((d) => d.p.in_stock);
    const endStr = new Date(due[0].end).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', timeZone: 'Europe/Kyiv' });
    const html = layout(site, o.email, `<p>Вітаю${o.name ? ', ' + esc(o.name.split(' ')[0]) : ''}!</p>
<p>Нагадуємо: ${endStr} закінчується строк дії ${due.length > 1 ? 'товарів' : 'товару'} із замовлення №${o.number}:</p>
<ul>${due.map((d) => `<li>${esc(d.p.name_uk)}</li>`).join('')}</ul>
${inStock.length ? `<p>Щоб не залишитися без захисту і доступу, продовжте заздалегідь${promo ? ` - з вашим промокодом <b>${esc(promo)}</b> буде на ${st.nextPromoPercent}% дешевше` : ''}.</p>${btn(cartLink(site, inStock.map((d) => ({ sku: d.article, qty: d.qty })), promo), 'Продовжити')}` : '<p>Напишіть нам, підберемо продовження.</p>'}`);
    const r = await send(site, 'expiry', `${o.number}:${due.map((d) => d.article).join(',')}`, o.email, `Закінчується строк дії: замовлення №${o.number}`, html);
    if (r === 'later') return;
    for (const d of due) m['exp_' + d.article] = now;
    db.prepare('UPDATE orders SET mailed=? WHERE site=? AND number=?').run(JSON.stringify(m), site.id, o.number);
    if (++k >= 20) return;
  }
}

// ---------- 4. товар знову в наявності ----------
async function stockJob(site, st, now) {
  const rows = db.prepare('SELECT w.*, p.name_uk, p.price FROM stock_watch w JOIN products p ON p.site=w.site AND p.sku=w.sku WHERE w.site=? AND w.notified_at IS NULL AND p.in_stock=1 LIMIT 20').all(site.id);
  for (const w of rows) {
    const p = C.productRow(site, w.sku, 'uk');
    const html = layout(site, w.email, `<p>Вітаю!</p><p>Товар, на який ви підписалися, знову в наявності:</p><p><b>${esc(w.name_uk)}</b> - ${money(w.price)}</p>${btn(`https://${site.domain}${p && p.path ? p.path : '/'}`, 'Купити')}`);
    const r = await send(site, 'stock', `${w.sku}:${w.email}`, w.email, `З'явився в наявності: ${w.name_uk.split(' - ')[0]}`, html);
    if (r === 'later') return;
    db.prepare('UPDATE stock_watch SET notified_at=? WHERE site=? AND sku=? AND email=?').run(now, site.id, w.sku, w.email);
  }
}

let running = false;
async function tick() {
  if (running) return; running = true;
  try {
    const now = Date.now();
    for (const site of Object.values(C.sites().byId)) {
      const st = settings.get(site.id);
      if (st.mails.cart) await cartJob(site, st, now);
      if (st.mails.review) await reviewJob(site, st, now);
      if (st.mails.expiry) await expiryJob(site, st, now);
      if (st.mails.stock) await stockJob(site, st, now);
    }
  } catch (e) { console.error('mail jobs', e); } finally { running = false; }
}
function start(ctx, helpers) {
  C = ctx; H = helpers;
  if (process.env.SHOP_JOBS === '0') return;
  setTimeout(tick, 20e3).unref();
  setInterval(tick, 5 * 60e3).unref();
}

module.exports = { send, sig, start, tick, layout, reviewHtml, reviewSkip };
