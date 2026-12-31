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

// Власні SVG-іконки (спрайт вбудовується в кожну сторінку один раз)
const ICONS = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.5 15.5 20 20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol>
<symbol id="i-basket" viewBox="0 0 32 32"><path d="M4 12h24l-2.6 13.2A3 3 0 0 1 22.5 28h-13a3 3 0 0 1-2.9-2.8z" fill="currentColor"/><path d="M10 13 14 5M22 13 18 5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/><rect x="2" y="10" width="28" height="4" rx="2" fill="currentColor"/></symbol>
<symbol id="i-grid" viewBox="0 0 16 16"><rect x="1" y="1" width="6" height="6" rx="2" fill="currentColor"/><rect x="9" y="1" width="6" height="6" rx="2" fill="currentColor"/><rect x="1" y="9" width="6" height="6" rx="2" fill="currentColor"/><rect x="9" y="9" width="6" height="6" rx="2" fill="currentColor"/></symbol>
<symbol id="i-down" viewBox="0 0 16 16"><path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-right" viewBox="0 0 16 16"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-left" viewBox="0 0 16 16"><path d="m10 3-5 5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-globe" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M1.5 8h13M8 1c2 2 2.8 4.3 2.8 7S10 13 8 15C6 13 5.2 10.7 5.2 8S6 3 8 1z" fill="none" stroke="#1f1d5c" stroke-width="1.1"/></symbol>
<symbol id="i-phone" viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z" fill="currentColor"/></symbol>
<symbol id="i-viber" viewBox="0 0 24 24"><path d="M12 2C7 2 3.5 3.3 3.5 10c0 3.3 1 5.3 2.8 6.4V20c0 .6.7.9 1.1.5l2.6-2.6c.6.1 1.3.1 2 .1 5 0 8.5-1.3 8.5-8S17 2 12 2z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9.2 7.2c.3-.2.7-.2.9.1l.9 1.3c.2.3.1.7-.1.9l-.5.4c.4 1 1.2 1.8 2.2 2.3l.4-.5c.2-.3.6-.3.9-.1l1.3.9c.3.2.4.6.1.9-.6.9-1.4 1.2-2.4.8a7.6 7.6 0 0 1-4.3-4.3c-.3-.9 0-1.7.6-2.7z" fill="currentColor"/></symbol>
<symbol id="i-telegram" viewBox="0 0 24 24"><path d="M21.5 3.5 2.8 10.7c-1 .4-1 1.1-.1 1.4l4.7 1.5 1.8 5.6c.2.6.4.8.9.8.4 0 .6-.2.9-.5l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.3-1.5zM8.9 13.2l9.3-5.9c.4-.3.8-.1.5.2l-7.6 6.9-.3 3.3z" fill="currentColor"/></symbol>
<symbol id="i-whatsapp" viewBox="0 0 24 24"><path d="M12 2.5a9.5 9.5 0 0 0-8.2 14.3L2.5 21.5l4.8-1.3A9.5 9.5 0 1 0 12 2.5z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.8 7.3c.2-.4.5-.4.7-.4h.6c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.4 0 .6l-.4.6-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.1 1 2.1 1.3 2.4 1.4.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3.1.2.1.8-.2 1.5-.3.7-1.5 1.4-2.1 1.4-.5.1-1.2.2-3.8-.9-3.2-1.4-5.2-4.6-5.4-4.8-.2-.2-1.3-1.7-1.3-3.2 0-1.5.8-2.3 1.1-2.6z" fill="currentColor"/></symbol>
<symbol id="i-mail" viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m3 6.5 9 6.5 9-6.5" fill="none" stroke="currentColor" stroke-width="1.6"/></symbol>
<symbol id="i-mobile" viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="18.5" r="1.1" fill="currentColor"/></symbol>
<symbol id="i-user" viewBox="0 0 32 32"><rect width="32" height="32" rx="4" fill="#e6e6ee"/><circle cx="16" cy="13" r="5.5" fill="#fff"/><path d="M6 28c1.5-5.5 5.4-8 10-8s8.5 2.5 10 8z" fill="#fff"/></symbol>
<symbol id="i-chat" viewBox="0 0 24 24"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="currentColor"/><circle cx="8" cy="11" r="1.4" fill="#534ab7"/><circle cx="12" cy="11" r="1.4" fill="#534ab7"/><circle cx="16" cy="11" r="1.4" fill="#534ab7"/></symbol>
<symbol id="i-up" viewBox="0 0 16 16"><path d="m3 10 5-5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-doc" viewBox="0 0 16 16"><path d="M4 1.5h5.5L13 5v9.5H4z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M9.5 1.5V5H13" fill="none" stroke="currentColor" stroke-width="1.3"/></symbol>
<symbol id="i-shield" viewBox="0 0 16 16"><path d="M8 1 2.5 3v4.2c0 3.4 2.3 6.3 5.5 7.3 3.2-1 5.5-3.9 5.5-7.3V3z" fill="#17b260"/><path d="m5.3 8 1.9 1.9 3.6-3.7" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="i-close" viewBox="0 0 16 16"><path d="m3.5 3.5 9 9m0-9-9 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></symbol>
</svg>`;
const ic = (n, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;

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
${alt.uk || alt['uk-UA'] ? `<link rel="alternate" hreflang="x-default" href="${esc(alt.uk || alt['uk-UA'])}">` : ''}
${Object.entries(og).map(([k, v]) => `<meta property="${esc(k)}" content="${esc(v)}">`).join('\n')}
<link rel="icon" href="${esc(cfg.favicon || '/assets/favicon.ico')}">
<link rel="apple-touch-icon" href="${esc(cfg.icon192 || cfg.favicon || '/assets/favicon.ico')}">
<link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="${esc((cfg.theme && cfg.theme.brand) || '#534ab7')}">
${page.type === 'home' ? (site.id === 'sk' ? [].concat(orgLd(site, page)) : [orgLd(site, page)]).map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('') : ''}
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="/static/shop.css?v=${site.v}">
${cfg.theme ? `<style>:root{${Object.entries(cfg.theme).map(([k, v]) => `--${k}:${v}`).join(';')}}</style>` : ''}
${tags(cfg)}
${extra}
</head>`;
}

