// Кошик (localStorage), оформлення, UTM, події GA4/Ads
(function () {
  var S = window.SHOP || {}, lang = S.lang || 'uk', ru = lang === 'ru';
  var KEY = 'cart_' + (S.site || 'x');
  var cart = function () { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  var save = function (c) { localStorage.setItem(KEY, JSON.stringify(c)); count(); };
  function count() { var n = cart().reduce(function (a, i) { return a + i.qty; }, 0); document.querySelectorAll('[data-cart-count]').forEach(function (e) { e.textContent = n || ''; }); }
  function post(url, body) { return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; return j; }); }); }
  var g = function () { if (window.gtag) gtag.apply(null, arguments); };
  var money = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' грн'; };

  // UTM і gclid - запам'ятовуємо перший візит, щоб знати, звідки замовлення
  try {
    var q = new URLSearchParams(location.search), src = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(function (k) { if (q.get(k)) src[k] = q.get(k); });
    if (Object.keys(src).length || q.get('gclid')) localStorage.setItem('src', JSON.stringify({ utm: src, gclid: q.get('gclid'), landing: location.href, referrer: document.referrer }));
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
      g('event', 'add_to_cart', { currency: 'UAH', items: [{ item_id: sku, quantity: qty }] });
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
  if (mb && mainBuy && window.IntersectionObserver) new IntersectionObserver(function (es) { mb.classList.toggle('on', !es[0].isIntersecting && es[0].boundingClientRect.top < 0); }).observe(mainBuy);
  // кнопка «вгору»
  var up = document.querySelector('[data-top]');
  if (up) window.addEventListener('scroll', function () { up.classList.toggle('on', scrollY > 600); }, { passive: true });

  // ---------- сторінка кошика ----------
  var box = document.getElementById('cart'), form = document.getElementById('checkout');
  function drawCart() {
    var c = cart();
    if (!c.length) { box.innerHTML = '<p>' + box.getAttribute('data-empty') + '</p>'; form.hidden = true; return; }
    post('/api/cart', { items: c, lang: lang, promo: form.promo.value }).then(function (r) {
      box.innerHTML = r.lines.map(function (l) {
        return '<div class="cart-line">' + (l.image ? '<img src="' + l.image + '" alt="">' : '') + '<a class="t" href="' + (l.path || '#') + '">' + l.title + '</a><span>' + l.qty + ' × ' + money(l.price) + '</span><button data-del="' + l.article + '" aria-label="x">×</button></div>';
      }).join('') + (r.discount ? '<div class="cart-total muted">' + (ru ? 'Скидка' : 'Знижка') + ' ' + (r.promo || '') + ': −' + money(r.discount) + '</div>' : '') + '<div class="cart-total">' + (ru ? 'Итого' : 'Разом') + ': ' + money(r.total) + '</div>';
      form.hidden = !r.lines.length;
      if (!box.dataset.ev) { box.dataset.ev = 1; g('event', 'begin_checkout', { currency: 'UAH', value: r.total }); }
    });
  }
  if (box && form) {
    drawCart();
    box.addEventListener('click', function (e) { var d = e.target.closest('[data-del]'); if (d) { save(cart().filter(function (i) { return i.sku !== d.getAttribute('data-del'); })); drawCart(); } });
    form.promo.addEventListener('change', drawCart);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = form.querySelector('button[type=submit]'), err = form.querySelector('.err');
      btn.disabled = true; err.hidden = true;
      var src = {}; try { src = JSON.parse(localStorage.getItem('src')) || {}; } catch (x) {}
      var fd = new FormData(form);
      post('/api/checkout', { items: cart(), lang: lang, name: fd.get('name'), email: fd.get('email'), phone: fd.get('phone'), promo: fd.get('promo'), pay: fd.get('pay'), comment: fd.get('comment'), utm: src.utm, gclid: src.gclid, landing: src.landing, referrer: src.referrer })
        .then(function (r) { localStorage.removeItem(KEY); location.href = r.redirect; })
        .catch(function (x) { err.textContent = (x && x.error) || (ru ? 'Ошибка, попробуйте ещё раз' : 'Помилка, спробуйте ще раз'); err.hidden = false; btn.disabled = false; });
    });
  }

  // ---------- «Дякуємо»: конверсія purchase один раз на замовлення ----------
  var O = window.SHOP_ORDER;
  if (O && O.paid && !localStorage.getItem('p_' + O.number)) {
    localStorage.setItem('p_' + O.number, 1);
    g('event', 'purchase', { transaction_id: String(O.number), value: O.amount, currency: 'UAH', items: O.items });
  }

  // ---------- банер промокоду ----------
  if (S.promo && !sessionStorage.getItem('promo_x')) {
    var p = document.createElement('div'); p.className = 'promo';
    p.innerHTML = '<span>🔥</span><span>' + (S.promo[lang] || S.promo.uk) + '<br><b>' + S.promo.code + '</b></span><button type="button" data-copy>' + (ru ? 'Копировать' : 'Копіювати') + '</button><button type="button" class="x" aria-label="x">×</button>';
    document.body.appendChild(p);
    p.addEventListener('click', function (e) {
      if (e.target.closest('[data-copy]')) navigator.clipboard && navigator.clipboard.writeText(S.promo.code);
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
