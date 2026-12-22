// Вигляд магазину фізичних товарів (Girl hour): шапка, картки, товар з варіантами обʼєму, кошик з доставкою, блог.
// Кольори й шрифти - з cfg.theme (брендбук), фон сторінки - свій для категорії (cfg.catalog[].bg).
const { J } = require('../db');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0₴';
const langPath = (p, lang) => (lang === 'ru' ? (p.startsWith('/ru/') ? p : '/ru' + p) : (p.startsWith('/ru/') ? p.slice(3) : p));
const tr = (o, lang) => (o ? (typeof o === 'string' ? o : o[lang] || o.uk || '') : '');
const t = (lang, uk, ru) => (lang === 'ru' ? ru : uk);
// Слово в *зірочках* - курсивом Instrument Serif
const accent = (s) => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

const ICON = {
  cart: '<path d="M3 4h2.4l2.2 10.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.5L21 8H6.3"/><circle cx="10" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  phone: '<path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z"/>',
  down: '<path d="m6 9 6 6 6-6"/>', right: '<path d="m9 6 6 6-6 6"/>', left: '<path d="m15 6-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/>',
  drop: '<path d="M12 3c3.5 4.5 6 7.7 6 11a6 6 0 0 1-12 0c0-3.3 2.5-6.5 6-11z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18v3H3zM12 9v11M12 9c-2-4-6-4-6-1.5S10 9 12 9zm0 0c2-4 6-4 6-1.5S14 9 12 9z"/>',
  ig: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1"/>',
  tg: '<path d="M21 4 3 11l6 2 2 6 3-4 5 4z"/><path d="m9 13 8-6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
};
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n] || ''}</svg>`;

// ---------- head ----------
function head(site, page, extra = '', bg = '') {
  const cfg = site.cfg, og = J(page.og, {}), alt = J(page.alternates, {});
  const abs = (p) => `https://${site.domain}${p}`;
  const th = cfg.theme || {};
  const ogImg = og['og:image'] || page.ogImage || (cfg.ogImage ? abs(cfg.ogImage) : '');
  return `<!DOCTYPE html>
<html lang="${page.lang === 'ru' ? 'ru' : 'uk'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title || page.h1 || site.name)}</title>
${page.description ? `<meta name="description" content="${esc(page.description)}">` : ''}
<meta name="robots" content="${esc(page.robots || 'index, follow')}">
${page.canonical !== '' ? `<link rel="canonical" href="${esc(page.canonical || abs(page.path))}">` : ''}
${Object.entries(alt).map(([l, h]) => `<link rel="alternate" hreflang="${esc(l)}" href="${esc(h)}">`).join('\n')}
${alt.uk ? `<link rel="alternate" hreflang="x-default" href="${esc(alt.uk)}">` : ''}
<meta property="og:type" content="${page.type === 'product' ? 'product' : 'website'}"><meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(og['og:title'] || page.h1 || page.title || site.name)}"><meta property="og:url" content="${esc(page.canonical || abs(page.path))}">
${ogImg ? `<meta property="og:image" content="${esc(ogImg)}">` : ''}
<link rel="icon" href="${esc(cfg.favicon || '/static/gh/favicon.ico')}"><link rel="apple-touch-icon" href="${esc(cfg.icon192 || cfg.favicon || '')}">
<meta name="theme-color" content="${esc(th.moss || '#4e7a2c')}">
${page.type === 'home' ? ld(orgLd(site, page)) : ''}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Manrope:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="/static/gh/gh.css?v=${site.v}">
<style>:root{${Object.entries(th).map(([k, v]) => `--${k}:${v}`).join(';')}${bg ? `;--page:${esc(bg)}` : ''}}</style>
${tags(cfg)}
${extra}
</head>`;
}
function orgLd(site, page) {
  const c = site.cfg.contacts || {}, d = `https://${site.domain}`;
  return [{ '@context': 'https://schema.org', '@type': 'OnlineStore', name: site.name, url: d + '/', logo: d + (site.cfg.logo || ''), email: c.email || undefined, telephone: /_/.test(c.phone || '') ? undefined : c.phone, sameAs: [c.instagram, c.telegram].filter((x) => x && !/_{3}/.test(x)) },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: d + (page.lang === 'ru' ? '/ru/' : '/'), potentialAction: { '@type': 'SearchAction', target: `${d}${page.lang === 'ru' ? '/ru' : ''}/search/?q={q}`, 'query-input': 'required name=q' } }];
}
// GA4 / Google Ads / Meta Pixel - коли ID задані в конфігу сайту
function tags(cfg) {
  const tg = cfg.tags || {};
  let s = '';
  const ids = [tg.ga4, tg.ads].filter(Boolean);
  if (ids.length) s += `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(ids[0])}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());${ids.map((i) => `gtag('config','${esc(i)}');`).join('')}</script>`;
  if (tg.metaPixel) s += `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${esc(tg.metaPixel)}');fbq('track','PageView');</script>`;
  return s;
}