// Розмітка для Google: організація (контакти, логотип, рейтинг магазину) і пошук по сайту прямо з видачі
function orgLd(site, page) {
  const c = site.cfg.contacts || {}, d = `https://${site.domain}`;
  const sr = site.storeRating;
  return [{
    '@context': 'https://schema.org', '@type': 'OnlineStore', name: site.name, url: d + '/', logo: d + (site.cfg.logo || ''),
    email: c.email, telephone: c.phone, sameAs: [c.telegram].filter(Boolean),
    contactPoint: [{ '@type': 'ContactPoint', contactType: 'customer support', telephone: c.phone, email: c.email, availableLanguage: ['uk', 'ru'] }],
    ...(sr && sr.n ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: sr.avg, reviewCount: sr.n, bestRating: 5, worstRating: 1 } } : {}),
  }, {
    '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: d + (page.lang === 'ru' ? '/ru/' : '/'), inLanguage: page.lang === 'ru' ? 'ru' : 'uk',
    potentialAction: { '@type': 'SearchAction', target: `${d}${page.lang === 'ru' ? '/ru' : ''}/search/?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
  }];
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
  // Каталог: зліва розділи, справа підрозділи наведеного (як вкладки на Хорошопі)
  const cats = cfg.catalog || [];
  const tabs = cats.map((c, i) => `<a class="cm-t${i ? '' : ' on'}" data-cm="${i}" href="${esc(langPath(c.path, lang))}">${esc(c[lang] || c.uk)}${(c.children || []).length ? ic('right') : ''}</a>`).join('');
  const panes = cats.map((c, i) => `<div class="cm-p${i ? '' : ' on'}" data-cm="${i}"><a class="cm-all" href="${esc(langPath(c.path, lang))}">${esc(c[lang] || c.uk)}</a>${(c.children || []).map((s) => `<a href="${esc(langPath(s.path, lang))}">${esc(s[lang] || s.uk)}</a>`).join('')}</div>`).join('');
  const home = lang === 'ru' ? '/ru/' : '/';
  return `<body class="${lang === 'ru' ? 'ru-RU' : 'ua-UA'} t-${esc(page.type || 'page')}">${ICONS}
<div class="topbar"><div class="wrap topbar-in"><nav class="topbar-menu">${top}</nav>
<div class="langs">${ic('globe')}<a class="${lang === 'uk' ? 'on' : ''}" href="${esc(langPath(page.path, 'uk'))}">Укр</a><a class="${lang === 'ru' ? 'on' : ''}" href="${esc(langPath(page.path, 'ru'))}">Рус</a></div></div></div>
<header class="header"><div class="wrap header-in">
<button type="button" class="burger" aria-label="menu" data-burger><i></i><i></i><i></i></button>
<a class="logo" href="${home}"><img src="${esc(cfg.logo || '/static/logo.svg')}" alt="${esc(site.name)}" width="200" height="100"></a>
<button type="button" class="m-search" aria-label="${L.search}" data-msearch>${ic('search')}</button>
<div class="catalog-btn"><button type="button" class="btn-cat" aria-expanded="false">${ic('grid', 'g')}<span>${L.catalog}</span>${ic('down', 'd')}</button><div class="catalog-menu"><div class="cm-head"><b>${L.catalog}</b><button type="button" class="cm-x" aria-label="close" data-burger>${ic('close')}</button></div><div class="cm-tabs">${tabs}</div><div class="cm-panes">${panes}</div><nav class="cm-extra">${top}<div class="cm-langs"><a class="${lang === 'uk' ? 'on' : ''}" href="${esc(langPath(page.path, 'uk'))}">Українська</a><a class="${lang === 'ru' ? 'on' : ''}" href="${esc(langPath(page.path, 'ru'))}">Русский</a></div></nav></div></div>
<form class="search" action="${lang === 'ru' ? '/ru' : ''}/search/" method="get"><input name="q" placeholder="${L.search}" aria-label="${L.search}" autocomplete="off"><button aria-label="${L.search}">${ic('search')}</button></form>
<a class="cart-link" href="${lang === 'ru' ? '/ru' : ''}/cart/">${ic('basket', 'b')}<span class="cart-n" data-cart-count></span><span class="cart-t">${L.cart}</span></a>
</div></header>
<main class="main wrap">`;
}

function footer(site, page) {
  const cfg = site.cfg, lang = page.lang;
  const c = cfg.contacts || {};
  const ru = lang === 'ru';
  const tel = c.phone ? c.phone.replace(/[^+\d]/g, '') : '';
  return `</main>
<footer class="footer"><div class="wrap footer-in">
<div class="f-main"><a href="${ru ? '/ru/' : '/'}"><img class="flogo" src="${esc(cfg.logoWhite || cfg.logo || '')}" alt="${esc(site.name)}" width="200" height="100" loading="lazy"></a>
<p class="f-copy">© ${new Date().getFullYear()} ${esc(site.name)} — ${esc((cfg.footerText || {})[lang] || (cfg.footerText || {}).uk || '')}</p></div>
<div class="f-col"><b>Каталог</b>${(cfg.catalog || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(m[lang] || m.uk)}</a>`).join('')}</div>
<div class="f-col"><b>${ru ? 'Клиентам' : 'Клієнтам'}</b>${(cfg.topMenu || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(m[lang] || m.uk)}</a>`).join('')}</div>
<div class="f-col f-contacts"><b>${ru ? 'Контактная информация' : 'Контактна інформація'}</b><div class="f-cc">
<div>${c.phone ? `<a href="tel:${esc(tel)}">${ic('phone')}${esc(c.phone)}</a>` : ''}</div>
<div>${c.viber ? `<a href="${esc(c.viber)}">${ic('viber')}Viber</a>` : ''}${c.whatsapp ? `<a href="${esc(c.whatsapp)}">${ic('whatsapp')}WhatsApp</a>` : ''}${c.telegram ? `<a href="${esc(c.telegram)}">${ic('telegram')}@${esc(c.telegram.split('/').pop())}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${ic('mail')}${esc(c.email)}</a>` : ''}</div>
</div></div>
</div>
<div class="wrap f-m"><nav>${(cfg.topMenu || []).filter((m) => !/kontakt|yak-aktyv/.test(m.path)).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc((m[lang] || m.uk).replace(/\s*Smart Keys$/, '').replace(/^Про компанію$/, 'Про компанію'))}</a>`).join('')}</nav>
<div class="f-ic">${tel ? `<a href="tel:${esc(tel)}" aria-label="phone">${ic('phone')}</a>` : ''}${c.viber ? `<a href="${esc(c.viber)}" aria-label="Viber">${ic('viber')}</a>` : ''}${c.telegram ? `<a href="${esc(c.telegram)}" aria-label="Telegram">${ic('telegram')}</a>` : ''}${c.whatsapp ? `<a href="${esc(c.whatsapp)}" aria-label="WhatsApp">${ic('whatsapp')}</a>` : ''}</div>
${c.email ? `<a class="f-mail" href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}<p>© ${new Date().getFullYear()} ${esc(site.name)} — ${esc((cfg.footerText || {})[lang] || (cfg.footerText || {}).uk || '')}</p></div></footer>
<div class="chat" data-chat><div class="chat-l">${c.telegram ? `<a href="${esc(c.telegram)}" class="ch-tg" target="_blank" rel="noopener">${ic('telegram')}<span>Telegram</span></a>` : ''}${c.viber ? `<a href="${esc(c.viber)}" class="ch-vb">${ic('viber')}<span>Viber</span></a>` : ''}${c.whatsapp ? `<a href="${esc(c.whatsapp)}" class="ch-wa" target="_blank" rel="noopener">${ic('whatsapp')}<span>WhatsApp</span></a>` : ''}${tel ? `<a href="tel:${esc(tel)}" class="ch-ph">${ic('phone')}<span>${esc(c.phone)}</span></a>` : ''}</div>
<button type="button" class="chat-b" aria-label="${ru ? 'Написать нам' : 'Написати нам'}">${ic('chat', 'o')}${ic('close', 'x')}</button></div>
<button type="button" class="to-top" aria-label="up" data-top>${ic('up')}</button>
<script>window.SHOP=${JSON.stringify({ lang, site: site.id, promo: cfg.promoBanner || null, gcr: (cfg.tags || {}).ga4 ? cfg.gcrMerchant || null : null, bing: !!(cfg.tags || {}).bing })}</script>
<script src="/static/shop.js?v=${site.v}" defer></script>
${cfg.bodyEnd || ''}
</body></html>`;
}

function crumbs(page) {
  const b = J(page.breadcrumbs, []);
  if (!b.length) return '';
  return `<nav class="breadcrumbs" aria-label="breadcrumbs" itemscope itemtype="https://schema.org/BreadcrumbList">${b.map((c, i) => {
    const last = i === b.length - 1;
    return `<span itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">${last ? `<span itemprop="name">${esc(c.name)}</span><link itemprop="item" href="${esc(c.url)}">` : `<a href="${esc(c.url)}" itemprop="item"><span itemprop="name">${esc(c.name)}</span></a>`}<meta itemprop="position" content="${i + 1}"></span>`;
  }).join('<i>›</i>')}</nav>`;
}

function stars(v) { const n = Math.round(Number(v) || 0); return `<span class="stars" aria-label="${n}/5"><b style="width:${n * 20}%">★★★★★</b>★★★★★</span>`; }

function fmtDate(iso, lang) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return esc(iso);
  const p = (n) => String(n).padStart(2, '0');
  const k = new Date(d.getTime() + 2 * 3600e3); // Київ (зима); для відображення достатньо
  return `${p(k.getUTCDate())}.${p(k.getUTCMonth() + 1)}.${k.getUTCFullYear()} ${lang === 'ru' ? 'в' : 'в'} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`;
}
const dateLong = (iso, lang) => (iso ? new Date(iso).toLocaleDateString(lang === 'ru' ? 'ru-UA' : 'uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Kyiv' }).replace(/\s*р\.$/, '').replace(/\s*г\.$/, '') : '');

function reviewsBlock(list, lang, withSchema) {
  return list.map((r) => `<div class="review"${withSchema ? ' itemprop="review" itemscope itemtype="https://schema.org/Review"' : ''}>
