// Girl hour: кошик (localStorage), флай-кошик і «Додано в кошик», смуга до безкоштовної доставки, оформлення з Новою Поштою,
// меню, фільтри, «Показати ще», банер cookies (аналітика лише після згоди), події GA4 / Clarity / Meta Pixel
(function () {
  var S = window.SHOP || {}, lang = S.lang || 'uk', ru = lang === 'ru', pre = ru ? '/ru' : '';
  var KEY = 'cart_' + (S.site || 'x');
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var T = function (uk, r) { return ru ? r : uk; };
  var cart = function () { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  var save = function (c) { localStorage.setItem(KEY, JSON.stringify(c)); count(); };
  function count() { var n = cart().reduce(function (a, i) { return a + i.qty; }, 0); $$('[data-cart-n]').forEach(function (e) { e.textContent = n || ''; }); return n; }
  var money = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0₴'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function post(url, body) { return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; return j; }); }); }
  var ev = function (name, p) { if (window.gtag) gtag('event', name, p); };
  var px = function (name, p) { if (S.pixel && window.fbq) fbq('track', name, p); };
  var X = '<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  // ---------- cookies: необхідні завжди, аналітика (GA4, Clarity, Pixel) лише після згоди ----------
  var TG = window.GH_TAGS || {};
  function loadTags() {
    if (window.__ghTags) return; window.__ghTags = 1;
    var add = function (src, txt) { var s = document.createElement('script'); if (src) { s.async = true; s.src = src; } else s.text = txt; document.head.appendChild(s); };
    var ids = [TG.ga4, TG.ads].filter(Boolean);
    if (ids.length) { add('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ids[0])); window.dataLayer = window.dataLayer || []; window.gtag = function () { dataLayer.push(arguments); }; gtag('js', new Date()); ids.forEach(function (i) { gtag('config', i); }); }
    if (TG.clarity) add(null, '(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",' + JSON.stringify(String(TG.clarity)) + ');');
    if (TG.metaPixel) add(null, "!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init'," + JSON.stringify(String(TG.metaPixel)) + ");fbq('track','PageView');");
  }
  var ck = null; try { ck = localStorage.getItem('gh_ck'); } catch (e) {}
  if (ck === '1') loadTags();
  else if (ck === null && $('[data-ck]')) $('[data-ck]').hidden = false;

  // джерело візиту - для аналітики замовлень
  try {
    var q0 = new URLSearchParams(location.search), src = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid'].forEach(function (k) { if (q0.get(k)) src[k] = q0.get(k); });
    if (Object.keys(src).length || q0.get('gclid')) localStorage.setItem('src', JSON.stringify({ utm: src, gclid: q0.get('gclid'), landing: location.href, referrer: document.referrer }));
    else if (!localStorage.getItem('src')) localStorage.setItem('src', JSON.stringify({ utm: {}, landing: location.href, referrer: document.referrer }));
  } catch (e) {}

  // ---------- смуга до безкоштовної доставки (ТЗ): >500 ₴ / ≤500 ₴ / поріг є / порожній кошик ----------
  function freeBar(el, r) {
    if (!el) return;
    var p = el.querySelector('[data-free-t]') || el.querySelector('p'), bar = el.querySelector('i>b');
    var empty = !r || !r.lines || !r.lines.length, left = empty ? 0 : r.freeLeft, from = (r && r.freeFrom) || S.freeFrom || 2000;
    el.classList.toggle('done', !empty && left <= 0); el.classList.toggle('empty', empty);
    p.innerHTML = empty ? T('Безкоштовна доставка від ', 'Бесплатная доставка от ') + money(from)
      : left <= 0 ? T('Доставка для тебе безкоштовна', 'Доставка для тебя бесплатная')
      : left > 500 ? T('До безкоштовної доставки ще <b>', 'До бесплатной доставки ещё <b>') + money(left) + '</b>'
      : T('Ще <b>', 'Ещё <b>') + money(left) + T('</b>, і доставка безкоштовна', '</b>, и доставка бесплатная');
    if (bar) bar.style.width = (empty ? 0 : Math.min(100, Math.round((1 - left / from) * 100))) + '%';
  }
  var price = function (extra) { var b = { items: cart(), lang: lang }; for (var k in extra || {}) b[k] = extra[k]; return post('/api/cart', b); };
  var lineHtml = function (l, mini) {
    return '<div class="ln' + (mini ? ' mini' : '') + '">' + '<a class="ln-i" href="' + esc(l.path) + '">' + (l.image ? '<img src="' + esc(l.image) + '" alt="">' : '<span class="ph"></span>') + (mini ? '<i>' + l.qty + '</i>' : '') + '</a><div class="ln-t">' + (l.brand ? '<small class="br">' + esc(l.brand) + '</small>' : '') +
      '<a href="' + esc(l.path) + '">' + esc(l.title) + (l.line && !mini ? ' <span>' + esc(l.line) + '</span>' : '') + '</a>' + (l.volume && !mini ? '<small>' + esc(l.volume) + '</small>' : '') + (l.preorder ? '<small class="pre">' + T('Під замовлення: привеземо для тебе', 'Под заказ: привезём для тебя') + '</small>' : '') + (l.limited ? '<small class="lim">' + T('Є лише ', 'Есть только ') + l.limited + T(' шт.', ' шт.') + '</small>' : '') +
      (mini ? '' : '<div class="ln-q"><button type="button" data-lq="' + esc(l.article) + '" data-d="-1" aria-label="-">−</button><span>' + l.qty + '</span><button type="button" data-lq="' + esc(l.article) + '" data-d="1" aria-label="+">+</button></div>') + '</div>' +
      '<div class="ln-r">' + (mini ? '' : '<button type="button" class="ln-x" data-del="' + esc(l.article) + '" aria-label="remove">' + X + '</button>') + '<b>' + money(l.price * l.qty) + '</b></div></div>';
  };
  function changeQty(sku, d) { var c = cart(), it = c.find(function (i) { return i.sku === sku; }); if (!it) return; it.qty = Math.max(1, it.qty + d); save(c); }
  function remove(sku) { save(cart().filter(function (i) { return i.sku !== sku; })); }

  // ---------- флай-кошик (десктоп) / «Додано в кошик» (телефон) ----------
  var fly = $('[data-flybox]'), mobile = function () { return window.matchMedia('(max-width: 767px)').matches; };
  function flyOpen(added) {
    if (!fly) return;
    var m = mobile();
    fly.className = 'fly' + (m ? ' sheet' : '');
    price().then(function (r) {
      var lines = m && added ? r.lines.filter(function (l) { return l.article === added; }) : r.lines;
      var empty = !r.lines.length, left = r.freeLeft;
      var head = '<div class="fly-h">' + (m ? '<span class="fly-hd" aria-hidden="true"></span>' : '') + '<b>' + (m && added && !empty ? T('Додано в кошик', 'Добавлено в корзину') : T('Кошик', 'Корзина') + (empty ? '' : ' <small>' + count() + '</small>')) + '</b><button type="button" data-fly-x aria-label="close">' + X + '</button></div>';
      // порожній кошик: той самий заголовок, текст і кнопка, що на сторінці кошика
      if (empty) {
        fly.innerHTML = '<div class="fly-b" role="dialog" aria-modal="true">' + head + '<div class="fly-0"><span class="em-ic"><svg class="i" viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg></span><h2>' + T('Тут поки <em>порожньо</em>', 'Тут пока <em>пусто</em>') + '</h2><p>' + T('Не знаєш, з чого почати? Обери, що турбує шкіру, і ми підкажемо засоби.', 'Не знаешь, с чего начать? Выбери, что беспокоит кожу, и мы подскажем средства.') + '</p><a class="btn btn-k" href="' + pre + '/kataloh/">' + T('До каталогу', 'В каталог') + '</a></div></div>';
        fly.hidden = false; document.body.classList.add('fly-on'); return;
      }
      var recH = left > 500 ? T('Добери до безкоштовної доставки', 'Добери до бесплатной доставки') : left > 0 ? T('Додай до безкоштовної доставки', 'Добавь до бесплатной доставки') : T('Ще трохи для себе', 'Ещё немного для себя');
      var from = r.freeFrom || S.freeFrom || 2000;
      fly.innerHTML = '<div class="fly-b" role="dialog" aria-modal="true">' + head + '<div class="fly-s">' +
        '<div class="fly-l">' + lines.map(function (l) { return lineHtml(l); }).join('') + '</div>' +
        '<div class="free" data-free><p data-free-t></p><svg class="i fi-t" viewBox="0 0 24 24"><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/></svg><svg class="i fi-c" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><i><b></b></i></div>' +
        '<div class="fly-rec" data-fly-rec hidden><b class="fr-h">' + recH + '</b><div class="fr-l"></div></div></div>' +
        '<div class="fly-f">' + (m ? '' : '<div class="tot"><b>' + T('Разом', 'Итого') + '</b><b>' + money(r.total) + '</b></div><p class="fly-n">' + T('Доставка за тарифом Нової Пошти, безкоштовно від ', 'Доставка по тарифу Новой Почты, бесплатно от ') + money(from) + '</p>') +
        '<a class="btn btn-k btn-w" href="' + pre + '/cart/">' + T('Перейти в кошик', 'Перейти в корзину') + '</a><button type="button" class="btn btn-o btn-w" data-fly-x>' + T('Продовжити покупки', 'Продолжить покупки') + '</button></div></div>';
      freeBar(fly.querySelector('[data-free]'), r);
      fly.hidden = false; document.body.classList.add('fly-on');
      // 3 рекомендації: що вже в кошику, не показуємо; «+» додає без переходу
      fetch('/api/goods/recs?lang=' + lang + '&left=' + Math.max(0, left) + '&skus=' + encodeURIComponent(r.lines.map(function (l) { return l.article; }).join(','))).then(function (x) { return x.json(); }).then(function (list) {
        var box = fly.querySelector('[data-fly-rec]'); if (!box || !list.length) return;
        box.querySelector('.fr-l').innerHTML = list.map(function (p) { return '<div class="fr"><a class="fr-i" href="' + esc(p.path) + '">' + (p.image ? '<img src="' + esc(p.image) + '" alt="">' : '<span class="ph"></span>') + '</a><a class="fr-t" href="' + esc(p.path) + '"><small>' + esc(p.brand || '') + '</small>' + esc(p.name) + '</a><b>' + money(p.price) + '</b><button type="button" class="fr-a" data-rec="' + esc(p.sku) + '" data-price="' + p.price + '" aria-label="' + T('Додати в кошик', 'В корзину') + '">+</button></div>'; }).join('');
        box.hidden = false;
      }).catch(function () {});
    }).catch(function () { alertBox(); });
  }
  function flyClose() { if (fly) { fly.hidden = true; document.body.classList.remove('fly-on'); } }
  if (fly) fly.addEventListener('click', function (e) {
    if (e.target === fly || e.target.closest('[data-fly-x]')) return flyClose();
    var d = e.target.closest('[data-del]'); if (d) { remove(d.getAttribute('data-del')); return flyOpen(); }
    var q = e.target.closest('[data-lq]'); if (q) { changeQty(q.getAttribute('data-lq'), +q.getAttribute('data-d')); return flyOpen(mobile() ? q.getAttribute('data-lq') : null); }
    var rc = e.target.closest('[data-rec]');
    if (rc) { var c = cart(), k = rc.getAttribute('data-rec'), f = c.find(function (i) { return i.sku === k; }); if (f) f.qty += 1; else c.push({ sku: k, qty: 1 }); save(c); var pr = +rc.getAttribute('data-price') || 0; ev('add_to_cart', { currency: 'UAH', value: pr, items: [{ item_id: k, quantity: 1, price: pr }] }); px('AddToCart', { content_ids: [k], content_type: 'product', value: pr, currency: 'UAH' }); return flyOpen(mobile() ? k : null); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { flyClose(); var o = $('.has-mm.open'); if (o) o.classList.remove('open'); } });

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
      var pr = +a.getAttribute('data-price') || 0;
      ev('add_to_cart', { currency: 'UAH', value: pr * qty, items: [{ item_id: sku, quantity: qty, price: pr }] });
      px('AddToCart', { content_ids: [sku], content_type: 'product', value: pr * qty, currency: 'UAH' });
      if (a.hasAttribute('data-quiet') && drawCart) { drawCart(); return; } // «+» з полиці добивки: без переходу
      flyOpen(sku);
      return;
    }
    if (e.target.closest('[data-fly]') && fly && !mobile() && !$('#lines')) { e.preventDefault(); flyOpen(); return; }
    var qb = e.target.closest('[data-q]');
    if (qb) { var inp = $('[data-qty]'); inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) + parseInt(qb.getAttribute('data-q'), 10)); }
    if (e.target.closest('[data-menu]')) { $('[data-drawer]').classList.toggle('open'); document.body.classList.toggle('dr-on'); return; }
    if (e.target.classList.contains('drawer')) { e.target.classList.remove('open'); document.body.classList.remove('dr-on'); }
    var mm = e.target.closest('[data-mm]');
    if (mm) { var was = mm.parentNode.classList.contains('open'); $$('.has-mm.open').forEach(function (x) { x.classList.remove('open'); }); if (!was) mm.parentNode.classList.add('open'); }
    else if (!e.target.closest('.mm')) { var o = $('.has-mm.open'); if (o) o.classList.remove('open'); }
    if (e.target.closest('[data-flt-o]')) $('[data-flt]').classList.add('open');
    if (e.target.closest('[data-flt-x]')) $('[data-flt]').classList.remove('open');
    var fm = e.target.closest('[data-fmore]');
    if (fm) { fm.parentNode.classList.add('all'); fm.remove(); }
    var ex = e.target.closest('[data-expand]');
    if (ex) { ex.parentNode.classList.add('open'); ex.remove(); }
    var im = e.target.closest('[data-img]');
    if (im) { var sw = $('[data-swipe]'); if (sw) sw.scrollTo({ left: sw.clientWidth * +im.getAttribute('data-img'), behavior: 'smooth' }); }
    var cv = e.target.closest('[data-ck-v]');
    if (cv) { var v = cv.getAttribute('data-ck-v'); try { localStorage.setItem('gh_ck', v); } catch (x) {} $('[data-ck]').hidden = true; if (v === '1') loadTags(); }
    var more = e.target.closest('[data-more]');
    if (more) { e.preventDefault(); loadMore(more); }
    var rp = e.target.closest('[data-repay]');
    if (rp) { rp.disabled = true; post('/api/order/' + rp.getAttribute('data-repay') + '/pay', {}).then(function (r) { location.href = r.redirect; }).catch(function (x) { rp.disabled = false; alertBox(x && x.error); }); }
  });
  // мега-меню: відкривається при наведенні на десктопі
  $$('.has-mm').forEach(function (h) {
    var tm;
    h.addEventListener('mouseenter', function () { if (mobile()) return; clearTimeout(tm); $$('.has-mm.open').forEach(function (x) { if (x !== h) x.classList.remove('open'); }); h.classList.add('open'); });
    h.addEventListener('mouseleave', function () { tm = setTimeout(function () { h.classList.remove('open'); }, 160); });
  });
  function alertBox(t) { var tb = $('[data-toast]'); if (!tb) return; tb.innerHTML = '<p>' + esc(t || T('Щось пішло не так. Спробуй ще раз, товари в кошику збережено.', 'Что-то пошло не так. Попробуй ещё раз, товары в корзине сохранены.')) + '</p>'; tb.hidden = false; setTimeout(function () { tb.hidden = true; }, 5000); }

  // «Показати ще»: підвантажуємо наступну сторінку в ту саму сітку (сторінки /filter/page=N/ лишаються для пошукових систем)
  function loadMore(btn) {
    btn.classList.add('busy');
    fetch(btn.getAttribute('href')).then(function (r) { return r.text(); }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html'), grids = $$('.cat-l .grid'), target = grids[grids.length - 1];
      $$('.cat-l .grid .card', doc).forEach(function (c) { target.appendChild(document.importNode(c, true)); });
      var nb = $('[data-more]', doc);
      if (nb) { btn.setAttribute('href', nb.getAttribute('href')); btn.classList.remove('busy'); } else btn.parentNode.remove();
      var pg = $('.pager'), npg = $('.pager', doc); if (pg && npg) pg.innerHTML = npg.innerHTML;
    }).catch(function () { location.href = btn.getAttribute('href'); });
  }
  // галерея товару: свайп і мініатюри
  var swp = $('[data-swipe]');
  if (swp) swp.addEventListener('scroll', function () { var i = Math.round(swp.scrollLeft / swp.clientWidth); $$('[data-img]').forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-img') === i); }); }, { passive: true });
  // підказки пошуку: бренд, назва, ціна
  $$('.srch').forEach(function (sf) { var sIn = $('input', sf), sg = $('.sugg', sf), sT;
  if (sIn && sg) {
    sIn.addEventListener('input', function () {
      clearTimeout(sT); var q = sIn.value.trim();
      if (q.length < 2) { sg.hidden = true; return; }
      sT = setTimeout(function () { fetch('/api/suggest?lang=' + lang + '&q=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).then(function (a) {
        sg.innerHTML = a.length ? a.map(function (p) { return '<a href="' + esc(p.path) + '">' + (p.image ? '<img src="' + esc(p.image) + '" alt="">' : '<span class="ph"></span>') + '<span><small>' + esc(p.brand || '') + '</small>' + esc(p.name) + '</span><b>' + money(p.price) + '</b></a>'; }).join('') + '<button>' + T('Усі результати', 'Все результаты') + '</button>' : '<p>' + T('Нічого не знайшли', 'Ничего не нашли') + '</p>';
        sg.hidden = false; }).catch(function () {}); }, 180);
    });
    sIn.addEventListener('blur', function () { setTimeout(function () { sg.hidden = true; }, 200); });
  } });
  // сортування
  var so = $('[data-sort]');
  if (so) so.addEventListener('change', function () { var u = new URL(location.href); u.pathname = u.pathname.replace(/filter\/page=\d+\/$/, ''); if (so.value) u.searchParams.set('sort', so.value); else u.searchParams.delete('sort'); location.href = u.toString(); });
  // ціна у фільтрах: pmin/pmax -> price=min-max
  var fp = $('.fprice');
  if (fp) fp.addEventListener('submit', function (e) { e.preventDefault(); var u = new URL(location.href); var a1 = fp.pmin.value.replace(/\D/g, ''), b1 = fp.pmax.value.replace(/\D/g, ''); if (a1 || b1) u.searchParams.set('price', a1 + '-' + b1); else u.searchParams.delete('price'); u.pathname = u.pathname.replace(/filter\/page=\d+\/$/, ''); location.href = u.toString(); });
  // липка панель товару: зʼявляється, коли основна кнопка зникла з виду
  var sb = $('[data-sticky]'), mainBuy = $('.pp-buy .btn') || $('.pp-watch');
  if (sb && mainBuy && window.IntersectionObserver) new IntersectionObserver(function (es) { sb.classList.toggle('on', !es[0].isIntersecting && es[0].boundingClientRect.top < 0); }).observe(mainBuy);
  // GA4 view_item_list (ТЗ ч. 5, 10.4): сітка товарів на сторінці розділу, потреби, бренду, пошуку
  (function () { var g = $('.grid'); if (!g || window.SHOP_PRODUCT) return; var its = $$('[data-add], [data-notify]', g).slice(0, 24).map(function (b, i) { return { item_id: b.getAttribute('data-add') || b.getAttribute('data-notify'), item_name: b.getAttribute('data-name') || '', price: +b.getAttribute('data-price') || undefined, index: i }; }); if (its.length) ev('view_item_list', { item_list_name: (document.querySelector('h1') || {}).textContent || '', items: its }); })();
  if (window.SHOP_PRODUCT) { var P = window.SHOP_PRODUCT; ev('view_item', { currency: 'UAH', value: P.price, items: [{ item_id: P.sku, item_name: P.name, price: P.price }] }); px('ViewContent', { content_ids: [P.sku], content_type: 'product', value: P.price, currency: 'UAH' }); }

  // ---------- кошик і оформлення ----------
  var box = $('#lines'), form = $('#co'), isCart = box && !form, last = null, began = false;
  var skin = ''; try { skin = localStorage.getItem('gh_skin') || ''; } catch (e) {}
  var drawCart = null;
  var PROMO = { unknown: T('Такого коду немає', 'Такого кода нет'), expired: T('Строк дії коду минув', 'Срок действия кода истёк'), product: T('Код діє на інші товари', 'Код действует на другие товары'), used: T('Цей код уже використано', 'Этот код уже использован'), email: T('Цей код для іншої пошти', 'Этот код для другой почты') };
  if (box) {
    var promoIn = $('[data-promo-in]');
    try { if (promoIn && !promoIn.value) promoIn.value = localStorage.getItem('gh_promo') || ''; } catch (e) {}
    drawCart = function () {
      var c = cart(), full = $$('[data-cart-full]'), emptyB = $('[data-cart-empty]');
      var method = form ? (form.querySelector('[name=method]:checked') || {}).value : null;
      if (!c.length) {
        box.innerHTML = form ? '<p class="muted">' + box.getAttribute('data-empty') + '</p>' : '';
        full.forEach(function (x) { x.hidden = true; }); if (emptyB) emptyB.hidden = false;
        freeBar($('[data-free]'), null); var sh0 = $('[data-shelf]'); if (sh0) sh0.hidden = true;
        var cc0 = $('[data-cart-cnt]'); if (cc0) cc0.textContent = '';
        var sbx = $('[data-submit]'); if (sbx) sbx.disabled = true;
        return;
      }
      full.forEach(function (x) { x.hidden = false; }); if (emptyB) emptyB.hidden = true;
      price({ promo: promoIn ? promoIn.value.trim() : '', method: method, email: form ? form.email.value : '' }).then(function (r) {
        last = r;
        if (r.gone.length) save(cart().filter(function (i) { return r.gone.indexOf(i.sku) < 0; }));
        box.innerHTML = r.lines.map(function (l) { return lineHtml(l, !!form); }).join('');
        var cm = $('[data-co-lines]'); if (cm) cm.innerHTML = r.lines.map(function (l) { return lineHtml(l, true); }).join('');
        var n = r.lines.reduce(function (a, l) { return a + l.qty; }, 0);
        var cc = $('[data-cart-cnt]'); if (cc) cc.textContent = '· ' + n + ' ' + (ru ? (n % 10 === 1 && n % 100 !== 11 ? 'товар' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'товара' : 'товаров') : (n % 10 === 1 && n % 100 !== 11 ? 'товар' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'товари' : 'товарів'));
        $$('[data-free]').forEach(function (el) { freeBar(el, r); });
        // полиця добивки: до порога «Добери до безкоштовної доставки», після «Ще трохи для себе»; що вже в кошику, не показуємо
        var sh = $('[data-shelf]');
        if (sh) {
          var inC = r.lines.map(function (l) { return l.article; }), shown = 0;
          $$('.sh', sh).forEach(function (x) { var hide = inC.indexOf(x.getAttribute('data-sku')) >= 0 || shown >= 6; x.hidden = hide; if (!hide) shown++; });
          var h = $('[data-shelf-h]'); h.innerHTML = r.freeLeft > 0 ? h.getAttribute('data-a') : h.getAttribute('data-c');
          sh.hidden = !shown;
        }
        var set = function (k, v) { $$('[data-s=' + k + ']').forEach(function (el) { el.textContent = v; }); };
        set('cnt', '(' + n + ')'); set('sum', money(r.sum)); set('discount', r.discount ? '−' + money(r.discount) : '');
        $$('[data-dl]').forEach(function (x) { x.style.display = r.discount ? '' : 'none'; }); $$('[data-s=discount]').forEach(function (x) { x.style.display = r.discount ? '' : 'none'; });
        set('ship', r.ship === 0 ? T('безкоштовно', 'бесплатно') : T('за тарифом Нової Пошти', 'по тарифу Новой Почты'));
        set('total', money(r.total));
        $$('[data-ship-note]').forEach(function (x) { x.hidden = r.ship === 0; });
        var pm = $('[data-promo-m]');
        if (pm) {
          var code = promoIn.value.trim();
          pm.hidden = !code; pm.className = 'promo-m' + (r.promoErr ? ' err' : ' ok');
          pm.innerHTML = r.promoErr ? esc(PROMO[r.promoErr] || PROMO.unknown) : r.promo ? '<b>' + esc(r.promo) + '</b> · −' + r.promoPercent + '%' + (r.promoOn ? T(' на ', ' на ') + esc(r.promoOn.join(', ')) : '') : '';
          try { localStorage.setItem('gh_promo', r.promo || ''); } catch (e) {}
        }
        if (form) {
          var sb2 = $('[data-submit]'), mono = (form.querySelector('[name=pay]:checked') || {}).value === 'mono';
          sb2.disabled = false; sb2.textContent = mono ? sb2.getAttribute('data-mono') + ' ' + money(r.total) : sb2.getAttribute('data-cod');
          var mn = $('[data-mono-note]'); if (mn) mn.hidden = !mono;
          var free = r.total >= r.freeFrom; $$('[data-tar]').forEach(function (x) { if (!x.dataset.o) x.dataset.o = x.textContent; x.textContent = free ? T('безкоштовно', 'бесплатно') : x.dataset.o; });
          if (!began) { began = true; ev('begin_checkout', { currency: 'UAH', value: r.total, items: r.lines.map(function (l) { return { item_id: l.article, price: l.price, quantity: l.qty }; }) }); px('InitiateCheckout', { value: r.total, currency: 'UAH', num_items: r.lines.length }); }
        }
      }).catch(function () { alertBox(); });
    };
    box.addEventListener('click', function (e) {
      var d = e.target.closest('[data-del]'); if (d) { remove(d.getAttribute('data-del')); drawCart(); return; }
      var q = e.target.closest('[data-lq]'); if (q) { changeQty(q.getAttribute('data-lq'), +q.getAttribute('data-d')); drawCart(); }
    });
    var pb = $('[data-promo]'); if (pb) pb.addEventListener('click', drawCart);
    if (promoIn) promoIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); drawCart(); } });
    // пробники під тип шкіри: обирають у кошику, в оформленні рядок «змінити»
    $$('[data-skin] button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-v') === skin);
      b.addEventListener('click', function () { skin = b.classList.contains('on') ? '' : b.getAttribute('data-v'); try { localStorage.setItem('gh_skin', skin); } catch (x) {} $$('[data-skin] button').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-v') === skin); }); });
    });
    var sl = $('[data-smp-l]'); if (sl && skin) { sl.hidden = false; sl.querySelector('b').textContent = skin; }
  }
  if (form) {
    // збережені дані покупця
    try { var me = JSON.parse(localStorage.getItem('gh_me') || '{}'); ['last', 'first', 'phone', 'email', 'city', 'cityRef', 'wh', 'whRef', 'address'].forEach(function (k) { if (me[k] && form[k]) form[k].value = me[k]; }); if (me.method) { var mr = form.querySelector('[name=method][value=' + me.method + ']'); if (mr) mr.checked = true; } } catch (x) {}
    var whL = $('[data-wh-l]'), addr = $('[data-addr]'), whT = $('[data-wh-t]');
    function methodUpd() {
      var m = form.querySelector('[name=method]:checked').value;
      whL.hidden = m === 'np_courier'; addr.hidden = !whL.hidden;
      whT.textContent = m === 'np_postomat' ? whT.getAttribute('data-p') : whT.getAttribute('data-b');
      form.wh.placeholder = m === 'np_postomat' ? T('Номер або адреса поштомата', 'Номер или адрес почтомата') : T('Номер або адреса відділення', 'Номер или адрес отделения');
      if (whL.dataset.m && whL.dataset.m !== m) { form.wh.value = ''; form.whRef.value = ''; }
      whL.dataset.m = m;
      locNote();
      drawCart();
    }
    // поштомат + оплата при отриманні: як платити в поштоматі (п. 6.1)
    function locNote() { var n = $('[data-loc-note]'), m = form.querySelector('[name=method]:checked'), p = form.querySelector('[name=pay]:checked'); if (n) n.hidden = !(m && m.value === 'np_postomat' && p && p.value === 'cod'); }
    $$('[name=method]', form).forEach(function (r) { r.addEventListener('change', methodUpd); });
    // GA4 add_shipping_info (ТЗ ч. 5, 10.4): спосіб доставки обрано
    $$('[name=method]', form).forEach(function (r) { r.addEventListener('change', function () { var c = cart(); ev('add_shipping_info', { currency: 'UAH', shipping_tier: r.value, items: c.map(function (i) { return { item_id: i.sku, quantity: i.qty }; }) }); }); });
    $$('[name=pay]', form).forEach(function (r) { r.addEventListener('change', function () { locNote(); drawCart(); }); });
    var oth = $('[data-other]'), rcp = $('[data-rcp]');
    oth.addEventListener('change', function () { rcp.hidden = !oth.checked; });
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
    form.email.addEventListener('change', function () { if (promoIn && promoIn.value) drawCart(); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('[data-submit]'), err = $('[data-err]');
      err.hidden = true; $$('.bad', form).forEach(function (x) { x.classList.remove('bad'); });
      var m = form.querySelector('[name=method]:checked').value;
      var need = ['first', 'last', 'phone', 'email', 'city', m === 'np_courier' ? 'address' : 'wh'].concat(oth.checked ? ['r_first', 'r_last', 'r_phone'] : []);
      var miss = need.filter(function (k) { return !form[k].value.trim(); });
      if (form.email.value.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.value.trim())) miss.push('email');
      if (form.phone.value.replace(/\D/g, '').length < 9) miss.push('phone');
      if (miss.length) { miss.forEach(function (k) { form[k].classList.add('bad'); }); form[miss[0]].focus(); err.textContent = T('Перевір виділені поля', 'Проверь выделенные поля'); err.hidden = false; return; }
      btn.disabled = true;
      var s = {}; try { s = JSON.parse(localStorage.getItem('src')) || {}; } catch (x) {}
      var v = function (k) { return form[k] ? form[k].value.trim() : ''; };
      var body = { items: cart(), lang: lang, last: v('last'), first: v('first'), phone: v('phone'), email: v('email'), promo: promoIn ? promoIn.value.trim() : '', pay: (form.querySelector('[name=pay]:checked') || {}).value, comment: v('comment'), noCall: form.noCall.checked, news: $('[name=news]').checked, skin: skin,
        other: oth.checked, recipient: oth.checked ? { first: v('r_first'), last: v('r_last'), phone: v('r_phone') } : undefined,
        ship: { method: m, city: v('city'), cityRef: v('cityRef'), wh: v('wh'), whRef: v('whRef'), address: v('address') }, utm: s.utm, gclid: s.gclid, landing: s.landing, referrer: s.referrer };
      try { localStorage.setItem('gh_me', JSON.stringify({ last: body.last, first: body.first, phone: body.phone, email: body.email, city: body.ship.city, cityRef: body.ship.cityRef, wh: body.ship.wh, whRef: body.ship.whRef, address: body.ship.address, method: m })); } catch (x) {}
      // при збої товари лишаються в кошику: чистимо його лише після успішного замовлення
      post('/api/checkout', body).then(function (r) { localStorage.removeItem(KEY); localStorage.removeItem('gh_promo'); location.href = r.redirect; })
        .catch(function (x) { err.textContent = (x && x.error) || T('Щось пішло не так. Спробуй ще раз, товари в кошику збережено.', 'Что-то пошло не так. Попробуй ещё раз, товары в корзине сохранены.'); err.hidden = false; btn.disabled = false; drawCart(); });
    });
  } else if (drawCart) drawCart();
  // «Дякуємо»: подія покупки один раз
  if (window.SHOP_ORDER) {
    var O = window.SHOP_ORDER, k = 'ty_' + O.number;
    if (!localStorage.getItem(k)) { localStorage.setItem(k, 1); ev('purchase', { transaction_id: String(O.number), value: O.amount, currency: 'UAH', items: O.items.map(function (i) { return { item_id: i.id, quantity: i.quantity, price: i.item_price }; }) }); px('Purchase', { value: O.amount, currency: 'UAH', content_ids: O.items.map(function (i) { return i.id; }), content_type: 'product' }); }
    if ($('[data-repay]')) setTimeout(function () { location.reload(); }, 60000);
  }
  if (mobile()) $$('.f-c').forEach(function (d) { d.open = false; });
  // вкладки: «Опис · Склад · Характеристики», «Схожі · З чим поєднувати · Ще від бренду»
  $$('[data-tabs]').forEach(function (box) {
    $$('[data-tab]', box).forEach(function (b) { b.addEventListener('click', function () {
      $$('[data-tab]', box).forEach(function (x) { x.classList.toggle('on', x === b); });
      $$('[data-pane]', box).forEach(function (x) { x.hidden = x.dataset.pane !== b.dataset.tab; });
    }); });
  });
  // блог: чипи рубрик фільтрують список без окремих сторінок
  var rubs = $('[data-rubs]');
  if (rubs) $$('[data-rub]', rubs).forEach(function (a) { a.addEventListener('click', function (e) {
    e.preventDefault(); var r = a.dataset.rub;
    $$('[data-rub]', rubs).forEach(function (x) { x.classList.toggle('on', x === a); });
    $$('.posts .post').forEach(function (p) { p.hidden = !!r && p.dataset.rub !== r; });
  }); });
  // маска-бар: перемикач типу шкіри міняє без перезавантаження вечори, маски, «для кого · як часто», «Важливо знати», ціну;
  // варіант іде в URL (?typ=1..3), canonical лишається на сторінці без параметра
  $$('[data-mb-type]').forEach(function (a) { a.addEventListener('click', function (e) {
    e.preventDefault(); var i = a.dataset.mbType;
    $$('[data-mb-type]').forEach(function (x) { x.classList.toggle('on', x === a); });
    $$('[data-mb-v]').forEach(function (x) { x.hidden = x.dataset.mbV !== i; });
    try { var u = new URL(location.href); if (i === '0') u.searchParams.delete('typ'); else u.searchParams.set('typ', i); history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (er) {}
  }); });
  // ---------- правки Лени, ч. 2 ----------
  // смужка прогресу під горизонтальними стрічками карток (HomeM: «Перевірено», «Хіти», «Зимовий догляд»)
  $$('.sbar').forEach(function (bar) {
    var g = bar.previousElementSibling, i = bar.firstChild; if (!g || !i) return;
    var upd = function () { var w = g.scrollWidth || 1, v = g.clientWidth / w; bar.style.visibility = v >= 0.99 ? 'hidden' : ''; i.style.width = Math.max(12, v * 100) + '%'; i.style.marginLeft = (g.scrollLeft / w * 100) + '%'; };
    g.addEventListener('scroll', upd, { passive: true }); window.addEventListener('resize', upd); upd();
  });
  // товар: на телефоні вкладки стають акордеоном (відкрито лише «Опис»); точки галереї
  if (mobile()) $$('.pp-d').forEach(function (d, i) { d.open = i === 0; });
  var dots = $$('.pp-dots i');
  if (swp && dots.length) swp.addEventListener('scroll', function () { var i = Math.round(swp.scrollLeft / swp.clientWidth); dots.forEach(function (d, j) { d.classList.toggle('on', i === j); }); }, { passive: true });
  // відгуки: фільтр за типом шкіри, «Усі відгуки», форма (на модерацію)
  var rv = $('[data-rv]');
  if (rv) {
    rv.addEventListener('click', function (e) {
      var c = e.target.closest('[data-rv-skin]');
      if (c) { var v = c.getAttribute('data-rv-skin'); $$('[data-rv-skin]', rv).forEach(function (x) { x.classList.toggle('on', x === c); }); $$('.rv', rv).forEach(function (r) { r.hidden = !!v && r.getAttribute('data-skin') !== v; }); return; }
      var all = e.target.closest('[data-rv-all]');
      if (all) { $$('[data-rv-more]', rv).forEach(function (r) { r.hidden = false; }); all.hidden = true; return; }
      if (e.target.closest('[data-rv-open]')) { var f0 = $('[data-rv-form]', rv); f0.hidden = !f0.hidden; if (!f0.hidden) f0.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    });
    var rf = $('[data-rv-form]', rv);
    if (rf) rf.addEventListener('submit', function (e) {
      e.preventDefault(); var b = { lang: lang }; ['sku', 'author', 'skin', 'text', 'website'].forEach(function (k) { b[k] = rf[k].value; }); var r0 = rf.querySelector('[name=rating]:checked'); b.rating = r0 ? +r0.value : 0;
      var btn = rf.querySelector('button'); btn.disabled = true;
      post('/api/goods/review', b).then(function () { $$('label, fieldset, button', rf).forEach(function (x) { x.hidden = true; }); rf.querySelector('.rv-ok').hidden = false; ev('review_sent', { item_id: b.sku, rating: b.rating }); }).catch(function () { btn.disabled = false; alertBox(); });
    });
  }
  // «Дякуємо»: опитування «Як тобі наш сайт?» - одна відповідь на замовлення, оцінка зберігається одразу
  var sv = $('[data-survey]');
  if (sv) {
    // форма «Чи легко було оформити замовлення?» (ТЗ ч. 6, 8.2): оцінка або текст, одна відповідь на замовлення
    var sk = 'gh_sv_' + sv.getAttribute('data-n'), done = null; try { done = localStorage.getItem(sk); } catch (e) {}
    var sDone = $('[data-fb-done]');
    if (done === 'sent') { sv.hidden = true; }
    var rate = 0, ta = $('textarea', sv), sf = $('[data-sv-send]', sv), lab = $('[data-fb-lab]', sv);
    var upd = function () { sf.disabled = !(rate || ta.value.trim()); };
    $$('[data-rate]', sv).forEach(function (bt) { bt.addEventListener('click', function () {
      rate = +bt.getAttribute('data-rate');
      $$('[data-rate]', sv).forEach(function (x) { x.classList.toggle('on', x === bt); x.setAttribute('aria-checked', x === bt ? 'true' : 'false'); });
      lab.textContent = lab.getAttribute(rate <= 3 ? 'data-l2' : 'data-l1'); upd();
    }); });
    ta.addEventListener('input', upd);
    sf.addEventListener('click', function () {
      if (sf.disabled) return; sf.disabled = true; $('[data-fb-err]', sv).hidden = true;
      var w = window.innerWidth;
      post('/api/goods/survey', { n: +sv.getAttribute('data-n'), token: sv.getAttribute('data-t'), lang: lang, device: w < 768 ? 'phone' : w < 1200 ? 'tablet' : 'desktop', screen: w + 'x' + window.innerHeight,
        rating: rate || null, comment: ta.value, consent: $('[data-fb-ok]', sv).checked }).then(function () {
        sv.hidden = true; if (sDone) sDone.hidden = false;
        try { localStorage.setItem(sk, 'sent'); } catch (e) {}
        ev('thankyou_feedback', { rating: rate, order: sv.getAttribute('data-n') });
      }).catch(function () { sf.disabled = false; $('[data-fb-err]', sv).hidden = false; });
    });
  }
  // ---------- ТЗ ч. 6: «Повідомити про наявність» (8.1) і SEO-текст товару (8.3) ----------
  var ntf = null;
  function ntfClose() { if (!ntf) return; ntf.remove(); ntf = null; document.body.classList.remove('ntf-open'); }
  function ntfOpen(b) {
    ntfClose();
    var me = {}; try { me = JSON.parse(localStorage.getItem('gh_me') || '{}'); } catch (e) {}
    var brand = b.getAttribute('data-brand') || '', name = b.getAttribute('data-name') || '', vol = b.getAttribute('data-vol') || '';
    var short = brand && name.indexOf(brand + ' ') === 0 ? name.slice(brand.length + 1) : name;
    var sim = b.getAttribute('data-sim'), simN = b.getAttribute('data-sim-n');
    var policy = (S.policy || pre + '/polityka-konfidentsiinosti/');
    ntf = document.createElement('div'); ntf.className = 'ntf'; ntf.setAttribute('role', 'dialog'); ntf.setAttribute('aria-modal', 'true');
    ntf.innerHTML = '<div class="ntf-bg" data-ntf-x></div><div class="ntf-w"><button type="button" class="ntf-x" data-ntf-x aria-label="' + T('Закрити', 'Закрыть') + '">×</button><div class="ntf-f">' +
      '<h2>' + T('Повідомимо, коли зʼявиться', 'Сообщим, когда появится') + '</h2><p>' + T('Обери, куди написати. Повідомимо один раз, щойно засіб повернеться в наявність.', 'Выбери, куда написать. Сообщим один раз, как только средство снова будет в наличии.') + '</p>' +
      '<div class="ntf-p"><span class="ntf-pi"></span><span>' + (brand ? '<small>' + esc(brand) + '</small>' : '') + '<b>' + esc(short) + '</b><em>' + esc((vol ? vol + ' · ' : '') + T('немає в наявності', 'нет в наличии')) + '</em></span></div>' +
      '<div class="ntf-sw" role="tablist"><button type="button" class="on" data-ch="email">' + T('Пошта', 'Почта') + '</button><button type="button" data-ch="phone">' + T('Телефон', 'Телефон') + '</button></div>' +
      '<label class="ntf-l" for="ntfI">' + T('Пошта', 'Почта') + '</label><input id="ntfI" type="email" autocomplete="email" placeholder="' + T('Твоя пошта', 'Твоя почта') + '"><p class="ntf-e" hidden></p><p class="ntf-h" hidden>' + T('Напишемо у Viber, а якщо його немає, то SMS', 'Напишем в Viber, а если его нет, то SMS') + '</p>' +
      '<label class="ntf-c"><input type="checkbox" data-ntf-news> ' + T('Хочу також отримувати новинки й добірки Girl hour', 'Хочу также получать новинки и подборки Girl hour') + '</label>' +
      '<button type="button" class="btn ntf-go">' + T('Повідомити мене', 'Сообщить мне') + '</button><p class="ntf-s"><span data-ntf-sp>' + T('Без спаму: лист прийде лише про цей засіб.', 'Без спама: письмо придёт только об этом средстве.') + '</span> <a href="' + esc(policy) + '" target="_blank" rel="noopener">' + T('Політика конфіденційності', 'Политика конфиденциальности') + '</a></p></div></div>';
    document.body.appendChild(ntf); document.body.classList.add('ntf-open');
    var inp = $('#ntfI', ntf), ch = 'email', err = $('.ntf-e', ntf);
    var setCh = function (c) {
      ch = c; $$('[data-ch]', ntf).forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-ch') === c); });
      $('.ntf-l', ntf).textContent = c === 'phone' ? T('Телефон', 'Телефон') : T('Пошта', 'Почта');
      inp.type = c === 'phone' ? 'tel' : 'email'; inp.autocomplete = c === 'phone' ? 'tel' : 'email'; inp.placeholder = c === 'phone' ? '+380 __ ___ __ __' : T('Твоя пошта', 'Твоя почта');
      inp.value = c === 'phone' ? fmt(me.phone || '') : (me.email || ''); inp.classList.remove('bad'); err.hidden = true;
      $('.ntf-h', ntf).hidden = c !== 'phone';
      $('[data-ntf-sp]', ntf).textContent = c === 'phone' ? T('Без спаму: повідомлення прийде лише про цей засіб.', 'Без спама: сообщение придёт только об этом средстве.') : T('Без спаму: лист прийде лише про цей засіб.', 'Без спама: письмо придёт только об этом средстве.');
    };
    // маска +380 XX XXX XX XX
    var fmt = function (v) { var d = String(v).replace(/\D/g, '').replace(/^380/, '').replace(/^0/, '').slice(0, 9); if (!d) return ''; var o = '+380 ' + d.slice(0, 2); if (d.length > 2) o += ' ' + d.slice(2, 5); if (d.length > 5) o += ' ' + d.slice(5, 7); if (d.length > 7) o += ' ' + d.slice(7, 9); return o; };
    inp.addEventListener('input', function () { if (ch === 'phone') inp.value = fmt(inp.value); inp.classList.remove('bad'); err.hidden = true; });
    inp.addEventListener('focus', function () { if (ch === 'phone' && !inp.value) inp.value = '+380 '; });
    $$('[data-ch]', ntf).forEach(function (x) { x.addEventListener('click', function () { setCh(x.getAttribute('data-ch')); inp.focus(); }); });
    setCh('email');
    var mask = function (c, v) { if (c === 'phone') { var d = v.replace(/\D/g, ''); return '+380 •• ••• •• ' + d.slice(-2); } var a = v.split('@'); return a[0].slice(0, 2) + '•••@' + a[1]; };
    $('.ntf-go', ntf).addEventListener('click', function () {
      var v = inp.value.trim(), ok = ch === 'phone' ? v.replace(/\D/g, '').replace(/^380/, '').length === 9 : /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v);
      if (!ok) { inp.classList.add('bad'); err.textContent = ch === 'phone' ? T('Перевір номер: здається, в ньому помилка', 'Проверь номер: кажется, в нём ошибка') : T('Перевір пошту: здається, в адресі помилка', 'Проверь почту: кажется, в адресе ошибка'); err.hidden = false; inp.focus(); return; }
      var go = this; go.disabled = true;
      post('/api/goods/notify', { sku: b.getAttribute('data-notify'), channel: ch, contact: v, news: $('[data-ntf-news]', ntf).checked, lang: lang }).then(function (r) {
        var f = $('.ntf-f', ntf), full = (brand ? brand + ' ' : '') + short;
        if (r.already) f.innerHTML = '<h2>' + T('Ти вже в списку', 'Ты уже в списке') + '</h2><p>' + (ch === 'phone' ? T('Цей номер уже чекає на ', 'Этот номер уже ждёт ') : T('Ця пошта вже чекає на ', 'Эта почта уже ждёт ')) + esc(full) + T('. Напишемо, щойно він зʼявиться.', '. Напишем, как только он появится.') + '</p><button type="button" class="btn btn-k" data-ntf-x>' + T('Добре', 'Хорошо') + '</button>';
        else f.innerHTML = '<span class="ntf-ok">✓</span><h2>' + T('Готово, ти в списку', 'Готово, ты в списке') + '</h2><p>' + (ch === 'phone'
          ? T('Напишемо у Viber на ', 'Напишем в Viber на ') + '<b>' + esc(mask(ch, v)) + '</b>' + T(', щойно ', ', как только ') + esc(full) + T(' повернеться.', ' снова появится.')
          : T('Напишемо на ', 'Напишем на ') + '<b>' + esc(mask(ch, v)) + '</b>' + T(', щойно ', ', как только ') + esc(full) + T(' повернеться. Якщо передумаєш, у листі буде кнопка «Відписатися».', ' снова появится. Если передумаешь, в письме будет кнопка «Отписаться».')) +
          '</p><button type="button" class="btn btn-k" data-ntf-x>' + T('Добре', 'Хорошо') + '</button>' + (sim ? '<a class="btn btn-o" href="' + esc(sim) + '">' + T('Подивитися схожі ', 'Посмотреть похожие ') + esc(simN || '') + '</a>' : '');
        try { if (ch === 'phone') me.phone = v; else me.email = v; localStorage.setItem('gh_me', JSON.stringify(me)); } catch (e) {}
        ev('stock_watch', { item_id: b.getAttribute('data-notify'), channel: ch });
      }).catch(function () { go.disabled = false; err.textContent = T('Не вдалося надіслати. Спробуй ще раз', 'Не удалось отправить. Попробуй ещё раз'); err.hidden = false; });
    });
    // свайп униз закриває шторку на телефоні
    var w = $('.ntf-w', ntf), y0 = null;
    w.addEventListener('touchstart', function (e) { y0 = w.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    w.addEventListener('touchend', function (e) { if (y0 != null && e.changedTouches[0].clientY - y0 > 80) ntfClose(); y0 = null; });
    setTimeout(function () { inp.focus(); }, 50);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-notify]'); if (b) { e.preventDefault(); ntfOpen(b); return; }
    if (ntf && e.target.closest('[data-ntf-x]')) ntfClose();
    var st = e.target.closest('[data-seo-t]');
    if (st) { var box = st.parentNode, op = box.classList.toggle('open'); st.setAttribute('aria-expanded', op ? 'true' : 'false'); st.children[0].hidden = op; st.children[1].hidden = !op; if (!op) box.scrollIntoView({ block: 'nearest' }); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') ntfClose(); });
  // ---------- правки Лени, ч. 3 ----------
  // закріплений хедер: висота в --hdr-h (липка панель товару на десктопі стає під ним, якорі не ховаються)
  var hdr = $('.hdr');
  var setH = function () { if (hdr) document.documentElement.style.setProperty('--hdr-h', hdr.offsetHeight + 'px'); };
  setH(); window.addEventListener('resize', setH);
  // пошук на телефоні прокручується; коли сховався, у закріпленому рядку зʼявляється лупа
  var ms = $('[data-msrch]');
  if (ms && window.IntersectionObserver) new IntersectionObserver(function (es) { document.body.classList.toggle('srch-off', !es[0].isIntersecting); if (es[0].isIntersecting) document.body.classList.remove('srch-open'); }, { rootMargin: '-56px 0px 0px 0px' }).observe(ms);
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-srch-go]')) { document.body.classList.toggle('srch-open'); var i = ms && $('input', ms); if (i && document.body.classList.contains('srch-open')) i.focus(); return; }
    if (document.body.classList.contains('srch-open') && !e.target.closest('[data-msrch]')) document.body.classList.remove('srch-open');
    var go = e.target.closest('[data-sb-go]');
    if (go) { var el = $(go.getAttribute('data-sb-go')); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); var inp = $('input', el); if (inp) setTimeout(function () { inp.focus(); }, 400); } }
  });
  // липка кнопка ховається біля футера
  var ftr = $('.ftr');
  if (sb && ftr && window.IntersectionObserver) new IntersectionObserver(function (es) { sb.classList.toggle('near-f', es[0].isIntersecting); }).observe(ftr);
  // «Повідомити про появу»
  $$('[data-watch]').forEach(function (f) { f.addEventListener('submit', function (e) {
    e.preventDefault(); var b = f.querySelector('button'); b.disabled = true;
    post('/api/stock-watch', { sku: f.getAttribute('data-watch'), email: f.email.value, lang: lang }).then(function () { f.email.hidden = true; b.hidden = true; f.querySelector('p').hidden = false; ev('stock_watch', { item_id: f.getAttribute('data-watch') }); }).catch(function () { b.disabled = false; alertBox(T('Перевір e-mail', 'Проверь e-mail')); });
  }); });
  count();
})();
