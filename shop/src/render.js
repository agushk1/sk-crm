// Серверний рендер сторінок. Без фреймворків: швидкий HTML для SEO.
const { J } = require('./db');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' грн';

const T = {
  uk: {
    catalog: 'Каталог', search: 'пошук товарів', cart: 'Мій кошик', addToCart: 'Додати в кошик', inStock: 'В наявності',
    outOfStock: 'Немає в наявності', sku: 'Артикул', reviews: 'Відгуки', features: 'Характеристики', description: 'Опис',
    digital: 'Електронний товар', home: 'Головна', blog: 'Блог', readMore: 'Детальніше', more: 'Показати ще',
    storeReviews: 'Відгуки про магазин', allReviews: 'Всі відгуки', checkout: 'Оформлення замовлення',
    empty: 'Кошик порожній', total: 'Разом', order: 'Оформити замовлення', reviewsN: (n) => `${n} ${plural(n, 'відгук', 'відгуки', 'відгуків')}`,
  },
  ru: {
    catalog: 'Каталог', search: 'поиск товаров', cart: 'Моя корзина', addToCart: 'Добавить в корзину', inStock: 'В наличии',
    outOfStock: 'Нет в наличии', sku: 'Артикул', reviews: 'Отзывы', features: 'Характеристики', description: 'Описание',
    digital: 'Электронный товар', home: 'Главная', blog: 'Блог', readMore: 'Подробнее', more: 'Показать еще',
    storeReviews: 'Отзывы о магазине', allReviews: 'Все отзывы', checkout: 'Оформление заказа',
    empty: 'Корзина пуста', total: 'Итого', order: 'Оформить заказ', reviewsN: (n) => `${n} ${plural(n, 'отзыв', 'отзыва', 'отзывов')}`,
  },
};
function plural(n, a, b, c) { const m10 = n % 10, m100 = n % 100; if (m10 === 1 && m100 !== 11) return a; if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return b; return c; }

// Шлях сторінки для іншої мови: /slug/ <-> /ru/slug/
const langPath = (p, lang) => (lang === 'ru' ? (p.startsWith('/ru/') ? p : '/ru' + p) : (p.startsWith('/ru/') ? p.slice(3) : p));

function head(site, page, extra = '') {
  const cfg = site.cfg;
  const og = J(page.og, {});
  const alt = J(page.alternates, {});
  const abs = (p) => `https://${site.domain}${p}`;
  return `<!DOCTYPE html>
<html lang="${page.lang === 'ru' ? 'ru' : 'uk'}" prefix="og: https://ogp.me/ns#">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)}</title>
${page.description ? `<meta name="description" content="${esc(page.description)}">` : ''}
${page.keywords ? `<meta name="keywords" content="${esc(page.keywords)}">` : ''}
<meta name="robots" content="${esc(page.robots || 'all')}">
${page.canonical !== '' ? `<link rel="canonical" href="${esc(page.canonical || abs(page.path))}">` : ''}
${Object.entries(alt).map(([l, h]) => `<link rel="alternate" hreflang="${esc(l)}" href="${esc(h)}">`).join('\n')}
${Object.entries(og).map(([k, v]) => `<meta property="${esc(k)}" content="${esc(v)}">`).join('\n')}
<link rel="icon" href="${esc(cfg.favicon || '/assets/favicon.ico')}">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="/static/shop.css?v=${site.v}">
${cfg.theme ? `<style>:root{${Object.entries(cfg.theme).map(([k, v]) => `--${k}:${v}`).join(';')}}</style>` : ''}
${tags(cfg)}
${extra}
</head>`;
}

