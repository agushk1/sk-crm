// Кошик (localStorage), оформлення, UTM, події GA4/Ads
(function () {
  var S = window.SHOP || {}, lang = S.lang || 'uk', ru = lang === 'ru';
  var KEY = 'cart_' + (S.site || 'x');
  var cart = function () { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  var save = function (c) { localStorage.setItem(KEY, JSON.stringify(c)); count(); };
  function count() { var n = cart().reduce(function (a, i) { return a + i.qty; }, 0); document.querySelectorAll('[data-cart-count]').forEach(function (e) { e.textContent = n || ''; }); }
  function post(url, body) { return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; return j; }); }); }
  var g = function () { if (window.gtag) gtag.apply(null, arguments); };
  // власна воронка: крок, пристрій, чи з реклами; без особистих даних
  var fsid = (function () { try { var v = sessionStorage.getItem('fsid'); if (!v) { v = Math.random().toString(36).slice(2, 12); sessionStorage.setItem('fsid', v); } return v; } catch (e) { return ''; } })();
  function fn(step, x) { try { if (navigator.webdriver || localStorage.getItem('qa') === '1') return; // наші тести (Playwright, позначка qa) не йдуть у воронку
 var sr = JSON.parse(localStorage.getItem('src') || '{}'), b = JSON.stringify({ step: step, x: x || '', s: fsid, d: matchMedia('(max-width:768px)').matches ? 'm' : 'd', ad: !!(sr.gclid || (sr.utm && sr.utm.utm_medium === 'cpc') || /gclid|gbraid|wbraid/.test(location.search)) }); if (navigator.sendBeacon) navigator.sendBeacon('/api/fn', new Blob([b], { type: 'application/json' })); else fetch('/api/fn', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: b, keepalive: true }); } catch (e) {} }
  window.SHOP_FN = fn;
  if (document.querySelector('.buy[data-sku]')) fn('pv', document.querySelector('.buy[data-sku]').getAttribute('data-sku'));
  // ремаркетинг як на Хорошопі: view_item з id = артикул (динамічний ремаркетинг Google Ads)
  (function () { var b = document.querySelector('.buy[data-sku]'); if (!b) return; var pm = b.querySelector('meta[itemprop=price]'), v = pm ? +pm.content : 0, sku = b.getAttribute('data-sku');
    g('event', 'view_item', { currency: 'UAH', value: v, items: [{ id: sku, item_id: sku, price: v, google_business_vertical: 'retail' }], ecomm_prodid: sku, ecomm_pagetype: 'product', ecomm_totalvalue: v }); })();
  var money = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' грн'; };

  // UTM і gclid - запам'ятовуємо перший візит, щоб знати, звідки замовлення
  try {
    var q = new URLSearchParams(location.search), src = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gbraid', 'wbraid'].forEach(function (k) { if (q.get(k)) src[k] = q.get(k); });
    if (q.get('gclid') || q.get('gbraid') || q.get('wbraid')) src.ts = Date.now(); // час кліку - для завантаження конверсій
    var click = q.get('gclid') || q.get('gbraid') || q.get('wbraid');
    if (Object.keys(src).length || click) {
      var nv = { utm: src, gclid: q.get('gclid'), landing: location.href, referrer: document.referrer };
      // повернення за посиланням з UTM без gclid не стирає клік реклами за останні 90 днів (інакше продаж не зараховується Ads)
      if (!click) { try { var pv = JSON.parse(localStorage.getItem('src') || '{}'), pu = pv.utm || {}; if ((pv.gclid || pu.gbraid || pu.wbraid) && pu.ts && Date.now() - pu.ts < 90 * 864e5) { nv.gclid = pv.gclid || null; ['gbraid', 'wbraid', 'ts'].forEach(function (k) { if (pu[k]) src[k] = pu[k]; }); } } catch (x) {} }
      localStorage.setItem('src', JSON.stringify(nv));
    }
    else if (!localStorage.getItem('src')) localStorage.setItem('src', JSON.stringify({ utm: {}, landing: location.href, referrer: document.referrer }));
  } catch (e) {}

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-add]');
    if (t) {
      e.preventDefault();
      var qty = 1;
      if (t.hasAttribute('data-with-qty')) { var qi = document.querySelector('[data-qty]'); qty = Math.max(1, parseInt(qi && qi.value, 10) || 1); }
      var c = cart(), sku = t.getAttribute('data-add'), f = c.find(function (i) { return i.sku === sku; });
      if (f) f.qty += qty; else c.push({ sku: sku, qty: qty });
      save(c);
      g('event', 'add_to_cart', { currency: 'UAH', items: [{ id: sku, item_id: sku, quantity: qty, google_business_vertical: 'retail' }], ecomm_prodid: sku, ecomm_pagetype: 'cart' });
      fn('add', sku);
      location.href = (ru ? '/ru' : '') + '/cart/';
      return;
    }
    var qb = e.target.closest('[data-q]');
    if (qb) { var inp = document.querySelector('[data-qty]'); inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) + parseInt(qb.getAttribute('data-q'), 10)); }
    var rb = e.target.closest('[data-rd]');
    if (rb) { rb.parentNode.classList.add('open'); rb.remove(); }
    var ex = e.target.closest('[data-expand]');
    if (ex) ex.parentNode.classList.add('open');
    var cb = e.target.closest('.btn-cat,[data-burger]');
    if (cb) { var cbx = document.querySelector('.catalog-btn'); cbx.classList.toggle('open'); document.body.classList.toggle('menu-open', cbx.classList.contains('open') && innerWidth <= 768); }
    else if (!e.target.closest('.catalog-menu')) { var o = document.querySelector('.catalog-btn.open'); if (o) { o.classList.remove('open'); document.body.classList.remove('menu-open'); } }
    var ht = e.target.closest('[data-ht]');
    if (ht && ht.tagName === 'BUTTON') { document.querySelectorAll('[data-ht]').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-ht') === ht.getAttribute('data-ht')); }); initCars(); }
    var cbt = e.target.closest('.car-b');
    if (cbt) { var tr = cbt.parentNode.querySelector('.car-t'); tr.scrollBy({ left: (cbt.classList.contains('next') ? 1 : -1) * Math.max(200, tr.clientWidth - 40), behavior: 'smooth' }); }
    var ch = e.target.closest('.chat-b');
    if (ch) ch.parentNode.classList.toggle('open');
    if (e.target.closest('[data-top]')) window.scrollTo({ top: 0, behavior: 'smooth' });
    if (e.target.closest('[data-msearch]')) { document.body.classList.toggle('search-open'); var si = document.querySelector('.search input'); if (si && document.body.classList.contains('search-open')) si.focus(); }
    var ac = e.target.closest('[data-apply-code]');
    if (ac) { setAP(ac.getAttribute('data-apply-code')); showAP(); }
    var cc = e.target.closest('[data-copy-code]');
    if (cc) { navigator.clipboard && navigator.clipboard.writeText(cc.getAttribute('data-copy-code')); cc.textContent = ru ? 'Скопировано' : 'Скопійовано'; }
    var mr = e.target.closest('[data-more-rv]');
    if (mr) { mr.previousElementSibling.classList.add('open'); mr.remove(); }
  });
  // каталог: вкладки розділів при наведенні
  document.querySelectorAll('.cm-t').forEach(function (t) {
    t.addEventListener('mouseenter', function () {
      var i = t.getAttribute('data-cm');
      document.querySelectorAll('.cm-t,.cm-p').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-cm') === i); });
    });
  });
  // сортування в розділі
  var sortSel = document.querySelector('[data-sort]');
  if (sortSel) sortSel.addEventListener('change', function () {
    var base = location.pathname.replace(/filter\/page=\d+\/$/, '');
    location.href = base + (sortSel.value ? '?sort=' + sortSel.value : '');
  });
  // каруселі: кнопки ‹ › неактивні на краях
  function carState(c) {
    var tr = c.querySelector('.car-t'), max = tr.scrollWidth - tr.clientWidth;
    c.classList.toggle('no-scroll', max < 5);
    c.querySelector('.car-b.prev').disabled = tr.scrollLeft < 5;
    c.querySelector('.car-b.next').disabled = tr.scrollLeft > max - 5;
  }
  function initCars() { document.querySelectorAll('.car').forEach(function (c) { if (!c.dataset.ok) { c.dataset.ok = 1; c.querySelector('.car-t').addEventListener('scroll', function () { carState(c); }, { passive: true }); } carState(c); }); }
  initCars(); window.addEventListener('resize', initCars); window.addEventListener('load', initCars);
  // мобільна панель «Купити» - коли основна кнопка поза екраном
  var mb = document.querySelector('.m-buy'), mainBuy = document.querySelector('.buy-row .btn');
  if (mb && mainBuy && window.IntersectionObserver) new IntersectionObserver(function (es) { mb.classList.toggle('on', !es[0].isIntersecting); document.body.classList.toggle('mb-on', !es[0].isIntersecting); }).observe(mainBuy);
  // кнопка «вгору»
  var up = document.querySelector('[data-top]');
  if (up) window.addEventListener('scroll', function () { up.classList.toggle('on', scrollY > 600); }, { passive: true });

  // ---------- промокод «Застосувати» (Вадим 29.12): код запам'ятовується і сам підставляється в кошик і «Купити в 1 клік» ----------
  function AP() { try { return localStorage.getItem('promo_ap') || ''; } catch (x) { return ''; } }
  function setAP(c) { try { if (c) localStorage.setItem('promo_ap', c); else localStorage.removeItem('promo_ap'); } catch (x) {} }
  function showAP() {
    var strip = document.querySelector('.m-promo'), bt = strip && strip.querySelector('[data-apply-code]');
    if (!bt || AP() !== bt.getAttribute('data-apply-code')) return;
    bt.textContent = ru ? 'Применён ✓' : 'Застосовано ✓'; bt.disabled = true;
    var P0 = window.SHOP_PRODUCT, sp = strip.querySelector('span');
    if (P0 && P0.sku) post('/api/cart', { items: [{ sku: P0.sku, qty: 1 }], lang: lang, promo: AP() }).then(function (r) {
      if (r.discount) sp.innerHTML = (ru ? 'Код ' : 'Код ') + '<b>' + AP() + '</b>: <s>' + money(r.sum) + '</s> <b>' + money(r.total) + '</b>';
      else if (r.promoErr === 'unknown' || r.promoErr === 'limit') { setAP(''); bt.textContent = ru ? 'Применить' : 'Застосувати'; bt.disabled = false; }
    }).catch(function () {});
  }
  showAP();

  // ---------- сторінка кошика ----------
  var box = document.getElementById('cart'), form = document.getElementById('checkout');
  function drawCart() {
    var c = cart();
    if (!c.length) { box.innerHTML = '<p>' + box.getAttribute('data-empty') + '</p>'; form.hidden = true; return; }
    post('/api/cart', { items: c, lang: lang, promo: form.promo.value, email: form.email.value }).then(function (r) {
      // Windows + Office сервер звів у комплект - кошик у браузері теж тримає комплект (видалення, кількість, оформлення)
      if (r.items) { save(r.items.map(function (i) { return { sku: i.sku, qty: i.qty }; })); }
      box.innerHTML = r.lines.map(function (l) {
        return '<div class="cart-line">' + (l.image ? '<img src="' + l.image + '" alt="">' : '') + '<a class="t" href="' + (l.path || '#') + '">' + l.title + (l.sep ? '<small class="cl-save">' + (ru ? 'Комплект: отдельно ' : 'Комплект: окремо ') + money(l.sep) + ', ' + (ru ? 'экономия ' : 'економія ') + money(l.sep - l.price) + '</small>' : '') + '</a><span>' + l.qty + ' × ' + money(l.price) + '</span><button data-del="' + l.article + '" aria-label="x">×</button></div>';
      }).join('') + (r.discount ? '<div class="cart-total muted">' + (ru ? 'Скидка' : 'Знижка') + ' ' + (r.promo || '') + ': −' + money(r.discount) + '</div>' : '') + '<div class="cart-total">' + (ru ? 'Итого' : 'Разом') + ': ' + money(r.total) + '</div>';
      form.hidden = !r.lines.length;
      var hd = form.querySelector('.co-h'); if (hd && r.lines.length) { var nm = r.lines.filter(function (l) { return l.manual; }).length; hd.textContent = hd.getAttribute(nm === 0 ? 'data-auto' : nm === r.lines.length ? 'data-man' : 'data-mix'); hd.classList.toggle('co-h-man', nm > 0); }
      if (form.promo.value && r.promoErr && r.promoErr !== 'email' && form.promo.value === AP()) { setAP(''); form.promo.value = ''; drawCart(); return; }
      if (form.promo.value && r.promoErr) box.insertAdjacentHTML('beforeend', '<div class="cart-total err">' + (r.promoErr === 'email' ? (ru ? 'Этот промокод привязан к почте - введите её ниже' : 'Цей промокод прив’язаний до пошти - введіть її нижче') : (ru ? 'Промокод не действует' : 'Промокод не діє')) + '</div>');
      var x = document.getElementById('cart-x');
      if (x) x.innerHTML = (r.extra || []).length ? '<h3>' + (ru ? 'С этим покупают' : 'З цим купують') + '</h3>' + '<div class="cx-g">' + r.extra.map(function (p) { return '<div class="cx-i"><a class="cx-im" href="' + p.path + '">' + (p.image ? '<img src="' + p.image + '" alt="" width="160" height="160" loading="lazy">' : '') + '</a><a class="cx-n" href="' + p.path + '">' + p.name + '</a>' + (p.bundleAdd ? '<b>+' + money(p.bundleAdd) + '<small class="cx-b">' + (ru ? 'в комплекте с Windows, отдельно ' : 'у комплекті з Windows, окремо ') + money(p.price) + '</small></b>' : '<b>' + money(p.price) + '</b>') + '<button type="button" class="btn btn-sm" data-cx="' + p.sku + '">' + (ru ? 'В корзину' : 'Додати') + '</button></div>'; }).join('') + '</div>' : '';
      if (!box.dataset.ev) { box.dataset.ev = 1; fn('co', String(r.lines.length)); g('event', 'begin_checkout', { currency: 'UAH', value: r.total, items: r.lines.map(function (l) { return { id: l.article, item_id: l.article, price: l.price, quantity: l.qty, google_business_vertical: 'retail' }; }), ecomm_prodid: r.lines.map(function (l) { return l.article; }), ecomm_pagetype: 'cart', ecomm_totalvalue: r.total }); }
    });
  }
  if (box && form) {
    // посилання з листа: /cart/?add=sku:2,sku2:1&promo=CODE
    var qs = new URLSearchParams(location.search);
    if (qs.get('add')) { var nc = cart(); qs.get('add').split(',').forEach(function (x) { var a = x.split(':'), f2 = nc.find(function (i) { return i.sku === a[0]; }); if (!f2) nc.push({ sku: a[0], qty: Math.max(1, parseInt(a[1], 10) || 1) }); }); save(nc); }
    if (qs.get('promo')) { form.promo.value = qs.get('promo'); form.querySelector('.co-promo').open = true; }
    else if (AP() && !form.promo.value) { form.promo.value = AP(); form.querySelector('.co-promo').open = true; }
    if (qs.get('add') || qs.get('promo')) history.replaceState(null, '', location.pathname);
    try { var me = JSON.parse(localStorage.getItem('me') || '{}'); if (me.e) form.email.value = me.e; if (me.n) form.name.value = me.n; } catch (x) {}
    if (form.channel) {
      var ch = form.channel, ph = form.phone;
      var chUpd = function () { var m = ch.value !== 'email'; ph.required = m; ph.placeholder = m ? (ru ? 'Номер ' : 'Номер ') + ch.options[ch.selectedIndex].text + ', +380…' : (ru ? 'Можно не указывать' : 'Можна не вказувати'); form.querySelector('.co-h').textContent = '⚡ ' + (m ? (ru ? 'Ключ в ' : 'Ключ у ') + ch.options[ch.selectedIndex].text + (ru ? ' и на e-mail за 5 минут' : ' і на e-mail за 5 хвилин') : (ru ? 'Ключ на e-mail за 5 минут после оплаты' : 'Ключ на e-mail за 5 хвилин після оплати')); };
      ch.addEventListener('change', chUpd);
    }
    // на телефоні кнопка чату не закриває поля, поки людина заповнює форму
    form.addEventListener('focusin', function () { document.body.classList.add('co-typing'); });
    form.addEventListener('focusout', function () { setTimeout(function () { if (!form.contains(document.activeElement)) document.body.classList.remove('co-typing'); }, 50); });
    // пошта введена - запам'ятовуємо кошик (лист, якщо не завершить)
    var draft = function () { if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.value)) post('/api/cart-draft', { email: form.email.value, name: form.name.value, items: cart(), lang: lang }).catch(function () {}); };
    form.email.addEventListener('change', function () { draft(); if (form.promo.value) drawCart(); });
    form.name.addEventListener('change', draft);
    document.getElementById('cart-x').addEventListener('click', function (e) { var b = e.target.closest('[data-cx]'); if (b) { var c2 = cart(); c2.push({ sku: b.getAttribute('data-cx'), qty: 1 }); save(c2); drawCart(); } });
    drawCart();
    box.addEventListener('click', function (e) { var d = e.target.closest('[data-del]'); if (d) { save(cart().filter(function (i) { return i.sku !== d.getAttribute('data-del'); })); drawCart(); } });
    form.promo.addEventListener('change', drawCart);
    var fs0 = 0; form.addEventListener('focusin', function () { if (!fs0) { fs0 = 1; fn('fs'); } });
    form.addEventListener('invalid', function (e) { fn('inv', e.target.name + ':' + (e.target.validity.valueMissing ? 'empty' : e.target.validity.typeMismatch ? 'type' : 'bad')); }, true);
    // SK: порожня або хибна пошта - помітний червоний напис під полем і курсор у полі (Вадим 27.12 «Ок»), замість маленької підказки браузера
    if (S.site === 'sk') {
      var em = form.email, emErr = document.createElement('p'); emErr.className = 'f-err'; emErr.hidden = true; em.parentNode.insertAdjacentElement('afterend', emErr);
      em.addEventListener('invalid', function (e) {
        e.preventDefault();
        emErr.textContent = em.validity.valueMissing ? (ru ? 'Укажите e-mail - на него придёт ключ' : 'Вкажіть e-mail - на нього прийде ключ') : (ru ? 'Проверьте e-mail, например name@gmail.com' : 'Перевірте e-mail, наприклад name@gmail.com');
        emErr.hidden = false; em.classList.add('f-bad');
        em.scrollIntoView({ block: 'center', behavior: 'smooth' }); em.focus({ preventScroll: true });
      });
      em.addEventListener('input', function () { if (!emErr.hidden && em.checkValidity()) { emErr.hidden = true; em.classList.remove('f-bad'); } });
    }
    form.querySelector('button[type=submit]').addEventListener('click', function () { fn('sub'); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = form.querySelector('button[type=submit]'), err = form.querySelector('.err');
      btn.disabled = true; err.hidden = true;
      var src = {}; try { src = JSON.parse(localStorage.getItem('src')) || {}; } catch (x) {}
      var fd = new FormData(form);
      remember(fd.get('email'), fd.get('name'));
      post('/api/checkout', { items: cart(), lang: lang, name: fd.get('name') || '', email: fd.get('email'), phone: fd.get('phone') || '', channel: fd.get('channel') || 'email', promo: fd.get('promo'), pay: fd.get('pay'), comment: fd.get('comment'), utm: src.utm, gclid: src.gclid, landing: src.landing, referrer: src.referrer })
        .then(function (r) { localStorage.removeItem(KEY); fn('pay'); location.href = r.redirect; })
        .catch(function (x) { fn('err', (x && x.error) || 'net'); err.textContent = (x && x.error) || (ru ? 'Ошибка, попробуйте ещё раз' : 'Помилка, спробуйте ще раз'); err.hidden = false; btn.disabled = false; });
    });
  }


  function remember(e, n) { try { localStorage.setItem('me', JSON.stringify({ e: e || '', n: n || '' })); } catch (x) {} }
  function srcData() { try { return JSON.parse(localStorage.getItem('src')) || {}; } catch (x) { return {}; } }

  // ---------- «Купити в 1 клік» і підписка: лише пошта -> сторінка mono з Apple Pay / Google Pay ----------
  var P = window.SHOP_PRODUCT;
  function quick(sku, sub) {
    var me = {}; try { me = JSON.parse(localStorage.getItem('me') || '{}'); } catch (x) {}
    var m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<form class="modal-b checkout"><button type="button" class="x" aria-label="close">×</button><h3>' + (sub ? (ru ? 'Подписка с автопродлением' : 'Підписка з автопродовженням') : (ru ? 'Купить в 1 клик' : 'Купити в 1 клік')) + '</h3>' +
      (P ? '<p class="muted">' + P.name + ' - <b>' + money(sub ? P.sub.price : P.price) + (sub ? ' / ' + P.sub.label : '') + '</b>' + (!sub && AP() ? '<br>' + (ru ? 'Промокод ' : 'Промокод ') + '<b>' + AP() + '</b> ' + (ru ? 'применится при оплате' : 'застосується при оплаті') : '') + '</p>' : '') +
      '<label>E-mail' + (ru ? ' (сюда придёт ключ)' : ' (сюди прийде ключ)') + '<input name="email" type="email" required autocomplete="email" inputmode="email" value="' + (me.e || '') + '"></label>' +
      '<button class="btn btn-lg">' + (ru ? 'Перейти к оплате' : 'Перейти до оплати') + '</button><small class="muted">Apple Pay, Google Pay, Visa, Mastercard. ' + (sub ? (ru ? 'Отменить можно в любой момент.' : 'Скасувати можна будь-коли.') : (ru ? 'Ключ - сразу после оплаты.' : 'Ключ - одразу після оплати.')) + '</small><p class="err" hidden></p></form>';
    document.body.appendChild(m);
    var f = m.querySelector('form'); f.email.focus();
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('.x')) m.remove(); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var b = f.querySelector('.btn'), er = f.querySelector('.err'), s = srcData(), qi = document.querySelector('[data-qty]');
      b.disabled = true; er.hidden = true; remember(f.email.value, me.n);
      g('event', sub ? 'begin_subscription' : 'begin_checkout', { currency: 'UAH', value: P ? (sub ? P.sub.price : P.price) : 0, quick: 1 });
      var body = { lang: lang, email: f.email.value, quick: true, pay: 'mono', sku: sku, items: [{ sku: sku, qty: sub ? 1 : Math.max(1, parseInt(qi && qi.value, 10) || 1) }], promo: sub ? '' : AP(), utm: s.utm, gclid: s.gclid, landing: s.landing, referrer: s.referrer };
      fn('q', sku);
      post(sub ? '/api/subscribe' : '/api/checkout', body).then(function (r) { fn('qpay'); location.href = r.redirect; })
        .catch(function (x) { er.textContent = (x && x.error) || (ru ? 'Ошибка, попробуйте ещё раз' : 'Помилка, спробуйте ще раз'); er.hidden = false; b.disabled = false; });
    });
  }
  // галочка «+ Office 2024» на Windows: кнопки (кошик, 1 клік, мобільна панель) кладуть артикул комплекту, ціна - комплекту
  var ao = document.querySelector('[data-addon]');
  if (ao && P) {
    var base = { sku: P.sku, name: P.name, price: P.price }, bp = document.querySelector('.buy .big-price'), bp0 = bp && bp.innerHTML, mbp = document.querySelector('.m-buy b'), mbp0 = mbp && mbp.innerHTML;
    ao.querySelector('input').addEventListener('change', function () {
      var on = this.checked, sku = on ? ao.getAttribute('data-addon') : base.sku;
      document.querySelectorAll('[data-add][data-with-qty],[data-quick]').forEach(function (b) { b.setAttribute(b.hasAttribute('data-quick') ? 'data-quick' : 'data-add', sku); });
      P.sku = sku; P.name = on ? ao.getAttribute('data-name') : base.name; P.price = on ? +ao.getAttribute('data-total') : base.price;
      if (bp) bp.innerHTML = on ? money(P.price) : bp0; if (mbp) mbp.innerHTML = on ? money(P.price) : mbp0;
    });
  }
  var subMode = function () { var r = document.querySelector('[name=buymode]:checked'); return r && r.value === 'sub'; };
  document.addEventListener('click', function (e) {
    var q1 = e.target.closest('[data-quick]');
    if (q1) { e.preventDefault(); quick(q1.getAttribute('data-quick'), subMode()); }
    // обрано підписку - «В кошик» теж веде на оформлення підписки
    var ad = e.target.closest('[data-add][data-with-qty]');
    if (ad && subMode()) { e.preventDefault(); e.stopImmediatePropagation(); quick(ad.getAttribute('data-add'), true); }
  }, true);

  // ---------- «Повідомити, коли з'явиться» ----------
  document.querySelectorAll('[data-watch]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      post('/api/stock-watch', { sku: f.getAttribute('data-watch'), email: f.email.value, lang: lang }).then(function () { f.innerHTML = '<p class="ok-msg">' + (ru ? 'Готово! Напишем, как только появится.' : 'Готово! Напишемо, щойно з’явиться.') + '</p>'; }).catch(function () {});
    });
  });

  // ---------- нещодавно переглянуті ----------
  try {
    var rv = JSON.parse(localStorage.getItem('rv') || '[]');
    if (P) { rv = rv.filter(function (x) { return x.sku !== P.sku; }); rv.unshift({ sku: P.sku, name: P.name, price: P.price, image: P.image, path: P.path }); localStorage.setItem('rv', JSON.stringify(rv.slice(0, 12))); }
    var rs = document.querySelector('[data-recent]'), list = rv.filter(function (x) { return !P || x.sku !== P.sku; });
    if (rs && list.length) {
      rs.hidden = false;
      rs.querySelector('.car-t').innerHTML = list.map(function (p) { return '<div class="card"><a class="card-img" href="' + p.path + '">' + (p.image ? '<img loading="lazy" src="' + p.image + '" alt="" width="252" height="252">' : '') + '</a><a class="card-title" href="' + p.path + '">' + p.name + '</a><div class="card-foot"><span class="price">' + money(p.price) + '</span></div></div>'; }).join('');
    }
  } catch (x) {}

  // ---------- пошук з підказками (розкладка й транслітерація - на сервері) ----------
  var si = document.querySelector('.search input');
  if (si) {
    var dd = document.createElement('div'); dd.className = 'sugg'; dd.hidden = true; si.parentNode.appendChild(dd);
    var tm, seq = 0;
    si.addEventListener('input', function () {
      clearTimeout(tm); var q = si.value.trim();
      if (q.length < 2) { dd.hidden = true; return; }
      tm = setTimeout(function () {
        var my = ++seq;
        fetch('/api/suggest?lang=' + lang + '&q=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).then(function (l) {
          if (my !== seq) return;
          dd.innerHTML = l.length ? l.map(function (p) { return '<a href="' + p.path + '">' + (p.image ? '<img src="' + p.image + '" alt="" width="40" height="40">' : '') + '<span>' + p.name + '</span><b>' + (p.in_stock ? money(p.price) : '') + '</b></a>'; }).join('') + '<a class="all" href="' + si.form.action + '?q=' + encodeURIComponent(q) + '">' + (ru ? 'Все результаты' : 'Усі результати') + ' ›</a>' : '<p>' + (ru ? 'Ничего не найдено - напишите нам, подберём' : 'Нічого не знайдено - напишіть нам, підберемо') + '</p>';
          dd.hidden = false;
        });
      }, 150);
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('.search')) dd.hidden = true; });
  }

  // ---------- перевірка замовлення ----------
  var lk = document.getElementById('lookup');
  if (lk) lk.addEventListener('submit', function (e) {
    e.preventDefault(); var er = lk.querySelector('.err'); er.hidden = true;
    post('/api/order-lookup', { number: lk.number.value, email: lk.email.value, lang: lang }).then(function (r) { location.href = r.url; }).catch(function (x) { er.textContent = (x && x.error) || 'Помилка'; er.hidden = false; });
  });

  // ---------- швидкість у реальних покупців (Core Web Vitals) ----------
  try {
    var vit = {}, dev = innerWidth <= 768 ? 'm' : 'd';
    new PerformanceObserver(function (l) { var es = l.getEntries(); vit.LCP = es[es.length - 1].startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    var cls = 0; new PerformanceObserver(function (l) { l.getEntries().forEach(function (x) { if (!x.hadRecentInput) cls += x.value; }); vit.CLS = cls; }).observe({ type: 'layout-shift', buffered: true });
    var inp = 0; new PerformanceObserver(function (l) { l.getEntries().forEach(function (x) { if (x.interactionId && x.duration > inp) inp = x.duration; }); vit.INP = inp; }).observe({ type: 'event', buffered: true, durationThreshold: 40 });
    var nav = performance.getEntriesByType('navigation')[0]; if (nav) vit.TTFB = nav.responseStart;
    var sent = false;
    addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'hidden' || sent || Math.random() > 0.5) return; sent = true;
      Object.keys(vit).forEach(function (k) { navigator.sendBeacon('/api/rum', new Blob([JSON.stringify({ metric: k, value: Math.round(k === 'CLS' ? vit[k] * 1000 : vit[k]) / (k === 'CLS' ? 1000 : 1), path: location.pathname, device: dev })], { type: 'application/json' })); });
    });
  } catch (x) {}

  // ---------- банер промокоду ----------
  if (S.promo && !sessionStorage.getItem('promo_x') && !document.querySelector('[data-ty],#checkout,#lookup')) {
    var p = document.createElement('div'); p.className = 'promo';
    p.innerHTML = '<span>🔥</span><span>' + (S.promo[lang] || S.promo.uk) + '<br><b>' + S.promo.code + '</b></span><button type="button" data-copy>' + (AP() === S.promo.code ? (ru ? 'Применён ✓' : 'Застосовано ✓') : (ru ? 'Применить' : 'Застосувати')) + '</button><button type="button" class="x" aria-label="x">×</button>';
    document.body.appendChild(p);
    p.addEventListener('click', function (e) {
      var pb = e.target.closest('[data-copy]');
      if (pb) { setAP(S.promo.code); pb.textContent = ru ? 'Применён ✓' : 'Застосовано ✓'; showAP(); var cf = document.getElementById('checkout'); if (cf && cf.promo && !cf.promo.value) { cf.promo.value = S.promo.code; cf.promo.dispatchEvent(new Event('change')); } }
      if (e.target.closest('.x')) { p.remove(); sessionStorage.setItem('promo_x', 1); }
    });
  }
  // банери: стрілки, крапки, автопрокрутка
  var bw = document.querySelector('[data-banners]'), bn = bw && bw.querySelector('.bn-t');
  if (bn && bn.children.length > 1) {
    var n = bn.children.length, dots = bw.querySelectorAll('.bn-dots i');
    var cur = function () { return Math.round(bn.scrollLeft / bn.clientWidth); };
    var go = function (i) { i = (i + n) % n; bn.scrollTo({ left: i * bn.clientWidth, behavior: 'smooth' }); };
    bn.addEventListener('scroll', function () { var c = cur(); dots.forEach(function (d, i) { d.classList.toggle('on', i === c); }); }, { passive: true });
    bw.querySelector('.bn-a.prev').addEventListener('click', function () { go(cur() - 1); });
    bw.querySelector('.bn-a.next').addEventListener('click', function () { go(cur() + 1); });
    dots.forEach(function (d, i) { d.addEventListener('click', function () { go(i); }); });
    var hover = false; bw.addEventListener('mouseenter', function () { hover = true; }); bw.addEventListener('mouseleave', function () { hover = false; });
    setInterval(function () { if (!document.hidden && !hover) go(cur() + 1); }, 6000);
  }
  count();
})();