// ---------- шапка й підвал ----------
// Пункти меню: {path} - посилання, {mega: 'catalog'|'needs'|'actives'} - випадне меню, {search: true} - поле пошуку
function navItem(site, m, lang) {
  if (m.search) return `<button type="button" class="nav-a" data-search>${ic('search')}${esc(tr(m, lang))}</button>`;
  if (m.mega) {
    const list = site.cfg[m.mega] || [];
    const cols = m.mega === 'catalog'
      ? list.map((c) => `<div class="mm-col"><a class="mm-h" href="${esc(langPath(c.path, lang))}">${esc(tr(c, lang))}</a>${(c.children || []).filter((k) => !k.hidden).map((k) => `<a href="${esc(langPath(k.path, lang))}">${esc(tr(k, lang))}</a>`).join('')}</div>`).join('')
      : `<div class="mm-list">${list.map((c) => `<a href="${esc(langPath(c.path, lang))}">${esc(tr(c, lang))}</a>`).join('')}</div>`;
    return `<div class="has-mm"><button type="button" class="nav-a" data-mm>${esc(tr(m, lang))}${ic('down')}</button><div class="mm"><div class="wrap mm-in${m.mega === 'catalog' ? '' : ' mm-s'}">${cols}</div></div></div>`;
  }
  return `<a class="nav-a" href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`;
}
function header(site, page) {
  const cfg = site.cfg, lang = page.lang, c = cfg.contacts || {};
  const home = lang === 'ru' ? '/ru/' : '/';
  const checkout = page.type === 'cart';
  const right = (cfg.navRight || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('');
  const langs = `<span class="langs"><a class="${lang === 'uk' ? 'on' : ''}" href="${esc(langPath(page.path, 'uk'))}">UA</a><a class="${lang === 'ru' ? 'on' : ''}" href="${esc(langPath(page.path, 'ru'))}">RU</a></span>`;
  return `<body class="gh t-${esc(page.type || 'page')}">
<div class="topbar"><div class="wrap"><p class="tb-msg">${esc(tr(cfg.topbar, lang))}</p></div></div>
<header class="hdr"><div class="wrap hdr-in">
<button type="button" class="burger" aria-label="menu" data-menu>${ic('menu')}</button>
<a class="logo" href="${home}"><img src="${esc(cfg.logo || '/static/gh/logo.png')}" alt="${esc(site.name)}" width="168" height="62"></a>
${checkout ? `<a class="back" href="${home}">${ic('left')}${t(lang, 'Повернутись до покупок', 'Вернуться к покупкам')}</a>` : `<nav class="nav">${(cfg.nav || []).map((m) => navItem(site, m, lang)).join('')}</nav>`}
<div class="hdr-r"><nav class="hdr-info">${right}</nav>${langs}<button type="button" class="m-search" aria-label="search" data-search>${ic('search')}</button><a class="cart-a" href="${lang === 'ru' ? '/ru' : ''}/cart/" aria-label="${t(lang, 'Кошик', 'Корзина')}">${ic('bag')}<b data-cart-n></b></a></div>
</div>
<div class="srch-p"><form class="wrap srch" action="${lang === 'ru' ? '/ru' : ''}/search/"><input name="q" placeholder="${t(lang, 'Бренд, засіб або актив: «скін», «ретинол»', 'Бренд, средство или актив: «скин», «ретинол»')}" aria-label="search" autocomplete="off"><button aria-label="search">${ic('search')}</button><div class="sugg" hidden></div></form></div>
</header>
<div class="drawer" data-drawer><div class="dr-b"><div class="dr-h"><b>${t(lang, 'Меню', 'Меню')}</b><button type="button" data-menu aria-label="close">${ic('close')}</button></div>
${[['catalog', t(lang, 'Каталог', 'Каталог')], ['needs', t(lang, 'Підбір за потребою', 'Подбор по потребности')], ['actives', t(lang, 'За активом', 'По активу')]].filter(([k]) => (cfg[k] || []).length).map(([k, n]) => `<details><summary>${esc(n)}${ic('down')}</summary>${(cfg[k] || []).map((c2) => `<a href="${esc(langPath(c2.path, lang))}">${esc(tr(c2, lang))}</a>`).join('')}</details>`).join('')}
<div class="dr-l">${(cfg.nav || []).filter((m) => m.path).concat(cfg.navRight || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('')}</div>
<div class="dr-f">${langs}${c.phone && !/_/.test(c.phone) ? `<a href="tel:${esc(c.phone.replace(/[^+\d]/g, ''))}">${ic('phone')}${esc(c.phone)}</a>` : ''}</div></div></div>
<main class="main">`;
}
function footer(site, page) {
  const cfg = site.cfg, lang = page.lang, c = cfg.contacts || {};
  const tel = (c.phone || '').replace(/[^+\d]/g, '');
  return `</main>
<footer class="ftr"><div class="wrap ftr-in">
<div class="f-a"><img src="${esc(cfg.logoLight || cfg.logo || '')}" alt="${esc(site.name)}" width="168" height="62" loading="lazy"><p>${esc(tr(cfg.footerText, lang))}</p>
<div class="f-soc">${c.instagram ? `<a href="${esc(c.instagram)}" aria-label="Instagram" rel="noopener" target="_blank">${ic('ig')}</a>` : ''}${c.telegram ? `<a href="${esc(c.telegram)}" aria-label="Telegram" rel="noopener" target="_blank">${ic('tg')}</a>` : ''}</div></div>
<div class="f-c"><b>${t(lang, 'Каталог', 'Каталог')}</b>${(cfg.catalog || []).slice(0, 9).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('')}</div>
<div class="f-c"><b>${t(lang, 'Підбір', 'Подбор')}</b>${(cfg.needs || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('')}</div>
<div class="f-c"><b>${t(lang, 'Покупцям', 'Покупателям')}</b>${(cfg.infoPages || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('')}${c.phone ? `<a href="tel:${esc(tel)}">${esc(c.phone)}</a>` : ''}${c.address ? `<span>${esc(tr(c.address, lang))}</span>` : ''}</div>
</div><div class="wrap f-copy">© ${new Date().getFullYear()} ${esc(site.name)}${cfg.legal ? ' · ' + esc(tr(cfg.legal, lang)) : ''}</div></footer>
<div class="toast" data-toast hidden></div>
<script>window.SHOP=${JSON.stringify({ lang, site: site.id, freeFrom: (cfg.goods || {}).freeFrom || 2000, pixel: !!(cfg.tags || {}).metaPixel }).replace(/</g, '\\u003c')}</script>
<script src="/static/gh/gh.js?v=${site.v}" defer></script>
${cfg.bodyEnd || ''}
</body></html>`;
}

function crumbs(page) {
  const b = J(page.breadcrumbs, []);
  if (!b.length) return '';
  return `<nav class="crumbs" aria-label="breadcrumbs">${b.map((c, i) => (i === b.length - 1 ? `<span>${esc(c.name)}</span>` : `<a href="${esc(c.url)}">${esc(c.name)}</a>`)).join(ic('right'))}</nav>
${ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: b.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.url })) })}`;
}
// фон сторінки: категорія або її найближчий предок з bg
function bgFor(tree, p) { let n = tree && tree[langPath(p || '', 'uk')]; while (n) { if (n.bg) return n.bg; n = n.parent && tree[n.parent]; } return ''; }

// ---------- картка товару ----------
// Стікери - лише статуси (не більше 2); знижка - закреслена ціна, «під замовлення» - рядок статусу
const STK = { 'перевірено на собі': 'ok', 'перевірено': 'ok', 'проверено на себе': 'ok', 'хіт': 'hit', 'хит': 'hit', 'новинка': 'new', new: 'new', 'набір': 'set', 'набор': 'set', 'міні': 'mini', 'мини': 'mini' };
const STK_T = { ok: ['Перевірено на собі', 'Проверено на себе'], hit: ['Хіт', 'Хит'], new: ['Новинка', 'Новинка'], set: ['Набір', 'Набор'], mini: ['Міні', 'Мини'] };
function stickers(p, lang) {
  const list = [...new Set(J(p.stickers, []).map((s) => STK[String(s).toLowerCase()]).filter(Boolean))].slice(0, 2);
  return list.length ? `<span class="stk">${list.map((k) => `<i class="s-${k}">${STK_T[k][lang === 'ru' ? 1 : 0]}</i>`).join('')}</span>` : '';
}
const placeholder = (p) => `<span class="ph"><span class="ph-b"><b>${esc(p.brand || '')}</b><em>${esc(String(p.name || '').replace(/^ДЕМО\s*·\s*/, '').split(/[,(]/)[0].slice(0, 34))}</em></span></span>`;
const statusLine = (p, X, lang) => (p.status === 'in' ? '' : `<span class="c-st st-${p.status}">${p.status === 'preorder' ? ic('clock') : ''}${esc(tr((X.statuses || {})[p.status], lang))}</span>`);
function card(p, lang, X = {}) {
  const imgs = J(p.images, []);
  const vols = (p.variants || []).length > 1 ? p.variants : [];
  const minP = vols.length ? Math.min(...vols.map((v) => v.price)) : p.price;
  return `<div class="card${p.status === 'out' ? ' out' : ''}">
<a class="c-img${imgs[1] ? ' two' : ''}" href="${esc(p.href || p.path)}">${stickers(p, lang)}${imgs[0] ? `<img loading="lazy" decoding="async" src="${esc(imgs[0])}" alt="${esc((p.brand ? p.brand + ' ' : '') + p.name)}" width="400" height="400">${imgs[1] ? `<img class="alt" loading="lazy" decoding="async" src="${esc(imgs[1])}" alt="" width="400" height="400">` : ''}` : placeholder(p)}</a>
<div class="c-b">${p.brand ? `<span class="c-br">${esc(p.brand)}</span>` : ''}<a class="c-t" href="${esc(p.href || p.path)}">${esc(p.name)}</a>
${p.tagline ? `<span class="c-for">${esc(p.tagline)}</span>` : ''}${statusLine(p, X, lang)}
<div class="c-f"><span class="c-p">${p.old_price && !vols.length ? `<s>${money(p.old_price)}</s>` : ''}<b>${vols.length ? t(lang, 'від ', 'от ') : ''}${money(minP)}</b><small>${esc(vols.length ? vols.map((v) => v.volume).filter(Boolean).join(' / ') : p.volume || '')}</small></span></div>
${p.status === 'out' ? `<span class="btn btn-k off">${t(lang, 'Очікується', 'Ожидается')}</span>` : vols.length ? `<a class="btn btn-k" href="${esc(p.href || p.path)}"><span>${t(lang, 'Обрати обʼєм', 'Выбрать объём')}</span>${ic('bag')}</a>` : `<button type="button" class="btn btn-k" data-add="${esc(p.sku)}" data-price="${p.price}" data-name="${esc((p.brand ? p.brand + ' ' : '') + p.name)}"><span>${t(lang, 'Додати в кошик', 'В корзину')}</span>${ic('bag')}</button>`}</div></div>`;
}
const grid = (list, lang, X, cls = '') => `<div class="grid ${cls}">${list.map((p) => card(p, lang, X)).join('')}</div>`;

// ---------- головна ----------
function homePage(site, page, x) {
  const lang = page.lang, cfg = site.cfg, H = cfg.home || {};
  const hero = H.hero || {};
  const cats = (cfg.catalog || []).filter((c) => !c.hidden);
  return head(site, page) + header(site, page) + `
<section class="wrap hero"><div class="hero-t"><span class="kick">${esc(tr(hero.kicker, lang))}</span><h1>${accent(tr(hero.title, lang) || page.h1)}</h1><p>${esc(tr(hero.text, lang))}</p>
<div class="hero-b">${(hero.buttons || []).map((b, i) => `<a class="btn${i ? ' btn-o' : ' btn-k'}" href="${esc(langPath(b.path, lang))}">${esc(tr(b, lang))}</a>`).join('')}</div></div>
<div class="hero-v"><span class="hv-c"><img src="${esc(cfg.logo || '')}" alt="" width="260" height="96"></span><span class="hv-d"></span></div></section>
${(cfg.needs || []).length ? `<section class="wrap sec"><h2 class="sec-h">${accent(t(lang, 'Підбір за *потребою*', 'Подбор по *потребности*'))}</h2><div class="need-g">${cfg.needs.map((n) => `<a href="${esc(langPath(n.path, lang))}"${n.bg ? ` style="background:${esc(n.bg)}"` : ''}><b>${esc(tr(n, lang))}</b>${ic('right')}</a>`).join('')}</div></section>` : ''}
${x.hits.length ? `<section class="wrap sec"><div class="sec-hr"><h2 class="sec-h">${accent(t(lang, '*Хіти* дівчат', '*Хиты* девушек'))}</h2><a class="more" href="${esc(langPath((cats[0] || {}).path || '/', lang))}">${t(lang, 'Увесь каталог', 'Весь каталог')} ${ic('right')}</a></div>${grid(x.hits, lang, x)}</section>` : ''}
<section class="wrap sec"><h2 class="sec-h">${accent(t(lang, 'Каталог за *типом*', 'Каталог по *типу*'))}</h2><div class="cat-row">${cats.map((c) => `<a class="cat-i" href="${esc(langPath(c.path, lang))}"${c.bg ? ` style="--cb:${esc(c.bg)}"` : ''}><span class="ci-c">${c.img ? `<img src="${esc(c.img)}" alt="" width="96" height="96" loading="lazy">` : `<span class="ci-l">${esc(tr(c, lang).slice(0, 1))}</span>`}</span><span>${esc(tr(c, lang))}</span></a>`).join('')}</div></section>
${(cfg.actives || []).length ? `<section class="wrap sec"><h2 class="sec-h">${accent(t(lang, 'Добірки за *активом*', 'Подборки по *активу*'))}</h2><div class="chips">${cfg.actives.map((a) => `<a href="${esc(langPath(a.path, lang))}">${esc(tr(a, lang))}</a>`).join('')}</div></section>` : ''}
${(H.tiles || []).length ? `<section class="wrap tiles">${H.tiles.map((b) => `<a class="tile tile-${esc(b.tone || 'ink')}" href="${esc(langPath(b.path, lang))}"><span class="kick">${esc(tr(b.kicker, lang))}</span><b>${accent(tr(b.title, lang))}</b><span class="tl-x">${esc(tr(b.text, lang))}</span><span class="tl-go">${t(lang, 'Дивитись', 'Смотреть')} ${ic('right')}</span></a>`).join('')}</section>` : ''}
${(H.adv || []).length ? `<section class="wrap adv">${H.adv.map((a) => `<div>${ic(a.icon || 'check')}<b>${esc(tr(a.title, lang))}</b><span>${esc(tr(a.text, lang))}</span></div>`).join('')}</section>` : ''}
${H.note ? `<section class="wrap note"><blockquote>${accent(tr(H.note.text, lang))}</blockquote><span>${esc(tr(H.note.by, lang))}</span></section>` : ''}
${page.body_html ? `<section class="wrap seo"><div class="text clip">${page.body_html}</div><button type="button" class="more" data-expand>${t(lang, 'Читати далі', 'Читать дальше')}</button></section>` : ''}` + footer(site, page);
}

// ---------- розділ / потреба / актив / бренд / пошук ----------
function qsWith(base, cur, patch) {
  const q = { ...cur, ...patch };
  const s = Object.entries(q).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return base + (s ? '?' + s : '');
}
const fString = (sel) => Object.entries(sel).filter(([, v]) => v.length).map(([k, v]) => `${k}:${v.join('|')}`).join(';');
function listPage(site, page, products, o) {
  const lang = page.lang;
  const base = o.base || page.path;
  const sel = o.sel || {};
  const cur = { f: fString(sel), price: o.price || '', sort: o.sort || '' };
  const T = o.tree || {};
  const node = T[langPath(base, 'uk')];
  const kids = node ? (node.children || []).filter((k) => !k.hidden) : [];
  const sibs = !kids.length && node && node.parent && T[node.parent] ? (T[node.parent].children || []).filter((k) => !k.hidden) : [];
  const chips = kids.length ? kids : sibs;
  const toggle = (k, v) => { const ns = { ...sel, [k]: (sel[k] || []).includes(v) ? sel[k].filter((x) => x !== v) : [...(sel[k] || []), v] }; return qsWith(base, cur, { f: fString(ns) }); };
  const active = Object.entries(sel).flatMap(([k, vs]) => vs.map((v) => [k, v]));
  const opts = [['', t(lang, 'Популярні', 'Популярные')], ['price_asc', t(lang, 'Дешевші', 'Дешевле')], ['price_desc', t(lang, 'Дорожчі', 'Дороже')], ['new', t(lang, 'Новинки', 'Новинки')]];
  const pager = o.pages > 1 ? `<nav class="pager">${Array.from({ length: o.pages }, (_, i) => i + 1).map((n) => (n === o.num ? `<b>${n}</b>` : `<a href="${esc(qsWith(n === 1 ? base : `${base}filter/page=${n}/`, cur, {}))}">${n}</a>`)).join('')}</nav>` : '';
  const filters = (o.facets || []).length ? `<aside class="flt" data-flt><div class="flt-h"><b>${t(lang, 'Фільтри', 'Фильтры')}</b><button type="button" data-flt-x aria-label="close">${ic('close')}</button></div>
${o.facets.map((f, i) => `<details${i < 3 ? ' open' : ''}><summary>${esc(f.key)}${ic('down')}</summary>${f.vals.map((v) => `<a class="fv${v.on ? ' on' : ''}" href="${esc(toggle(f.key, v.v))}" rel="nofollow"><i></i>${esc(v.v)}<small>${v.n}</small></a>`).join('')}</details>`).join('')}
<form class="fprice" method="get" action="${esc(base)}"><b>${t(lang, 'Ціна, ₴', 'Цена, ₴')}</b><div><input name="pmin" inputmode="numeric" placeholder="${t(lang, 'від', 'от')}" value="${esc((o.price || '').split('-')[0] || '')}"><input name="pmax" inputmode="numeric" placeholder="${t(lang, 'до', 'до')}" value="${esc((o.price || '').split('-')[1] || '')}"><button class="btn btn-s btn-k">OK</button></div></form></aside>` : '';
  return head(site, page, '', bgFor(T, base)) + header(site, page) + `
<section class="wrap cat-h">${crumbs(page)}<h1>${accent(page.h1)}</h1>${o.intro ? `<p class="intro">${o.intro}</p>` : ''}
${chips.length ? `<nav class="subc">${chips.map((k) => `<a class="${langPath(k.path, 'uk') === langPath(base, 'uk') ? 'on' : ''}" href="${esc(langPath(k.path, lang))}">${esc(tr(k, lang))}</a>`).join('')}</nav>` : ''}</section>
<section class="wrap cat-b${filters ? ' has-f' : ''}">${filters}<div class="cat-l">
<div class="bar">${o.total !== undefined ? `<span class="cnt">${o.total} ${t(lang, 'товарів', 'товаров')}</span>` : ''}${filters ? `<button type="button" class="btn btn-o btn-s m-flt" data-flt-o>${t(lang, 'Фільтри', 'Фильтры')}${active.length ? ` · ${active.length}` : ''}</button>` : ''}${active.map(([k, v]) => `<a class="act" href="${esc(toggle(k, v))}" rel="nofollow">${esc(v)} ${ic('close')}</a>`).join('')}${active.length || o.price ? `<a class="act clr" href="${esc(base)}">${t(lang, 'Скинути', 'Сбросить')}</a>` : ''}
${page.type !== 'search' && products.length > 1 ? `<label class="sort"><select data-sort aria-label="sort">${opts.map(([v, n]) => `<option value="${v}"${v === (o.sort || '') ? ' selected' : ''}>${n}</option>`).join('')}</select>${ic('down')}</label>` : ''}</div>
${products.length ? grid(products, lang, o) : `<div class="empty"><p>${page.type === 'search' ? t(lang, 'Нічого не знайшли. Спробуйте назву бренду або активу, наприклад «ретинол».', 'Ничего не нашли. Попробуйте название бренда или актива, например «ретинол».') : t(lang, 'Тут скоро зʼявляться засоби. Поки загляньте в інші розділи.', 'Здесь скоро появятся средства. Пока загляните в другие разделы.')}</p></div>`}
${pager}</div></section>
${page.body_html ? `<section class="wrap seo"><div class="text clip">${page.body_html}</div><button type="button" class="more" data-expand>${t(lang, 'Читати далі', 'Читать дальше')}</button></section>` : ''}` + footer(site, page);
}
function brandsPage(site, page, brands) {
  const lang = page.lang;
  const letters = {};
  for (const b of brands) { const L = String(b.d.brand || b.h1)[0].toUpperCase(); (letters[L] = letters[L] || []).push(b); }
  return head(site, page) + header(site, page) + `<section class="wrap cat-h">${crumbs(page)}<h1>${accent(page.h1)}</h1></section>
<section class="wrap brands">${Object.entries(letters).map(([L, list]) => `<div class="br-g"><h2>${esc(L)}</h2><div class="br-l">${list.map((b) => `<a href="${esc(b.path)}"><b>${esc(b.d.brand || b.h1)}</b><small>${b.n ? b.n + ' ' + t(lang, 'засобів', 'средств') : t(lang, 'скоро', 'скоро')}</small></a>`).join('')}</div></div>`).join('')}</section>` + footer(site, page);
}

// ---------- товар ----------
function productPage(site, page, prod, x) {
  const lang = page.lang, d = J(page.data, {});
  const imgs = J(prod.images, []);
  const abs = (u) => (u && u.startsWith('/') ? `https://${site.domain}${u}` : u);
  const G = x.G || {};
  const canBuy = prod.status !== 'out';
  const rating = x.reviews.length ? (x.reviews.reduce((a, r) => a + (r.rating || 5), 0) / x.reviews.length).toFixed(1) : null;
  const attrs = Object.entries(prod.attrs || {});
  const faq = d.faq || [];
  const offer = (v) => ({ '@type': 'Offer', sku: v.sku, price: v.price, priceCurrency: 'UAH', availability: `https://schema.org/${v.status === 'in' ? 'InStock' : v.status === 'preorder' ? 'BackOrder' : 'OutOfStock'}`, url: abs(v.href), itemCondition: 'https://schema.org/NewCondition',
    shippingDetails: { '@type': 'OfferShippingDetails', shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'UA' }, shippingRate: { '@type': 'MonetaryAmount', value: v.price >= (G.freeFrom || 2000) ? 0 : 80, currency: 'UAH' }, deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: v.status === 'preorder' ? 3 : 1, unitCode: 'DAY' }, transitTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 3, unitCode: 'DAY' } } },
    hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', applicableCountry: 'UA', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 14, returnMethod: 'https://schema.org/ReturnByMail', returnFees: 'https://schema.org/ReturnShippingFees' } });
  const productLd = {
    '@context': 'https://schema.org', '@type': 'Product', name: page.h1, sku: prod.sku, image: imgs.map(abs), description: page.description || undefined,
    ...(prod.brand ? { brand: { '@type': 'Brand', name: prod.brand } } : {}), ...(prod.barcode ? { gtin: prod.barcode } : {}),
    offers: x.variants.length > 1 ? x.variants.map(offer) : offer(prod),
    ...(rating ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: rating, reviewCount: x.reviews.length }, review: x.reviews.slice(0, 5).map((r) => ({ '@type': 'Review', author: { '@type': 'Person', name: r.author || '-' }, reviewRating: { '@type': 'Rating', ratingValue: r.rating || 5 }, reviewBody: r.text })) } : {}),
  };
  const ship = (site.cfg.productShip || {})[lang] || (site.cfg.productShip || {}).uk || [];
  // опис - вкладки за заголовками h2 (Опис / Як використовувати / Склад)
  const parts = String(page.body_html || '').split(/(?=<h2[^>]*>)/i).filter((s) => s.trim());
  const tabs = parts.map((h, i) => { const m = h.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i); return { title: m ? m[1].replace(/<[^>]+>/g, '') : t(lang, 'Опис', 'Описание'), html: m ? h.replace(m[0], '') : h, i }; });
  if (faq.length) tabs.push({ title: 'FAQ', html: `<div class="faq">${faq.map((f) => `<details><summary>${esc(f.q)}${ic('down')}</summary><div>${f.a}</div></details>`).join('')}</div>`, i: tabs.length });
  const my = d.myReview && (d.myReview[lang] || d.myReview.uk);
  return head(site, page, ld(productLd) + (faq.length ? ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: String(f.a).replace(/<[^>]+>/g, '') } })) }) : ''), bgFor(x.tree, prod.category_path)) + header(site, page) + `
<div class="wrap pp-top">${crumbs(page)}</div>
<div class="wrap pp">
<section class="pp-g">${stickers(prod, lang)}<div class="pp-main" data-swipe>${imgs.length ? imgs.map((u, i) => `<img src="${esc(u)}" alt="${esc(page.h1)}${i ? ' ' + (i + 1) : ''}" width="700" height="700"${i ? ' loading="lazy"' : ' fetchpriority="high"'}>`).join('') : placeholder(prod)}</div>
${imgs.length > 1 ? `<div class="pp-th">${imgs.map((u, i) => `<button type="button" class="${i ? '' : 'on'}" data-img="${i}"><img src="${esc(u)}" alt="" width="72" height="72" loading="lazy"></button>`).join('')}</div>` : ''}</section>
<section class="pp-i">
${prod.brand ? `<a class="pp-br" href="${esc(x.brandPath || '#')}">${esc(prod.brand)}</a>` : ''}<h1>${esc(prod.name)}</h1>
${prod.tagline ? `<p class="pp-for">${esc(prod.tagline)}</p>` : ''}
<div class="pp-m"><span class="st st-${prod.status}">${prod.status === 'preorder' ? ic('clock') : ''}${esc(tr(x.statuses[prod.status], lang))}</span>${rating ? `<a href="#reviews">★ ${rating} · ${x.reviews.length}</a>` : ''}<span class="muted">${t(lang, 'Артикул', 'Артикул')}: ${esc(prod.sku)}</span></div>
${x.variants.length > 1 ? `<div class="vars"><span>${t(lang, 'Обʼєм', 'Объём')}</span>${x.variants.map((v) => `<a class="${v.sku === prod.sku ? 'on' : ''}${v.status === 'out' ? ' off' : ''}" href="${esc(v.href)}" rel="nofollow" data-var>${esc(v.volume || v.sku)}<small>${money(v.price)}</small></a>`).join('')}</div>` : ''}
<div class="pp-p">${prod.old_price ? `<s>${money(prod.old_price)}</s>` : ''}<b>${money(prod.price)}</b>${prod.volume ? `<span>${esc(prod.volume)}</span>` : ''}</div>
${canBuy ? `<div class="pp-buy"><div class="qty"><button type="button" data-q="-1" aria-label="-">−</button><input value="1" inputmode="numeric" data-qty aria-label="qty"><button type="button" data-q="1" aria-label="+">+</button></div><button type="button" class="btn btn-k btn-l" data-add="${esc(prod.sku)}" data-with-qty data-price="${prod.price}" data-name="${esc(page.h1)}"><span>${t(lang, 'Додати в кошик', 'В корзину')}</span>${ic('bag')}</button></div>
${prod.status === 'in' && prod.stock != null && prod.stock <= 3 ? `<p class="pp-low">${t(lang, `Залишилось ${prod.stock} шт.`, `Осталось ${prod.stock} шт.`)}</p>` : ''}` : `<p class="muted">${t(lang, 'Засіб уже в дорозі. Напишіть нам, і ми повідомимо, щойно він зʼявиться.', 'Средство уже в пути. Напишите нам, и мы сообщим, как только оно появится.')}</p>`}
<div class="free-p" data-free-p><span>${t(lang, 'Безкоштовна доставка від', 'Бесплатная доставка от')} ${money(G.freeFrom || 2000)}</span></div>
${ship.length ? `<ul class="pp-ship">${ship.map((s) => `<li>${s}</li>`).join('')}</ul>` : ''}
${attrs.length ? `<div class="pp-a"><h2>${t(lang, 'Характеристики', 'Характеристики')}</h2><dl>${attrs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc([].concat(v).join(', '))}</dd>`).join('')}</dl></div>` : ''}
</section></div>
${my ? `<section class="wrap my"><span class="kick">${t(lang, 'Мій відгук', 'Мой отзыв')}</span><blockquote>${my}</blockquote><span>${esc(tr(site.cfg.founder, lang) || 'Олена')}</span></section>` : ''}
${tabs.length ? `<section class="wrap pp-d"><div class="tabs">${tabs.map((tb) => `<input type="radio" name="pt" id="pt${tb.i}"${tb.i ? '' : ' checked'}><label for="pt${tb.i}">${esc(tb.title)}</label>`).join('')}${tabs.map((tb) => `<div class="tab text">${tb.html}</div>`).join('')}</div></section>` : ''}
<section class="wrap pp-r" id="reviews"><h2>${t(lang, 'Відгуки', 'Отзывы')} <small>${x.reviews.length || ''}</small></h2>${x.reviews.length ? x.reviews.map((r) => `<div class="rv"><b>${esc(r.author || '')}</b><span class="rv-s">${'★'.repeat(r.rating || 5)}</span><p>${esc(r.text || '')}</p></div>`).join('') : `<p class="muted">${t(lang, 'Ще немає відгуків. Будьте першою!', 'Ещё нет отзывов. Будьте первой!')}</p>`}
<details class="rv-f"><summary class="btn btn-o btn-s">${t(lang, 'Написати відгук', 'Написать отзыв')}</summary><form data-review="${esc(prod.sku)}"><div class="stars" data-stars>${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-r="${n}" class="on" aria-label="${n}">★</button>`).join('')}</div><input name="author" required placeholder="${t(lang, 'Імʼя', 'Имя')}" aria-label="name"><textarea name="text" rows="3" required placeholder="${t(lang, 'Як вам засіб?', 'Как вам средство?')}" aria-label="text"></textarea><button class="btn btn-k btn-s">${t(lang, 'Надіслати', 'Отправить')}</button><p class="muted small">${t(lang, 'Відгук зʼявиться після перевірки.', 'Отзыв появится после проверки.')}</p></form></details></section>
${x.related.length ? `<section class="wrap sec"><h2 class="sec-h">${accent(t(lang, 'Схожі *засоби*', 'Похожие *средства*'))}</h2>${grid(x.related.slice(0, 8), lang, x)}</section>` : ''}
${canBuy ? `<div class="m-buy"><b>${money(prod.price)}</b><button type="button" class="btn btn-k" data-add="${esc(prod.sku)}" data-with-qty data-price="${prod.price}" data-name="${esc(page.h1)}"><span>${t(lang, 'Додати в кошик', 'В корзину')}</span>${ic('bag')}</button></div>` : ''}
<script>window.SHOP_PRODUCT=${JSON.stringify({ sku: prod.sku, name: page.h1, price: prod.price }).replace(/</g, '\\u003c')}</script>` + footer(site, page);
}

