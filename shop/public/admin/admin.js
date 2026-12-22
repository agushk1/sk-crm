// Адмінка магазину: товари, сторінки, промокоди, відгуки. Без фреймворків.
(function () {
  var app = document.getElementById('app');
  var ME = {}, CATS = null, PRODUCTS = null;
  var STICKERS = [['Хіт', 'c-hit'], ['Новинка', 'c-new'], ['Комплект', 'c-set'], ['Акція', 'c-sale']];

  // ---------- утиліти ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function api(method, url, body, raw) {
    var o = { method: method, headers: {}, credentials: 'same-origin' };
    if (raw) { o.body = raw; o.headers['Content-Type'] = raw.type || 'application/octet-stream'; }
    else if (body !== undefined) { o.body = JSON.stringify(body); o.headers['Content-Type'] = 'application/json'; }
    return fetch('/admin/api' + url, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) { route('login'); throw j; }
        if (!r.ok) throw j;
        return j;
      });
    });
  }
  function toast(msg, bad) {
    var t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, bad ? 4000 : 1800);
  }
  function fail(e) { toast((e && e.error) || 'Помилка, спробуйте ще раз', true); }
  function money(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function siteUrl(p) { return location.origin + p; }
  var dirty = false;
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- маршрути ----------
  function route(r) { location.hash = '#' + r; }
  function render() {
    var h = location.hash.slice(1) || 'products';
    if (dirty && !confirm('Є незбережені зміни. Вийти без збереження?')) { dirty = false; history.back(); return; }
    dirty = false;
    var m;
    if (/^setup=/.test(h)) return viewSetup(h.slice(6));
    if (h === 'login') return viewLogin();
    if (!ME.ok) return viewLogin();
    if (h === 'products') return shell('products', viewProducts);
    if ((m = h.match(/^product\/(.+)$/))) return shell('products', function (el) { viewProduct(el, decodeURIComponent(m[1])); });
    if (h === 'new') return shell('products', viewNew);
    if (h === 'pages' || /^pages\//.test(h)) return shell('pages', function (el) { viewPages(el, h.split('/')[1] || 'category'); });
    if ((m = h.match(/^page\/(.+)$/))) return shell('pages', function (el) { viewPage(el, decodeURIComponent(m[1])); });
    if (h === 'promo') return shell('promo', viewPromo);
    if (h === 'reviews') return shell('reviews', viewReviews);
    if (h === 'account') return shell('account', viewAccount);
    if (h === 'settings') return shell('settings', viewSettings);
    if (h === 'mails') return shell('mails', viewMails);
    if (h === 'stats') return shell('stats', viewStats);
    route('products');
  }
  window.addEventListener('hashchange', render);

  function shell(tab, fn) {
    app.innerHTML = '<header class="top"><b>' + esc(ME.name || 'Магазин') + '</b><nav>' +
      [['products', 'Товари'], ['pages', 'Сторінки'], ['promo', 'Промокоди'], ['reviews', 'Відгуки'], ['settings', 'Оплата і продажі'], ['mails', 'Листи'], ['stats', 'Підписки і швидкість'], ['account', 'Пароль']].map(function (t) { return '<a href="#' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') +
      '</nav><a class="site" href="/" target="_blank">На сайт ↗</a><button class="out" title="Вийти" data-out>⎋</button></header><div class="wrapA" id="main"></div>';
    $('[data-out]').onclick = function () { api('POST', '/logout', {}).then(function () { ME.ok = false; route('login'); }); };
    fn($('#main'));
  }

  // ---------- вхід ----------
  function viewLogin() {
    if (ME.ok) return route('products');
    app.innerHTML = '<form class="login"><h1>Вхід в адмінку</h1><p>' + esc(ME.name || '') + '</p>' +
      (ME.hasPassword ? '<input type="password" name="pw" placeholder="Пароль" autocomplete="current-password" required autofocus><button class="btnA" style="width:100%">Увійти</button>' : '<p>Пароль ще не встановлено. Відкрийте посилання для першого входу.</p>') + '</form>';
    var f = $('form.login');
    f.onsubmit = function (e) {
      e.preventDefault();
      api('POST', '/login', { password: f.pw.value }).then(function () { ME.ok = true; route('products'); render(); }).catch(fail);
    };
  }
  function viewSetup(token) {
    app.innerHTML = '<form class="login"><h1>Перший вхід</h1><p>Придумайте пароль для адмінки (мінімум 8 символів). Посилання спрацює лише один раз.</p>' +
      '<input type="password" name="pw" placeholder="Новий пароль" autocomplete="new-password" minlength="8" required autofocus><input type="password" name="pw2" placeholder="Ще раз" autocomplete="new-password" required><button class="btnA" style="width:100%">Зберегти і увійти</button></form>';
    var f = $('form.login');
    f.onsubmit = function (e) {
      e.preventDefault();
      if (f.pw.value !== f.pw2.value) return toast('Паролі не збігаються', true);
      api('POST', '/setup', { token: token, password: f.pw.value }).then(function () { ME.ok = true; ME.hasPassword = true; history.replaceState(null, '', '/admin/#products'); render(); }).catch(fail);
    };
  }

  // ---------- Оплата і продажі ----------
  function viewSettings(el) {
    el.innerHTML = '<p class="muted">Завантаження…</p>';
    api('GET', '/settings').then(function (S) {
      var fop = S.fopText || S.fopDefault || { uk: '', ru: '' };
      var mono = S.mono || {};
      var AD = S.ads || {}, cp = function (label, v) { return '<div class="tokrow"><span style="min-width:150px">' + label + '</span><input readonly value="' + esc(v || '') + '"><button type="button" class="btnA sec" data-cp="' + esc(v || '') + '">Скопіювати</button></div>'; };
      el.innerHTML =
        '<div class="card" id="ads"><h3>Google Ads: файли прибутку (розклад завантажень HTTPS)</h3><p class="muted">Google Ads забирає ці файли за розкладом. Адреси й пароль нікому не пересилайте.</p>' +
        cp('Конверсії (URL)', AD.conv) + cp('Повернення (URL)', AD.adj) + cp('Ім’я користувача', AD.user) + cp('Пароль', AD.pass) + '</div>' +
        '<div class="card" id="mono"><h3>MonoPay (оплата карткою, Apple Pay, Google Pay)</h3>' +
        (mono.set ? '<p class="okline">✓ Токен збережено (…' + esc(mono.tail) + ')' + (mono.info && mono.info.merchantName ? ' - мерчант <b>' + esc(mono.info.merchantName) + '</b>' : '') + '</p>' : '<p class="warnline">Токен ще не введено - оплата карткою не працює.</p>') +
        '<ol class="muted steps"><li>Відкрийте <a href="https://web.monobank.ua/" target="_blank" rel="noopener">web.monobank.ua</a> → ФОП → Еквайринг (Інтернет-еквайринг) → Налаштування.</li><li>Скопіюйте «Токен для API» (X-Token) і вставте нижче. Токен зберігається лише на сервері, назад ніде не показується.</li></ol>' +
        '<form class="tokrow" data-tok><input name="token" type="password" autocomplete="off" placeholder="Вставте токен з кабінету mono"><button class="btnA">Перевірити і зберегти</button></form>' +
        (mono.set ? '<div class="bar" style="margin-top:10px"><button class="btnA sec" data-check>Перевірити зв’язок з mono</button><button class="btnA danger" data-deltok>Видалити токен</button></div>' : '') +
        '<p class="muted">Перевірка лише читає назву мерчанта - жодних платежів. Магазин у тестовому режимі: ' + (S.live ? '<b>БОЙОВИЙ</b>' : 'замовлення не йдуть у бот і CRM') + '.</p></div>' +
        '<div class="card"><h3>Оплата переказом на ФОП - текст для покупця</h3><div class="grid2"><div class="fld"><span>Українською</span><textarea data-s="fop_uk" rows="4">' + esc(fop.uk) + '</textarea></div><div class="fld"><span>Російською</span><textarea data-s="fop_ru" rows="4">' + esc(fop.ru) + '</textarea></div></div><p class="muted">Показується на «Дякую» після вибору «Переказом на рахунок ФОП». Можна HTML.</p></div>' +
        '<div class="card"><h3>Продажі на «Дякую» і повторні покупки</h3><div class="row3">' +
        num('upsellPercent', 'Знижка на пропозицію в 1 клік, %', S) + num('upsellHours', 'Пропозиція діє, годин', S) + num('subDiscount', 'Знижка за підписку, %', S) +
        num('nextPromoPercent', 'Промокод на наступну покупку, %', S) + num('nextPromoDays', 'Промокод діє, днів', S) + num('expiryDays', 'Нагадати до закінчення за, днів', S) + '</div>' +
        '<div class="fld"><span>Ручні пари для пропозиції (необов’язково): артикул або розділ → артикули через кому, по рядку</span><textarea data-s="upsellMap" rows="3" placeholder="/windows-11/ = office2024proplus, office2021proplus">' + esc(Object.keys(S.upsellMap || {}).map(function (k) { return k + ' = ' + S.upsellMap[k].join(', '); }).join('\n')) + '</textarea></div>' +
        '<p class="muted">Без ручних пар: купив Windows - пропонуємо Office, купив Office - Windows, інше - ESET / Windows / Office.</p></div>' +
        '<div class="card"><h3>Тексти очікування на «Дякую»</h3><div class="grid2"><div class="fld"><span>Автовидача (укр.)</span><textarea data-s="aw_uk" rows="2">' + esc(S.autoWait.uk) + '</textarea></div><div class="fld"><span>Автовидача (рос.)</span><textarea data-s="aw_ru" rows="2">' + esc(S.autoWait.ru) + '</textarea></div><div class="fld"><span>Ручна видача (укр.)</span><textarea data-s="mw_uk" rows="2">' + esc(S.manualWait.uk) + '</textarea></div><div class="fld"><span>Ручна видача (рос.)</span><textarea data-s="mw_ru" rows="2">' + esc(S.manualWait.ru) + '</textarea></div></div></div>' +
        '<div class="card"><h3>Листи покупцям</h3><div class="chips">' + [['cart', 'Незавершене замовлення'], ['review', 'Відгук + промокод'], ['expiry', 'Закінчується строк'], ['stock', 'З’явився в наявності']].map(function (m) { return '<label class="sw"><input type="checkbox" data-mail="' + m[0] + '"' + (S.mails[m[0]] ? ' checked' : '') + '><i></i><span>' + m[1] + '</span></label>'; }).join(' ') + '</div><div class="row3">' + num('cartMailMinutes', 'Лист про кошик через, хв', S) + num('reviewMailHours', 'Прохання про відгук через, год', S) + '</div></div>' +
        '<div class="card"><h3>Серверні конверсії</h3><div class="fld"><span>GA4 Measurement Protocol api_secret (GA4 → Адміністратор → Потоки даних → Measurement Protocol)</span><input data-s="ga4Secret" value="' + esc(S.ga4Secret) + '" autocomplete="off"></div><div class="fld"><span>Скрипт збору конверсій Google Ads (Apps Script /exec)</span><input data-s="roasEndpoint" value="' + esc(S.roasEndpoint) + '" placeholder="https://script.google.com/macros/s/.../exec"></div><p class="muted">Покупка зараховується з сервера, навіть якщо покупець закрив вкладку або має блокувальник реклами.</p></div>' +
        '<div class="savebar"><span class="msg muted" data-msg></span><button class="btnA" data-save>Зберегти</button></div>';
      $('[data-tok]', el).onsubmit = function (e) {
        e.preventDefault(); var b = $('button', this), v = this.token.value.trim(); if (!v) return;
        b.disabled = true;
        api('PUT', '/mono-token', { token: v }).then(function (r) { toast('Токен прийнято: ' + ((r.info && r.info.merchantName) || 'ок')); viewSettings(el); }).catch(fail).then(function () { b.disabled = false; });
      };
      [].forEach.call(el.querySelectorAll('[data-cp]'), function (b) { b.onclick = function () { navigator.clipboard.writeText(b.getAttribute('data-cp')).then(function () { toast('Скопійовано'); }); }; });
      var ch = $('[data-check]', el); if (ch) ch.onclick = function () { api('POST', '/mono-check', {}).then(function (r) { toast('Зв’язок є: ' + (r.info.merchantName || r.info.merchantId)); }).catch(fail); };
      var dl = $('[data-deltok]', el); if (dl) dl.onclick = function () { if (confirm('Видалити токен? Оплата карткою перестане працювати.')) api('PUT', '/mono-token', { token: '' }).then(function () { viewSettings(el); }).catch(fail); };
      el.addEventListener('input', function (e) { if (!e.target.closest('[data-tok]')) dirty = true; });
      $('[data-save]', el).onclick = function () {
        var g = function (n) { return $('[data-s=' + n + ']', el).value; };
        var map = {}; g('upsellMap').split('\n').forEach(function (l) { var p = l.split('='); if (p.length === 2 && p[0].trim()) map[p[0].trim()] = p[1].split(',').map(function (x) { return x.trim(); }).filter(Boolean); });
        var body = { fopText: { uk: g('fop_uk'), ru: g('fop_ru') }, autoWait: { uk: g('aw_uk'), ru: g('aw_ru') }, manualWait: { uk: g('mw_uk'), ru: g('mw_ru') }, upsellMap: map, ga4Secret: g('ga4Secret'), roasEndpoint: g('roasEndpoint').trim(), mails: {} };
        $$('[data-n]', el).forEach(function (i) { body[i.getAttribute('data-n')] = i.value; });
        $$('[data-mail]', el).forEach(function (i) { body.mails[i.getAttribute('data-mail')] = i.checked; });
        api('PUT', '/settings', body).then(function () { dirty = false; toast('Збережено'); $('[data-msg]', el).textContent = 'Збережено'; }).catch(fail);
      };
    }).catch(fail);
    function num(k, label, S) { return '<div class="fld"><span>' + label + '</span><input data-n="' + k + '" inputmode="numeric" value="' + esc(S[k]) + '"></div>'; }
  }

  // ---------- Листи ----------
  var KIND = { cart: 'Незавершене замовлення', review: 'Відгук + промокод', expiry: 'Закінчується строк', stock: 'З’явився в наявності', order: 'Замовлення' };
  var MST = { sent: ['Надіслано', 'ok'], dry: ['Чернетка (тестовий режим)', 'mut'], error: ['Помилка', 'bad'] };
  function viewMails(el) {
    el.innerHTML = '<p class="muted">Завантаження…</p>';
    api('GET', '/mails').then(function (M) {
      el.innerHTML = '<div class="card"><h3>Зразки листів</h3><p class="muted">Так виглядатимуть листи покупцям. Шлються з пошти підтримки через CRM, відповідь клієнта падає в його розмову в CRM. Не частіше 3 листів на адресу за добу, у кожному - «Відписатися».</p><div class="bar">' +
        Object.keys(KIND).filter(function (k) { return k !== 'order'; }).map(function (k) { return '<button class="btnA sec" data-prev="' + k + '">' + KIND[k] + '</button>'; }).join('') + '</div><iframe class="mailframe" data-frame sandbox="" hidden></iframe></div>' +
        '<div class="card"><h3>Журнал</h3><p class="muted">Кошиків з поштою без замовлення: ' + M.carts + ' · чекають на наявність: ' + M.watch + '</p>' +
        (M.list.length ? '<div class="mlist">' + M.list.map(function (m) { var s = MST[m.status] || [m.status, 'mut']; return '<div class="mrow"><span class="muted">' + new Date(m.created_at).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '</span><b>' + esc(KIND[m.kind] || m.kind) + '</b><span>' + esc(m.email) + '</span><span class="tag ' + s[1] + '">' + s[0] + '</span><button class="btnA sec" data-open="' + m.id + '">Переглянути</button></div>'; }).join('') + '</div>' : '<p class="muted">Ще не було жодного листа.</p>') + '</div>';
      el.addEventListener('click', function (e) {
        var f = $('[data-frame]', el), b = e.target.closest('[data-prev],[data-open]');
        if (!b) return;
        f.hidden = false; f.src = '/admin/api/' + (b.hasAttribute('data-prev') ? 'mail-preview/' + b.getAttribute('data-prev') : 'mails/' + b.getAttribute('data-open'));
        f.scrollIntoView({ behavior: 'smooth' });
      });
    }).catch(fail);
  }

  // ---------- Підписки і швидкість ----------
  function viewStats(el) {
    el.innerHTML = '<p class="muted">Завантаження…</p>';
    Promise.all([api('GET', '/subscriptions'), api('GET', '/speed'), api('GET', '/orders-local')]).then(function (r) {
      var subs = r[0], sp = r[1], orders = r[2];
      var SS = { pending: 'Очікує першої оплати', active: 'Активна', cancelled: 'Скасована', failed: 'Помилка' };
      var good = { LCP: 2500, INP: 200, CLS: 0.1, TTFB: 800 };
      el.innerHTML = '<div class="card"><h3>Підписки з автосписанням</h3>' + (subs.length ? '<div class="mlist">' + subs.map(function (s) { return '<div class="mrow"><b>№' + s.order_number + '</b><span>' + esc(s.sku) + ' · ' + money(s.amount) + ' грн / ' + esc(s.interval) + '</span><span>' + esc(s.email) + '</span><span class="tag ' + (s.status === 'active' ? 'ok' : 'mut') + '">' + (SS[s.status] || s.status) + '</span><span class="muted">списань: ' + s.charges + '</span></div>'; }).join('') + '</div>' : '<p class="muted">Ще немає. Увімкніть підписку в картці товару (поле «Підписка з автосписанням»).</p>') + '</div>' +
        '<div class="card"><h3>Швидкість у реальних покупців (7 днів, 75-й перцентиль)</h3>' + (sp.length ? '<div class="mlist">' + sp.map(function (x) { var ok = x.p75 <= good[x.metric]; return '<div class="mrow"><b>' + x.metric + '</b><span>' + (x.device === 'm' ? 'Телефон' : 'Комп’ютер') + '</span><span>' + (x.metric === 'CLS' ? x.p75 : Math.round(x.p75) + ' мс') + '</span><span class="tag ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'добре' : 'покращити') + '</span><span class="muted">замірів: ' + x.n + '</span></div>'; }).join('') + '</div>' : '<p class="muted">Ще немає замірів - збираються з відвідувань сайту.</p>') + '<p class="muted">Норми Google: LCP до 2,5 с, INP до 200 мс, CLS до 0,1.</p></div>' +
        '<div class="card"><h3>Останні замовлення на новій платформі</h3>' + (orders.length ? '<div class="mlist">' + orders.slice(0, 30).map(function (o) { return '<div class="mrow"><b>№' + o.number + '</b><span>' + money(o.amount) + ' грн</span><span>' + esc(o.email) + '</span><span class="tag ' + (/paid|issued/.test(o.status) ? 'ok' : 'mut') + '">' + esc(o.status) + '</span><span class="muted">' + (o.upsell_of ? 'апсел до №' + o.upsell_of : o.sub_id ? 'підписка' : esc(o.payment_method || '')) + '</span></div>'; }).join('') + '</div>' : '<p class="muted">Ще немає.</p>') + '<p class="muted">Повний облік замовлень - у CRM.</p></div>';
    }).catch(fail);
  }

  function viewAccount(el) {
    el.innerHTML = '<div class="card" style="max-width:420px"><h3>Змінити пароль</h3><form><div class="fld"><span>Новий пароль</span><input type="password" name="pw" minlength="8" required autocomplete="new-password"></div><div class="fld"><span>Ще раз</span><input type="password" name="pw2" required autocomplete="new-password"></div><button class="btnA">Змінити</button><p class="muted">Після зміни всі інші пристрої вийдуть з адмінки.</p></form></div>';
    var f = $('form', el);
    f.onsubmit = function (e) { e.preventDefault(); if (f.pw.value !== f.pw2.value) return toast('Паролі не збігаються', true); api('POST', '/password', { password: f.pw.value }).then(function () { toast('Пароль змінено'); f.reset(); }).catch(fail); };
  }

  // ---------- товари: таблиця з правкою в рядку ----------
  function loadCats() { return CATS ? Promise.resolve(CATS) : api('GET', '/categories').then(function (c) { CATS = c; return c; }); }
  function viewProducts(el) {
    var st = JSON.parse(sessionStorage.getItem('pf') || '{}');
    el.innerHTML = '<div class="bar"><input type="search" placeholder="Пошук: назва або артикул" value="' + esc(st.q || '') + '" data-q><select data-cat><option value="">Усі розділи</option></select><select data-stock><option value="">Усі</option><option value="1">В наявності</option><option value="0">Немає в наявності</option><option value="hidden">Приховані</option></select><a class="btnA" href="#new">+ Новий товар</a></div><p class="muted count" data-count></p><div class="plist" data-list><p class="muted" style="padding:16px">Завантаження…</p></div>';
    Promise.all([api('GET', '/products'), loadCats()]).then(function (r) {
      PRODUCTS = r[0];
      $('[data-cat]', el).innerHTML += CATS.map(function (c) { return '<option value="' + esc(c.path) + '">' + (c.level ? '— ' : '') + esc(c.name) + ' (' + c.count + ')</option>'; }).join('');
      $('[data-cat]', el).value = st.cat || ''; $('[data-stock]', el).value = st.stock || '';
      draw();
    }).catch(fail);
    function draw() {
      var q = $('[data-q]', el).value.trim().toLowerCase(), cat = $('[data-cat]', el).value, stock = $('[data-stock]', el).value;
      sessionStorage.setItem('pf', JSON.stringify({ q: q, cat: cat, stock: stock }));
      var list = PRODUCTS.filter(function (p) {
        if (q && (p.name + ' ' + p.sku + ' ' + (p.name_ru || '')).toLowerCase().indexOf(q) < 0) return false;
        if (cat && p.cats.indexOf(cat) < 0) return false;
        if (stock === 'hidden') return !p.published;
        if (stock !== '' && String(p.in_stock) !== stock) return false;
        return true;
      });
      $('[data-count]', el).textContent = 'Товарів: ' + list.length + ' з ' + PRODUCTS.length + '. Ціна і наявність зберігаються одразу.';
      $('[data-list]', el).innerHTML = '<div class="prow head"><span></span><span>Товар</span><span>Ціна, грн</span><span>Стара ціна</span><span>Наявність</span><span>Стікери</span></div>' + list.slice(0, 400).map(row).join('') + (list.length > 400 ? '<p class="muted" style="padding:12px">Показано 400 - уточніть пошук</p>' : '');
    }
    function row(p) {
      return '<div class="prow" data-sku="' + esc(p.sku) + '">' + (p.image ? '<img loading="lazy" src="' + esc(p.image) + '" alt="">' : '<img alt="">') +
        '<div class="pname"><a href="#product/' + encodeURIComponent(p.sku) + '">' + esc(p.name) + '</a><span class="muted">' + esc(p.sku) + (p.delivery === 'manual' ? ' · вручну' : '') + (p.published ? '' : '<span class="tag-off">прихований</span>') + '</span></div>' +
        '<div class="c-price"><input class="num" inputmode="numeric" data-f="price" value="' + esc(p.price) + '"></div>' +
        '<div class="c-old"><input class="num" inputmode="numeric" data-f="old_price" value="' + esc(p.old_price || '') + '" placeholder="—"></div>' +
        '<div class="c-stock"><label class="sw"><input type="checkbox" data-f="in_stock"' + (p.in_stock ? ' checked' : '') + '><i></i><span>' + (p.in_stock ? 'Є' : 'Немає') + '</span></label></div>' +
        '<div class="c-st chips">' + STICKERS.map(function (s) { return '<button type="button" class="chip ' + s[1] + (p.stickers.indexOf(s[0]) >= 0 ? ' on' : '') + '" data-st="' + s[0] + '">' + s[0] + '</button>'; }).join('') + '</div></div>';
    }
    function patch(rowEl, body, field) {
      var sku = rowEl.getAttribute('data-sku');
      return api('PATCH', '/products/' + encodeURIComponent(sku), body).then(function (p) {
        var i = PRODUCTS.findIndex(function (x) { return x.sku === sku; }); if (i >= 0) PRODUCTS[i] = p;
        if (field) { field.classList.remove('err-f', 'saved'); void field.offsetWidth; field.classList.add('saved'); }
        return p;
      }).catch(function (e) { if (field) field.classList.add('err-f'); fail(e); });
    }
    el.addEventListener('input', function (e) { if (e.target.matches('[data-q]')) draw(); });
    el.addEventListener('change', function (e) {
      var t = e.target;
      if (t.matches('[data-cat],[data-stock]')) return draw();
      var r = t.closest('.prow'); if (!r) return;
      var f = t.getAttribute('data-f');
      if (f === 'in_stock') { t.parentNode.querySelector('span').textContent = t.checked ? 'Є' : 'Немає'; return patch(r, { in_stock: t.checked }, t.parentNode.querySelector('i')); }
      if (f === 'price' || f === 'old_price') { var o = {}; o[f] = t.value.replace(/\D/g, ''); patch(r, o, t); }
    });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches('input.num')) e.target.blur(); });
    el.addEventListener('click', function (e) {
      var c = e.target.closest('[data-st]'); if (!c) return;
      c.classList.toggle('on');
      var r = c.closest('.prow');
      patch(r, { stickers: $$('[data-st].on', r).map(function (x) { return x.getAttribute('data-st'); }) });
    });
  }

  // ---------- текстовий редактор (як у Хорошопі: кнопки + режим HTML) ----------
  function rte(html) {
    var w = document.createElement('div'); w.className = 'rte';
    w.innerHTML = '<div class="rte-tb">' + [['b', '<b>Ж</b>', 'bold'], ['i', '<i>К</i>', 'italic'], ['h2', 'H2', 'h2'], ['h3', 'H3', 'h3'], ['p', '¶', 'p'], ['ul', '• Список', 'insertUnorderedList'], ['ol', '1. Список', 'insertOrderedList'], ['a', '🔗', 'link'], ['img', '🖼', 'image'], ['x', '⌫ Формат', 'removeFormat'], ['html', '&lt;/&gt; HTML', 'html']].map(function (b) { return '<button type="button" data-c="' + b[2] + '" title="' + b[0] + '">' + b[1] + '</button>'; }).join('') + '</div><div class="rte-ed" contenteditable="true"></div><textarea class="src" spellcheck="false"></textarea>';
    var ed = $('.rte-ed', w), src = $('.src', w);
    ed.innerHTML = html || '';
    $('.rte-tb', w).addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
    $('.rte-tb', w).addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var c = b.getAttribute('data-c');
      if (c === 'html') { if (w.classList.contains('html')) { ed.innerHTML = src.value; } else { src.value = ed.innerHTML; } w.classList.toggle('html'); b.classList.toggle('on'); return; }
      if (w.classList.contains('html')) return;
      ed.focus();
      if (c === 'h2' || c === 'h3' || c === 'p') document.execCommand('formatBlock', false, c);
      else if (c === 'link') { var u = prompt('Адреса посилання (напр. /windows-11-pro/)'); if (u) document.execCommand('createLink', false, u); }
      else if (c === 'image') { pickImage(function (url) { ed.focus(); document.execCommand('insertImage', false, url); dirty = true; }); }
      else document.execCommand(c, false, null);
      dirty = true;
    });
    ed.addEventListener('input', function () { dirty = true; });
    src.addEventListener('input', function () { dirty = true; });
    w.getHTML = function () { return (w.classList.contains('html') ? src.value : ed.innerHTML).replace(/<p><br><\/p>/g, '').trim(); };
    return w;
  }
  function pickImage(cb) {
    var i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
    i.onchange = function () { if (i.files[0]) upload(i.files[0]).then(cb); };
    i.click();
  }
  function upload(file) {
    if (file.size > 8e6) { toast('Файл більше 8 МБ', true); return Promise.reject(); }
    toast('Завантажую…');
    return api('POST', '/upload?name=' + encodeURIComponent(file.name), undefined, file).then(function (r) { return r.url; }).catch(function (e) { fail(e); throw e; });
  }
  function counter(input, max) {
    var s = input.closest('.fld').querySelector('.len'); if (!s) return;
    var f = function () { var n = input.value.length; s.textContent = n + ' / ' + max; s.style.color = n > max ? 'var(--red)' : ''; };
    input.addEventListener('input', f); f();
  }

  // ---------- картка товару ----------
  function viewProduct(el, sku) {
    el.innerHTML = '<p class="muted">Завантаження…</p>';
    Promise.all([api('GET', '/products/' + encodeURIComponent(sku)), loadCats()]).then(function (r) { productForm(el, r[0]); }).catch(fail);
  }
  function productForm(el, P) {
    var lang = 'uk', mainCat = P.category_path, images = P.images.slice(), cats = P.cats.slice();
    var pages = { uk: P.uk || {}, ru: P.ru || {} };
    var editors = {};
    el.innerHTML = '<div class="ed-head"><a class="btnA sec" href="#products">← Товари</a><h2>' + esc(P.name_uk) + '</h2>' + (pages.uk.path ? '<a class="btnA sec" target="_blank" href="' + esc(pages.uk.path) + '">Відкрити на сайті ↗</a>' : '') + '<button class="btnA sec" data-copy>Копіювати товар</button></div>' +
      '<div class="grid2"><div>' +
      '<div class="card"><h3>Основне</h3>' +
      '<div class="fld"><span>Назва (укр.) - так у кошику, листі й автовидачі</span><input data-k="name_uk" value="' + esc(P.name_uk) + '"></div>' +
      '<div class="fld"><span>Назва (рос.)</span><input data-k="name_ru" value="' + esc(P.name_ru) + '"></div>' +
      '<div class="row3"><div class="fld"><span>Ціна, грн</span><input data-k="price" inputmode="numeric" value="' + esc(P.price) + '"></div><div class="fld"><span>Стара ціна</span><input data-k="old_price" inputmode="numeric" value="' + esc(P.old_price || '') + '" placeholder="—"></div><div class="fld"><span>Артикул</span><input value="' + esc(P.sku) + '" disabled title="Артикул - ключ для автовидачі, не змінюється"></div></div>' +
      '<div class="row3"><div class="fld"><span>Наявність</span><label class="sw"><input type="checkbox" data-k="in_stock"' + (P.in_stock ? ' checked' : '') + '><i></i><span>в наявності</span></label></div><div class="fld"><span>Видача</span><select data-k="delivery"><option value="auto">Автоматично (бот)</option><option value="manual"' + (P.delivery === 'manual' ? ' selected' : '') + '>Вручну</option></select></div><div class="fld"><span>Показувати на сайті</span><label class="sw"><input type="checkbox" data-k="published"' + (pages.uk.published ? ' checked' : '') + '><i></i><span>увімкнено</span></label></div></div>' +
      '<div class="fld"><span>Стікери</span><div class="chips">' + STICKERS.map(function (s) { return '<button type="button" class="chip ' + s[1] + (P.stickers.indexOf(s[0]) >= 0 ? ' on' : '') + '" data-st="' + s[0] + '">' + s[0] + '</button>'; }).join('') + '</div></div>' +
      '<div class="row3"><div class="fld"><span>Строк дії, днів (для листа «продовжіть»)</span><input data-k="term_days" inputmode="numeric" value="' + esc(P.term_days || '') + '" placeholder="' + (P.term_auto ? 'з назви: ' + P.term_auto : 'безстроково') + '"></div><div class="fld"><span>Підписка з автосписанням (mono)</span><select data-k="sub_interval"><option value="">Без підписки</option>' + [['1m', 'Щомісяця'], ['3m', 'Раз на 3 місяці'], ['6m', 'Раз на 6 місяців'], ['1y', 'Щороку']].map(function (o) { return '<option value="' + o[0] + '"' + (P.sub_interval === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div></div>' +
      '</div>' +
      '<div class="card"><h3>Фото</h3><div class="imgs" data-imgs></div><p class="muted">Перше фото - головне (картка, Google Merchant). Перетягніть файл або натисніть «+».</p></div>' +
      '<div class="card"><h3>Розділи</h3><p class="muted" style="margin-top:-6px">Позначте, де показувати товар. «Головний» - для хлібних крихт.</p><div class="cats" data-cats></div></div>' +
      '</div><div>' +
      '<div class="card"><div class="langs"><button type="button" data-l="uk" class="on">Українська</button><button type="button" data-l="ru">Русский</button></div><div data-langpane></div></div>' +
      '<div class="card"><h3>Характеристики <span class="muted">(однакові назви для обох мов задаються в кожній мові окремо)</span></h3><div data-feats></div><button type="button" class="btnA sec" data-addfeat>+ Рядок</button></div>' +
      '</div></div>' +
      '<div class="savebar"><span class="msg muted" data-msg></span><button class="btnA" data-save>Зберегти</button></div>';

    // мовні вкладки: SEO + опис
    var pane = $('[data-langpane]', el);
    ['uk', 'ru'].forEach(function (l) {
      var p = pages[l], d = document.createElement('div'); d.setAttribute('data-pl', l); if (l !== 'uk') d.hidden = true;
      d.innerHTML = '<div class="fld"><span>H1 (заголовок на сторінці)</span><input data-p="h1" value="' + esc(p.h1) + '"></div>' +
        '<div class="fld"><span>SEO title <span class="len"></span></span><input data-p="title" value="' + esc(p.title) + '"></div>' +
        '<div class="fld"><span>SEO description <span class="len"></span></span><textarea data-p="description">' + esc(p.description) + '</textarea></div>' +
        '<div class="fld"><span>Ключові слова</span><input data-p="keywords" value="' + esc(p.keywords) + '"></div>' +
        '<div class="fld"><span>Опис</span><div data-rte></div></div>' +
        (p.path ? '<p class="muted">Адреса: <a target="_blank" href="' + esc(p.path) + '">' + esc(siteUrl(p.path)) + '</a></p>' : '');
      pane.appendChild(d);
      editors[l] = rte(p.body_html); $('[data-rte]', d).appendChild(editors[l]);
      counter($('[data-p=title]', d), 70); counter($('[data-p=description]', d), 160);
    });
    $$('[data-l]', el).forEach(function (b) { b.onclick = function () { lang = b.getAttribute('data-l'); $$('[data-l]', el).forEach(function (x) { x.classList.toggle('on', x === b); }); $$('[data-pl]', el).forEach(function (x) { x.hidden = x.getAttribute('data-pl') !== lang; }); drawFeats(); }; });

    // характеристики - окремо для кожної мови
    var feats = { uk: (pages.uk.features || []).slice(), ru: (pages.ru.features || []).slice() };
    function readFeats() { feats[lang] = $$('.feat', el).map(function (r) { return [$('input', r).value, $$('input', r)[1].value]; }); }
    function drawFeats() {
      $('[data-feats]', el).innerHTML = feats[lang].map(function (f) { return '<div class="feat"><input value="' + esc(f[0]) + '" placeholder="Назва"><input value="' + esc(f[1]) + '" placeholder="Значення"><button type="button" data-delfeat>×</button></div>'; }).join('') || '<p class="muted">Немає</p>';
    }
    drawFeats();
    $('[data-feats]', el).addEventListener('input', function () { readFeats(); dirty = true; });
    $('[data-addfeat]', el).onclick = function () { readFeats(); feats[lang].push(['', '']); drawFeats(); };
    $('[data-feats]', el).addEventListener('click', function (e) { var b = e.target.closest('[data-delfeat]'); if (!b) return; readFeats(); feats[lang].splice($$('.feat', el).indexOf(b.parentNode), 1); drawFeats(); dirty = true; });

    // фото
    function drawImgs() {
      $('[data-imgs]', el).innerHTML = images.map(function (u, i) { return '<div class="im"><img src="' + esc(u) + '" alt=""><div class="acts"><button type="button" data-left="' + i + '" title="Лівіше">◀</button><button type="button" data-delimg="' + i + '" title="Прибрати">✕</button></div></div>'; }).join('') + '<label class="add">+ Фото<input type="file" accept="image/*" multiple hidden data-addimg></label>';
    }
    drawImgs();
    $('[data-imgs]', el).addEventListener('click', function (e) {
      var l = e.target.closest('[data-left]'), d = e.target.closest('[data-delimg]');
      if (l) { var i = +l.getAttribute('data-left'); if (i > 0) { images.splice(i - 1, 0, images.splice(i, 1)[0]); drawImgs(); dirty = true; } }
      if (d) { images.splice(+d.getAttribute('data-delimg'), 1); drawImgs(); dirty = true; }
    });
    function addFiles(files) { Array.prototype.reduce.call(files, function (pr, f) { return pr.then(function () { return upload(f).then(function (u) { images.push(u); drawImgs(); dirty = true; }); }); }, Promise.resolve()); }
    $('[data-imgs]', el).addEventListener('change', function (e) { if (e.target.matches('[data-addimg]')) addFiles(e.target.files); });
    var card = $('[data-imgs]', el).closest('.card');
    card.addEventListener('dragover', function (e) { e.preventDefault(); }); card.addEventListener('drop', function (e) { e.preventDefault(); addFiles(e.dataTransfer.files); });

    // розділи
    function drawCats() {
      $('[data-cats]', el).innerHTML = CATS.map(function (c) { var on = cats.indexOf(c.path) >= 0; return '<label class="l' + c.level + '"><input type="checkbox" value="' + esc(c.path) + '"' + (on ? ' checked' : '') + '>' + esc(c.name) + (on ? '<button type="button" class="main-c' + (mainCat === c.path ? ' on' : '') + '" data-main="' + esc(c.path) + '">' + (mainCat === c.path ? 'головний' : 'зробити головним') + '</button>' : '') + '</label>'; }).join('');
    }
    drawCats();
    $('[data-cats]', el).addEventListener('change', function (e) { var v = e.target.value; if (e.target.checked) { cats.push(v); if (!mainCat) mainCat = v; } else { cats = cats.filter(function (x) { return x !== v; }); if (mainCat === v) mainCat = cats[0] || ''; } drawCats(); dirty = true; });
    $('[data-cats]', el).addEventListener('click', function (e) { var b = e.target.closest('[data-main]'); if (b) { e.preventDefault(); mainCat = b.getAttribute('data-main'); drawCats(); dirty = true; } });

    el.addEventListener('click', function (e) { var c = e.target.closest('.chips [data-st]'); if (c) { c.classList.toggle('on'); dirty = true; } });
    el.addEventListener('input', function (e) { if (e.target.matches('[data-k],[data-p]')) dirty = true; });
    el.addEventListener('change', function (e) { if (e.target.matches('[data-k]')) dirty = true; });
    $('[data-copy]', el).onclick = function () { if (dirty && !confirm('Є незбережені зміни. Продовжити без них?')) return; dirty = false; sessionStorage.setItem('copyFrom', P.sku); route('new'); };

    $('[data-save]', el).onclick = function () {
      readFeats();
      var k = function (n) { return $('[data-k=' + n + ']', el); };
      var body = {
        name_uk: k('name_uk').value, name_ru: k('name_ru').value, price: k('price').value.replace(/\D/g, ''), old_price: k('old_price').value.replace(/\D/g, ''),
        in_stock: k('in_stock').checked, delivery: k('delivery').value, stickers: $$('.chips [data-st].on', el).map(function (x) { return x.getAttribute('data-st'); }),
        images: images, cats: cats, category_path: mainCat, term_days: k('term_days').value.replace(/\D/g, ''), sub_interval: k('sub_interval').value,
      };
      ['uk', 'ru'].forEach(function (l) {
        var d = $('[data-pl=' + l + ']', el), o = { published: k('published').checked, body_html: editors[l].getHTML(), features: feats[l] };
        $$('[data-p]', d).forEach(function (i) { o[i.getAttribute('data-p')] = i.value; });
        body[l] = o;
      });
      var b = this; b.disabled = true;
      api('PUT', '/products/' + encodeURIComponent(P.sku), body).then(function () { dirty = false; CATS = null; toast('Збережено'); $('[data-msg]', el).textContent = 'Збережено о ' + new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }); }).catch(fail).then(function () { b.disabled = false; });
    };
  }

  // ---------- новий товар ----------
  function translit(s) {
    var m = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e', ё: 'e', ъ: '' };
    return s.toLowerCase().split('').map(function (c) { return m[c] != null ? m[c] : c; }).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
  }
  function viewNew(el) {
    var from = sessionStorage.getItem('copyFrom') || ''; sessionStorage.removeItem('copyFrom');
    el.innerHTML = '<div class="ed-head"><a class="btnA sec" href="#products">← Товари</a><h2>' + (from ? 'Копія товару ' + esc(from) : 'Новий товар') + '</h2></div><form class="card" style="max-width:560px">' +
      '<div class="fld"><span>Назва (укр.)</span><input name="name_uk" required placeholder="Windows 11 Pro - ключ активації (1 ПК, безстроково)"></div>' +
      '<div class="fld"><span>Назва (рос.)</span><input name="name_ru" placeholder="можна пізніше"></div>' +
      '<div class="fld"><span>Адреса сторінки</span><input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="windows-11-pro"><span class="hint">Буде /адреса/ і /ru/адреса/. Лише маленька латиниця, цифри, дефіс.</span></div>' +
      '<div class="row3"><div class="fld"><span>Артикул</span><input name="sku" required placeholder="win11pro"></div><div class="fld"><span>Ціна, грн</span><input name="price" inputmode="numeric" required></div><div class="fld"><span>Копія з</span><input name="copyFrom" value="' + esc(from) + '" placeholder="артикул"></div></div>' +
      '<p class="muted">Артикул - той самий, що в таблиці автовидачі. Товар створиться прихованим: заповніть опис і фото, потім увімкніть «Показувати на сайті» і наявність.' + (from ? ' З копії перенесуться фото, опис, характеристики й розділи.' : '') + '</p>' +
      '<button class="btnA">Створити</button></form>';
    var f = $('form', el), slugTouched = false;
    f.slug.addEventListener('input', function () { slugTouched = true; });
    f.name_uk.addEventListener('input', function () { if (!slugTouched) f.slug.value = translit(f.name_uk.value.replace(/\s*\(.*$/, '').replace(/\s+-\s+.*$/, '')); });
    f.onsubmit = function (e) {
      e.preventDefault();
      api('POST', '/products', { name_uk: f.name_uk.value, name_ru: f.name_ru.value, slug: f.slug.value, sku: f.sku.value.trim(), price: f.price.value.replace(/\D/g, ''), copyFrom: f.copyFrom.value.trim() || undefined })
        .then(function (r) { toast('Створено'); CATS = null; route('product/' + encodeURIComponent(r.sku)); }).catch(fail);
    };
  }

  // ---------- сторінки ----------
  var PTYPES = [['category', 'Розділи'], ['article', 'Блог'], ['page', 'Інформаційні'], ['home', 'Головна']];
  function viewPages(el, type) {
    el.innerHTML = '<div class="bar">' + PTYPES.map(function (t) { return '<a class="btnA ' + (t[0] === type ? '' : 'sec') + '" href="#pages/' + t[0] + '">' + t[1] + '</a>'; }).join('') + '<input type="search" placeholder="Пошук" data-q></div><div class="list" data-list><p class="muted">Завантаження…</p></div>';
    api('GET', '/pages?type=' + type).then(function (rows) {
      function draw() {
        var q = $('[data-q]', el).value.toLowerCase();
        var list = rows.filter(function (r) { return !q || (r.path + ' ' + (r.h1 || '') + ' ' + (r.title || '')).toLowerCase().indexOf(q) >= 0; });
        $('[data-list]', el).innerHTML = list.map(function (r) { return '<div class="li"><span class="muted" style="width:34px">' + (r.lang === 'ru' ? 'РУС' : 'УКР') + '</span><div class="t"><a href="#page/' + encodeURIComponent(r.path) + '">' + esc(r.h1 || r.title || r.path) + '</a><div class="muted">' + esc(r.path) + (r.published ? '' : ' <span class="tag-off">прихована</span>') + '</div></div><a class="btnA sec" target="_blank" href="' + esc(r.path) + '">↗</a></div>'; }).join('') || '<p class="muted">Нічого</p>';
      }
      draw(); $('[data-q]', el).oninput = draw;
    }).catch(fail);
  }
  function viewPage(el, p) {
    el.innerHTML = '<p class="muted">Завантаження…</p>';
    api('GET', '/page?path=' + encodeURIComponent(p)).then(function (P) {
      el.innerHTML = '<div class="ed-head"><a class="btnA sec" href="#pages/' + esc(P.type) + '">← Сторінки</a><h2>' + esc(P.h1 || P.title) + '</h2><a class="btnA sec" target="_blank" href="' + esc(P.path) + '">Відкрити ↗</a></div><div class="card" style="max-width:900px">' +
        '<div class="fld"><span>H1</span><input data-p="h1" value="' + esc(P.h1) + '"></div>' +
        '<div class="fld"><span>SEO title <span class="len"></span></span><input data-p="title" value="' + esc(P.title) + '"></div>' +
        '<div class="fld"><span>SEO description <span class="len"></span></span><textarea data-p="description">' + esc(P.description) + '</textarea></div>' +
        '<div class="fld"><span>Ключові слова</span><input data-p="keywords" value="' + esc(P.keywords) + '"></div>' +
        (P.type === 'article' ? '<div class="row3"><div class="fld"><span>Обкладинка статті</span><input data-x="cover" value="' + esc(P.cover) + '"><button type="button" class="btnA sec" data-up="cover">Завантажити</button></div><div class="fld"><span>Мініатюра в списку (300x200)</span><input data-x="thumb" value="' + esc(P.thumb) + '"><button type="button" class="btnA sec" data-up="thumb">Завантажити</button></div></div>' : '') +
        '<div class="fld"><span>' + (P.type === 'category' || P.type === 'home' ? 'SEO-текст (під товарами)' : 'Текст') + '</span><div data-rte></div></div>' +
        '<label class="sw"><input type="checkbox" data-pub' + (P.published ? ' checked' : '') + '><i></i><span>Показувати на сайті</span></label></div>' +
        '<div class="savebar"><span class="msg muted" data-msg></span><button class="btnA" data-save>Зберегти</button></div>';
      var ed = rte(P.body_html); $('[data-rte]', el).appendChild(ed);
      counter($('[data-p=title]', el), 70); counter($('[data-p=description]', el), 160);
      el.addEventListener('input', function () { dirty = true; });
      $$('[data-up]', el).forEach(function (b) { b.onclick = function () { pickImage(function (u) { $('[data-x=' + b.getAttribute('data-up') + ']', el).value = u; dirty = true; }); }; });
      $('[data-save]', el).onclick = function () {
        var body = { path: P.path, body_html: ed.getHTML(), published: $('[data-pub]', el).checked };
        $$('[data-p]', el).forEach(function (i) { body[i.getAttribute('data-p')] = i.value; });
        $$('[data-x]', el).forEach(function (i) { body[i.getAttribute('data-x')] = i.value; });
        api('PUT', '/page', body).then(function () { dirty = false; toast('Збережено'); $('[data-msg]', el).textContent = 'Збережено'; }).catch(fail);
      };
    }).catch(fail);
  }

  // ---------- промокоди ----------
  function viewPromo(el) {
    el.innerHTML = '<form class="card bar" data-add><input name="code" placeholder="КОД" required style="height:40px;border:1px solid var(--line);border-radius:10px;padding:0 12px;text-transform:uppercase"><input name="percent" inputmode="numeric" placeholder="%" required style="width:80px;height:40px;border:1px solid var(--line);border-radius:10px;padding:0 12px"><input name="expires" type="date" style="height:40px;border:1px solid var(--line);border-radius:10px;padding:0 10px"><button class="btnA">Додати</button><span class="muted">Дата - до якого дня діє (можна порожньо)</span></form><div class="list" data-list></div>';
    function load() {
      api('GET', '/promo').then(function (rows) {
        $('[data-list]', el).innerHTML = rows.map(function (r) { return '<div class="li" data-code="' + esc(r.code) + '"><div class="t"><b>' + esc(r.code) + '</b> − ' + r.percent + '%<div class="muted">' + (r.expires ? 'до ' + esc(r.expires) : 'безстроково') + '</div></div><label class="sw"><input type="checkbox" data-act' + (r.active ? ' checked' : '') + '><i></i><span>' + (r.active ? 'діє' : 'вимкнено') + '</span></label><button class="btnA danger" data-del>Видалити</button></div>'; }).join('') || '<p class="muted">Немає</p>';
        $('[data-list]', el).onchange = function (e) { var li = e.target.closest('[data-code]'), r = rows.find(function (x) { return x.code === li.getAttribute('data-code'); }); api('POST', '/promo', { code: r.code, percent: r.percent, expires: r.expires, active: e.target.checked }).then(function () { toast('Збережено'); load(); }).catch(fail); };
        $('[data-list]', el).onclick = function (e) { if (!e.target.closest('[data-del]')) return; var c = e.target.closest('[data-code]').getAttribute('data-code'); if (confirm('Видалити промокод ' + c + '?')) api('DELETE', '/promo/' + encodeURIComponent(c)).then(load).catch(fail); };
      }).catch(fail);
    }
    load();
    var f = $('[data-add]', el);
    f.onsubmit = function (e) { e.preventDefault(); api('POST', '/promo', { code: f.code.value, percent: f.percent.value, expires: f.expires.value || null }).then(function () { f.reset(); toast('Додано'); load(); }).catch(fail); };
  }

  // ---------- відгуки ----------
  function viewReviews(el) {
    el.innerHTML = '<div class="bar"><select data-f><option value="">Усі відгуки</option><option value="store">Про магазин</option></select><button class="btnA" data-new>+ Додати відгук</button></div><div class="list rv" data-list><p class="muted">Завантаження…</p></div>';
    var sel = $('[data-f]', el);
    api('GET', '/products').then(function (ps) { sel.innerHTML += ps.map(function (p) { return '<option value="' + esc(p.sku) + '">' + esc(p.name) + '</option>'; }).join(''); });
    function load() {
      api('GET', '/reviews' + (sel.value ? '?sku=' + encodeURIComponent(sel.value) : '')).then(function (rows) {
        $('[data-list]', el).innerHTML = rows.map(function (r) { return '<div class="li" data-id="' + r.id + '"><div class="t"><b>' + esc(r.author) + '</b> ' + '★'.repeat(r.rating || 5) + ' <span class="muted">' + esc(String(r.created_at || '').slice(0, 10)) + ' · ' + esc(r.product || 'про магазин') + '</span><textarea data-text>' + esc(r.text) + '</textarea></div><div style="display:flex;flex-direction:column;gap:6px"><label class="sw"><input type="checkbox" data-ok' + (r.approved ? ' checked' : '') + '><i></i><span>показ.</span></label><button class="btnA danger" data-del>✕</button></div></div>'; }).join('') || '<p class="muted">Немає</p>';
      }).catch(fail);
    }
    sel.onchange = load; load();
    var L = $('[data-list]', el);
    L.addEventListener('change', function (e) {
      var id = e.target.closest('[data-id]').getAttribute('data-id');
      if (e.target.matches('[data-ok]')) api('PATCH', '/reviews/' + id, { approved: e.target.checked }).then(function () { toast('Збережено'); }).catch(fail);
      if (e.target.matches('[data-text]')) api('PATCH', '/reviews/' + id, { text: e.target.value }).then(function () { toast('Текст збережено'); }).catch(fail);
    });
    L.addEventListener('click', function (e) { if (!e.target.closest('[data-del]')) return; var id = e.target.closest('[data-id]').getAttribute('data-id'); if (confirm('Видалити відгук назавжди?')) api('DELETE', '/reviews/' + id).then(load).catch(fail); });
    $('[data-new]', el).onclick = function () {
      var m = document.createElement('div'); m.className = 'modal';
      m.innerHTML = '<form class="card"><h3>Новий відгук ' + (sel.value ? 'до вибраного товару' : 'про магазин') + '</h3><div class="fld"><span>Ім\'я</span><input name="author" required></div><div class="fld"><span>Оцінка</span><select name="rating"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div><div class="fld"><span>Текст</span><textarea name="text" required></textarea></div><div class="bar"><button class="btnA">Додати</button><button type="button" class="btnA sec" data-x>Скасувати</button></div></form>';
      document.body.appendChild(m);
      var f = $('form', m);
      $('[data-x]', m).onclick = function () { m.remove(); };
      f.onsubmit = function (e) { e.preventDefault(); api('POST', '/reviews', { sku: sel.value || 'store', author: f.author.value, rating: f.rating.value, text: f.text.value }).then(function () { m.remove(); toast('Додано'); load(); }).catch(fail); };
    };
  }

  // ---------- старт ----------
  api('GET', '/me').then(function (me) { ME = me; document.title = 'Адмінка · ' + (me.name || ''); render(); }).catch(function () { app.innerHTML = '<p class="boot">Не вдалося завантажити адмінку</p>'; });
})();