<div class="review-h"><svg class="ava" aria-hidden="true"><use href="#i-user"/></svg><div><div class="review-n"><b${withSchema ? ' itemprop="author" itemscope itemtype="https://schema.org/Person"' : ''}>${withSchema ? `<span itemprop="name">${esc(r.author)}</span>` : esc(r.author)}</b>${stars(r.rating || 5)}</div>
<div class="review-d">${fmtDate(r.created_at, lang)}</div></div></div>
${withSchema ? `<meta itemprop="datePublished" content="${esc(r.created_at)}"><span itemprop="reviewRating" itemscope itemtype="https://schema.org/Rating"><meta itemprop="worstRating" content="1"><meta itemprop="ratingValue" content="${r.rating || 5}"><meta itemprop="bestRating" content="5"></span>` : ''}
<div class="review-t"${withSchema ? ' itemprop="reviewBody"' : ''}>${esc(r.text)}</div></div>`).join('');
}

// Стікери: у базі бувають і укр., і рос. назви - показуємо мовою сторінки, «Комплект» вище «Хіт», як на Хорошопі
const STICK = { 'хіт': 'hit', 'хит': 'hit', 'комплект': 'set', 'новинка': 'new', 'акція': 'sale', 'акция': 'sale' };
const STICK_T = { hit: { uk: 'Хіт', ru: 'Хит' }, set: { uk: 'Комплект', ru: 'Комплект' }, new: { uk: 'Новинка', ru: 'Новинка' }, sale: { uk: 'Акція', ru: 'Акция' } };
const STICK_O = ['set', 'sale', 'new', 'hit'];
const stickers = (st, lang = 'uk') => {
  const ks = [...new Set(st.map((s) => STICK[String(s).toLowerCase()] || String(s)))].sort((a, b) => STICK_O.indexOf(a) - STICK_O.indexOf(b));
  return ks.length ? `<span class="stk">${ks.map((k) => `<i class="stk-${STICK_T[k] ? k : 'x'}">${esc(STICK_T[k] ? STICK_T[k][lang] || STICK_T[k].uk : k)}</i>`).join('')}</span>` : '';
};

function card(p, lang) {
  const L = T[lang] || T.uk;
  const img = J(p.images, [])[0];
  const st = J(p.stickers, []);
  return `<div class="card">
<a class="card-img" href="${esc(p.path)}">${stickers(st, lang)}${img ? `<img loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(p.name)}" width="252" height="252">` : ''}</a>
<a class="card-title" href="${esc(p.path)}">${esc(p.name)}</a>
<div class="card-foot"><span class="price">${p.old_price ? `<s>${money(p.old_price)}</s> ` : ''}${money(p.price)}</span>
${p.in_stock ? `<button class="btn btn-sm" data-add="${esc(p.sku)}">${L.addToCart}</button>` : `<span class="na">${L.outOfStock}</span>`}</div></div>`;
}

// Горизонтальна стрічка з кнопками ‹ ›
const carousel = (cls, inner) => `<div class="car ${cls}"><button type="button" class="car-b prev" aria-label="prev">${ic('left')}</button><div class="car-t">${inner}</div><button type="button" class="car-b next" aria-label="next">${ic('right')}</button></div>`;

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

function productPage(site, page, prod, reviews, related, siblings = [], bundles = null, x = {}) {
  const L = T[page.lang] || T.uk, lang = page.lang, ru = lang === 'ru';
  const d = J(page.data, {});
  const imgs = J(prod.images, []);
  const st = J(prod.stickers, []);
  const abs = (u) => (u && u.startsWith('/') ? `https://${site.domain}${u}` : u);
  const rating = reviews.length ? (reviews.reduce((a, r) => a + (r.rating || 5), 0) / reviews.length).toFixed(1) : null;
  const manual = prod.delivery === 'manual' || require('./stock').out(site, prod.sku);
  const allRev = x.allRev && x.allRev.n ? x.allRev : null, allAvg = allRev ? (Math.round(allRev.a * 10) / 10).toFixed(1).replace('.', ',') : '';
  const latest = allRev && (x.latestRev || []).length ? `<div class="trust-rv"><div class="tr-h">${stars(allRev.a)}<span>${allAvg} ${ru ? 'из' : 'з'} 5 · ${allRev.n} ${ru ? plural(allRev.n, 'отзыв', 'отзыва', 'отзывов') + ' о' : plural(allRev.n, 'відгук', 'відгуки', 'відгуків') + ' про'} ${esc(site.name)}</span></div>${x.latestRev.map((r) => `<div class="tr-i"><b>${esc(r.author)}</b>${esc(String(r.text || '').slice(0, 160))}</div>`).join('')}<a href="${reviews.length >= 2 ? '#reviews' : (ru ? '/ru' : '') + '/store-reviews/'}">${ru ? 'Все отзывы' : 'Всі відгуки'}</a></div>` : '';
  const guarantee = (site.cfg.guarantee || {})[lang] || (site.cfg.guarantee || {}).uk;
  const shown = 5;
  const until = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
  return head(site, page, imgs[0] ? `<link rel="preload" as="image" href="${esc(imgs[0])}" fetchpriority="high">` : '') + header(site, page) + `
<div class="product" itemscope itemtype="https://schema.org/Product">
<section class="grp product-header">${crumbs(page)}
<div class="ph-row"><h1 itemprop="name">${esc(page.h1)}</h1><div class="sku"><span>${L.sku}</span>${esc(prod.sku)}</div></div>
<div class="ph-meta">${prod.in_stock ? `<span class="ok">${L.inStock}</span>` : `<span class="no">${L.outOfStock}</span>`}${rating ? `<a class="ph-rate" href="#reviews">${stars(rating)}<span>${L.reviewsN(reviews.length)}</span></a>` : ''}${allRev && reviews.length < 3 ? `<a class="ph-rate ph-all" href="${ru ? '/ru' : ''}/store-reviews/">${stars(allRev.a)}<span>${allAvg} · ${allRev.n} ${ru ? plural(allRev.n, 'отзыв', 'отзыва', 'отзывов') + ' о' : plural(allRev.n, 'відгук', 'відгуки', 'відгуків') + ' про'} ${esc(site.name)}</span></a>` : ''}</div>
<meta itemprop="sku" content="${esc(prod.sku)}"><meta itemprop="mpn" content="no-content">
${d.category ? `<meta itemprop="category" content="${esc(d.category)}">` : ''}
${prod.brand ? `<div itemprop="brand" itemscope itemtype="https://schema.org/Brand"><meta itemprop="name" content="${esc(prod.brand)}"></div>` : ''}
${rating ? `<div itemprop="aggregateRating" itemscope itemtype="https://schema.org/AggregateRating"><meta itemprop="ratingValue" content="${rating}"><meta itemprop="worstRating" content="1"><meta itemprop="bestRating" content="5"><meta itemprop="reviewCount" content="${reviews.length}"></div>` : ''}
</section>
<div class="product-grid">
<div class="pcol pcol-l">
<section class="gallery">${stickers(st, lang)}${imgs[0] ? `<img itemprop="image" src="${esc(imgs[0])}" alt="${esc(page.h1)}" width="476" height="476" fetchpriority="high" decoding="async">` : ''}</section>
<section class="grp pdesc"><h2 class="grp-h">${L.description}</h2><div class="text" itemprop="description">${site.id === 'sk' ? descLinks(page.body_html || '', ru) : (page.body_html || '')}</div><button type="button" class="more p-desc-more" data-expand>${ru ? 'Читать полностью' : 'Читати повністю'}</button></section>
</div>
<div class="pcol pcol-r">
<section class="grp buy" data-sku="${esc(prod.sku)}">
<div itemprop="offers" itemscope itemtype="https://schema.org/Offer">
<div class="big-price">${prod.old_price ? `<s>${money(prod.old_price)}</s> ` : ''}${money(prod.price)}</div>
<meta itemprop="price" content="${prod.price}"><meta itemprop="priceCurrency" content="UAH">
<link itemprop="url" href="${esc(abs(page.path))}"><link itemprop="availability" href="https://schema.org/${prod.in_stock ? 'InStock' : 'OutOfStock'}">
<meta itemprop="priceValidUntil" content="${until}"><link itemprop="itemCondition" href="https://schema.org/NewCondition">
<div itemprop="seller" itemscope itemtype="https://schema.org/Organization"><meta itemprop="name" content="${esc(site.name)}"></div>
<div itemprop="hasMerchantReturnPolicy" itemscope itemtype="https://schema.org/MerchantReturnPolicy"><meta itemprop="applicableCountry" content="UA"><link itemprop="returnPolicyCategory" href="https://schema.org/MerchantReturnFiniteReturnWindow"><meta itemprop="merchantReturnDays" content="14"><link itemprop="returnMethod" href="https://schema.org/ReturnByMail"><link itemprop="returnFees" href="https://schema.org/FreeReturn"></div>
<div itemprop="shippingDetails" itemscope itemtype="https://schema.org/OfferShippingDetails"><div itemprop="shippingRate" itemscope itemtype="https://schema.org/MonetaryAmount"><meta itemprop="value" content="0"><meta itemprop="currency" content="UAH"></div><div itemprop="shippingDestination" itemscope itemtype="https://schema.org/DefinedRegion"><meta itemprop="addressCountry" content="UA"></div><div itemprop="deliveryTime" itemscope itemtype="https://schema.org/ShippingDeliveryTime"><div itemprop="handlingTime" itemscope itemtype="https://schema.org/QuantitativeValue"><meta itemprop="minValue" content="0"><meta itemprop="maxValue" content="0"><meta itemprop="unitCode" content="DAY"></div><div itemprop="transitTime" itemscope itemtype="https://schema.org/QuantitativeValue"><meta itemprop="minValue" content="0"><meta itemprop="maxValue" content="0"><meta itemprop="unitCode" content="DAY"></div></div></div>
</div>
<span class="chip">${ic('doc')}${L.digital}</span><hr>
${variants(d, page, siblings)}
${prod.in_stock && site.cfg.promoBanner ? `<div class="m-promo"><span>−10% ${ru ? 'с кодом' : 'з кодом'} <b>${esc(site.cfg.promoBanner.code)}</b></span><button type="button" data-apply-code="${esc(site.cfg.promoBanner.code)}">${ru ? 'Применить' : 'Застосувати'}</button></div>` : ''}
${prod.in_stock && x.subPrice ? `<div class="sub-opt"><label><input type="radio" name="buymode" value="once" checked><span><b>${ru ? 'Разовая покупка' : 'Разова покупка'}</b><em>${money(prod.price)}</em></span></label><label><input type="radio" name="buymode" value="sub"><span><b>${ru ? 'Подписка с автопродлением' : 'Підписка з автопродовженням'} <i class="save">−${x.subDiscount}%</i></b><em>${money(x.subPrice)} / ${esc(x.subLabel)}</em><small>${ru ? 'Списывается автоматически, отменить можно в любой момент' : 'Списується автоматично, скасувати можна будь-коли'}</small></span></label></div>` : ''}
${prod.in_stock && x.addon && !x.subPrice ? `<label class="addon" data-addon="${esc(x.addon.sku)}" data-total="${x.addon.total}" data-name="${esc(x.addon.name)}"><input type="checkbox"><span><b>+ ${esc(x.addon.office)} ${ru ? 'за' : 'за'} ${money(x.addon.add)}</b><small>${ru ? 'Комплект' : 'Комплект'} ${money(x.addon.total)} ${ru ? 'вместо' : 'замість'} ${money(x.addon.sep)} ${ru ? 'по отдельности, экономия' : 'окремо, економія'} ${money(x.addon.sep - x.addon.total)}</small></span></label>` : ''}
${prod.in_stock ? `<div class="buy-row"><div class="qty"><button type="button" data-q="-1" aria-label="-">−</button><input value="1" inputmode="numeric" data-qty aria-label="qty"><button type="button" data-q="1" aria-label="+">+</button></div><button class="btn btn-lg" data-add="${esc(prod.sku)}" data-with-qty>${L.addToCart}</button></div>
<button type="button" class="btn-1c" data-quick="${esc(prod.sku)}">${ic('mobile')}<span>${ru ? 'Купить в 1 клик' : 'Купити в 1 клік'}<small>Apple Pay · Google Pay · ${ru ? 'карта' : 'картка'}</small></span></button>` : `<p class="no">${L.outOfStock}</p><form class="watch" data-watch="${esc(prod.sku)}"><b>${ru ? 'Сообщить, когда появится' : 'Повідомити, коли з’явиться'}</b><div><input type="email" name="email" required placeholder="E-mail" aria-label="E-mail"><button class="btn">${ru ? 'Сообщить' : 'Повідомити'}</button></div></form>`}
${latest}${guarantee ? `<div class="guarantee">${guarantee.replace('{DELIVERY}', manual ? (ru ? 'Выдача вручную: 15-60 минут, ночью - утром' : 'Видача вручну: 15-60 хвилин, уночі - зранку') : (ru ? 'Ключ на e-mail до 5 минут, и ночью тоже' : 'Ключ на e-mail до 5 хвилин, також уночі'))}</div>` : ''}
${bundlesBox(bundles, lang)}
</section>
${(d.features || []).length ? `<section class="grp p-feat"><h2 class="grp-h">${L.features}</h2><table class="features">${d.features.map((r) => `<tr><th>${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`).join('')}</table></section>` : ''}
${(d.tabs || []).length ? `<section class="grp tabs p-tabs">${d.tabs.map((t, i) => `<input type="radio" name="pt" id="pt${i}" ${i ? '' : 'checked'}><label for="pt${i}">${esc(t.title)}</label>`).join('')}${d.tabs.map((t) => `<div class="tab text">${t.html || ''}</div>`).join('')}</section>` : ''}
${d.digitalInfo ? `<section class="grp digital p-dig">${d.digitalInfo}</section>` : ''}
<section class="grp p-rev" id="reviews"><h2 class="grp-h">${L.reviews} <span class="badge">${reviews.length}</span></h2><div class="p-reviews${reviews.length > shown ? ' clip-r' : ''}">${reviewsBlock(reviews, lang, true)}</div>${reviews.length > shown ? `<button type="button" class="more" data-more-rv>${ru ? 'Показать ещё отзывы' : 'Показати ще відгуки'}</button>` : ''}</section>
</div></div>
${prod.in_stock ? `<div class="m-buy"><b>${money(prod.price)}</b><button class="btn" data-add="${esc(prod.sku)}" data-with-qty>${ru ? 'Купить' : 'Купити'}</button></div>` : ''}
<section class="recent" data-recent hidden><h2 class="sec-h">${ru ? 'Вы смотрели' : 'Ви переглядали'}</h2>${carousel('c-cards', '')}</section>
<script>window.SHOP_PRODUCT=${JSON.stringify({ sku: prod.sku, name: page.h1, price: prod.price, image: imgs[0] || '', path: page.path, sub: x.subPrice ? { price: x.subPrice, label: x.subLabel } : null }).replace(/</g, '\\u003c')}</script>
${related.length ? `<section class="related"><h2 class="sec-h">${ru ? 'Смотрите также' : 'Дивіться також'}</h2>${carousel('c-cards', related.map((r) => card(r, lang)).join(''))}</section>` : ''}
</div>` + footer(site, page);
}