// ---------- блог ----------
function blogPage(site, page, arts) {
  const lang = page.lang;
  return head(site, page) + header(site, page) + `<section class="wrap cat-h">${crumbs(page)}<h1>${accent(page.h1)}</h1></section>
<section class="wrap posts">${arts.length ? arts.map((a) => { const d = J(a.data, {}); return `<a class="post" href="${esc(a.path)}">${d.cover ? `<img src="${esc(d.cover)}" alt="" width="600" height="400" loading="lazy">` : '<span class="post-ph"></span>'}<span class="post-d">${esc(d.date || '')}</span><b>${esc(a.h1)}</b>${a.description ? `<span>${esc(a.description)}</span>` : ''}</a>`; }).join('') : `<p class="muted">${t(lang, 'Перші статті вже пишемо.', 'Первые статьи уже пишем.')}</p>`}</section>` + footer(site, page);
}
function articlePage(site, page, products, X) {
  const d = J(page.data, {});
  return head(site, page, ld({ '@context': 'https://schema.org', '@type': 'Article', headline: page.h1, datePublished: d.date, author: { '@type': 'Person', name: tr(site.cfg.founder, page.lang) || site.name }, image: d.cover ? `https://${site.domain}${d.cover}` : undefined })) + header(site, page) + `
<article class="wrap static art">${crumbs(page)}<h1>${accent(page.h1)}</h1>${d.cover ? `<img class="cover" src="${esc(d.cover)}" alt="">` : ''}<div class="text">${page.body_html || ''}</div></article>
${products.length ? `<section class="wrap sec"><h2 class="sec-h">${accent(t(page.lang, 'Засоби *зі статті*', 'Средства *из статьи*'))}</h2>${grid(products, page.lang, X)}</section>` : ''}` + footer(site, page);
}

