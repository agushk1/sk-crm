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
async function send(site, kind, ref, email, subject, html) {
  email = String(email || '').toLowerCase();
  if (db.prepare('SELECT 1 FROM mail_log WHERE site=? AND kind=? AND ref=? AND status IN (?,?)').get(site.id, kind, String(ref), 'sent', 'dry')) return 'dup';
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

// ---------- 2. відгук + персональний промокод ----------
async function reviewJob(site, st, now) {
  const rows = db.prepare("SELECT * FROM orders WHERE site=? AND status IN ('paid','issued') AND paid_at < ? AND paid_at > ? AND (upsell_of IS NULL) LIMIT 40").all(site.id, now - st.reviewMailHours * 3600e3, now - 7 * 864e5);
  for (const o of rows) {
    const m = J(o.mailed, {});
    if (m.review || m.reviewed) continue;
    const promo = H.ensureNextPromo(site, o);
    const base = `https://${site.domain}/review/${o.number}/${o.token}/`;
    const stars = [5, 4, 3, 2, 1].map((n) => `<a href="${base}?r=${n}" style="font-size:30px;color:#f5a623;text-decoration:none">${'★'.repeat(n)}</a>`).join('<br>');
    const html = layout(site, o.email, `<p>Вітаю${o.name ? ', ' + esc(o.name.split(' ')[0]) : ''}!</p>
<p>Дякуємо за замовлення №${o.number}. Підкажіть, будь ласка, чи все вдалося з активацією? Оцініть покупку - це займе 10 секунд:</p>
<p style="line-height:1.4">${stars}</p>
<p>Якщо щось не працює - дайте відповідь на цей лист, допоможемо або замінимо ключ.</p>
${promo ? `<p style="background:#f0eefc;border-radius:8px;padding:14px">Ваш особистий промокод на наступну покупку: <b>${esc(promo)}</b> (−${st.nextPromoPercent}%, діє ${st.nextPromoDays} днів).</p>` : ''}`);
    const r = await send(site, 'review', o.number, o.email, `Як вам замовлення №${o.number}?`, html);
    if (r === 'later') return;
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

module.exports = { send, sig, start, tick, layout };