function siblingCats(site, page) {
  const lang = page.lang, base = langPath(page.path, 'uk');
  for (const c of site.cfg.catalog || []) {
    const kids = c.children || [];
    if (c.path === base || kids.some((k) => k.path === base)) {
      if (kids.length < 2 && c.path !== base) return '';
      return `<nav class="sibcats">${kids.map((k) => `<a class="${k.path === base ? 'on' : ''}" href="${esc(langPath(k.path, lang))}"><span class="circ">${k.img ? `<img src="${esc(k.img)}" alt="${esc(k[lang] || k.uk)}" width="90" height="90" loading="lazy">` : ''}</span><span class="sc-t">${esc(k[lang] || k.uk)}</span></a>`).join('')}</nav>`;
    }
  }
  return '';
}

function categoryPage(site, page, products, pager, sort = '') {
  const lang = page.lang, ru = lang === 'ru';
  const opts = [['', ru ? 'по популярности' : 'за популярністю'], ['price_asc', ru ? 'от дешёвых к дорогим' : 'від дешевих до дорогих'], ['price_desc', ru ? 'от дорогих к дешёвым' : 'від дорогих до дешевих'], ['name', ru ? 'по названию' : 'за назвою']];
  const isSearch = /\/search\/$/.test(page.path);
  return head(site, page, pager.prev || pager.next ? `${pager.prev ? `<link rel="prev" href="${esc(pager.prev)}">` : ''}${pager.next ? `<link rel="next" href="${esc(pager.next)}">` : ''}` : '') + header(site, page) + `
<section class="cat-head${site.id === 'sk' && !isSearch ? ' cat-m' : ''}">${crumbs(page)}<h1>${esc(page.h1)}</h1>${siblingCats(site, page)}</section>
${!isSearch && products.length > 1 ? `<div class="sorting"><span>${ru ? 'Сортировка:' : 'Сортування:'}</span><label class="sel"><select data-sort aria-label="sort">${opts.map(([v, t]) => `<option value="${v}"${v === sort ? ' selected' : ''}>${t}</option>`).join('')}</select>${ic('down')}</label></div>` : ''}
${products.length ? `<div class="cards">${products.map((p) => card(p, lang)).join('')}</div>` : `<p class="empty">${ru ? 'Ничего не найдено' : 'Нічого не знайдено'}</p>`}
${pager.html || ''}
${page.body_html ? `<section class="seo-text"><div class="text clip">${page.body_html}</div><button type="button" class="more" data-expand>${ru ? 'Развернуть' : 'Розгорнути'}</button></section>` : ''}` + footer(site, page);
}