// GA4, Google Ads, Clarity - ті самі ID, що на Хорошопі
function tags(cfg) {
  const t = cfg.tags || {};
  const ids = [t.ga4, t.ads].filter(Boolean);
  let s = '';
  if (ids.length) {
    s += `<script async src="https://www.googletagmanager.com/gtag/js?id=${ids[0]}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());${ids.map((i) => `gtag('config','${i}');`).join('')}</script>`;
  }
  if (t.bing) s += `<script>(function(w,d,t,r,u){var f,n,i;w[u]=w[u]||[],f=function(){var o={ti:"${t.bing}",enableAutoSpaTracking:true};o.q=w[u],w[u]=new UET(o),w[u].push("pageLoad")},n=d.createElement(t),n.src=r,n.async=1,n.onload=n.onreadystatechange=function(){var s=this.readyState;s&&s!=="loaded"&&s!=="complete"||(f(),n.onload=n.onreadystatechange=null)},i=d.getElementsByTagName(t)[0],i.parentNode.insertBefore(n,i)})(window,document,"script","//bat.bing.com/bat.js","uetq");</script>`;
  if (t.clarity) s += `<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","${t.clarity}");</script>`;
  return s;
}

function header(site, page) {
  const cfg = site.cfg, L = T[page.lang] || T.uk, lang = page.lang;
  const top = (cfg.topMenu || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(m[lang] || m.uk)}</a>`).join('');
  const cats = (cfg.catalog || []).map((c) => `
    <div class="cat-i"><a class="cat-l1" href="${esc(langPath(c.path, lang))}">${esc(c[lang] || c.uk)}</a>
    ${c.children && c.children.length ? `<div class="cat-l2">${c.children.map((s) => `<a href="${esc(langPath(s.path, lang))}">${esc(s[lang] || s.uk)}</a>`).join('')}</div>` : ''}</div>`).join('');
  return `<body class="${lang === 'ru' ? 'ru-RU' : 'ua-UA'}">
<div class="topbar"><div class="wrap topbar-in"><nav class="topbar-menu">${top}</nav>
<div class="langs"><a class="${lang === 'uk' ? 'on' : ''}" href="${esc(langPath(page.path, 'uk'))}">Укр</a><a class="${lang === 'ru' ? 'on' : ''}" href="${esc(langPath(page.path, 'ru'))}">Рус</a></div></div></div>
<header class="header"><div class="wrap header-in">
<a class="logo" href="${lang === 'ru' ? '/ru/' : '/'}"><img src="${esc(cfg.logo || '/static/logo.svg')}" alt="${esc(site.name)}" width="160" height="40"></a>
<div class="catalog-btn"><button type="button" class="btn-cat" aria-expanded="false">▦ ${L.catalog} ▾</button><div class="catalog-menu">${cats}</div></div>
<form class="search" action="${lang === 'ru' ? '/ru' : ''}/search/" method="get"><input name="q" placeholder="${L.search}" autocomplete="off"><button aria-label="search">⌕</button></form>
<a class="cart-link" href="${lang === 'ru' ? '/ru' : ''}/cart/"><span class="cart-ico">🛒</span><span class="cart-n" data-cart-count></span> ${L.cart}</a>
</div></header>
<main class="main wrap">`;
}

function footer(site, page) {
  const cfg = site.cfg, lang = page.lang;
  const c = cfg.contacts || {};
  const ru = lang === 'ru';
  return `</main>
<footer class="footer"><div class="wrap footer-in">
<div><img class="flogo" src="${esc(cfg.logoWhite || cfg.logo || '')}" alt="${esc(site.name)}" width="200" height="50"><p>© ${new Date().getFullYear()} ${esc(site.name)} — ${esc((cfg.footerText || {})[lang] || (cfg.footerText || {}).uk || '')}</p></div>
<div><b>${ru ? 'Каталог' : 'Каталог'}</b>${(cfg.catalog || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(m[lang] || m.uk)}</a>`).join('')}</div>
<div><b>${ru ? 'Клиентам' : 'Клієнтам'}</b>${(cfg.topMenu || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(m[lang] || m.uk)}</a>`).join('')}</div>
<div><b>${ru ? 'Контактная информация' : 'Контактна інформація'}</b>${c.phone ? `<a href="tel:${esc(c.phone.replace(/[^+\d]/g, ''))}">${esc(c.phone)}</a>` : ''}${c.viber ? `<a href="${esc(c.viber)}">Viber</a>` : ''}${c.whatsapp ? `<a href="${esc(c.whatsapp)}">WhatsApp</a>` : ''}${c.telegram ? `<a href="${esc(c.telegram)}">@${esc(c.telegram.split('/').pop())}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}</div>
</div></footer>
<script>window.SHOP=${JSON.stringify({ lang, site: site.id, promo: cfg.promoBanner || null })}</script>
<script src="/static/shop.js?v=${site.v}" defer></script>
${cfg.bodyEnd || ''}
</body></html>`;
}