// ---------- кошик і оформлення ----------
function cartPage(site, page, G) {
  const lang = page.lang;
  const M = G.methods.map((m) => [m, m === 'pickup' ? tr(G.pickup, lang) : tr(G.SHIP_T[m], lang)]);
  const skin = (site.cfg.samples || {})[lang] || (site.cfg.samples || {}).uk || [];
  return head(site, { ...page, robots: 'noindex, nofollow' }) + header(site, page) + `
<div class="wrap co"><h1>${t(lang, 'Оформлення замовлення', 'Оформление заказа')}</h1>
<div class="co-g"><form id="co" class="co-f" novalidate hidden>
<fieldset><legend>${t(lang, 'Отримувач', 'Получатель')}</legend>
<div class="row2"><label>${t(lang, 'Прізвище', 'Фамилия')}<input name="last" required autocomplete="family-name"></label><label>${t(lang, 'Імʼя', 'Имя')}<input name="first" required autocomplete="given-name"></label></div>
<div class="row2"><label>${t(lang, 'Телефон', 'Телефон')}<span class="tel"><i>+380</i><input name="phone" type="tel" required inputmode="tel" autocomplete="tel-national" placeholder="50 123 4567"></span></label><label>E-mail <small>${t(lang, '(необовʼязково)', '(необязательно)')}</small><input name="email" type="email" autocomplete="email" inputmode="email"></label></div>
<label class="chk"><input type="checkbox" name="noCall"> ${t(lang, 'Не телефонувати для підтвердження, напишіть у месенджер', 'Не звонить для подтверждения, напишите в мессенджер')}</label></fieldset>
<fieldset><legend>${t(lang, 'Доставка', 'Доставка')}</legend><div class="opts">${M.map(([v, n], i) => `<label class="opt"><input type="radio" name="method" value="${v}"${i ? '' : ' checked'}><span><b>${esc(n)}</b><small>${v === 'pickup' ? esc(tr(site.cfg.pickupInfo, lang)) : v === 'np_courier' ? t(lang, 'До дверей', 'До двери') : t(lang, '1-2 дні', '1-2 дня')}</small></span></label>`).join('')}</div>
<div class="np" data-np><label>${t(lang, 'Місто', 'Город')}<span class="ac"><input name="city" autocomplete="off" placeholder="${t(lang, 'Почніть вводити назву', 'Начните вводить название')}" data-city><input type="hidden" name="cityRef"><span class="ac-l" hidden></span></span></label>
<label data-wh-l>${t(lang, 'Відділення', 'Отделение')}<span class="ac"><input name="wh" autocomplete="off" placeholder="${t(lang, 'Номер або адреса', 'Номер или адрес')}" data-wh><input type="hidden" name="whRef"><span class="ac-l" hidden></span></span></label>
<label data-addr hidden>${t(lang, 'Адреса', 'Адрес')}<input name="address" placeholder="${t(lang, 'Вулиця, будинок, квартира', 'Улица, дом, квартира')}"></label></div></fieldset>
<fieldset><legend>${t(lang, 'Оплата', 'Оплата')}</legend><div class="opts">
<label class="opt"><input type="radio" name="pay" value="cod" checked><span><b>${t(lang, 'При отриманні', 'При получении')}</b><small>${t(lang, 'Готівкою або карткою у відділенні, без передоплати', 'Наличными или картой в отделении, без предоплаты')}</small></span></label>
${G.canMono ? `<label class="opt"><input type="radio" name="pay" value="mono"><span><b>${t(lang, 'Карткою онлайн', 'Картой онлайн')}</b><small>Apple Pay, Google Pay, Visa, Mastercard</small></span></label>` : ''}</div></fieldset>
${G.samples && skin.length ? `<fieldset class="smp"><legend>${t(lang, 'Пробники під тебе', 'Пробники под тебя')}</legend><p class="muted">${esc(tr(site.cfg.samplesText, lang))}</p><div class="chips" data-skin>${skin.map((s) => `<button type="button" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div></fieldset>` : ''}
<details class="com"><summary>${t(lang, 'Додати коментар', 'Добавить комментарий')}</summary><textarea name="comment" rows="2" aria-label="comment"></textarea></details>
<label class="chk"><input type="checkbox" name="news"> ${esc(tr(site.cfg.newsConsent, lang) || t(lang, 'Хочу отримувати новинки й знижки', 'Хочу получать новинки и скидки'))}</label>
<button class="btn btn-k btn-l btn-w" type="submit">${t(lang, 'Підтвердити замовлення', 'Подтвердить заказ')}</button><p class="err" hidden></p>
<p class="muted small">${t(lang, 'Натискаючи кнопку, ви погоджуєтесь з', 'Нажимая кнопку, вы соглашаетесь с')} <a href="${esc(langPath(site.cfg.ofertaPath || '/oferta/', lang))}">${t(lang, 'умовами оферти', 'условиями оферты')}</a>.</p>
</form>
<aside class="co-s"><div class="co-box"><h2>${t(lang, 'Ваше замовлення', 'Ваш заказ')}</h2><div id="lines" data-empty="${esc(t(lang, 'Кошик порожній', 'Корзина пуста'))}"></div>
<div class="free" data-free hidden><span></span><i><b></b></i></div>
<details class="promo"><summary>${t(lang, 'Є промокод?', 'Есть промокод?')}</summary><div><input name="promo" form="co" autocomplete="off" aria-label="promo"><button type="button" class="btn btn-s btn-o" data-promo>OK</button></div></details>
<dl class="sum"><dt>${t(lang, 'Товари', 'Товары')}</dt><dd data-s="sum"></dd><dt data-dl>${t(lang, 'Знижка', 'Скидка')}</dt><dd data-s="discount"></dd><dt>${t(lang, 'Доставка', 'Доставка')}</dt><dd data-s="ship"></dd><dt class="tot">${t(lang, 'Разом', 'Итого')}</dt><dd class="tot" data-s="total"></dd></dl></div></aside></div>
${G.extra.length ? `<section class="sec co-x" data-cx hidden><h2 class="sec-h">${accent(t(lang, 'Додай до *безкоштовної* доставки', 'Добавь до *бесплатной* доставки'))}</h2>${grid(G.extra, lang, G, 'g-s')}</section>` : ''}
</div>` + footer(site, page);
}

function thanksPage(site, page, o, M) {
  const lang = page.lang, items = J(o.items, []), s = J(o.ship, {});
  const paid = ['paid', 'confirmed', 'shipped', 'delivered'].includes(o.status);
  const wait = o.status === 'awaiting_payment';
  const where = s.method === 'pickup' ? tr(site.cfg.pickupInfo, lang) : [s.city, s.wh || s.address].filter(Boolean).join(', ');
  const pre = items.some((i) => i.preorder && (i.fromStock || 0) < i.qty);
  return head(site, { ...page, robots: 'noindex, nofollow' }) + header(site, page) + `
<section class="wrap ty"><span class="ty-i">${ic('check')}</span><h1>${accent(t(lang, '*Дякуємо*, замовлення прийнято!', '*Спасибо*, заказ принят!'))}</h1>
<p class="ty-n">${t(lang, 'Замовлення', 'Заказ')} №${o.number}</p>
${wait ? `<div class="ty-w"><p>${t(lang, 'Замовлення чекає на оплату. Якщо ви вже оплатили, сторінка оновиться за хвилину.', 'Заказ ждёт оплаты. Если вы уже оплатили, страница обновится через минуту.')}</p><button type="button" class="btn btn-k" data-repay="${o.number}/${esc(o.token)}">${t(lang, 'Оплатити карткою', 'Оплатить картой')}</button></div>` : `<p>${paid ? t(lang, 'Оплату отримано. ', 'Оплата получена. ') : ''}${J(o.extra, {}).noCall ? t(lang, 'Ми напишемо вам у месенджер, коли відправимо посилку.', 'Мы напишем вам в мессенджер, когда отправим посылку.') : t(lang, 'Ми зателефонуємо або напишемо, щоб підтвердити замовлення.', 'Мы позвоним или напишем, чтобы подтвердить заказ.')} ${pre ? t(lang, 'Частину засобів веземо під замовлення: відправимо за 2-3 дні.', 'Часть средств везём под заказ: отправим через 2-3 дня.') : ''}</p>`}
<div class="ty-box"><dl><dt>${t(lang, 'Отримувач', 'Получатель')}</dt><dd>${esc(o.name)}, ${esc(o.phone)}</dd><dt>${t(lang, 'Доставка', 'Доставка')}</dt><dd>${esc(tr(M.SHIP_T[s.method], lang))}${where ? ': ' + esc(where) : ''}</dd><dt>${t(lang, 'Оплата', 'Оплата')}</dt><dd>${esc(tr(M.PAY_T[o.payment_method], lang))}</dd>${o.ttn ? `<dt>ТТН</dt><dd>${esc(o.ttn)}</dd>` : ''}</dl>
<table>${items.map((i) => `<tr><td>${i.brand ? `<small>${esc(i.brand)}</small><br>` : ''}${esc(i.title)}${i.volume ? ', ' + esc(i.volume) : ''}${i.qty > 1 ? ` × ${i.qty}` : ''}</td><td>${i.gift ? '🎁 ' + t(lang, 'подарунок', 'подарок') : money(i.price * i.qty)}</td></tr>`).join('')}
${o.discount ? `<tr><td>${t(lang, 'Знижка', 'Скидка')} ${esc(o.promo_code || '')}</td><td>−${money(o.discount)}</td></tr>` : ''}<tr><td>${t(lang, 'Доставка', 'Доставка')}</td><td>${s.cost === 0 ? t(lang, 'безкоштовно', 'бесплатно') : t(lang, 'за тарифами перевізника', 'по тарифам перевозчика')}</td></tr>
<tr class="tot"><td>${t(lang, 'Разом', 'Итого')}</td><td>${money(o.amount)}</td></tr></table></div>
<a class="btn btn-o" href="${lang === 'ru' ? '/ru/' : '/'}">${t(lang, 'Повернутись до покупок', 'Вернуться к покупкам')}</a></section>
<script>window.SHOP_ORDER=${JSON.stringify({ number: o.number, amount: o.amount, items: items.filter((i) => !i.gift).map((i) => ({ id: i.article, quantity: i.qty, item_price: i.price })) }).replace(/</g, '\\u003c')}</script>` + footer(site, page);
}

function staticPage(site, page) {
  return head(site, page) + header(site, page) + `<section class="wrap static">${crumbs(page)}<h1>${accent(page.h1)}</h1><div class="text">${page.body_html || ''}</div></section>` + footer(site, page);
}
function notFound(site, lang, hits = []) {
  const page = { lang, path: lang === 'ru' ? '/ru/' : '/', title: t(lang, 'Сторінку не знайдено', 'Страница не найдена'), robots: 'noindex, follow', canonical: '', type: '404' };
  return head(site, page) + header(site, page) + `<section class="wrap static nf"><h1>${accent(t(lang, 'Такої сторінки *немає*', 'Такой страницы *нет*'))}</h1><p>${t(lang, 'Можливо, засіб перейменували. Подивіться хіти або скористайтесь пошуком.', 'Возможно, средство переименовали. Посмотрите хиты или воспользуйтесь поиском.')}</p><a class="btn btn-k" href="${page.path}">${t(lang, 'На головну', 'На главную')}</a></section>
${hits.length ? `<section class="wrap sec">${grid(hits, lang, { statuses: {} })}</section>` : ''}` + footer(site, page);
}

module.exports = { homePage, listPage, brandsPage, productPage, blogPage, articlePage, cartPage, thanksPage, staticPage, notFound, card, esc, money, langPath };
