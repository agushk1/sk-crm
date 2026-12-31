// Сторінка «Дякую» і сторінка відгуку: стан оплати й видачі, ключ, апсел, промокод, відгук, конверсії
(function () {
  var box = document.querySelector('[data-ty]');
  if (!box) return;
  var D = JSON.parse(box.getAttribute('data-ty')), S = window.SHOP || {}, ru = S.lang === 'ru';
  var O = window.SHOP_ORDER || {};
  var money = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' грн'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function post(url, body) { return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; return j; }); }); }
  function copy(text, btn) {
    var ok = function () { var t = btn.textContent; btn.textContent = ru ? 'Скопировано ✓' : 'Скопійовано ✓'; setTimeout(function () { btn.textContent = t; }, 2000); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, ok); else { var a = document.createElement('textarea'); a.value = text; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (e) {} a.remove(); ok(); }
  }

  // ---------- відгук (і на «Дякую», і на окремій сторінці з листа) ----------
  var rating = D.r || 0;
  box.addEventListener('click', function (e) {
    var s = e.target.closest('[data-r]');
    if (s) { rating = +s.getAttribute('data-r'); box.querySelectorAll('[data-r]').forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-r') <= rating); }); }
    var send = e.target.closest('[data-send-rv]');
    if (send) {
      if (!rating) { alertBox(send, ru ? 'Выберите оценку' : 'Оберіть оцінку'); return; }
      var wrap = send.closest('.ty-rev'), ta = wrap.querySelector('textarea'), au = wrap.querySelector('[name=author]'), st = wrap.querySelector('[name=store]');
      send.disabled = true;
      post('/api/review', { n: D.n, token: D.t, rating: rating, text: ta ? ta.value : '', author: au ? au.value : '', store: st ? st.checked : false }).then(function (r) {
        wrap.innerHTML = '<p class="ok-msg">' + (rating >= 4 ? (ru ? 'Спасибо за отзыв! Он уже на сайте.' : 'Дякуємо за відгук! Він уже на сайті.') : (ru ? 'Спасибо за честную оценку, отзыв уже на сайте. Мы свяжемся с вами и всё исправим.' : 'Дякуємо за чесну оцінку, відгук уже на сайті. Ми зв’яжемося з вами і все виправимо.')) + '</p>';
      }).catch(function (x) { send.disabled = false; alertBox(send, (x && x.error) || 'Помилка'); });
    }
    var cp = e.target.closest('[data-copy-key]');
    if (cp) copy(cp.getAttribute('data-copy-key'), cp);
    var cpp = e.target.closest('[data-copy-promo]');
    if (cpp) copy(cpp.getAttribute('data-copy-promo'), cpp);
    var up = e.target.closest('[data-upsell]');
    if (up) { up.disabled = true; post('/api/upsell', { n: D.n, token: D.t, sku: up.getAttribute('data-upsell') }).then(function (r) { location.href = r.redirect; }).catch(function (x) { up.disabled = false; alertBox(up, (x && x.error) || 'Помилка'); }); }
    var rp = e.target.closest('[data-repay]');
    if (rp) { rp.disabled = true; post('/api/order/' + D.n + '/' + D.t + '/pay', {}).then(function (r) { location.href = r.redirect; }).catch(function (x) { rp.disabled = false; alertBox(rp, (x && x.error) || 'Помилка'); }); }
  });
  function alertBox(el, text) { var p = el.parentNode.querySelector('.err'); if (!p) { p = document.createElement('p'); p.className = 'err'; el.parentNode.appendChild(p); } p.textContent = text; p.hidden = false; }
  if (!box.querySelector('.ty-state')) return; // сторінка відгуку - далі не треба

  // ---------- конверсії: один раз на замовлення, коли оплата підтверджена ----------
  function sha(s) { return crypto.subtle ? crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (b) { return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }) : Promise.resolve(''); }
  function conversions() {
    if (localStorage.getItem('p_' + D.n)) return;
    localStorage.setItem('p_' + D.n, 1);
    var email = String(O.email || '').trim().toLowerCase();
    if (window.gtag) {
      if (email) gtag('set', 'user_data', { email: email }); // розширені конверсії Google Ads
      gtag('event', 'purchase', { transaction_id: String(D.n), value: O.amount, currency: 'UAH', items: (O.items || []).map(function (i) { return Object.assign({ id: i.item_id, google_business_vertical: 'retail' }, i); }), ecomm_prodid: (O.items || []).map(function (i) { return i.item_id; }), ecomm_pagetype: 'purchase', ecomm_totalvalue: O.amount });
    }
    if (window.uetq || S.bing) { window.uetq = window.uetq || []; uetq.push('event', 'purchase', { revenue_value: O.amount, currency: 'UAH', transaction_id: (S.site || 'sk') + '_' + D.n }); }
    if (window.oaiq) sha(email).then(function (h) { try { oaiq('measure', 'order_created', { type: 'contents', amount: Math.round(O.amount * 100), currency: 'UAH', contents: (O.items || []).map(function (i) { return { id: i.item_id, name: i.item_name, content_type: 'product', quantity: i.quantity }; }) }, { event_id: (S.site || 'sk') + '_' + D.n, user: h ? { email_sha256: h } : undefined }); } catch (e) {} });
    // Google Customer Reviews: запит оцінки магазину (рейтинг продавця в рекламі)
    if (S.gcr && email) {
      window.renderOptIn = function () { window.gapi.load('surveyoptin', function () { window.gapi.surveyoptin.render({ merchant_id: S.gcr, order_id: String(D.n), email: email, delivery_country: 'UA', estimated_delivery_date: new Date(Date.now() + 864e5).toISOString().slice(0, 10), opt_in_style: 'BOTTOM_LEFT_DIALOG' }); }); };
      setTimeout(function () { var s = document.createElement('script'); s.src = 'https://apis.google.com/js/platform.js?onload=renderOptIn'; s.async = true; document.head.appendChild(s); }, 8000);
    }
  }

  // ---------- опитування стану ----------
  var started = Date.now(), last = null, shownUp = false;
  function render(r) {
    var st = r.issued ? (r.keys ? 'issued' : 'sent') : r.paid ? 'paid' : r.method === 'fop' ? 'fop' : 'wait';
    box.setAttribute('data-st', st);
    box.classList.toggle('ty-man', !!r.manual && st === 'paid');
    if (r.paid) conversions();
    var w = box.querySelector('.ty-wait'); if (w) w.textContent = r.wait || '';
    if (r.texts) Object.keys(r.texts).forEach(function (k) { var e = box.querySelectorAll('[data-tx="' + k + '"]'); for (var i = 0; i < e.length; i++) e[i].textContent = r.texts[k]; });
    if (r.keys && r.keys !== last) {
      last = r.keys;
      var lines = String(r.keys).split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
      box.querySelector('.ty-keys').innerHTML = lines.map(function (k) { return '<div class="ty-key"><code>' + esc(k) + '</code><button type="button" class="btn" data-copy-key="' + esc(k) + '">' + (ru ? 'Скопировать' : 'Скопіювати') + '</button></div>'; }).join('') + (lines.length > 1 ? '<button type="button" class="more" data-copy-key="' + esc(lines.join('\n')) + '">' + (ru ? 'Скопировать всё' : 'Скопіювати все') + '</button>' : '');
    }
    var pr = box.querySelector('.ty-promo');
    if (r.promo && pr.hidden) {
      pr.hidden = false;
      pr.innerHTML = '<div><b>' + (ru ? 'Ваш промокод на следующую покупку' : 'Ваш промокод на наступну покупку') + ': −' + r.promoPercent + '%</b><small>' + (ru ? 'Только для вашей почты, одно использование' : 'Лише для вашої пошти, одне використання') + '</small></div><button type="button" class="promo-code" data-copy-promo="' + esc(r.promo) + '">' + esc(r.promo) + '</button>';
    }
    var up = box.querySelector('.ty-up');
    if (r.upsell && r.upsell.length && !shownUp) {
      shownUp = true; up.hidden = false;
      up.innerHTML = '<h2>' + (ru ? 'Только сейчас: ещё −' : 'Лише зараз: ще −') + r.upsellPercent + '% ' + (ru ? 'на товар к заказу' : 'на товар до замовлення') + '</h2><div class="up-l">' + r.upsell.map(function (u) {
        return '<div class="up-i">' + (u.image ? '<img src="' + esc(u.image) + '" alt="" width="72" height="72">' : '') + '<a class="up-n" href="' + esc(u.path) + '" target="_blank">' + esc(u.name) + '</a><span class="up-p"><s>' + money(u.price) + '</s><b>' + money(u.newPrice) + '</b></span><button type="button" class="btn" data-upsell="' + esc(u.sku) + '">' + (ru ? 'Добавить в 1 клик' : 'Додати в 1 клік') + '</button></div>';
      }).join('') + '</div><small class="muted">' + (ru ? 'Оплата отдельно, ключ придёт на ту же почту.' : 'Оплата окремо, ключ прийде на ту ж пошту.') + '</small>';
    }
    var rv = box.querySelector('.ty-rev');
    if ((r.issued || r.paid) && !r.reviewed && rv.hidden && Date.now() - started > (r.issued ? 15000 : 120000)) rv.hidden = false;
    return st;
  }
  function poll() {
    fetch('/api/order/' + D.n + '/' + D.t + '/status', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (r) {
      var st = render(r), age = Date.now() - started;
      if (st === 'issued' || st === 'sent') return; // видано - досить
      if (age < 3 * 3600e3) setTimeout(poll, age < 120e3 ? 3000 : age < 600e3 ? 6000 : age < 1800e3 ? 15000 : 60000);
    }).catch(function () { setTimeout(poll, 8000); });
  }
  poll();
})();
