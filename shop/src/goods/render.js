// Вигляд магазину фізичних товарів (Girl hour): власні шапка, картки, кошик з доставкою.
// Кольори й шрифти - з cfg.theme сайту (брендбук), тексти - з cfg і сторінок у базі.
const { J } = require('../db');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0₴';
const langPath = (p, lang) => (lang === 'ru' ? (p.startsWith('/ru/') ? p : '/ru' + p) : (p.startsWith('/ru/') ? p.slice(3) : p));
const tr = (o, lang) => (o ? o[lang] || o.uk || '' : '');
const t = (lang, uk, ru) => (lang === 'ru' ? ru : uk);
// Слово в *зірочках* - курсивом Instrument Serif, як «момент» у макеті
const accent = (s) => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');

const ICON = {
  cart: '<path d="M3 4h2.4l2.2 10.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.5L21 8H6.3"/><circle cx="10" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  phone: '<path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z"/>',
  down: '<path d="m6 9 6 6 6-6"/>', right: '<path d="m9 6 6 6-6 6"/>', left: '<path d="m15 6-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18v3H3zM12 9v11M12 9c-2-4-6-4-6-1.5S10 9 12 9zm0 0c2-4 6-4 6-1.5S14 9 12 9z"/>',
  drop: '<path d="M12 3c3.5 4.5 6 7.7 6 11a6 6 0 0 1-12 0c0-3.3 2.5-6.5 6-11z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  ig: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1"/>',
  tg: '<path d="M21 4 3 11l6 2 2 6 3-4 5 4z"/><path d="m9 13 8-6"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>',
};
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n] || ''}</svg>`;

// ---------- head ----------
function head(site, page, extra = '') {
  const cfg = site.cfg, og = J(page.og, {}), alt = J(page.alternates, {});
  const abs = (p) => `https://${site.domain}${p}`;
  const th = cfg.theme || {};
  const ogImg = og['og:image'] || (cfg.ogImage ? abs(cfg.ogImage) : '');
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
${page.type === 'home' ? `<script type="application/ld+json">${JSON.stringify(orgLd(site, page)).replace(/</g, '\\u003c')}</script>` : ''}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Manrope:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="/static/gh/gh.css?v=${site.v}">
${Object.keys(th).length ? `<style>:root{${Object.entries(th).map(([k, v]) => `--${k}:${v}`).join(';')}}</style>` : ''}
${tags(cfg)}
${extra}
</head>`;
}
function orgLd(site, page) {
  const c = site.cfg.contacts || {}, d = `https://${site.domain}`;
  return [{ '@context': 'https://schema.org', '@type': 'OnlineStore', name: site.name, url: d + '/', logo: d + (site.cfg.logo || ''), email: c.email || undefined, telephone: c.phone || undefined, sameAs: [c.instagram, c.telegram].filter((x) => x && !/_{3}/.test(x)) },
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
function megaMenu(site, lang) {
  return (site.cfg.catalog || []).map((c) => `<div class="mm-col"><a class="mm-h" href="${esc(langPath(c.path, lang))}">${esc(tr(c, lang))}</a>${(c.children || []).filter((k) => !k.hidden).map((k) => `<a href="${esc(langPath(k.path, lang))}">${esc(tr(k, lang))}</a>`).join('')}</div>`).join('');
}
function header(site, page) {
  const cfg = site.cfg, lang = page.lang, c = cfg.contacts || {};
  const home = lang === 'ru' ? '/ru/' : '/';
  const tel = (c.phone || '').replace(/[^+\d]/g, '');
  const nav = (cfg.nav || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('');
  const info = (cfg.navRight || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('');
  const checkout = page.type === 'cart';
  return `<body class="gh t-${esc(page.type || 'page')}">
<div class="topbar"><div class="wrap tb-in"><p class="tb-msg">${esc(tr(cfg.topbar, lang))}</p><div class="tb-r"><span class="langs"><a class="${lang === 'uk' ? 'on' : ''}" href="${esc(langPath(page.path, 'uk'))}">Укр</a><a class="${lang === 'ru' ? 'on' : ''}" href="${esc(langPath(page.path, 'ru'))}">Рус</a></span></div></div></div>
<header class="hdr"><div class="wrap hdr-in">
<button type="button" class="burger" aria-label="menu" data-menu>${ic('menu')}</button>
<div class="hdr-l">${c.phone ? `<a class="hdr-ph" href="tel:${esc(tel)}">${ic('phone')}<span>${esc(c.phone)}</span></a>` : ''}${checkout ? `<a class="back" href="${home}">${ic('left')}${t(lang, 'Повернутись до покупок', 'Вернуться к покупкам')}</a>` : ''}</div>
<a class="logo" href="${home}"><img src="${esc(cfg.logo || '/static/gh/logo.png')}" alt="${esc(site.name)}" width="168" height="62"></a>
<div class="hdr-r"><button type="button" class="m-search" aria-label="search" data-search>${ic('search')}</button><a class="cart-a" href="${lang === 'ru' ? '/ru' : ''}/cart/">${ic('cart')}<b data-cart-n></b><span>${t(lang, 'Мій кошик', 'Моя корзина')}</span></a></div>
</div>
${checkout ? '' : `<nav class="nav"><div class="wrap nav-in"><div class="nav-c"><div class="has-mm"><button type="button" class="nav-cat" data-mm>${t(lang, 'Каталог', 'Каталог')}${ic('down')}</button><div class="mm"><div class="wrap mm-in">${megaMenu(site, lang)}</div></div></div>${nav}
<form class="srch" action="${lang === 'ru' ? '/ru' : ''}/search/"><input name="q" placeholder="${t(lang, 'Пошук: бренд, засіб, компонент', 'Поиск: бренд, средство, компонент')}" aria-label="search" autocomplete="off"><button aria-label="search">${ic('search')}</button></form></div>
<div class="nav-r">${info}</div></div></nav>`}
</header>
<div class="drawer" data-drawer><div class="dr-b"><div class="dr-h"><b>${t(lang, 'Меню', 'Меню')}</b><button type="button" data-menu aria-label="close">${ic('close')}</button></div>
${(cfg.catalog || []).map((c2) => `<details><summary>${esc(tr(c2, lang))}${ic('down')}</summary><a href="${esc(langPath(c2.path, lang))}">${t(lang, 'Усе', 'Все')}: ${esc(tr(c2, lang))}</a>${(c2.children || []).filter((k) => !k.hidden).map((k) => `<a href="${esc(langPath(k.path, lang))}">${esc(tr(k, lang))}</a>`).join('')}</details>`).join('')}
<div class="dr-l">${(cfg.nav || []).concat(cfg.navRight || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('')}</div>
${c.phone ? `<a class="dr-ph" href="tel:${esc(tel)}">${ic('phone')}${esc(c.phone)}</a>` : ''}</div></div>
<main class="main">`;
}
function footer(site, page) {
  const cfg = site.cfg, lang = page.lang, c = cfg.contacts || {};
  const tel = (c.phone || '').replace(/[^+\d]/g, '');
  return `</main>
<footer class="ftr"><div class="wrap ftr-in">
<div class="f-a"><img src="${esc(cfg.logoLight || cfg.logo || '')}" alt="${esc(site.name)}" width="168" height="62" loading="lazy"><p>${esc(tr(cfg.footerText, lang))}</p>
<div class="f-soc">${c.instagram ? `<a href="${esc(c.instagram)}" aria-label="Instagram" rel="noopener" target="_blank">${ic('ig')}</a>` : ''}${c.telegram ? `<a href="${esc(c.telegram)}" aria-label="Telegram" rel="noopener" target="_blank">${ic('tg')}</a>` : ''}</div></div>
<div class="f-c"><b>${t(lang, 'Каталог', 'Каталог')}</b>${(cfg.catalog || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('')}</div>
<div class="f-c"><b>${t(lang, 'Покупцям', 'Покупателям')}</b>${(cfg.infoPages || []).map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('')}</div>
<div class="f-c"><b>${t(lang, 'Контакти', 'Контакты')}</b>${c.phone ? `<a href="tel:${esc(tel)}">${esc(c.phone)}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}${c.address ? `<span>${esc(tr(c.address, lang))}</span>` : ''}${c.hours ? `<span>${esc(tr(c.hours, lang))}</span>` : ''}</div>
</div><div class="wrap f-copy">© ${new Date().getFullYear()} ${esc(site.name)}${cfg.legal ? ' · ' + esc(tr(cfg.legal, lang)) : ''}</div></footer>
<div class="toast" data-toast hidden></div>
<script>window.SHOP=${JSON.stringify({ lang, site: site.id, freeFrom: (cfg.goods || {}).freeFrom || 1000, pixel: !!(cfg.tags || {}).metaPixel }).replace(/</g, '\\u003c')}</script>
<script src="/static/gh/gh.js?v=${site.v}" defer></script>
${cfg.bodyEnd || ''}
</body></html>`;
}

function crumbs(page, extra) {
  let b = J(page.breadcrumbs, []);
  if (extra) b = extra;
  if (!b.length) return '';
  return `<nav class="crumbs" aria-label="breadcrumbs">${b.map((c, i) => (i === b.length - 1 ? `<span>${esc(c.name)}</span>` : `<a href="${esc(c.url)}">${esc(c.name)}</a>`)).join(ic('right'))}</nav>
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: b.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.url })) }).replace(/</g, '\\u003c')}</script>`;
}

// ---------- картка товару ----------
const STK = { 'перевірено': 'ok', 'проверено': 'ok', 'хіт': 'hit', 'хит': 'hit', new: 'new', 'новинка': 'new', ua: 'ua', 'набір': 'set', 'набор': 'set', 'до 100 ₴': 'cheap' };
const STK_T = { ok: ['перевірено', 'проверено'], hit: ['хіт', 'хит'], new: ['new', 'new'], ua: ['UA', 'UA'], set: ['набір', 'набор'], cheap: ['до 100 ₴', 'до 100 ₴'] };
function stickers(p, lang) {
  const list = [...new Set(J(p.stickers, []).map((s) => STK[String(s).toLowerCase()] || null).filter(Boolean))].slice(0, 2);
  const sale = p.old_price && p.old_price > p.price ? `<i class="s-sale">−${Math.round((1 - p.price / p.old_price) * 100)}%</i>` : '';
  return list.length || sale ? `<span class="stk">${sale}${list.map((k) => `<i class="s-${k}">${STK_T[k][lang === 'ru' ? 1 : 0]}</i>`).join('')}</span>` : '';
}
// Без фото - «пляшечка» з назвою бренду і засобу (як демо в макеті)
const placeholder = (p) => `<span class="ph"><span class="ph-b"><b>${esc(p.brand || '')}</b><em>${esc(String(p.name || '').replace(/^ДЕМО\s*·\s*/, '').split(/[,(]/)[0].slice(0, 34))}</em></span></span>`;
function card(p, lang) {
  const img = J(p.images, [])[0];
  const out = !(p.avail > 0);
  return `<div class="card${out ? ' out' : ''}">
<a class="c-img" href="${esc(p.path)}">${stickers(p, lang)}${img ? `<img loading="lazy" decoding="async" src="${esc(img)}" alt="${esc(p.name)}" width="300" height="300">` : placeholder(p)}</a>
${p.brand ? `<span class="c-br">${esc(p.brand)}</span>` : ''}<a class="c-t" href="${esc(p.path)}">${esc(p.name)}</a>
${p.attrs && p.attrs['Для кого'] ? `<span class="c-for">${esc([].concat(p.attrs['Для кого'])[0])}</span>` : ''}
<div class="c-f"><span class="c-p">${p.old_price ? `<s>${money(p.old_price)}</s>` : ''}<b>${money(p.price)}</b></span>${out ? `<span class="c-na">${t(lang, 'Очікується', 'Ожидается')}</span>` : `<button type="button" class="btn btn-s" data-add="${esc(p.sku)}" data-price="${p.price}" data-name="${esc(p.name)}">${t(lang, 'Купити', 'Купить')}</button>`}</div></div>`;
}

// ---------- головна ----------
function homePage(site, page, x) {
  const lang = page.lang, cfg = site.cfg, H = cfg.home || {}, d = J(page.data, {});
  const hero = H.hero || {};
  const cats = (cfg.catalog || []).filter((c) => !c.hidden);
  const moments = ((cfg.collections || []).find((c) => /momenty/.test(c.path)) || {}).children || [];
  return head(site, page) + header(site, page) + `
<section class="wrap hero"><div class="hero-t"><span class="kick">${esc(tr(hero.kicker, lang))}</span><h1>${accent(tr(hero.title, lang) || page.h1)}</h1><p>${esc(tr(hero.text, lang))}</p>
<div class="hero-b">${(hero.buttons || []).map((b, i) => `<a class="btn${i ? ' btn-o' : ''}" href="${esc(langPath(b.path, lang))}">${esc(tr(b, lang))}</a>`).join('')}</div></div>
<div class="hero-v"><span class="hv-c"><img src="${esc(cfg.logo || '')}" alt="" width="260" height="96"></span><span class="hv-d"></span></div></section>
<section class="wrap tiles">${(H.tiles || []).map((b) => `<a class="tile tile-${esc(b.tone || 'ink')}" href="${esc(langPath(b.path, lang))}"><span class="kick">${esc(tr(b.kicker, lang))}</span><b>${accent(tr(b.title, lang))}</b><span class="tl-x">${esc(tr(b.text, lang))}</span><span class="tl-go">${t(lang, 'Дивитись', 'Смотреть')} ${ic('right')}</span></a>`).join('')}</section>
<section class="wrap sec"><h2 class="sec-h">${accent(t(lang, 'Обери за *типом*', 'Выбери по *типу*'))}</h2><div class="cat-row">${cats.map((c) => `<a class="cat-i" href="${esc(langPath(c.path, lang))}"><span class="ci-c">${c.img ? `<img src="${esc(c.img)}" alt="" width="96" height="96" loading="lazy">` : `<span class="ci-l">${esc(tr(c, lang).slice(0, 1))}</span>`}</span><span>${esc(tr(c, lang))}</span></a>`).join('')}</div></section>
${x.hits.length ? `<section class="wrap sec"><div class="sec-hr"><h2 class="sec-h">${accent(t(lang, '*Хіти* дівчат', '*Хиты* девушек'))}</h2><a class="more" href="${esc(langPath((cats[0] || {}).path || '/', lang))}">${t(lang, 'Увесь каталог', 'Весь каталог')} ${ic('right')}</a></div><div class="grid">${x.hits.map((p) => card(p, lang)).join('')}</div></section>` : ''}
${moments.length ? `<section class="wrap sec moments"><h2 class="sec-h">${accent(t(lang, 'Обери *момент*', 'Выбери *момент*'))}</h2><div class="chips">${moments.map((m) => `<a href="${esc(langPath(m.path, lang))}">${esc(tr(m, lang))}</a>`).join('')}</div></section>` : ''}
${(H.adv || []).length ? `<section class="wrap adv">${H.adv.map((a) => `<div>${ic(a.icon || 'check')}<b>${esc(tr(a.title, lang))}</b><span>${esc(tr(a.text, lang))}</span></div>`).join('')}</section>` : ''}
${H.note ? `<section class="wrap note"><blockquote>${accent(tr(H.note.text, lang))}</blockquote><span>${esc(tr(H.note.by, lang))}</span></section>` : ''}
${page.body_html ? `<section class="wrap seo"><div class="text clip">${page.body_html}</div><button type="button" class="more" data-expand>${t(lang, 'Читати далі', 'Читать дальше')}</button></section>` : ''}
${d.faq ? '' : ''}` + footer(site, page);
}

// ---------- розділ / бренд / пошук ----------
function qsWith(base, cur, patch) {
  const q = { ...cur, ...patch };
  const s = Object.entries(q).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return base + (s ? '?' + s : '');
}
function fString(sel) { return Object.entries(sel).filter(([, v]) => v.length).map(([k, v]) => `${k}:${v.join('|')}`).join(';'); }
function listPage(site, page, products, o) {
  const lang = page.lang, ru = lang === 'ru';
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
${o.facets.map((f) => `<details open><summary>${esc(f.key)}${ic('down')}</summary>${f.vals.map((v) => `<a class="fv${v.on ? ' on' : ''}" href="${esc(toggle(f.key, v.v))}" rel="nofollow"><i></i>${esc(v.v)}<small>${v.n}</small></a>`).join('')}</details>`).join('')}
<form class="fprice" method="get" action="${esc(base)}">${cur.f ? `<input type="hidden" name="f" value="${esc(cur.f)}">` : ''}<b>${t(lang, 'Ціна, ₴', 'Цена, ₴')}</b><div><input name="pmin" inputmode="numeric" placeholder="${t(lang, 'від', 'от')}" value="${esc((o.price || '').split('-')[0] || '')}"><input name="pmax" inputmode="numeric" placeholder="${t(lang, 'до', 'до')}" value="${esc((o.price || '').split('-')[1] || '')}"><button class="btn btn-s">OK</button></div></form></aside>` : '';
  return head(site, page) + header(site, page) + `
<section class="wrap cat-h">${crumbs(page)}<h1>${accent(page.h1)}</h1>${o.total !== undefined ? `<span class="cnt">${o.total} ${t(lang, 'товарів', 'товаров')}</span>` : ''}
${chips.length ? `<nav class="subc">${chips.map((k) => `<a class="${langPath(k.path, 'uk') === langPath(base, 'uk') ? 'on' : ''}" href="${esc(langPath(k.path, lang))}">${esc(tr(k, lang))}</a>`).join('')}</nav>` : ''}</section>
<section class="wrap cat-b${filters ? ' has-f' : ''}">${filters}<div class="cat-l">
${products.length || active.length ? `<div class="bar">${filters ? `<button type="button" class="btn btn-o btn-s m-flt" data-flt-o>${t(lang, 'Фільтри', 'Фильтры')}${active.length ? ` · ${active.length}` : ''}</button>` : ''}${active.map(([k, v]) => `<a class="act" href="${esc(toggle(k, v))}" rel="nofollow">${esc(v)} ${ic('close')}</a>`).join('')}${active.length || o.price ? `<a class="act clr" href="${esc(base)}">${t(lang, 'Скинути', 'Сбросить')}</a>` : ''}
${o.sort !== undefined && page.type !== 'search' ? `<label class="sort"><select data-sort aria-label="sort">${opts.map(([v, n]) => `<option value="${v}"${v === (o.sort || '') ? ' selected' : ''}>${n}</option>`).join('')}</select>${ic('down')}</label>` : ''}</div>` : ''}
${products.length ? `<div class="grid">${products.map((p) => card(p, lang)).join('')}</div>` : `<div class="empty"><p>${page.type === 'search' ? t(lang, 'Нічого не знайшли. Спробуйте інше слово або напишіть нам, підберемо.', 'Ничего не нашли. Попробуйте другое слово или напишите нам, подберём.') : t(lang, 'Тут скоро зʼявляться товари. Поки загляньте в інші розділи.', 'Здесь скоро появятся товары. Пока загляните в другие разделы.')}</p></div>`}
${pager}</div></section>
${page.body_html ? `<section class="wrap seo"><div class="text clip">${page.body_html}</div><button type="button" class="more" data-expand>${t(lang, 'Читати далі', 'Читать дальше')}</button></section>` : ''}` + footer(site, page);
}
function brandsPage(site, page, brands) {
  const lang = page.lang;
  const groups = {};
  for (const b of brands) (groups[b.d.group || 'other'] = groups[b.d.group || 'other'] || []).push(b);
  const G = { kr: t(lang, 'Корейська косметика', 'Корейская косметика'), ua: t(lang, 'Українські бренди', 'Украинские бренды'), other: t(lang, 'Інші бренди', 'Другие бренды') };
  return head(site, page) + header(site, page) + `<section class="wrap cat-h">${crumbs(page)}<h1>${accent(page.h1)}</h1></section>
<section class="wrap brands">${Object.entries(groups).map(([g, list]) => `<div class="br-g"><h2>${esc(G[g] || g)}</h2><div class="br-l">${list.map((b) => `<a href="${esc(b.path)}"><b>${esc(b.h1)}</b><small>${b.n ? b.n + ' ' + t(lang, 'товарів', 'товаров') : t(lang, 'скоро', 'скоро')}</small></a>`).join('')}</div></div>`).join('')}</section>` + footer(site, page);
}