function crumbs(page) {
  const b = J(page.breadcrumbs, []);
  if (!b.length) return '';
  return `<nav class="breadcrumbs" aria-label="breadcrumbs" itemscope itemtype="https://schema.org/BreadcrumbList">${b.map((c, i) => {
    const last = i === b.length - 1;
    return `<span itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">${last ? `<span itemprop="item" content="${esc(c.url)}"><span itemprop="name">${esc(c.name)}</span></span>` : `<a href="${esc(c.url)}" itemprop="item"><span itemprop="name">${esc(c.name)}</span></a>`}<meta itemprop="position" content="${i + 1}"></span>`;
  }).join('<i>›</i>')}</nav>`;
}

function stars(v) { const n = Math.round(Number(v) || 0); return `<span class="stars" aria-label="${n}/5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`; }

function fmtDate(iso, lang) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return esc(iso);
  const p = (n) => String(n).padStart(2, '0');
  const k = new Date(d.getTime() + 2 * 3600e3); // Київ (зима); для відображення достатньо
  return `${p(k.getUTCDate())}.${p(k.getUTCMonth() + 1)}.${k.getUTCFullYear()} ${lang === 'ru' ? 'в' : 'в'} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`;
}

function reviewsBlock(list, lang, withSchema) {
  return list.map((r) => `<div class="review"${withSchema ? ' itemprop="review" itemscope itemtype="https://schema.org/Review"' : ''}>
<div class="review-h"><b${withSchema ? ' itemprop="author" itemscope itemtype="https://schema.org/Person"' : ''}>${withSchema ? `<span itemprop="name">${esc(r.author)}</span>` : esc(r.author)}</b>
<span class="muted">${fmtDate(r.created_at, lang)}</span>${stars(r.rating || 5)}</div>
${withSchema ? `<meta itemprop="datePublished" content="${esc(r.created_at)}"><span itemprop="reviewRating" itemscope itemtype="https://schema.org/Rating"><meta itemprop="worstRating" content="1"><meta itemprop="ratingValue" content="${r.rating || 5}"><meta itemprop="bestRating" content="5"></span>` : ''}
<div class="review-t"${withSchema ? ' itemprop="reviewBody"' : ''}>${esc(r.text)}</div></div>`).join('');
}

function card(p, lang) {
  const L = T[lang] || T.uk;
  const img = J(p.images, [])[0];
  const st = J(p.stickers, []);
  return `<div class="card">
<a class="card-img" href="${esc(p.path)}">${st.length ? `<span class="sticker">${esc(st[0])}</span>` : ''}${img ? `<img loading="lazy" src="${esc(img)}" alt="${esc(p.name)}" width="300" height="300">` : ''}</a>
<a class="card-title" href="${esc(p.path)}">${esc(p.name)}</a>
<div class="card-foot"><span class="price">${p.old_price ? `<s>${money(p.old_price)}</s> ` : ''}${money(p.price)}</span>
${p.in_stock ? `<button class="btn btn-sm" data-add="${esc(p.sku)}">${L.addToCart}</button>` : `<span class="muted">${L.outOfStock}</span>`}</div></div>`;
}

function variants(d, page, siblings) {
  const mods = d.mods || [];
  if (!mods.length) return '';
  const cur = Object.fromEntries(mods.map((m) => [m.prop, m.value]));
  return mods.map((m) => `<div class="mod"><div class="mod-t">${esc(m.title)}</div><div class="mod-l">${m.options.map((o) => {
    if (o === m.value) return `<span class="mod-b on">${esc(o)}</span>`;
    // найкраща сторінка: збігається обране значення і максимум інших
    let best = null, score = -1;
    for (const s of siblings) {
      if (s.vals[m.prop] !== o) continue;
      const sc = Object.keys(cur).filter((k) => k !== m.prop && s.vals[k] === cur[k]).length;
      if (sc > score) { best = s; score = sc; }
    }
    return best ? `<a class="mod-b" href="${esc(best.path)}">${esc(o)}</a>` : `<span class="mod-b off">${esc(o)}</span>`;
  }).join('')}</div></div>`).join('');
}