function articlePage(site, page) {
  const d = J(page.data, {});
  return head(site, page) + header(site, page) + `
<article class="article" itemscope itemtype="https://schema.org/Article">${crumbs(page)}
<h1 itemprop="headline">${esc(page.h1)}</h1>
<div class="a-date">${dateLong(d.date, page.lang)}</div>
<meta itemprop="mainEntityOfPage" content="https://${site.domain}${page.path}"><meta itemprop="author" content="${esc(site.name)}">
${d.date ? `<meta itemprop="datePublished" content="${esc(d.date)}"><meta itemprop="dateModified" content="${esc(d.modified || d.date)}">` : ''}
${d.cover ? `<img class="cover" itemprop="image" src="${esc(d.cover)}" alt="${esc(page.h1)}">` : ''}
<div class="text">${page.body_html || ''}</div></article>` + footer(site, page);
}

// мініатюра обкладинки статті 300x200 (той самий файл, інший розмір - як у блозі Хорошопу)
const ADV_SVG = Object.fromEntries(Object.entries({
  card: '<rect x="3" y="6" width="26" height="20" rx="3"/><path d="M3 12h26M8 20h6"/>',
  swap: '<path d="M6 11h18l-5-5M26 21H8l5 5"/>',
  bolt: '<path d="M18 3 7 18h8l-2 11 12-16h-8z"/>',
  shield: '<path d="M16 3 5 7v8c0 7 5 12 11 14 6-2 11-7 11-14V7z"/><path d="m11 16 4 4 7-8"/>',
  user: '<circle cx="16" cy="11" r="5"/><path d="M6 28c1-6 5-9 10-9s9 3 10 9"/>',
}).map(([k, v]) => [k, `<svg viewBox="0 0 32 32" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${v}</svg>`]));
const thumb = (u) => String(u || '').replace(/\/\d+x\d+e\d+nn0\//, '/300x200e80nn0/');
const postCard = (a, lang, full) => { const d = J(a.data, {}); if (full === 'text' && !d.thumb) return `<a class="post" href="${esc(a.path)}"><span class="post-i txt"><b>${esc(a.h1)}</b></span><span class="post-d">${dateLong(d.date, lang)}</span><span class="post-t">${esc(a.h1)}</span></a>`; return `<a class="post" href="${esc(a.path)}"><span class="post-i${full && !d.thumb ? ' full' : ''}">${d.cover || d.thumb ? `<img loading="lazy" src="${esc(d.thumb || (full ? d.cover : thumb(d.cover)))}" alt="${esc(a.h1)}" width="300" height="200">` : ''}</span><span class="post-d">${dateLong(d.date, lang)}</span><span class="post-t">${esc(a.h1)}</span></a>`; };

function blogPage(site, page, articles, pager) {
  return head(site, page) + header(site, page) + `
<section class="cat-head">${crumbs(page)}<h1>${esc(page.h1)}</h1></section>
<div class="posts">${articles.map((a) => postCard(a, page.lang, site.cfg.blogFullCover)).join('')}</div>${pager.html || ''}` + footer(site, page);
}

function staticPage(site, page) {
  return head(site, page) + header(site, page) + `<section class="static">${crumbs(page)}<h1>${esc(page.h1)}</h1><div class="text">${page.body_html || ''}</div></section>` + footer(site, page);
}

function homePage(site, page, blocks) {
  const lang = page.lang, L = T[lang] || T.uk, ru = lang === 'ru';
  const d = J(page.data, {});
  const banners = site.cfg.homeBanners || d.banners || [];
  const front = (site.cfg.catalog || []).filter((c) => c.front !== false && c.img);
  const tabs = [[ru ? 'Хиты продаж' : 'Хіти продажу', blocks.hits], [ru ? 'Вместе дешевле' : 'Разом дешевше', blocks.combos || []]].filter((t) => t[1].length);
  return head(site, page) + header(site, page) + `
${banners.length ? `<section class="banners${site.cfg.bannersDouble ? ' dbl' : ''}" data-banners><div class="bn-t">${banners.map((b, i) => `<a href="${esc(b.href || '#')}"><picture>${b.mimg ? `<source media="(max-width:768px)" srcset="${esc(b.mimg)}">` : ''}<img src="${esc(b.img)}"${b.img2x ? ` srcset="${esc(b.img)} 1x, ${esc(b.img2x)} 2x"` : ''} alt="${esc(b.alt || '')}" width="1440" height="576"${i ? ' loading="lazy"' : ' fetchpriority="high"'}></picture></a>`).join('')}</div>${banners.length > 1 ? `<button type="button" class="bn-a prev" aria-label="prev"></button><button type="button" class="bn-a next" aria-label="next"></button><div class="bn-dots">${banners.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}</section>` : ''}
<button type="button" class="m-cat" data-burger>${ic('grid')}${ru ? 'Каталог товаров' : 'Каталог товарів'}</button>
${front.length ? `<section class="home-cats"><h2 class="sec-h">${ru ? 'Популярные категории' : 'Популярні категорії'}</h2>${carousel('c-cats', front.map((c) => `<a href="${esc(langPath(c.path, lang))}"><span class="circ"><img src="${esc(c.img)}" alt="${esc(c[lang] || c.uk)}" width="110" height="110" loading="lazy"></span><span class="hc-t">${esc(c[lang] || c.uk)}</span></a>`).join(''))}</section>` : ''}
${tabs.length ? `<section class="home-tabs"><nav class="ht-nav">${tabs.map((t, i) => `<button type="button" class="${i ? '' : 'on'}" data-ht="${i}">${t[0]}</button>`).join('')}</nav>${tabs.map((t, i) => `<div class="ht-p${i ? '' : ' on'}" data-ht="${i}">${carousel('c-cards', t[1].map((p) => card(p, lang)).join(''))}</div>`).join('')}</section>` : ''}
${(site.cfg.advantages || []).length ? `<section class="adv">${site.cfg.advantages.map((a) => `<div>${a.img ? `<img src="${esc(a.img)}" alt="" width="80" height="80" loading="lazy">` : a.svg && ADV_SVG[a.svg] ? `<span class="adv-s">${ADV_SVG[a.svg]}</span>` : `<span class="adv-i">${esc(a.icon || '')}</span>`}<b>${esc(a[lang] || a.uk)}</b></div>`).join('')}</section>` : ''}
${blocks.posts.length ? `<section class="home-blog"><h2 class="sec-h left"><a href="${ru ? '/ru' : ''}/blog/">${L.blog}</a></h2>${carousel('c-posts', blocks.posts.map((a) => postCard(a, lang, site.cfg.blogFullCover)).join(''))}</section>` : ''}
${blocks.reviews.length ? `<section class="home-reviews"><h2 class="sec-h">${L.storeReviews}</h2>${carousel('c-reviews', reviewsBlock(blocks.reviews, lang, false))}<p class="center"><a class="btn btn-w" href="${ru ? '/ru' : ''}/store-reviews/">${L.allReviews}</a></p></section>` : ''}
${page.body_html ? `<section class="seo-text"><div class="text clip">${page.body_html}</div><button type="button" class="more" data-expand>${ru ? 'Развернуть' : 'Розгорнути'}</button></section>` : ''}` + footer(site, page);
}

// Посилання в месенджер з уже вписаним номером замовлення
function msgLinks(site, text) {
  const c = site.cfg.contacts || {};
  const t = encodeURIComponent(text);
  const ph = (c.phone || '').replace(/[^\d]/g, '');
  return [
    c.telegram && { k: 'tg', n: 'Telegram', ic: 'telegram', href: `${c.telegram}?text=${t}` },
    c.viber && { k: 'vb', n: 'Viber', ic: 'viber', href: `${c.viber}&draft=${t}` },
    c.whatsapp && { k: 'wa', n: 'WhatsApp', ic: 'whatsapp', href: `${c.whatsapp}?text=${t}` },
    ph && { k: 'ph', n: c.phone, ic: 'phone', href: `tel:+${ph}` },
  ].filter(Boolean);
}
const msgBtns = (site, text) => `<div class="msg-btns">${msgLinks(site, text).map((m) => `<a class="mb-${m.k}" href="${esc(m.href)}" target="_blank" rel="noopener">${ic(m.ic)}<span>${esc(m.n)}</span></a>`).join('')}</div>`;

// «Завантажити» на «Дякую» (Вадим 22.12 «ок»): ті самі файли, що в листах бота; Windows і ESET - офіційні сервери
const DL = {
  win11: ['Windows 11 - Media Creation Tool (Microsoft)', 'https://go.microsoft.com/fwlink/?linkid=2156295'],
  win10: ['Windows 10 - Media Creation Tool (Microsoft)', 'https://go.microsoft.com/fwlink/?LinkId=691209'],
  office2024: ['Office 2024 - інсталятор українською', 'https://drive.google.com/uc?export=download&id=1wciORjcvv1BwqSeFEhnthzIecULTU-V1'],
  office2021: ['Office 2021 - інсталятор українською', 'https://drive.google.com/uc?export=download&id=1WRZVpwUz6UsbLe9vSrF3H3-C9FsMncFF'],
  office2019: ['Office 2019 - інсталятор українською', 'https://drive.google.com/uc?export=download&id=1LYk99nFZ0CoKwJQEldhzhcGRJHTo4nnA'],
  eset: ['ESET - інсталятор (ESET)', 'https://download.eset.com/com/eset/apps/home/eis/windows/latest/eis_nt64.exe'],
};
function downloads(items, ru) {
  const keys = new Set();
  for (const i of items) {
    const a = String(i.article || '');
    if (/bind|mac/.test(a)) continue;
    const w = a.match(/^win(10|11)(pro|home)/); if (w) keys.add('win' + w[1]);
    const o = a.match(/office(2019|2021|2024)/); if (o) keys.add('office' + o[1]);
    if (/^eset(essential|premium|nod32)/.test(a)) keys.add('eset');
  }
  if (!keys.size) return '';
  const tr = (x) => (ru ? x.replace('інсталятор українською', 'установщик на украинском').replace('інсталятор', 'установщик') : x);
  return `<div class="ty-dl"><b>${ru ? 'Скачать' : 'Завантажити'}</b>${[...keys].map((k) => `<a class="btn btn-w" href="${DL[k][1]}" rel="nofollow noopener" target="_blank">${esc(tr(DL[k][0]))}</a>`).join('')}</div>`;
}

// Опис товару (24.12, Clarity): «Підтримку в Telegram», @roman_support_ua і «покрокову інструкцію» клікали, а це був текст -
// робимо посиланнями; застарілу пораду «ключ сам оновить Home до Pro» замінюємо (перехід - через нейтральний ключ, допомагає Роман)
const TG = 'https://t.me/roman_support_ua';
function descLinks(html, ru) {
  if (!html) return html;
  const a = (href, t) => `<a href="${href}" target="_blank" rel="noopener">${t}</a>`;
  return html
    .replace(/(^|[^\/">\w])@roman_support_ua\b/g, (m, p) => p + a(TG, '@roman_support_ua'))
    .replace(/(Підтримку в |Поддержку в )Telegram/g, (m, p) => p + a(TG, 'Telegram'))
    .replace(/<li>(Покрокову інструкцію з активації|Пошаговую инструкцию по активации)<\/li>/g, (m, t) => `<li><a href="${ru ? '/ru' : ''}/yak-aktyvuvaty/">${t}</a></li>`)
    .replace(/<p>Якщо у вас встановлена Windows (\d+) Home, цей самий ключ оновить систему до Pro без перевстановлення\.<\/p>/g, (m, v) => `<p>Якщо у вас Windows ${v} Home - перейти на Pro можна без перевстановлення: напишіть нам у ${a(TG, 'Telegram')}, підкажемо покроково.</p>`)
    .replace(/<p>Если у вас установлена Windows (\d+) Home, этот же ключ обновит систему до Pro без переустановки\.<\/p>/g, (m, v) => `<p>Если у вас Windows ${v} Home - перейти на Pro можно без переустановки: напишите нам в ${a(TG, 'Telegram')}, подскажем пошагово.</p>`)
    .replace(/(Чи можна оновити Home до Pro\?<\/strong><br\/?>\s*)Так, введіть ключ у «Параметри» → «Активація» → «Змінити ключ продукту»\./g, (m, q) => `${q}Так, без перевстановлення: спершу вводиться загальний ключ переходу на Pro, потім наш ключ. Напишіть у ${a(TG, 'Telegram')} - підкажемо покроково.`)
    .replace(/(Можно ли обновить Home до Pro\?<\/strong><br\/?>\s*)Да, введите ключ в «Параметры» → «Активация» → «Изменить ключ продукта»\./g, (m, q) => `${q}Да, без переустановки: сначала вводится общий ключ перехода на Pro, затем наш ключ. Напишите в ${a(TG, 'Telegram')} - подскажем пошагово.`);
}

function cartPage(site, page) {
  const L = T[page.lang] || T.uk, ru = page.lang === 'ru';
  return head(site, { ...page, robots: 'noindex, nofollow' }) + header(site, page) + `
<section class="box co"><h1>${L.checkout}</h1>
<div class="co-grid"><div class="co-cart"><div id="cart" data-empty="${esc(L.empty)}"></div><div id="cart-x"></div></div>
<form id="checkout" class="checkout${site.id === 'sk' ? ' co-short' : ''}" hidden>
<div class="co-h" data-auto="${ru ? '⚡ На e-mail сразу после оплаты, обычно 1-5 минут' : '⚡ На e-mail одразу після оплати, зазвичай 1-5 хвилин'}" data-man="${ru ? 'Выдача вручную: 15-60 минут после оплаты, ночью - утром. Сообщим на почту.' : 'Видача вручну: 15-60 хвилин після оплати, уночі - зранку. Повідомимо на пошту.'}" data-mix="${ru ? 'Часть заказа выдаём вручную: 15-60 минут после оплаты, ночью - утром.' : 'Частину замовлення видаємо вручну: 15-60 хвилин після оплати, уночі - зранку.'}">⚡ ${ru ? 'На e-mail сразу после оплаты' : 'На e-mail одразу після оплати'}</div>
${site.id === 'sk' ? `<label>E-mail<input name="email" type="email" required autocomplete="email" inputmode="email" placeholder="you@gmail.com"></label>
<details class="co-promo"><summary>${ru ? 'Есть промокод?' : 'Є промокод?'}</summary><input name="promo" autocomplete="off" aria-label="promo"></details>
<fieldset class="pay"><legend>${ru ? 'Оплата' : 'Оплата'}</legend>
<label class="pay-o"><input type="radio" name="pay" value="mono" checked><span><b>${ru ? 'Картой онлайн' : 'Карткою онлайн'}</b><small>Apple Pay, Google Pay, Visa, Mastercard</small></span><i class="pay-l"><img src="/static/pay/applepay.svg" alt="Apple Pay" width="38" height="24"><img src="/static/pay/googlepay.svg" alt="Google Pay" width="38" height="24"><img src="/static/pay/visa.svg" alt="Visa" width="38" height="24"><img src="/static/pay/mc.svg" alt="Mastercard" width="38" height="24"></i></label>
<label class="pay-o"><input type="radio" name="pay" value="fop"><span><b>${ru ? 'Переводом на карту ФОП' : 'Переказом на картку ФОП'}</b><small>${ru ? 'С любого банка · реквизиты сразу после оформления' : 'З будь-якого банку · реквізити одразу після оформлення'}</small></span></label></fieldset>
<button class="btn btn-lg" type="submit">${L.order}</button><p class="err" hidden></p>
<details class="co-com"><summary>${ru ? 'Имя и комментарий (необязательно)' : "Ім'я та коментар (необов'язково)"}</summary><input name="name" autocomplete="name" aria-label="${ru ? 'Имя' : "Ім'я"}" placeholder="${ru ? 'Имя' : "Ім'я"}"><textarea name="comment" rows="2" aria-label="comment" placeholder="${ru ? 'Комментарий к заказу' : 'Коментар до замовлення'}"></textarea></details>
` : `<label>E-mail<input name="email" type="email" required autocomplete="email" inputmode="email" placeholder="you@gmail.com"></label>
<label>${ru ? 'Имя' : "Ім'я"}<input name="name" required autocomplete="name"></label>
<label>${ru ? 'Куда ещё отправить ключ' : 'Куди ще надіслати ключ'}<span class="sel"><select name="channel"><option value="email">${ru ? 'Только на e-mail' : 'Лише на e-mail'}</option><option value="telegram">Telegram</option><option value="viber">Viber</option><option value="whatsapp">WhatsApp</option></select>${ic('down')}</span></label>
<label class="co-phone">${ru ? 'Телефон' : 'Телефон'}<input name="phone" type="tel" autocomplete="tel" placeholder="${ru ? 'Можно не указывать' : 'Можна не вказувати'}"></label>
<details class="co-promo"><summary>${ru ? 'Есть промокод?' : 'Є промокод?'}</summary><input name="promo" autocomplete="off" aria-label="promo"></details>
<fieldset class="pay"><legend>${ru ? 'Оплата' : 'Оплата'}</legend>
<label class="pay-o"><input type="radio" name="pay" value="mono" checked><span><b>${ru ? 'Картой онлайн' : 'Карткою онлайн'}</b><small>Apple Pay, Google Pay, Visa, Mastercard</small></span><i class="pay-l"><img src="/static/pay/applepay.svg" alt="Apple Pay" width="38" height="24"><img src="/static/pay/googlepay.svg" alt="Google Pay" width="38" height="24"><img src="/static/pay/visa.svg" alt="Visa" width="38" height="24"><img src="/static/pay/mc.svg" alt="Mastercard" width="38" height="24"></i></label>
<label class="pay-o"><input type="radio" name="pay" value="fop"><span><b>${ru ? 'Переводом на карту ФОП' : 'Переказом на картку ФОП'}</b><small>${ru ? 'С любого банка · реквизиты сразу после оформления' : 'З будь-якого банку · реквізити одразу після оформлення'}</small></span></label></fieldset>
<details class="co-com"><summary>${ru ? 'Добавить комментарий' : 'Додати коментар'}</summary><textarea name="comment" rows="2" aria-label="comment"></textarea></details>
<button class="btn btn-lg" type="submit">${L.order}</button><p class="err" hidden></p>
`}<p class="co-note">${ic('shield')}${ru ? 'Гарантия активации 100%. Работаем и во время блэкаутов: ключ придёт автоматически.' : 'Гарантія активації 100%. Працюємо й під час блекаутів: ключ надійде автоматично.'}</p>
</form></div></section>` + footer(site, page);
}

// Нова «Дякую»: стан оплати і видачі оновлюється сам; ключ - одразу на сторінці
// Реквізити для переказу на картку ФОП: картка, отримувач, сума, призначення - кожне з кнопкою «Скопіювати»
function fopBlock(site, order, ru, payInfo) {
  const t = (u, r) => (ru ? r : u), c = site.cfg.fopCard;
  const h = `<h2>${t('Оплата переказом на картку ФОП', 'Оплата переводом на карту ФОП')}</h2>`;
  if (!c || !c.number) return h + `<div class="text">${payInfo || ''}</div><p>${t('Сума до оплати', 'Сумма к оплате')}: <b>${money(order.amount)}</b>. ${t('У призначенні платежу вкажіть', 'В назначении платежа укажите')} <b>№${order.number}</b>.</p>`;
  const purpose = `${t('Замовлення', 'Заказ')} №${order.number}`;
  const row = (label, val, copyVal, big) => `<div class="fop-r"><span class="fop-l">${label}</span><div class="ty-key fop-k${big ? ' fop-big' : ''}"><code>${esc(val)}</code>${copyVal ? `<button type="button" class="btn" data-copy-key="${esc(copyVal)}">${t('Скопіювати', 'Скопировать')}</button>` : ''}</div></div>`;
  return h + `<p>${t('Перекажіть суму з будь-якого банку на картку:', 'Переведите сумму с любого банка на карту:')}</p>
${row(t('Картка', 'Карта'), c.number, c.number.replace(/\s+/g, ''), true)}
${row(t('Отримувач', 'Получатель'), c.holder || '', '')}
${row(t('Сума', 'Сумма'), money(order.amount), String(order.amount))}
${row(t('Призначення платежу', 'Назначение платежа'), purpose, purpose)}
<p class="fop-n">${t('Щойно переказ надійде, ключ прийде на вашу пошту (зазвичай до 15 хвилин, з 9:00 до 23:00). Щоб пришвидшити, надішліть скриншот оплати нам у месенджер - кнопки нижче.', 'Как только перевод поступит, ключ придёт на вашу почту (обычно до 15 минут, с 9:00 до 23:00). Чтобы ускорить, отправьте скриншот оплаты нам в мессенджер - кнопки ниже.')}</p>`;
}

function thanksPage(site, page, order, payInfo, howto) {
  const lang = page.lang, ru = lang === 'ru';
  const items = J(order.items, []);
  const paid = order.status === 'paid' || order.status === 'issued';
  const fop = order.payment_method === 'fop';
  const st = paid ? 'paid' : fop ? 'fop' : 'wait';
  const t = (u, r) => (ru ? r : u);
  const TX = require('./kinds').texts(require('./kinds').orderKind(site, items), lang);
  return head(site, { ...page, robots: 'noindex, nofollow' }) + header(site, page) + `
<section class="ty" data-ty='${esc(JSON.stringify({ n: order.number, t: order.token }))}' data-st="${st}">
<div class="ty-top"><span class="ty-ic"></span><div><h1>${t('Дякуємо за замовлення!', 'Спасибо за заказ!')}</h1><p class="muted">${t('Замовлення', 'Заказ')} №${order.number} · ${esc(order.email.replace(/^(.).*(@.*)$/, '$1***$2'))}</p></div></div>
<div class="ty-state">
<div class="tys tys-wait"><h2>${t('Очікуємо оплату', 'Ожидаем оплату')}</h2><p>${t('Якщо ви вже оплатили - сторінка оновиться сама за кілька секунд.', 'Если вы уже оплатили - страница обновится сама через несколько секунд.')}</p><button type="button" class="btn btn-lg" data-repay>${t('Оплатити карткою', 'Оплатить картой')}</button></div>
<div class="tys tys-fop">${fopBlock(site, order, ru, payInfo)}</div>
<div class="tys tys-paid"><h2 data-tx="paid">${esc(TX.paid)}</h2><div class="ty-prog"><i></i></div><p class="ty-wait"></p></div>
<div class="tys tys-issued"><h2 data-tx="issued">${esc(TX.issued)}</h2><div class="ty-keys"></div><p class="muted" data-tx="note">${esc(TX.note)}</p>${howto ? `<a class="btn btn-w" href="${esc(howto)}" target="_blank">${t('Як активувати - інструкція', 'Как активировать - инструкция')}</a>` : ''}</div>
<div class="tys tys-sent"><h2 data-tx="sent">${esc(TX.sent)}</h2><p data-tx="sentBody">${esc(TX.sentBody)}</p></div>
</div>
${downloads(items, ru)}
<table class="features ty-items">${items.map((i) => `<tr><td>${esc(require('./kinds').titleWithTerm(i.article, i.title, lang))}${i.qty > 1 ? ` × ${i.qty}` : ''}</td><td>${money(i.price * i.qty)}</td></tr>`).join('')}
${order.discount ? `<tr><td>${t('Знижка', 'Скидка')}${order.promo_code ? ' ' + esc(order.promo_code) : ''}</td><td>−${money(order.discount)}</td></tr>` : ''}<tr><td><b>${t('Разом', 'Итого')}</b></td><td><b>${money(order.amount)}</b></td></tr></table>
<div class="ty-help"><b>${t('Є питання? Напишіть - номер замовлення вже вписаний', 'Есть вопросы? Напишите - номер заказа уже вписан')}</b>${msgBtns(site, (ru ? 'Здравствуйте! Заказ №' : 'Вітаю! Замовлення №') + order.number)}</div>
<div class="ty-up" hidden></div>
<div class="ty-promo" hidden></div>
<div class="ty-rev" hidden><b>${t('Оцініть покупку', 'Оцените покупку')}</b><div class="rv-stars" data-stars>${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-r="${n}" aria-label="${n}">★</button>`).join('')}</div><textarea rows="2" placeholder="${t('Кілька слів про покупку (необов’язково)', 'Пару слов о покупке (необязательно)')}"></textarea><button type="button" class="btn" data-send-rv>${t('Надіслати відгук', 'Отправить отзыв')}</button></div>

</section>
<script>window.SHOP_ORDER=${JSON.stringify({ number: order.number, amount: order.amount, email: order.email, items: items.map((i) => ({ item_id: i.article, item_name: i.title, price: i.price, quantity: i.qty })) }).replace(/</g, '\\u003c')}</script>
<script src="/static/thanks.js?v=${site.v}" defer></script>` + footer(site, page);
}

function reviewPage(site, page, order, r) {
  const ru = page.lang === 'ru', items = J(order.items, []);
  const done = !!J(order.mailed, {}).reviewed;
  return head(site, page) + header(site, page) + `<section class="box ty" data-ty='${esc(JSON.stringify({ n: order.number, t: order.token, r }))}'>
<h1>${ru ? 'Оцените покупку' : 'Оцініть покупку'}</h1><p class="muted">№${order.number}: ${esc(items.map((i) => i.title).join(', '))}</p>
${done ? `<p>${ru ? 'Спасибо, отзыв уже получен!' : 'Дякуємо, відгук уже отримано!'}</p>` : `<div class="ty-rev"><div class="rv-stars" data-stars>${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-r="${n}" class="${n <= r ? 'on' : ''}" aria-label="${n}">★</button>`).join('')}</div>
<input name="author" value="${esc((order.name || '').split(' ')[0])}" placeholder="${ru ? 'Имя' : "Ім'я"}" aria-label="name"><textarea rows="4"${r ? ' autofocus' : ''} placeholder="${ru ? 'Что понравилось? Как прошла активация?' : 'Що сподобалось? Як пройшла активація?'}"></textarea>
<label class="chk"><input type="checkbox" name="store" checked> ${ru ? 'Также опубликовать как отзыв о магазине' : 'Також опублікувати як відгук про магазин'}</label>
<button type="button" class="btn btn-lg" data-send-rv>${ru ? 'Отправить отзыв' : 'Надіслати відгук'}</button></div>`}
<div class="ty-help"><b>${ru ? 'Что-то не работает? Напишите нам' : 'Щось не працює? Напишіть нам'}</b>${msgBtns(site, (ru ? 'Здравствуйте! Заказ №' : 'Вітаю! Замовлення №') + order.number)}</div></section>
<script src="/static/thanks.js?v=${site.v}" defer></script>` + footer(site, page);
}

function orderLookupPage(site, page) {
  const ru = page.lang === 'ru';
  return head(site, page) + header(site, page) + `<section class="box lookup"><h1>${esc(page.h1)}</h1>
<p>${ru ? 'Введите номер заказа и e-mail, указанный при оформлении. Покажем статус и ключ, если он уже выдан.' : 'Введіть номер замовлення і e-mail, вказаний під час оформлення. Покажемо статус і ключ, якщо його вже видано.'}</p>
<form id="lookup" class="checkout"><label>${ru ? 'Номер заказа' : 'Номер замовлення'}<input name="number" inputmode="numeric" required></label><label>E-mail<input name="email" type="email" required autocomplete="email"></label><button class="btn btn-lg">${ru ? 'Проверить' : 'Перевірити'}</button><p class="err" hidden></p></form>
<div class="ty-help"><b>${ru ? 'Не помните номер? Напишите нам' : 'Не пам’ятаєте номер? Напишіть нам'}</b>${msgBtns(site, ru ? 'Здравствуйте! Хочу проверить заказ' : 'Вітаю! Хочу перевірити замовлення')}</div></section>` + footer(site, page);
}

function simplePage(site, lang, title, text) {
  const page = { lang, path: lang === 'ru' ? '/ru/' : '/', title, robots: 'noindex', canonical: '' };
  return head(site, page) + header(site, page) + `<section class="box"><h1>${esc(title)}</h1><p>${esc(text)}</p></section>` + footer(site, page);
}

// Відгуки про магазин без розмітки Review: Google вимагає для них aggregateRating, а «відгуки про себе» в розширені результати однаково не йдуть (Search Console 23.12)
function storeReviewsPage(site, page, list) {
  const avg = list.length ? (list.reduce((a, r) => a + (r.rating || 5), 0) / list.length).toFixed(1) : null;
  return head(site, page) + header(site, page) + `<section class="box">${crumbs(page)}<h1>${esc(page.h1)}</h1>
${avg ? `<p><b>${avg}</b> ${stars(avg)} <span class="muted">${T[page.lang].reviewsN(list.length)}</span></p>` : ''}
<div>${reviewsBlock(list, page.lang, false)}</div></section>` + footer(site, page);
}

// Старі посилання Хорошопу з листів (сторінка замовлення, кабінет, повторна оплата): замість 404 - що робити далі. Даних замовлення не показуємо.
function oldOrderPage(site, lang, num, pay) {
  const ru = lang === 'ru';
  const page = { lang, path: ru ? '/ru/' : '/', title: ru ? 'Ваш заказ' : 'Ваше замовлення', robots: 'noindex', canonical: '' };
  const n = num ? ' №' + num : '';
  const sup = (site.cfg.contacts && site.cfg.contacts.email) || ('support@' + site.domain);
  return head(site, page) + header(site, page) + `<section class="box nf"><h1>${ru ? 'Заказ' : 'Замовлення'}${esc(n)}</h1>
<p>${ru ? 'Мы обновили сайт, поэтому старые ссылки на страницу заказа и личный кабинет больше не работают. Ваш заказ' + esc(n) + ' действителен.' : 'Ми оновили сайт, тому старі посилання на сторінку замовлення та особистий кабінет більше не працюють. Ваше замовлення' + esc(n) + ' дійсне.'}</p>
<p>${ru ? 'Ключ и инструкция пришли письмом с адреса <b>' + esc(sup) + '</b>. Если не видите письма, проверьте папки «Спам» и «Промоакции».' : 'Ключ та інструкція прийшли листом з адреси <b>' + esc(sup) + '</b>. Якщо не бачите листа, перевірте папки «Спам» і «Промоакції».'}</p>
${pay ? `<p>${ru ? 'Если заказ не был оплачен, оформите его заново - это займёт минуту.' : 'Якщо замовлення не було оплачене, оформіть його заново - це займе хвилину.'}</p><p><a class="btn btn-lg" href="${ru ? '/ru/' : '/'}">${ru ? 'Перейти в каталог' : 'Перейти до каталогу'}</a></p>` : ''}
<div class="ty-help"><b>${ru ? 'Не нашли письмо или нужна помощь? Напишите нам' + (n ? ' - номер заказа уже вписан' : '') : 'Не знайшли лист або потрібна допомога? Напишіть нам' + (n ? ' - номер замовлення вже вписаний' : '')}</b>${msgBtns(site, (ru ? 'Здравствуйте! Заказ' : 'Вітаю! Замовлення') + n)}</div>
${pay ? '' : `<p><a href="${ru ? '/ru/' : '/'}">${ru ? 'На главную' : 'На головну'}</a></p>`}</section>` + footer(site, page);
}

function notFound(site, lang, hits = []) {
  const ru = lang === 'ru';
  const page = { lang, path: ru ? '/ru/' : '/', title: ru ? 'Страница не найдена' : 'Сторінку не знайдено', robots: 'noindex', canonical: '' };
  return head(site, page) + header(site, page) + `<section class="box nf"><h1>${ru ? 'Страница не найдена' : 'Сторінку не знайдено'}</h1>
<p>${ru ? 'Возможно, товар переехал. Найдите его поиском или напишите нам - подберём.' : 'Можливо, товар переїхав. Знайдіть його пошуком або напишіть нам - підберемо.'}</p>
<form class="search nf-s" action="${ru ? '/ru' : ''}/search/"><input name="q" placeholder="${T[lang].search}" aria-label="search"><button aria-label="search">${ic('search')}</button></form>
${msgBtns(site, ru ? 'Здравствуйте! Ищу товар' : 'Вітаю! Шукаю товар')}</section>
${hits.length ? `<section><h2 class="sec-h">${ru ? 'Популярное' : 'Популярне'}</h2>${carousel('c-cards', hits.map((p) => card(p, lang)).join(''))}</section>` : ''}` + footer(site, page);
}

module.exports = { oldOrderPage, reviewPage, orderLookupPage, simplePage, msgBtns, storeReviewsPage, productPage, categoryPage, articlePage, blogPage, staticPage, homePage, cartPage, thanksPage, notFound, card, esc, money, langPath, T };