// ---------- товар ----------
function productPage(site, page, prod, x) {
  const lang = page.lang, d = J(page.data, {});
  const imgs = J(prod.images, []);
  const abs = (u) => (u && u.startsWith('/') ? `https://${site.domain}${u}` : u);
  const out = !(prod.avail > 0);
  const G = x.G || {};
  const rating = x.reviews.length ? (x.reviews.reduce((a, r) => a + (r.rating || 5), 0) / x.reviews.length).toFixed(1) : null;
  const attrs = Object.entries(prod.attrs || {}).filter(([k]) => k !== 'Для кого');
  const ld = {
    '@context': 'https://schema.org', '@type': 'Product', name: page.h1, sku: prod.sku, image: imgs.map(abs), description: page.description || undefined,
    ...(prod.brand ? { brand: { '@type': 'Brand', name: prod.brand } } : {}), ...(prod.barcode ? { gtin: prod.barcode } : {}),
    offers: { '@type': 'Offer', price: prod.price, priceCurrency: 'UAH', availability: `https://schema.org/${out ? 'OutOfStock' : 'InStock'}`, url: abs(page.path), itemCondition: 'https://schema.org/NewCondition',
      shippingDetails: { '@type': 'OfferShippingDetails', shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'UA' }, shippingRate: { '@type': 'MonetaryAmount', value: prod.price >= (G.freeFrom || 1000) ? 0 : 80, currency: 'UAH' }, deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' }, transitTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 3, unitCode: 'DAY' } } },
      hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', applicableCountry: 'UA', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 14, returnMethod: 'https://schema.org/ReturnByMail', returnFees: 'https://schema.org/ReturnShippingFees' } },
    ...(rating ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: rating, reviewCount: x.reviews.length } } : {}),
  };
  const ship = (site.cfg.productShip || {})[lang] || (site.cfg.productShip || {}).uk || [];
  // опис ділимо на вкладки за заголовками h2 (Опис / Як використовувати / Склад)
  const parts = String(page.body_html || '').split(/(?=<h2[^>]*>)/i).filter((s) => s.trim());
  const tabs = parts.length > 1 ? parts.map((h, i) => { const m = h.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i); return { title: m ? m[1].replace(/<[^>]+>/g, '') : t(lang, 'Опис', 'Описание'), html: m ? h.replace(m[0], '') : h, i }; }) : [];
  return head(site, page, `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`) + header(site, page) + `
<div class="wrap pp">
<section class="pp-g">${stickers(prod, lang)}<div class="pp-main">${imgs[0] ? `<img src="${esc(imgs[0])}" alt="${esc(page.h1)}" width="600" height="600" fetchpriority="high" data-main>` : placeholder(prod)}</div>
${imgs.length > 1 ? `<div class="pp-th">${imgs.map((u, i) => `<button type="button" class="${i ? '' : 'on'}" data-img="${esc(u)}"><img src="${esc(u)}" alt="" width="72" height="72" loading="lazy"></button>`).join('')}</div>` : ''}</section>
<section class="pp-i">${crumbs(page)}
${prod.brand ? `<a class="pp-br" href="${esc(x.brandPath || '#')}">${esc(prod.brand)}</a>` : ''}<h1>${esc(page.h1)}</h1>
<div class="pp-m">${out ? `<span class="no">${t(lang, 'Очікується', 'Ожидается')}</span>` : `<span class="ok">${t(lang, 'В наявності', 'В наличии')}</span>`}<span>${t(lang, 'Артикул', 'Артикул')}: ${esc(prod.sku)}</span>${rating ? `<a href="#reviews">★ ${rating} · ${x.reviews.length}</a>` : ''}</div>
<div class="pp-p">${prod.old_price ? `<s>${money(prod.old_price)}</s>` : ''}<b>${money(prod.price)}</b></div>
${prod.attrs && prod.attrs['Для кого'] ? `<p class="pp-for">${esc([].concat(prod.attrs['Для кого']).join(', '))}</p>` : ''}
${out ? `<p class="muted">${t(lang, 'Цей засіб уже в дорозі. Напишіть нам, і ми повідомимо, щойно він зʼявиться.', 'Это средство уже в пути. Напишите нам, и мы сообщим, как только оно появится.')}</p>` : `<div class="pp-buy"><div class="qty"><button type="button" data-q="-1" aria-label="-">−</button><input value="1" inputmode="numeric" data-qty aria-label="qty"><button type="button" data-q="1" aria-label="+">+</button></div><button type="button" class="btn btn-l" data-add="${esc(prod.sku)}" data-with-qty data-price="${prod.price}" data-name="${esc(page.h1)}">${t(lang, 'Купити', 'Купить')}</button></div>
${prod.avail <= 3 && prod.stock != null ? `<p class="pp-low">${t(lang, `Залишилось ${prod.avail} шт.`, `Осталось ${prod.avail} шт.`)}</p>` : ''}`}
${ship.length ? `<ul class="pp-ship">${ship.map((s) => `<li>${s}</li>`).join('')}</ul>` : ''}
${attrs.length ? `<div class="pp-a"><h2>${t(lang, 'Характеристики', 'Характеристики')}</h2><dl>${attrs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc([].concat(v).join(', '))}</dd>`).join('')}</dl></div>` : ''}
</section></div>
${page.body_html ? `<section class="wrap pp-d">${tabs.length ? `<div class="tabs">${tabs.map((tb) => `<input type="radio" name="pt" id="pt${tb.i}"${tb.i ? '' : ' checked'}><label for="pt${tb.i}">${esc(tb.title)}</label>`).join('')}${tabs.map((tb) => `<div class="tab text">${tb.html}</div>`).join('')}</div>` : `<h2>${t(lang, 'Опис', 'Описание')}</h2><div class="text">${page.body_html}</div>`}</section>` : ''}
<section class="wrap pp-r" id="reviews"><h2>${t(lang, 'Відгуки', 'Отзывы')} <small>${x.reviews.length || ''}</small></h2>${x.reviews.length ? x.reviews.map((r) => `<div class="rv"><b>${esc(r.author || '')}</b><span class="rv-s">${'★'.repeat(r.rating || 5)}</span><p>${esc(r.text || '')}</p></div>`).join('') : `<p class="muted">${t(lang, 'Ще немає відгуків. Купили цей засіб? Напишіть нам, як він вам.', 'Ещё нет отзывов. Купили это средство? Напишите нам, как оно вам.')}</p>`}</section>
${x.addons.length ? `<section class="wrap sec"><h2 class="sec-h">${accent(t(lang, 'Додай до *безкоштовної* доставки', 'Добавь до *бесплатной* доставки'))}</h2><div class="grid g-s">${x.addons.map((p) => card(p, lang)).join('')}</div></section>` : ''}
${x.related.length ? `<section class="wrap sec"><h2 class="sec-h">${accent(t(lang, 'Схожі *засоби*', 'Похожие *средства*'))}</h2><div class="grid">${x.related.map((p) => card(p, lang)).join('')}</div></section>` : ''}
${out ? '' : `<div class="m-buy"><b>${money(prod.price)}</b><button type="button" class="btn" data-add="${esc(prod.sku)}" data-with-qty data-price="${prod.price}" data-name="${esc(page.h1)}">${t(lang, 'Купити', 'Купить')}</button></div>`}
<script>window.SHOP_PRODUCT=${JSON.stringify({ sku: prod.sku, name: page.h1, price: prod.price }).replace(/</g, '\\u003c')}</script>` + footer(site, page);
}

// ---------- кошик і оформлення ----------
function cartPage(site, page, G) {
  const lang = page.lang, ru = lang === 'ru';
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
<label class="opt"><input type="radio" name="pay" value="cod" checked><span><b>${t(lang, 'При отриманні', 'При получении')}</b><small>${t(lang, 'Готівкою або карткою у відділенні. Нова Пошта бере комісію за переказ', 'Наличными или картой в отделении. Новая Почта берёт комиссию за перевод')}</small></span></label>
${G.canMono ? `<label class="opt"><input type="radio" name="pay" value="mono"><span><b>${t(lang, 'Карткою онлайн', 'Картой онлайн')}</b><small>Apple Pay, Google Pay, Visa, Mastercard</small></span></label>` : ''}</div></fieldset>
${G.samples && skin.length ? `<fieldset class="smp"><legend>${t(lang, 'Пробники під тебе', 'Пробники под тебя')}</legend><p class="muted">${esc(tr(site.cfg.samplesText, lang))}</p><div class="chips" data-skin>${skin.map((s) => `<button type="button" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div></fieldset>` : ''}
<details class="com"><summary>${t(lang, 'Додати коментар', 'Добавить комментарий')}</summary><textarea name="comment" rows="2" aria-label="comment"></textarea></details>
<button class="btn btn-l btn-w" type="submit">${t(lang, 'Підтвердити замовлення', 'Подтвердить заказ')}</button><p class="err" hidden></p>
<p class="muted small">${t(lang, 'Натискаючи кнопку, ви погоджуєтесь з', 'Нажимая кнопку, вы соглашаетесь с')} <a href="${esc(langPath(site.cfg.ofertaPath || '/oferta/', lang))}">${t(lang, 'умовами оферти', 'условиями оферты')}</a>.</p>
</form>
<aside class="co-s"><div class="co-box"><h2>${t(lang, 'Ваше замовлення', 'Ваш заказ')}</h2><div id="lines" data-empty="${esc(t(lang, 'Кошик порожній', 'Корзина пуста'))}"></div>
<div class="free" data-free hidden><span></span><i><b></b></i></div>
<details class="promo"><summary>${t(lang, 'Є промокод?', 'Есть промокод?')}</summary><div><input name="promo" form="co" autocomplete="off" aria-label="promo"><button type="button" class="btn btn-s btn-o" data-promo>OK</button></div></details>
<dl class="sum"><dt>${t(lang, 'Товари', 'Товары')}</dt><dd data-s="sum"></dd><dt data-dl>${t(lang, 'Знижка', 'Скидка')}</dt><dd data-s="discount"></dd><dt>${t(lang, 'Доставка', 'Доставка')}</dt><dd data-s="ship"></dd><dt class="tot">${t(lang, 'Разом', 'Итого')}</dt><dd class="tot" data-s="total"></dd></dl></div></aside></div>
${G.extra.length ? `<section class="sec co-x" data-cx hidden><h2 class="sec-h">${accent(t(lang, 'Додай до *безкоштовної* доставки', 'Добавь до *бесплатной* доставки'))}</h2><div class="grid g-s">${G.extra.map((p) => card(p, lang)).join('')}</div></section>` : ''}
</div>` + footer(site, page);
}

function thanksPage(site, page, o, M) {
  const lang = page.lang, items = J(o.items, []), s = J(o.ship, {});
  const paid = ['paid', 'confirmed', 'shipped', 'delivered'].includes(o.status);
  const wait = o.status === 'awaiting_payment';
  const where = s.method === 'pickup' ? tr(site.cfg.pickupInfo, lang) : [s.city, s.wh || s.address].filter(Boolean).join(', ');
  return head(site, { ...page, robots: 'noindex, nofollow' }) + header(site, page) + `
<section class="wrap ty"><span class="ty-i">${ic('check')}</span><h1>${accent(t(lang, '*Дякуємо*, замовлення прийнято!', '*Спасибо*, заказ принят!'))}</h1>
<p class="ty-n">${t(lang, 'Замовлення', 'Заказ')} №${o.number}</p>
${wait ? `<div class="ty-w"><p>${t(lang, 'Замовлення чекає на оплату. Якщо ви вже оплатили, сторінка оновиться за хвилину.', 'Заказ ждёт оплаты. Если вы уже оплатили, страница обновится через минуту.')}</p><button type="button" class="btn" data-repay="${o.number}/${esc(o.token)}">${t(lang, 'Оплатити карткою', 'Оплатить картой')}</button></div>` : `<p>${paid ? t(lang, 'Оплату отримано. ', 'Оплата получена. ') : ''}${J(o.extra, {}).noCall ? t(lang, 'Ми напишемо вам у месенджер, коли відправимо посилку.', 'Мы напишем вам в мессенджер, когда отправим посылку.') : t(lang, 'Ми зателефонуємо або напишемо, щоб підтвердити замовлення.', 'Мы позвоним или напишем, чтобы подтвердить заказ.')} ${t(lang, 'Номер ТТН надішлемо в SMS від Нової Пошти.', 'Номер ТТН придёт в SMS от Новой Почты.')}</p>`}
<div class="ty-box"><dl><dt>${t(lang, 'Отримувач', 'Получатель')}</dt><dd>${esc(o.name)}, ${esc(o.phone)}</dd><dt>${t(lang, 'Доставка', 'Доставка')}</dt><dd>${esc(tr(M.SHIP_T[s.method], lang))}${where ? ': ' + esc(where) : ''}</dd><dt>${t(lang, 'Оплата', 'Оплата')}</dt><dd>${esc(tr(M.PAY_T[o.payment_method], lang))}</dd>${o.ttn ? `<dt>ТТН</dt><dd>${esc(o.ttn)}</dd>` : ''}</dl>
<table>${items.map((i) => `<tr><td>${esc(i.title)}${i.qty > 1 ? ` × ${i.qty}` : ''}</td><td>${i.gift ? t(lang, 'подарунок', 'подарок') : money(i.price * i.qty)}</td></tr>`).join('')}
${o.discount ? `<tr><td>${t(lang, 'Знижка', 'Скидка')} ${esc(o.promo_code || '')}</td><td>−${money(o.discount)}</td></tr>` : ''}<tr><td>${t(lang, 'Доставка', 'Доставка')}</td><td>${s.cost === 0 ? t(lang, 'безкоштовно', 'бесплатно') : t(lang, 'за тарифами перевізника', 'по тарифам перевозчика')}</td></tr>
<tr class="tot"><td>${t(lang, 'Разом', 'Итого')}</td><td>${money(o.amount)}</td></tr></table></div>
<a class="btn btn-o" href="${lang === 'ru' ? '/ru/' : '/'}">${t(lang, 'Повернутись до покупок', 'Вернуться к покупкам')}</a></section>
<script>window.SHOP_ORDER=${JSON.stringify({ number: o.number, amount: o.amount, items: items.map((i) => ({ id: i.article, quantity: i.qty, item_price: i.price })) }).replace(/</g, '\\u003c')}</script>` + footer(site, page);
}

function staticPage(site, page) {
  return head(site, page) + header(site, page) + `<section class="wrap static">${crumbs(page)}<h1>${accent(page.h1)}</h1><div class="text">${page.body_html || ''}</div></section>` + footer(site, page);
}
function notFound(site, lang, hits = []) {
  const page = { lang, path: lang === 'ru' ? '/ru/' : '/', title: t(lang, 'Сторінку не знайдено', 'Страница не найдена'), robots: 'noindex, follow', canonical: '', type: '404' };
  return head(site, page) + header(site, page) + `<section class="wrap static nf"><h1>${accent(t(lang, 'Такої сторінки *немає*', 'Такой страницы *нет*'))}</h1><p>${t(lang, 'Можливо, товар перейменували. Подивіться наші хіти або скористайтесь пошуком.', 'Возможно, товар переименовали. Посмотрите наши хиты или воспользуйтесь поиском.')}</p><a class="btn" href="${page.path}">${t(lang, 'На головну', 'На главную')}</a></section>
${hits.length ? `<section class="wrap sec"><div class="grid">${hits.map((p) => card(p, lang)).join('')}</div></section>` : ''}` + footer(site, page);
}

module.exports = { homePage, listPage, brandsPage, productPage, cartPage, thanksPage, staticPage, notFound, card, esc, money, langPath };
