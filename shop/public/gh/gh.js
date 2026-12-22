// Girl hour: кошик (localStorage), оформлення з Новою Поштою, меню, фільтри, події GA4 / Meta Pixel
(function () {
  var S = window.SHOP || {}, lang = S.lang || 'uk', ru = lang === 'ru', pre = ru ? '/ru' : '';
  var KEY = 'cart_' + (S.site || 'x');
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var T = function (uk, r) { return ru ? r : uk; };
  var cart = function () { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  var save = function (c) { localStorage.setItem(KEY, JSON.stringify(c)); count(); };
  function count() { var n = cart().reduce(function (a, i) { return a + i.qty; }, 0); $$('[data-cart-n]').forEach(function (e) { e.textContent = n || ''; }); }
  var money = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0₴'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function post(url, body) { return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; return j; }); }); }
  var ev = function (name, p) { if (window.gtag) gtag('event', name, p); };
  var px = function (name, p) { if (S.pixel && window.fbq) fbq('track', name, p); };

  // джерело візиту - для аналітики замовлень
  try {
    var q0 = new URLSearchParams(location.search), src = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid'].forEach(function (k) { if (q0.get(k)) src[k] = q0.get(k); });
    if (Object.keys(src).length || q0.get('gclid')) localStorage.setItem('src', JSON.stringify({ utm: src, gclid: q0.get('gclid'), landing: location.href, referrer: document.referrer }));
    else if (!localStorage.getItem('src')) localStorage.setItem('src', JSON.stringify({ utm: {}, landing: location.href, referrer: document.referrer }));
  } catch (e) {}

  // ---------- шкала безкоштовної доставки ----------
  function freeBar(el, r) {
    if (!el) return;
    el.hidden = false;
    var left = r.freeLeft, pct = Math.min(100, Math.round((1 - left / r.freeFrom) * 100));
    el.querySelector('span').innerHTML = left > 0 ? T('До безкоштовної доставки ще <b>', 'До бесплатной доставки ещё <b>') + money(left) + '</b>' : '<b>' + T('Доставка безкоштовна', 'Доставка бесплатная') + '</b> 🎉';
    el.querySelector('b,i>b') && (el.querySelector('i>b').style.width = pct + '%');
  }

  // ---------- клік: додати в кошик, меню, фільтри ----------
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-add]');
    if (a) {
      e.preventDefault();
      var qty = 1;
      if (a.hasAttribute('data-with-qty')) { var qi = $('[data-qty]'); qty = Math.max(1, parseInt(qi && qi.value, 10) || 1); }
      var c = cart(), sku = a.getAttribute('data-add'), f = c.find(function (i) { return i.sku === sku; });
      if (f) f.qty += qty; else c.push({ sku: sku, qty: qty });
      save(c);
      var price = +a.getAttribute('data-price') || 0;
      ev('add_to_cart', { currency: 'UAH', value: price * qty, items: [{ item_id: sku, quantity: qty, price: price }] });
      px('AddToCart', { content_ids: [sku], content_type: 'product', value: price * qty, currency: 'UAH' });
      if ($('#co')) { drawCart(); return; }
      toast(a.getAttribute('data-name'));
      return;
    }
    var qb = e.target.closest('[data-q]');
    if (qb) { var inp = $('[data-qty]'); inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) + parseInt(qb.getAttribute('data-q'), 10)); }
    if (e.target.closest('[data-menu]')) { $('[data-drawer]').classList.toggle('open'); return; }
    if (e.target.classList.contains('drawer')) e.target.classList.remove('open');
    var mm = e.target.closest('[data-mm]');
    if (mm) { mm.parentNode.classList.toggle('open'); } else if (!e.target.closest('.mm')) { var o = $('.has-mm.open'); if (o) o.classList.remove('open'); }
    if (e.target.closest('[data-search]')) { document.body.classList.toggle('s-open'); var si = $('.srch input'); if (si) si.focus(); }
    if (e.target.closest('[data-flt-o]')) $('[data-flt]').classList.add('open');
    if (e.target.closest('[data-flt-x]')) $('[data-flt]').classList.remove('open');
    var ex = e.target.closest('[data-expand]');
    if (ex) ex.parentNode.classList.add('open');
    var im = e.target.closest('[data-img]');
    if (im) { var sw = $('[data-swipe]'); if (sw) sw.scrollTo({ left: sw.clientWidth * +im.getAttribute('data-img'), behavior: 'smooth' }); }
    var st = e.target.closest('[data-r]');
    if (st) { var n = +st.getAttribute('data-r'); $$('[data-r]', st.parentNode).forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-r') <= n); }); st.parentNode.dataset.v = n; }
    if (e.target.closest('.toast .x')) $('[data-toast]').hidden = true;
    var rp = e.target.closest('[data-repay]');
    if (rp) { rp.disabled = true; post('/api/order/' + rp.getAttribute('data-repay') + '/pay', {}).then(function (r) { location.href = r.redirect; }).catch(function (x) { rp.disabled = false; alertBox(x && x.error); }); }
  });
  function alertBox(t) { var tb = $('[data-toast]'); tb.innerHTML = '<p>' + esc(t || T('Помилка, спробуйте ще раз', 'Ошибка, попробуйте ещё раз')) + '</p>'; tb.hidden = false; setTimeout(function () { tb.hidden = true; }, 4000); }
  var tTimer;
  function toast(name) {
    var tb = $('[data-toast]');
    tb.innerHTML = '<b>' + T('Додано в кошик', 'Добавлено в корзину') + '</b><span>' + esc(name || '') + '</span><div class="free" hidden><span></span><i><b></b></i></div><a class="btn" href="' + pre + '/cart/">' + T('Оформити замовлення', 'Оформить заказ') + '</a>';
    tb.hidden = false;
    post('/api/cart', { items: cart(), lang: lang }).then(function (r) { freeBar(tb.querySelector('.free'), r); }).catch(function () {});
    clearTimeout(tTimer); tTimer = setTimeout(function () { tb.hidden = true; }, 6000);
  }
  // галерея товару: свайп і мініатюри
  var swp = $('[data-swipe]');
  if (swp) swp.addEventListener('scroll', function () { var i = Math.round(swp.scrollLeft / swp.clientWidth); $$('[data-img]').forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-img') === i); }); }, { passive: true });
  // підказки пошуку: бренд, назва, ціна
  var sIn = $('.srch input'), sg = $('.sugg'), sT;
  if (sIn && sg) {
    sIn.addEventListener('input', function () {
      clearTimeout(sT); var q = sIn.value.trim();
      if (q.length < 2) { sg.hidden = true; return; }
      sT = setTimeout(function () { fetch('/api/suggest?lang=' + lang + '&q=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).then(function (a) {
        sg.innerHTML = a.length ? a.map(function (p) { return '<a href="' + esc(p.path) + '">' + (p.image ? '<img src="' + esc(p.image) + '" alt="">' : '<span class="ph"></span>') + '<span><small>' + esc(p.brand || '') + '</small>' + esc(p.name) + '</span><b>' + money(p.price) + '</b></a>'; }).join('') + '<button>' + T('Усі результати', 'Все результаты') + '</button>' : '<p>' + T('Нічого не знайшли', 'Ничего не нашли') + '</p>';
        sg.hidden = false; }).catch(function () {}); }, 180);
    });
    sIn.addEventListener('blur', function () { setTimeout(function () { sg.hidden = true; }, 200); });
  }
  // відгук: на модерацію
  var rf = $('[data-review]');
  if (rf) rf.addEventListener('submit', function (e) {
    e.preventDefault(); var b = rf.querySelector('button:not([data-r])'); b.disabled = true;
    post('/api/goods/review', { sku: rf.getAttribute('data-review'), author: rf.author.value, text: rf.text.value, rating: +($('[data-stars]').dataset.v || 5), lang: lang })
      .then(function () { rf.innerHTML = '<p><b>' + T('Дякуємо!', 'Спасибо!') + '</b> ' + T('Відгук зʼявиться після перевірки.', 'Отзыв появится после проверки.') + '</p>'; })
      .catch(function (x) { b.disabled = false; alertBox(x && x.error); });
  });
  // сортування
  var so = $('[data-sort]');
  if (so) so.addEventListener('change', function () { var u = new URL(location.href); u.pathname = u.pathname.replace(/filter\/page=\d+\/$/, ''); if (so.value) u.searchParams.set('sort', so.value); else u.searchParams.delete('sort'); location.href = u.toString(); });
  // ціна у фільтрах: pmin/pmax -> price=min-max
  var fp = $('.fprice');
  if (fp) fp.addEventListener('submit', function (e) { e.preventDefault(); var u = new URL(location.href); var a1 = fp.pmin.value.replace(/\D/g, ''), b1 = fp.pmax.value.replace(/\D/g, ''); if (a1 || b1) u.searchParams.set('price', a1 + '-' + b1); else u.searchParams.delete('price'); u.pathname = u.pathname.replace(/filter\/page=\d+\/$/, ''); location.href = u.toString(); });
  // мобільна панель «Купити»
  var mb = $('.m-buy'), mainBuy = $('.pp-buy .btn');
  if (mb && mainBuy && window.IntersectionObserver) new IntersectionObserver(function (es) { mb.classList.toggle('on', !es[0].isIntersecting && es[0].boundingClientRect.top < 0); }).observe(mainBuy);
  if (window.SHOP_PRODUCT) { var P = window.SHOP_PRODUCT; ev('view_item', { currency: 'UAH', value: P.price, items: [{ item_id: P.sku, item_name: P.name, price: P.price }] }); px('ViewContent', { content_ids: [P.sku], content_type: 'product', value: P.price, currency: 'UAH' }); }

  // ---------- оформлення ----------
  var form = $('#co'), box = $('#lines');
  var last = null, began = false;
  function drawCart() {
    var c = cart();
    if (!c.length) { box.innerHTML = '<p class="muted">' + box.getAttribute('data-empty') + '</p>'; form.hidden = true; $('[data-free]').hidden = true; return; }
    var method = (form.querySelector('[name=method]:checked') || {}).value;
    post('/api/cart', { items: c, lang: lang, promo: $('[name=promo]').value, method: method, phone: form.phone.value }).then(function (r) {
      last = r;
      // товарів, яких уже нема, прибираємо з кошика
      if (r.gone.length) save(cart().filter(function (i) { return r.gone.indexOf(i.sku) < 0; }));
      box.innerHTML = r.lines.map(function (l) {
        return '<div class="ln">' + (l.image ? '<img src="' + esc(l.image) + '" alt="">' : '<span class="ph"></span>') + '<div class="ln-t">' + (l.brand ? '<small>' + esc(l.brand) + '</small>' : '') + '<a href="' + esc(l.path) + '">' + esc(l.title) + '</a>' + (l.volume ? '<small>' + esc(l.volume) + '</small>' : '') + (l.preorder ? '<small class="pre">' + T('Під замовлення · 2-3 дні', 'Под заказ · 2-3 дня') + '</small>' : '') + (l.limited ? '<small class="lim">' + T('Є лише ', 'Есть только ') + l.limited + T(' шт.', ' шт.') + '</small>' : '') +
          '<div class="ln-q"><button type="button" data-lq="' + esc(l.article) + '" data-d="-1" aria-label="-">−</button><span>' + l.qty + '</span><button type="button" data-lq="' + esc(l.article) + '" data-d="1" aria-label="+">+</button></div></div>' +
          '<div class="ln-r">' + money(l.price * l.qty) + '<button type="button" data-del="' + esc(l.article) + '" aria-label="remove"><svg class="i" viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/></svg></button></div></div>';
      }).join('') + (r.gifts || []).map(function (g) { return '<div class="ln gift">' + (g.image ? '<img src="' + esc(g.image) + '" alt="">' : '<span class="ph"></span>') + '<div class="ln-t">🎁 ' + esc(g.title) + '</div><div class="ln-r">' + T('подарунок', 'подарок') + '</div></div>'; }).join('') +
        (r.firstHint ? '<p class="muted small">🎁 ' + esc(r.firstHint) + T(' (вкажіть телефон нижче)', ' (укажите телефон ниже)') + '</p>' : '') +
        (r.nextGift ? '<p class="muted small">🎁 ' + T('Ще ', 'Ещё ') + money(r.nextGift.left) + T(' до подарунка: ', ' до подарка: ') + esc(r.nextGift.title) + '</p>' : '');
      form.hidden = !r.lines.length;
      freeBar($('[data-free]'), r);
      var cx = $('[data-cx]'); if (cx) cx.hidden = r.freeLeft <= 0;
      if (cx) { var inC = r.lines.map(function (l) { return l.article; }); $$('.card', cx).forEach(function (c) { var b = c.querySelector('[data-add]'); c.hidden = !!(b && inC.indexOf(b.getAttribute('data-add')) >= 0); }); }
      var set = function (k, v) { var el = $('[data-s=' + k + ']'); if (el) el.textContent = v; };
      set('sum', money(r.sum)); set('discount', r.discount ? '−' + money(r.discount) : ''); $('[data-dl]').style.display = r.discount ? '' : 'none'; $('[data-s=discount]').style.display = r.discount ? '' : 'none';
      set('ship', r.ship === 0 ? T('безкоштовно', 'бесплатно') : T('за тарифами перевізника', 'по тарифам перевозчика'));
      set('total', money(r.total));
      var pe = $('.promo'); var old = pe.querySelector('.err'); if (old) old.remove();
      if (r.promoErr) pe.insertAdjacentHTML('beforeend', '<p class="err small">' + (r.promoErr === 'email' ? T('Цей промокод для іншої пошти', 'Этот промокод для другой почты') : T('Промокод не діє', 'Промокод не действует')) + '</p>');
      if (!began && r.lines.length) { began = true; ev('begin_checkout', { currency: 'UAH', value: r.total, items: r.lines.map(function (l) { return { item_id: l.article, price: l.price, quantity: l.qty }; }) }); px('InitiateCheckout', { value: r.total, currency: 'UAH', num_items: r.lines.length }); }
    });
  }
  if (form && box) {
    box.addEventListener('click', function (e) {
      var d = e.target.closest('[data-del]'); if (d) { save(cart().filter(function (i) { return i.sku !== d.getAttribute('data-del'); })); drawCart(); return; }
      var q = e.target.closest('[data-lq]');
      if (q) { var c = cart(), it = c.find(function (i) { return i.sku === q.getAttribute('data-lq'); }); if (it) { it.qty = Math.max(1, it.qty + +q.getAttribute('data-d')); save(c); drawCart(); } }
    });
    $('[data-promo]').addEventListener('click', drawCart);
    form.phone.addEventListener('change', drawCart);
    // збережені дані покупця
    try { var me = JSON.parse(localStorage.getItem('gh_me') || '{}'); ['last', 'first', 'phone', 'email', 'city', 'cityRef', 'wh', 'whRef', 'address'].forEach(function (k) { if (me[k] && form[k]) form[k].value = me[k]; }); if (me.method) { var mr = form.querySelector('[name=method][value=' + me.method + ']'); if (mr) mr.checked = true; } } catch (x) {}
    // спосіб доставки: відділення / поштомат / курʼєр / самовивіз
    var np = $('[data-np]'), whL = $('[data-wh-l]'), addr = $('[data-addr]');
    function methodUpd() {
      var m = form.querySelector('[name=method]:checked').value;
      np.hidden = m === 'pickup';
      whL.hidden = m === 'np_courier' || m === 'ukrposhta'; addr.hidden = !whL.hidden;
      whL.firstChild.textContent = m === 'np_postomat' ? T('Поштомат', 'Почтомат') : T('Відділення', 'Отделение');
      if (whL.dataset.m && whL.dataset.m !== m) { form.wh.value = ''; form.whRef.value = ''; }
      whL.dataset.m = m;
      drawCart();
    }
    $$('[name=method]', form).forEach(function (r) { r.addEventListener('change', methodUpd); });
    methodUpd();
    // автодоповнення: міста й відділення з НП; якщо НП недоступна - лишається введений текст
    function ac(input, load, pick) {
      var list = input.parentNode.querySelector('.ac-l'), tm, items = [], idx = -1;
      function show(arr) { items = arr; idx = -1; list.innerHTML = arr.length ? arr.map(function (x, i) { return '<button type="button" data-i="' + i + '">' + esc(x.name) + '</button>'; }).join('') : '<p>' + T('Нічого не знайдено', 'Ничего не найдено') + '</p>'; list.hidden = false; }
      function run() { clearTimeout(tm); tm = setTimeout(function () { load(input.value.trim()).then(show).catch(function () { list.hidden = true; }); }, 200); }
      input.addEventListener('input', function () { pick(null); run(); });
      input.addEventListener('focus', function () { if (!input.value || input.dataset.all) run(); });
      input.addEventListener('keydown', function (e) {
        if (list.hidden) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, Math.min(items.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1))); $$('button', list).forEach(function (b, i) { b.classList.toggle('on', i === idx); }); }
        if (e.key === 'Enter' && idx >= 0) { e.preventDefault(); choose(items[idx]); }
      });
      function choose(x) { input.value = x.name; pick(x); list.hidden = true; input.classList.remove('bad'); }
      list.addEventListener('mousedown', function (e) { var b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); choose(items[+b.getAttribute('data-i')]); } });
      input.addEventListener('blur', function () { setTimeout(function () { list.hidden = true; }, 150); });
    }
    var get = function (u) { return fetch(u).then(function (r) { if (!r.ok) throw 0; return r.json(); }); };
    ac(form.city, function (q) { return q.length < 2 ? Promise.resolve([]) : get('/api/np/cities?q=' + encodeURIComponent(q)); }, function (x) { form.cityRef.value = x ? x.ref : ''; if (x) { form.wh.value = ''; form.whRef.value = ''; form.wh.focus(); } });
    form.wh.dataset.all = 1;
    ac(form.wh, function (q) { if (!form.cityRef.value) return Promise.resolve([]); var m = form.querySelector('[name=method]:checked').value; return get('/api/np/warehouses?city=' + form.cityRef.value + '&type=' + (m === 'np_postomat' ? 'postomat' : 'branch') + '&q=' + encodeURIComponent(q)); }, function (x) { form.whRef.value = x ? x.ref : ''; });
    // пробники під тип шкіри
    var skin = '';
    $$('[data-skin] button').forEach(function (b) { b.addEventListener('click', function () { skin = b.classList.contains('on') ? '' : b.getAttribute('data-v'); $$('[data-skin] button').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-v') === skin); }); }); });
    drawCart();
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = form.querySelector('[type=submit]'), err = form.querySelector('.err');
      err.hidden = true; $$('.bad', form).forEach(function (x) { x.classList.remove('bad'); });
      var m = form.querySelector('[name=method]:checked').value;
      var need = ['last', 'first', 'phone'].concat(m === 'pickup' ? [] : ['city']).concat(m === 'np_branch' || m === 'np_postomat' ? ['wh'] : m === 'pickup' ? [] : ['address']);
      var miss = need.filter(function (k) { return !form[k].value.trim(); });
      if (miss.length) { miss.forEach(function (k) { form[k].classList.add('bad'); }); form[miss[0]].focus(); err.textContent = T('Заповніть виділені поля', 'Заполните выделенные поля'); err.hidden = false; return; }
      btn.disabled = true;
      var s = {}; try { s = JSON.parse(localStorage.getItem('src')) || {}; } catch (x) {}
      var v = function (k) { return form[k] ? form[k].value.trim() : ''; };
      var body = { items: cart(), lang: lang, last: v('last'), first: v('first'), phone: v('phone'), email: v('email'), promo: $('[name=promo]').value, pay: (form.querySelector('[name=pay]:checked') || {}).value, comment: v('comment'), noCall: form.noCall.checked, news: form.news ? form.news.checked : false, skin: skin,
        ship: { method: m, city: v('city'), cityRef: v('cityRef'), wh: v('wh'), whRef: v('whRef'), address: v('address') }, utm: s.utm, gclid: s.gclid, landing: s.landing, referrer: s.referrer };
      try { localStorage.setItem('gh_me', JSON.stringify({ last: body.last, first: body.first, phone: body.phone, email: body.email, city: body.ship.city, cityRef: body.ship.cityRef, wh: body.ship.wh, whRef: body.ship.whRef, address: body.ship.address, method: m })); } catch (x) {}
      post('/api/checkout', body).then(function (r) { localStorage.removeItem(KEY); location.href = r.redirect; })
        .catch(function (x) { err.textContent = (x && x.error) || T('Помилка, спробуйте ще раз', 'Ошибка, попробуйте ещё раз'); err.hidden = false; btn.disabled = false; drawCart(); });
    });
  }
  // «Дякуємо»: подія покупки один раз
  if (window.SHOP_ORDER) {
    var O = window.SHOP_ORDER, k = 'ty_' + O.number;
    if (!localStorage.getItem(k)) { localStorage.setItem(k, 1); ev('purchase', { transaction_id: String(O.number), value: O.amount, currency: 'UAH', items: O.items.map(function (i) { return { item_id: i.id, quantity: i.quantity, price: i.item_price }; }) }); px('Purchase', { value: O.amount, currency: 'UAH', content_ids: O.items.map(function (i) { return i.id; }), content_type: 'product' }); }
    if ($('[data-repay]')) setTimeout(function () { location.reload(); }, 60000);
  }
  count();
})();