// ---------- 22.12: форма «Ключ не працює» на «Обмін та повернення» і підказка про помилку в e-mail (як було на Хорошопі) ----------
(function () {
  var RU = /^\/ru\//.test(location.pathname);
  // підказка: name@gmial.com -> «Можливо, ви мали на увазі name@gmail.com? Виправити»
  var FIX = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmail.com.ua': 'gmail.com', 'gmail.ua': 'gmail.com', 'gmail.ru': 'gmail.com', 'ukr.ner': 'ukr.net', 'ukr.nt': 'ukr.net', 'urk.net': 'ukr.net', 'ukr.met': 'ukr.net', 'ukrnet': 'ukr.net', 'ukr.net.ua': 'ukr.net', 'outlok.com': 'outlook.com', 'outloook.com': 'outlook.com', 'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'yahoo.con': 'yahoo.com', 'icoud.com': 'icloud.com', 'iclod.com': 'icloud.com', 'icloud.co': 'icloud.com' };
  function mailCheck(inp) {
    var box = inp.parentNode.querySelector('.mailfix'); if (box) box.parentNode.removeChild(box);
    var v = (inp.value || '').trim().toLowerCase(), m = v.match(/^([^\s@]+)@([^\s@]+)$/); if (!m) return;
    var dom = m[2], good = FIX[dom] || (/\.con$/.test(dom) ? dom.replace(/\.con$/, '.com') : '');
    if (!good || good === dom) return;
    var s = m[1] + '@' + good;
    box = document.createElement('div'); box.className = 'mailfix';
    box.appendChild(document.createTextNode((RU ? 'Возможно, вы имели в виду ' : 'Можливо, ви мали на увазі ') + s + '? '));
    var a = document.createElement('a'); a.href = '#'; a.textContent = RU ? 'Исправить' : 'Виправити';
    a.addEventListener('click', function (e) { e.preventDefault(); inp.value = s; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); if (box.parentNode) box.parentNode.removeChild(box); });
    box.appendChild(a);
    if (inp.nextSibling) inp.parentNode.insertBefore(box, inp.nextSibling); else inp.parentNode.appendChild(box);
  }
  document.addEventListener('blur', function (e) { var t = e.target; if (t && t.tagName === 'INPUT' && (t.type === 'email' || t.name === 'email' || t.name === 'e')) mailCheck(t); }, true);

  if (!/^\/(ru\/)?obmin-ta-povernennya\/?$/.test(location.pathname) || document.getElementById('zvernennia')) return;
  var T = RU ? {
    h: 'Ключ не работает? Заменим', sub: 'Оставьте заявку - Роман проверит заказ и пришлёт новый ключ. Если заменить нельзя, вернём деньги.',
    s: ['Заполните форму ниже - 1 минута', 'Роман проверит заказ и ключ', 'Пришлём замену или вернём деньги'],
    o: 'Номер заказа', e: 'E-mail из заказа', p: 'Что случилось', pp: ['Ключ не активируется', 'Активация слетела / ключ заблокировали позже', 'Подписка или аккаунт перестали работать', 'Не пришёл ключ или письмо', 'Другое'],
    er: 'Текст или код ошибки', ero: 'необязательно', erp: 'например, 0xC004C008 или «ключ уже используется»',
    c: 'Куда ответить быстрее', co: ['На e-mail', 'Telegram', 'Viber', 'WhatsApp'], cc: 'Ваш ник или номер',
    b: 'Отправить заявку', n: 'Отвечаем в течение 12 часов, обычно быстрее. Скриншот ошибки можно прислать Роману в Telegram.',
    bad: 'Проверьте номер заказа и e-mail.', fail: 'Не удалось отправить. Напишите Роману в Telegram, пожалуйста.', okH: 'Заявку получили', okT: 'Роман ответит в течение 12 часов, обычно быстрее. Номер заказа: ', okTg: 'Отправить скриншот в Telegram'
  } : {
    h: 'Ключ не працює? Замінимо', sub: 'Залиште заявку - Роман перевірить замовлення і надішле новий ключ. Якщо замінити неможливо, повернемо кошти.',
    s: ['Заповніть форму нижче - 1 хвилина', 'Роман перевірить замовлення і ключ', 'Надішлемо заміну або повернемо кошти'],
    o: 'Номер замовлення', e: 'E-mail із замовлення', p: 'Що сталося', pp: ['Ключ не активується', 'Активація злетіла / ключ заблокували пізніше', 'Підписка або акаунт перестали працювати', 'Не прийшов ключ або лист', 'Інше'],
    er: 'Текст або код помилки', ero: 'необов’язково', erp: 'наприклад, 0xC004C008 або «ключ уже використовується»',
    c: 'Куди відповісти швидше', co: ['На e-mail', 'Telegram', 'Viber', 'WhatsApp'], cc: 'Ваш нік або номер',
    b: 'Надіслати заявку', n: 'Відповідаємо протягом 12 годин, зазвичай швидше. Скріншот помилки можна надіслати Роману в Telegram.',
    bad: 'Перевірте номер замовлення і e-mail.', fail: 'Не вдалося надіслати. Напишіть, будь ласка, Роману в Telegram.', okH: 'Заявку отримали', okT: 'Роман відповість протягом 12 годин, зазвичай швидше. Номер замовлення: ', okTg: 'Надіслати скріншот у Telegram'
  };
  function opt(a) { return a.map(function (x) { return '<option>' + x + '</option>'; }).join(''); }
  var h1 = document.querySelector('h1'); if (!h1) return;
  var box = document.createElement('section'); box.className = 'skc'; box.id = 'zvernennia';
  box.innerHTML = '<div class="skc__form"><h2>' + T.h + '</h2><p class="skc__sub">' + T.sub + '</p><ol class="skc__steps">' + T.s.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>' +
    '<form novalidate><div class="skc__grid">' +
    '<div><label>' + T.o + '<input name="o" inputmode="numeric" autocomplete="off" placeholder="3101" required></label></div>' +
    '<div><label>' + T.e + '<input name="e" type="email" autocomplete="email" placeholder="name@gmail.com" required></label></div>' +
    '<div class="skc__full"><label>' + T.p + '<select name="p">' + opt(T.pp) + '</select></label></div>' +
    '<div class="skc__full"><label>' + T.er + ' <small>(' + T.ero + ')</small><textarea name="er" placeholder="' + T.erp + '"></textarea></label></div>' +
    '<div><label>' + T.c + '<select name="c">' + opt(T.co) + '</select></label></div>' +
    '<div><label>' + T.cc + ' <small>(' + T.ero + ')</small><input name="cc" autocomplete="off" placeholder="@nick / +380..."></label></div>' +
    '</div><input class="skc__hp" name="web" tabindex="-1" autocomplete="off" aria-hidden="true">' +
    '<button class="btn skc__btn" type="submit">' + T.b + '</button><p class="skc__err"></p><p class="skc__note">' + T.n + '</p></form></div>' +
    '<div class="skc__ok"><b>' + T.okH + '</b><span></span><br><a href="https://t.me/roman_support_ua" target="_blank" rel="noopener">' + T.okTg + '</a></div>';
  h1.parentNode.insertBefore(box, h1.nextSibling);
  var f = box.querySelector('form'), err = box.querySelector('.skc__err');
  f.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var o = f.o.value.replace(/\D/g, ''), e = f.e.value.trim();
    if (o.length < 3 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { err.textContent = T.bad; err.style.display = 'block'; return; }
    err.style.display = 'none';
    if (f.web.value) return;
    var b = f.querySelector('button'); b.disabled = true;
    fetch('/api/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: o, email: e, problem: f.p.value, error: f.er.value.slice(0, 1500), channel: f.c.value, contact: f.cc.value.slice(0, 100), lang: RU ? 'ru' : 'uk', web: f.web.value }) })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (!j.ok) throw 0;
        box.querySelector('.skc__form').style.display = 'none';
        var ok = box.querySelector('.skc__ok'); ok.querySelector('span').textContent = T.okT + o; ok.style.display = 'block';
      }).catch(function () { b.disabled = false; err.textContent = T.fail; err.style.display = 'block'; });
  });
  if (location.hash === '#zvernennia') setTimeout(function () { box.scrollIntoView(); }, 50);
})();