function bundlesBox(b, lang) {
  if (!b) return '';
  const ru = lang === 'ru';
  const hidden = b.rows.length - b.visible;
  return `<div class="rd"><div class="rd-h"><b>${ru ? 'Вместе дешевле' : 'Разом дешевше'}</b><span>Windows + Office</span></div>
${b.rows.map((r, i) => `<a class="rd-r${i >= b.visible ? ' rd-x' : ''}" href="${esc(r.href)}"><span class="rd-ic"><i class="w">${esc(r.w[1])}</i>+<i class="o">${esc(r.o[1])}</i></span><span class="rd-n">${esc(r.w[0])} + ${esc(r.o[0])}${r.save > 0 ? `<small>${ru ? 'Экономия' : 'Економія'} ${money(r.save)}</small>` : ''}</span><span class="rd-p"><b>${money(r.price)}</b><em>${ru ? 'Купить комплект' : 'Купити комплект'}</em></span></a>`).join('')}
${hidden > 0 ? `<button type="button" class="more" data-rd>${ru ? 'Показать ещё' : 'Показати ще'} (${hidden})</button>` : ''}</div>`;
}

function productPage(site, page, prod, reviews, related, siblings = [], bundles = null) {
  const L = T[page.lang] || T.uk, lang = page.lang;
  const d = J(page.data, {});
  const imgs = J(prod.images, []);
  const st = J(prod.stickers, []);
  const abs = (u) => (u && u.startsWith('/') ? `https://${site.domain}${u}` : u);
  const rating = reviews.length ? (reviews.reduce((a, r) => a + (r.rating || 5), 0) / reviews.length).toFixed(1) : null;
  const manual = prod.delivery === 'manual';
  const guarantee = (site.cfg.guarantee || {})[lang] || (site.cfg.guarantee || {}).uk;
  return head(site, page) + header(site, page) + `
<div class="product" itemscope itemtype="https://schema.org/Product">
<section class="box product-header">${crumbs(page)}
<div class="ph-row"><h1 itemprop="name">${esc(page.h1)}</h1><div class="sku"><span class="muted">${L.sku}</span><br>${esc(prod.sku)}</div></div>
<div class="ph-meta">${prod.in_stock ? `<span class="ok">${L.inStock}</span>` : `<span class="no">${L.outOfStock}</span>`}${rating ? ` ${stars(rating)} <a href="#reviews">${L.reviewsN(reviews.length)}</a>` : ''}</div>
<meta itemprop="sku" content="${esc(prod.sku)}"><meta itemprop="mpn" content="no-content">
${d.category ? `<meta itemprop="category" content="${esc(d.category)}">` : ''}
${prod.brand ? `<div itemprop="brand" itemscope itemtype="https://schema.org/Brand"><meta itemprop="name" content="${esc(prod.brand)}"></div>` : ''}
${rating ? `<div itemprop="aggregateRating" itemscope itemtype="https://schema.org/AggregateRating"><meta itemprop="ratingValue" content="${rating}"><meta itemprop="worstRating" content="1"><meta itemprop="bestRating" content="5"><meta itemprop="reviewCount" content="${reviews.length}"></div>` : ''}
</section>
<div class="product-grid">
<div class="pcol">
<section class="gallery">${st.map((s) => `<span class="sticker">${esc(s)}</span>`).join('')}${imgs[0] ? `<img itemprop="image" src="${esc(imgs[0])}" alt="${esc(page.h1)}" width="600" height="600">` : ''}</section>
<section class="box"><h2 class="box-h">${L.description}</h2><div class="text" itemprop="description">${page.body_html || ''}</div></section>
</div>
<div class="pcol">
<section class="box buy" data-sku="${esc(prod.sku)}">
<div itemprop="offers" itemscope itemtype="https://schema.org/Offer">
<div class="big-price">${prod.old_price ? `<s>${money(prod.old_price)}</s> ` : ''}${money(prod.price)}</div>
<meta itemprop="price" content="${prod.price}"><meta itemprop="priceCurrency" content="UAH">
<link itemprop="url" href="${esc(abs(page.path))}"><link itemprop="availability" href="https://schema.org/${prod.in_stock ? 'InStock' : 'OutOfStock'}">
</div>
<span class="chip">🗎 ${L.digital}</span><hr>
${variants(d, page, siblings)}
${prod.in_stock ? `<div class="buy-row"><div class="qty"><button type="button" data-q="-1">−</button><input value="1" inputmode="numeric" data-qty><button type="button" data-q="1">+</button></div><button class="btn btn-lg" data-add="${esc(prod.sku)}" data-with-qty>${L.addToCart}</button></div>` : `<p class="no">${L.outOfStock}</p>`}
${guarantee ? `<div class="guarantee">${guarantee.replace('{DELIVERY}', manual ? (lang === 'ru' ? 'Выдача вручную' : 'Видача вручну') : (lang === 'ru' ? 'Ключ на e-mail до 5 минут' : 'Ключ на e-mail до 5 хвилин'))}</div>` : ''}
${bundlesBox(bundles, lang)}
</section>
${(d.features || []).length ? `<section class="box"><h2 class="box-h">${L.features}</h2><table class="features">${d.features.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table></section>` : ''}
${(d.tabs || []).length ? `<section class="box tabs">${d.tabs.map((t, i) => `<input type="radio" name="pt" id="pt${i}" ${i ? '' : 'checked'}><label for="pt${i}">${esc(t.title)}</label>`).join('')}${d.tabs.map((t) => `<div class="tab">${t.html || ''}</div>`).join('')}</section>` : ''}
${d.digitalInfo ? `<section class="box">${d.digitalInfo}</section>` : ''}
<section class="box" id="reviews"><h2 class="box-h">${L.reviews} <span class="badge">${reviews.length}</span></h2>${reviewsBlock(reviews, lang, true)}</section>
</div></div>
${related.length ? `<section class="related"><h2>${lang === 'ru' ? 'Похожие товары' : 'Схожі товари'}</h2><div class="cards">${related.map((r) => card(r, lang)).join('')}</div></section>` : ''}
</div>` + footer(site, page);
}

function siblingCats(site, page) {
  const lang = page.lang, base = langPath(page.path, 'uk');
  for (const c of site.cfg.catalog || []) {
    const kids = c.children || [];
    if (c.path === base || kids.some((k) => k.path === base)) {
      if (kids.length < 2 && c.path !== base) return '';
      return `<div class="sibcats">${kids.map((k) => `<a class="${k.path === base ? 'on' : ''}" href="${esc(langPath(k.path, lang))}">${k.img ? `<span class="sc-i"><img src="${esc(k.img)}" alt="" width="50" height="50" loading="lazy"></span>` : ''}<span>${esc(k[lang] || k.uk)}</span></a>`).join('')}</div>`;
    }
  }
  return '';
}

function categoryPage(site, page, products, pager) {
  const lang = page.lang;
  const d = J(page.data, {});
  return head(site, page, pager.prev || pager.next ? `${pager.prev ? `<link rel="prev" href="${esc(pager.prev)}">` : ''}${pager.next ? `<link rel="next" href="${esc(pager.next)}">` : ''}` : '') + header(site, page) + `
<section class="cat-head">${crumbs(page)}<h1>${esc(page.h1)}</h1>${siblingCats(site, page)}</section>
<div class="cards">${products.map((p) => card(p, lang)).join('')}</div>
${pager.html || ''}
${page.body_html ? `<section class="seo-text"><div class="text clip">${page.body_html}</div><button type="button" class="more" data-expand>${lang === 'ru' ? 'Развернуть' : 'Розгорнути'}</button></section>` : ''}` + footer(site, page);
}

function articlePage(site, page) {
  const d = J(page.data, {});
  return head(site, page) + header(site, page) + `
<article class="box article" itemscope itemtype="https://schema.org/Article">${crumbs(page)}
<h1 itemprop="headline">${esc(page.h1)}</h1>
<div class="muted">${d.date ? new Date(d.date).toLocaleDateString(page.lang === 'ru' ? 'ru-UA' : 'uk-UA', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}</div>
<meta itemprop="mainEntityOfPage" content="https://${site.domain}${page.path}"><meta itemprop="author" content="${esc(site.name)}">
${d.date ? `<meta itemprop="datePublished" content="${esc(d.date)}"><meta itemprop="dateModified" content="${esc(d.modified || d.date)}">` : ''}
${d.cover ? `<img class="cover" itemprop="image" src="${esc(d.cover)}" alt="${esc(page.h1)}">` : ''}
<div class="text">${page.body_html || ''}</div></article>` + footer(site, page);
}

function blogPage(site, page, articles, pager) {
  return head(site, page) + header(site, page) + `
<section class="box">${crumbs(page)}<h1>${esc(page.h1)}</h1></section>
<div class="posts">${articles.map((a) => {
    const d = J(a.data, {});
    return `<a class="post" href="${esc(a.path)}">${d.cover ? `<img loading="lazy" src="${esc(d.cover)}" alt="">` : ''}<span class="muted">${d.date ? new Date(d.date).toLocaleDateString(page.lang === 'ru' ? 'ru-UA' : 'uk-UA', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}</span><b>${esc(a.h1)}</b></a>`;
  }).join('')}</div>${pager.html || ''}` + footer(site, page);
}

function staticPage(site, page) {
  return head(site, page) + header(site, page) + `<section class="box">${crumbs(page)}<h1>${esc(page.h1)}</h1><div class="text">${page.body_html || ''}</div></section>` + footer(site, page);
}

function homePage(site, page, blocks) {
  const lang = page.lang, L = T[lang] || T.uk;
  const d = J(page.data, {});
  return head(site, page) + header(site, page) + `
${(d.banners || []).length ? `<section class="banners">${d.banners.map((b, i) => `<a href="${esc(b.href || '#')}"><img src="${esc(b.img)}"${b.img2x ? ` srcset="${esc(b.img)} 1x, ${esc(b.img2x)} 2x"` : ''} alt="${esc(b.alt || '')}" width="1440" height="576"${i ? ' loading="lazy"' : ' fetchpriority="high"'}></a>`).join('')}</section>` : ''}
${(site.cfg.catalog || []).length ? `<section class="home-cats"><h2 class="center">${lang === 'ru' ? 'Популярные категории' : 'Популярні категорії'}</h2><div class="hc">${site.cfg.catalog.map((c) => `<a href="${esc(langPath(c.path, lang))}"><span class="hc-i">${esc(c.icon || '◆')}</span>${esc(c[lang] || c.uk)}</a>`).join('')}</div></section>` : ''}
${blocks.hits.length ? `<section><h2>${lang === 'ru' ? 'Хиты продаж' : 'Хіти продажу'}</h2><div class="cards">${blocks.hits.map((p) => card(p, lang)).join('')}</div></section>` : ''}
${(site.cfg.advantages || []).length ? `<section class="adv">${site.cfg.advantages.map((a) => `<div><span class="hc-i sm">${esc(a.icon)}</span><b>${esc(a[lang] || a.uk)}</b></div>`).join('')}</section>` : ''}
${blocks.posts.length ? `<section><h2>${L.blog}</h2><div class="posts">${blocks.posts.map((a) => { const dd = J(a.data, {}); return `<a class="post" href="${esc(a.path)}">${dd.cover ? `<img loading="lazy" src="${esc(dd.cover)}" alt="">` : ''}<b>${esc(a.h1)}</b></a>`; }).join('')}</div></section>` : ''}
${blocks.reviews.length ? `<section><h2 class="center">${L.storeReviews}</h2><div class="home-reviews">${reviewsBlock(blocks.reviews, lang, false)}</div><p class="center"><a class="btn" href="${lang === 'ru' ? '/ru' : ''}/store-reviews/">${L.allReviews}</a></p></section>` : ''}
${page.body_html ? `<section class="box seo-text"><h1>${esc(page.h1)}</h1><div class="text">${page.body_html}</div></section>` : ''}` + footer(site, page);
}

function cartPage(site, page) {
  const L = T[page.lang] || T.uk;
  return head(site, { ...page, robots: 'noindex, nofollow' }) + header(site, page) + `
<section class="box"><h1>${L.checkout}</h1>
<div id="cart" data-empty="${esc(L.empty)}"></div>
<form id="checkout" class="checkout" hidden>
<label>${page.lang === 'ru' ? 'Имя и фамилия' : "Ім'я та прізвище"}<input name="name" required autocomplete="name"></label>
<label>E-mail<input name="email" type="email" required autocomplete="email"></label>
<label>${page.lang === 'ru' ? 'Телефон' : 'Телефон'}<input name="phone" type="tel" autocomplete="tel" placeholder="+380"></label>
<label>${page.lang === 'ru' ? 'Промокод' : 'Промокод'}<input name="promo" autocomplete="off"></label>
<fieldset class="pay"><legend>${page.lang === 'ru' ? 'Оплата' : 'Оплата'}</legend>
<label><input type="radio" name="pay" value="mono" checked> ${page.lang === 'ru' ? 'Картой онлайн (Apple Pay, Google Pay)' : 'Карткою онлайн (Apple Pay, Google Pay)'}</label>
<label><input type="radio" name="pay" value="fop"> ${page.lang === 'ru' ? 'Переводом на счёт ФОП' : 'Переказом на рахунок ФОП'}</label></fieldset>
<label>${page.lang === 'ru' ? 'Комментарий' : 'Коментар'}<textarea name="comment" rows="2"></textarea></label>
<button class="btn btn-lg" type="submit">${L.order}</button><p class="err" hidden></p>
</form></section>` + footer(site, page);
}

function thanksPage(site, page, order, payInfo) {
  const lang = page.lang;
  const items = J(order.items, []);
  const ru = lang === 'ru';
  return head(site, { ...page, robots: 'noindex, nofollow' }) + header(site, page) + `
<section class="box"><h1>${ru ? 'Заказ' : 'Замовлення'} №${order.number}</h1>
<p>${order.status === 'paid' || order.status === 'issued' ? (ru ? 'Оплата получена. Ключ придёт на ваш e-mail в течение нескольких минут.' : 'Оплату отримано. Ключ надійде на ваш e-mail протягом кількох хвилин.') : order.payment_method === 'fop' ? (payInfo || '') : (ru ? 'Ожидаем оплату.' : 'Очікуємо оплату.')}</p>
<table class="features">${items.map((i) => `<tr><td>${esc(i.title)} × ${i.qty}</td><td>${money(i.price * i.qty)}</td></tr>`).join('')}
${order.discount ? `<tr><td>${ru ? 'Скидка' : 'Знижка'}</td><td>−${money(order.discount)}</td></tr>` : ''}<tr><td><b>${ru ? 'Итого' : 'Разом'}</b></td><td><b>${money(order.amount)}</b></td></tr></table>
</section>
<script>window.SHOP_ORDER=${JSON.stringify({ number: order.number, amount: order.amount, paid: order.status === 'paid' || order.status === 'issued', items: items.map((i) => ({ item_id: i.article, item_name: i.title, price: i.price, quantity: i.qty })) })}</script>` + footer(site, page);
}

function storeReviewsPage(site, page, list) {
  const avg = list.length ? (list.reduce((a, r) => a + (r.rating || 5), 0) / list.length).toFixed(1) : null;
  return head(site, page) + header(site, page) + `<section class="box">${crumbs(page)}<h1>${esc(page.h1)}</h1>
${avg ? `<p><b>${avg}</b> ${stars(avg)} <span class="muted">${T[page.lang].reviewsN(list.length)}</span></p>` : ''}
<div itemscope itemtype="https://schema.org/Organization"><meta itemprop="name" content="${esc(site.name)}">${reviewsBlock(list, page.lang, true)}</div></section>` + footer(site, page);
}

function notFound(site, lang) {
  const page = { lang, path: lang === 'ru' ? '/ru/' : '/', title: '404', robots: 'noindex', canonical: '' };
  return head(site, page) + header(site, page) + `<section class="box"><h1>404</h1><p>${lang === 'ru' ? 'Страница не найдена.' : 'Сторінку не знайдено.'} <a href="${page.path}">${T[lang].home}</a></p></section>` + footer(site, page);
}

module.exports = { storeReviewsPage, productPage, categoryPage, articlePage, blogPage, staticPage, homePage, cartPage, thanksPage, notFound, card, esc, money, langPath, T };
