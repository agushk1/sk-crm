// Вигляд Girl hour за ТЗ «реліз 1» і макетом «Girl hour — дизайн сайту» (22.12):
// шапка з пошуком і мега-меню, футер Moss, свій відтінок у кожної категорії / потреби / активу, картки з мітками-статусами.
const { J } = require('../db');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0₴';
const langPath = (p, lang) => (lang === 'ru' ? (p.startsWith('/ru/') ? p : '/ru' + p) : (p.startsWith('/ru/') ? p.slice(3) : p));
const tr = (o, lang) => (o ? (typeof o === 'string' ? o : o[lang] || o.uk || '') : '');
const t = (lang, uk, ru) => (lang === 'ru' ? ru : uk);
// Слово в *зірочках* - курсивом Instrument Serif; у title і крихтах зірочки прибираємо
const accent = (s) => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');
// жирні виділення в текстах (Лена, ч. 4, п. 4.4.1): **…** або <b>…</b> -> Manrope 800; *…* лишається курсивом
const bold = (h) => String(h ?? '').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
const rich = (s) => bold(esc(s).replace(/&lt;(\/?)b&gt;/g, '<$1b>')).replace(/\*([^*]+)\*/g, '<em>$1</em>');
const plain = (s) => String(s || '').replace(/\*/g, '');
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const L = (lang, p) => esc(langPath(p, lang));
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
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  box: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
  star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
};
// Лінійні іконки потреб (дошки Home / HomeM / Потреби): колір = акцент потреби
const NEED_IC = {
  pryshchi: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9 18 18M6 18l2.1-2.1M15.9 8.1 18 6"/>',
  zvolozhennia: '<path d="M12 3.5c3.4 4.3 5.8 7.4 5.8 10.6a5.8 5.8 0 0 1-11.6 0c0-3.2 2.4-6.3 5.8-10.6z"/>',
  'mishky-pid-ochyma': '<path d="M12 12c-2-2.6-3.6-3.9-5.4-3.9a3.9 3.9 0 0 0 0 7.8c1.8 0 3.4-1.3 5.4-3.9zm0 0c2 2.6 3.6 3.9 5.4 3.9a3.9 3.9 0 0 0 0-7.8c-1.8 0-3.4 1.3-5.4 3.9z"/>',
  'pihmentni-pliamy': '<circle cx="12" cy="12" r="8"/><path d="M12 4v16"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" stroke="none" opacity=".35"/>',
  pilinhy: '<path d="M5 19 19 5v14z"/><path d="M5 19h14"/>',
  pochervoninnia: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19 13 11"/>',
  zmorshky: '<path d="M3.5 9c2.1-2 4.2-2 6.3 0s4.2 2 6.3 0 3.3-1.6 4.4-.8M3.5 15c2.1-2 4.2-2 6.3 0s4.2 2 6.3 0 3.3-1.6 4.4-.8"/>',
  ev: '<path d="M12 3.5c.8 4.6 2.9 6.7 7.5 7.5-4.6.8-6.7 2.9-7.5 7.5-.8-4.6-2.9-6.7-7.5-7.5 4.6-.8 6.7-2.9 7.5-7.5z"/>',
};
const needIc = (p) => { const k = String(p || '').split('/').filter(Boolean).pop(); return NEED_IC[k] ? `<svg class="i n-ic" viewBox="0 0 24 24" aria-hidden="true">${NEED_IC[k]}</svg>` : ''; };
// іконки чипів текстури (аркуш «Довідники»: слово → іконка)
Object.assign(ICON, {
  palm: '<path d="M7 11V5.5a1.5 1.5 0 013 0V10m0-.5V4a1.5 1.5 0 013 0v6m0-4.5a1.5 1.5 0 013 0V11m0-3a1.5 1.5 0 013 0v6a7 7 0 01-7 7h-1a6 6 0 01-5-2.7L4.6 14a1.6 1.6 0 012.4-2l1 1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  leaf: '<path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15M5 19l7-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  jar: '<path d="M6 9h12v9a2 2 0 01-2 2H8a2 2 0 01-2-2zM5 6h14v3H5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  wave: '<path d="M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  bubbles: '<circle cx="8" cy="14" r="4" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="16" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="17" cy="17" r="2" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  spark: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  drop2: '<path d="M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
});
// крапля, долоня, листок, баночка, зірочка, хвиля, бульбашки; порядок важливий: «не жирн*» раніше за «крем*»
const CHIP_IC = [[/не липне|не жирн|не лип/i, 'palm'], [/без аромат|без запах|без отдуш/i, 'leaf'], [/вода|легк|рідк|жидк|лёгк/i, 'drop2'], [/щільн|плотн|крем/i, 'jar'], [/пудр/i, 'spark'], [/гел/i, 'wave'], [/піна|пін|пена|пен/i, 'bubbles']];
const chipIc = (c) => { const m = CHIP_IC.find(([re]) => re.test(c)); return m ? ic(m[1]) : ''; };
// фото з адмінки: 1200 і 600 px WebP (ТЗ ч. 5, розділ 3)
const srcs = (u) => (/\/p\/[^/]+-1200\.webp/.test(u) ? ` srcset="${esc(u.replace('-1200.webp', '-600.webp'))} 600w, ${esc(u)} 1200w" sizes="(max-width: 767px) 100vw, 600px"` : '');
const FRAME = { packshot: ['фото', 'фото'], tekstura: ['текстура', 'текстура'], ruka: ['в руці', 'в руке'], stiker: ['стікер і склад', 'стикер и состав'], shablon: ['активи й кому', 'активы и кому'] };
const frameOf = (u, lang) => { const m = String(u).match(/\/p\/\d+-\d+-([a-z]+)-1200\./); const f = m && FRAME[m[1]]; return f ? f[lang === 'ru' ? 1 : 0] : ''; };
const plW = (n, lang) => { const a = n % 10, b = n % 100; return lang === 'ru' ? (a === 1 && b !== 11 ? 'неделю' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'недели' : 'недель') : (a === 1 && b !== 11 ? 'тиждень' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'тижні' : 'тижнів'); };
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n] || ''}</svg>`;

// ---------- head ----------
Object.assign(ICON, {
  shield: '<path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z"/>', refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5M4 13a8 8 0 0 0 14.6 4.5"/><path d="M5 3v4h4M19 21v-4h-4"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15 9-2 4-4 2 2-4z"/>', heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', card: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>', minus: '<path d="M5 12h14"/>', dot: '<circle cx="12" cy="12" r="4" fill="currentColor"/>',
});

// ---------- відтінки ----------
function tintOf(site, tree, p) {
  let n = tree && tree[langPath(p || '', 'uk')];
  while (n) { if (n.tint) return { name: n.tint, ...((site.cfg.tints || {})[n.tint] || {}) }; n = n.parent && tree[n.parent]; }
  return null;
}
const tintVars = (tn) => (tn ? `--page:${tn.bg};--tile:${tn.tile};--accent:${tn.accent}` : '');
const tintByName = (site, name) => (site.cfg.tints || {})[name] || null;
// тон потреби / активу за назвою значення (для чипів на картці товару й «Ключових активів»)
function tintFor(site, kind, value) {
  const n = (site.cfg[kind] || []).find((x) => (x.rule && x.rule.value) === value || x.uk === value);
  return n ? { ...tintByName(site, n.tint), path: n.path, name: n.uk, ru: n.ru } : null;
}

// ---------- head ----------
function head(site, page, extra = '', tn = null) {
  const cfg = site.cfg, og = J(page.og, {}), alt = J(page.alternates, {});
  const abs = (p) => `https://${site.domain}${p}`;
  const th = cfg.theme || {};
  const ogImg = og['og:image'] || page.ogImage || (cfg.ogImage ? abs(cfg.ogImage) : '');
  return `<!DOCTYPE html>
<html lang="${page.lang === 'ru' ? 'ru' : 'uk'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(plain(page.title || page.h1 || site.name))}</title>
${page.description ? `<meta name="description" content="${esc(page.description)}">` : ''}
<meta name="robots" content="${esc(page.robots || 'index, follow')}">
${page.canonical !== '' ? `<link rel="canonical" href="${esc(page.canonical || abs(page.path))}">` : ''}
${Object.entries(alt).map(([l, h]) => `<link rel="alternate" hreflang="${esc(l)}" href="${esc(h)}">`).join('\n')}
${alt.uk ? `<link rel="alternate" hreflang="x-default" href="${esc(alt.uk)}">` : ''}
<meta property="og:type" content="${page.type === 'product' ? 'product' : 'website'}"><meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(plain(og['og:title'] || page.h1 || page.title || site.name))}"><meta property="og:url" content="${esc(page.canonical || abs(page.path))}">
${ogImg ? `<meta property="og:image" content="${esc(ogImg)}">` : ''}
<link rel="icon" href="${esc(cfg.favicon || '/static/gh/favicon.ico')}"><link rel="apple-touch-icon" href="${esc(cfg.icon192 || cfg.favicon || '')}">
<meta name="theme-color" content="${esc(th.moss || '#4e7a2c')}">
${page.type === 'home' ? ld(orgLd(site, page)) : ''}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Manrope:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="/static/gh/gh.css?v=${site.v}">
<style>:root{${Object.entries(th).map(([k, v]) => `--${k}:${v}`).join(';')}}${tn ? `body{${tintVars(tn)}}` : ''}</style>
<script>window.GH_TAGS=${JSON.stringify(cfg.tags || {}).replace(/</g, '\\u003c')}</script>
${extra}
</head>`;
}
function orgLd(site, page) {
  const c = site.cfg.contacts || {}, d = `https://${site.domain}`;
  return [{ '@context': 'https://schema.org', '@type': 'OnlineStore', name: site.name, url: d + '/', logo: d + (site.cfg.logoPng || site.cfg.logo || ''), email: c.email || undefined, telephone: /_/.test(c.phone || '') ? undefined : c.phone, sameAs: [c.instagram, c.telegram].filter((x) => x && !/_{3}/.test(x)) },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: d + (page.lang === 'ru' ? '/ru/' : '/'), potentialAction: { '@type': 'SearchAction', target: `${d}${page.lang === 'ru' ? '/ru' : ''}/search/?q={q}`, 'query-input': 'required name=q' } }];
}
// GA4 / Google Ads / Meta Pixel - коли ID задані в конфігу сайту

// ---------- шапка ----------
function megaCatalog(site, lang) {
  const cfg = site.cfg, face = (cfg.catalog || []).find((c) => c.hub) || { children: [] }, more = (cfg.catalog || []).filter((c) => !c.hub && !c.hidden);
  const li = (c, sub) => `<a class="${sub ? 'mm-sub' : ''}" href="${L(lang, c.path)}">${esc(tr(c, lang))}</a>`;
  const faceList = face.children.filter((c) => !c.hidden).map((c) => li(c) + (c.path.endsWith('/vmyvannia/') ? (c.children || []).filter((k) => !k.hidden).map((k) => li(k, 1)).join('') : '')).join('');
  const mb = cfg.maskBar && cfg.maskBar.on ? `<a class="mm-tile mm-bar" href="${L(lang, cfg.maskBar.path)}"><span class="kick">${t(lang, 'Набір', 'Набор')}</span><b>${t(lang, 'Маска-бар', 'Маска-бар')}</b><small>${t(lang, '7 масок на 7 вечорів', '7 масок на 7 вечеров')}</small><span class="mm-go">${t(lang, 'Дивитись', 'Смотреть')} →</span></a>` : '';
  const st = cfg.setsOn ? `<a class="mm-tile mm-sets" href="${L(lang, '/nabory/')}"><span class="kick">${t(lang, 'Набори', 'Наборы')}</span><b>${t(lang, 'Набори й рутини', 'Наборы и рутины')}</b></a>` : '';
  return `<div class="mm-cat"><div class="mm-col"><span class="mm-h">${t(lang, 'Обличчя', 'Лицо')}</span>${faceList}</div><div class="mm-col"><span class="mm-h">${t(lang, 'Ще', 'Ещё')}</span>${more.map((c) => li(c)).join('')}</div><div class="mm-col"><span class="mm-h">${t(lang, 'Активи', 'Активы')}</span>${(cfg.actives || []).map((c) => li(c)).join('')}</div>${mb}</div>`;
}
function needTiles(site, lang, cls = 'need-t') {
  const cfg = site.cfg;
  const icn = cls.includes('big');
  const ev = cfg.needsExtra ? `<a class="${cls} nt-ev" href="${L(lang, cfg.needsExtra.path)}">${icn ? `<svg class="i n-ic" viewBox="0 0 24 24" aria-hidden="true">${NEED_IC.ev}</svg>` : ''}<b>${accent(tr(cfg.needsExtra, lang))}</b><small>${esc(tr(cfg.needsExtra.sub, lang))}</small></a>` : '';
  return (cfg.needs || []).map((n) => { const tn = tintByName(site, n.tint) || {}; return `<a class="${cls}" style="--tile:${tn.tile};--accent:${tn.accent}" href="${L(lang, n.path)}">${icn ? needIc(n.path) : ''}<b>${esc(tr(n.long || n, lang))}</b><small>${esc(tr(n.sub, lang))}</small></a>`; }).join('') + ev;
}
function megaBrands(site, lang) {
  const hub = (site.cfg.brandsHub || {}).path || '/brendy/';
  return `<div class="br-tiles">${(site.cfg.brands || []).filter((b) => b.mega).map((b) => `<a href="${L(lang, hub + b.slug + '/')}">${esc(b.name)}</a>`).join('')}</div><a class="mm-all" href="${L(lang, hub)}">${t(lang, 'Усі бренди А–Я', 'Все бренды А–Я')} →</a>`;
}
function navItem(site, m, lang) {
  if (m.hidden) return '';
  if (m.mega) {
    const body = m.mega === 'catalog' ? megaCatalog(site, lang) : m.mega === 'needs' ? `<div class="need-g mm-needs">${needTiles(site, lang)}</div><a class="mm-all" href="${L(lang, (site.cfg.needsHub || {}).path || '/potreby/')}">${t(lang, 'Усі потреби', 'Все потребности')} →</a>` : megaBrands(site, lang);
    return `<div class="has-mm"><button type="button" class="nav-a" data-mm>${esc(tr(m, lang))}<span class="car">▾</span></button><div class="mm"><div class="wrap mm-in">${body}</div></div></div>`;
  }
  return `<a class="nav-a" href="${L(lang, m.path)}">${esc(tr(m, lang))}</a>`;
}
function header(site, page) {
  const cfg = site.cfg, lang = page.lang;
  const home = lang === 'ru' ? '/ru/' : '/';
  const langs = `<span class="langs"><a class="${lang === 'uk' ? 'on' : ''}" href="${esc(langPath(page.path, 'uk'))}">UA</a><i>·</i><a class="${lang === 'ru' ? 'on' : ''}" href="${esc(langPath(page.path, 'ru'))}">RU</a></span>`;
  const search = (cls) => `<form class="srch ${cls}" action=""${lang === 'ru' ? '/ru' : ''}/search/" role="search">${ic('search')}<input name="q" placeholder="${t(lang, 'Пошук: бренд, засіб або актив', 'Поиск: бренд, средство или актив')}" aria-label="search" autocomplete="off" value="${esc(page.q || '')}"><div class="sugg" hidden></div></form>`;
  const face = (cfg.catalog || []).find((c) => c.hub) || { children: [] };
  const acc = (title, links, more = '') => `<details><summary>${esc(title)}${ic('right')}</summary>${links.map((c) => `<a href="${L(lang, c.path)}">${esc(tr(c, lang))}</a>`).join('')}${more}</details>`;
  return `<body class="gh t-${esc(page.type || 'page')}">
<a class="skip" href="#main">${t(lang, 'До змісту', 'К содержанию')}</a>
<div class="topbar"><p class="tb-d">${esc(tr(cfg.topbar, lang))}</p><p class="tb-m">${esc(tr(cfg.topbarMobile || cfg.topbar, lang))}</p></div>
<header class="hdr"><div class="wrap hdr-in">
<button type="button" class="burger" aria-label="${t(lang, 'Меню', 'Меню')}" data-menu>${ic('menu')}</button>
<a class="logo" href="${home}"><img src="${esc(cfg.logo || '/static/gh/logo.png')}" alt="${esc(site.name)}" width="150" height="55"></a>
${search('srch-d')}
<div class="hdr-r"><button type="button" class="srch-go" data-srch-go aria-label="${t(lang, 'Пошук', 'Поиск')}">${ic('search')}</button>${langs}<a class="cart-a" href="${lang === 'ru' ? '/ru' : ''}/cart/" aria-label="${t(lang, 'Кошик', 'Корзина')}" data-fly>${ic('bag')}<b data-cart-n></b></a></div>
</div>
<nav class="nav"><div class="wrap nav-in">${(cfg.nav || []).map((m) => navItem(site, m, lang)).join('')}<span class="nav-r">${(cfg.navRight || []).map((m) => `<a href="${L(lang, m.path)}">${esc(tr(m, lang))}</a>`).join('')}</span></div></nav>
</header>
<div class="msrch" data-msrch><div class="wrap">${search('srch-m')}</div></div>
<div class="drawer" data-drawer><div class="dr-b"><div class="dr-h"><a class="logo" href="${home}"><img src="${esc(cfg.logo || '')}" alt="${esc(site.name)}" width="110" height="40"></a><button type="button" data-menu aria-label="${t(lang, 'Закрити меню', 'Закрыть меню')}">${ic('close')}</button></div>
${acc(t(lang, 'Каталог', 'Каталог'), face.children.filter((c) => !c.hidden), `<a class="dr-more" href="${L(lang, (cfg.catalogHub || {}).path || '/kataloh/')}">${(cfg.catalog || []).filter((c) => !c.hub && !c.hidden).map((c) => esc(tr(c, lang))).join(' · ')}</a>`)}
${acc(t(lang, 'Бренди', 'Бренды'), (cfg.brands || []).map((b) => ({ path: ((cfg.brandsHub || {}).path || '/brendy/') + b.slug + '/', uk: b.name, ru: b.name })), `<a class="dr-all" href="${L(lang, (cfg.brandsHub || {}).path || '/brendy/')}">${t(lang, 'Усі бренди А–Я', 'Все бренды А–Я')} →</a>`)}
${acc(t(lang, 'Потреби', 'Потребности'), cfg.needs || [], `<a class="dr-all" href="${L(lang, (cfg.needsHub || {}).path || '/potreby/')}">${t(lang, 'Усі потреби', 'Все потребности')} →</a>`)}
${acc(t(lang, 'Активи', 'Активы'), cfg.actives || [], `<a class="dr-all" href="${L(lang, '/aktyvy/')}">${t(lang, 'Усі активи', 'Все активы')} →</a>`)}
<a class="dr-top" href="${L(lang, '/perevireno-na-sobi/')}">${t(lang, 'Перевірено на собі', 'Проверено на себе')}${ic('right')}</a>
<div class="dr-l">${[cfg.navRight && cfg.navRight[0], ...['/pro-nas/', '/kontakty/'].map((x) => (cfg.infoPages || []).find((m) => m.path === x))].filter(Boolean).map((m) => `<a href="${L(lang, m.path)}">${esc(tr(m, lang))}</a>`).join('')}</div>
<div class="dr-lang"><a class="${lang === 'uk' ? 'on' : ''}" href="${esc(langPath(page.path, 'uk'))}">UA</a><a class="${lang === 'ru' ? 'on' : ''}" href="${esc(langPath(page.path, 'ru'))}">RU</a></div></div></div>
<main class="main" id="main">`;
}
function legalLine(site, lang) {
  const g = site.cfg.legal || {};
  return `${t(lang, 'ФОП', 'ФЛП')} ${esc(g.fop || '[ПІБ]')} · ${esc(g.ipn || '[ІПН]')}`;
}
function footer(site, page, slim) {
  const cfg = site.cfg, lang = page.lang, c = cfg.contacts || {}, g = cfg.legal || {};
  const col = (title, links) => `<details class="f-c" open><summary>${esc(title)}</summary>${links}</details>`;
  return `</main>
${slim ? '' : `<footer class="ftr"><div class="wrap ftr-in">
<div class="f-a"><img src="${esc(cfg.logoLight || cfg.logo || '')}" alt="${esc(site.name)}" width="150" height="55" loading="lazy"><p class="f-tag">${t(lang, 'Догляд на кожен момент дня', 'Уход на каждый момент дня')}</p><p class="f-req">${legalLine(site, lang)}<br>${esc(g.city || 'Бровари')} · <a href="${esc(langPath(page.path, 'uk'))}">UA</a> / <a href="${esc(langPath(page.path, 'ru'))}">RU</a></p></div>
${(cfg.footer || []).map((f) => col(tr(f.title, lang), f.links.map((m) => `<a href="${L(lang, m.path)}">${esc(tr(m, lang))}</a>`).join(''))).join('')}
${col(t(lang, 'Ми на звʼязку', 'Мы на связи'), `${c.instagram ? `<a href="${esc(c.instagram)}" rel="noopener" target="_blank">Instagram · ${esc(c.instagramName || '')}</a>` : ''}${g.telegram ? `<a href="${esc(g.telegram)}" rel="noopener" target="_blank">Telegram</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}`)}
</div></footer>`}
<div class="ck" data-ck hidden><p>${t(lang, 'Ми використовуємо cookies: необхідні для роботи сайту, а аналітичні лише з твоєї згоди.', 'Мы используем cookies: необходимые для работы сайта, а аналитические только с твоего согласия.')} <a href="${L(lang, cfg.policyPath || '/polityka-konfidentsiinosti/')}">${t(lang, 'Детальніше', 'Подробнее')}</a></p><div><button type="button" class="btn btn-o btn-s" data-ck-v="0">${t(lang, 'Лише необхідні', 'Только необходимые')}</button><button type="button" class="btn btn-k btn-s" data-ck-v="1">${t(lang, 'Прийняти всі', 'Принять все')}</button></div></div>
<div class="toast" data-toast hidden></div><div class="fly" data-flybox hidden></div>
<script>window.SHOP=${JSON.stringify({ lang, site: site.id, freeFrom: (cfg.goods || {}).freeFrom || 2000, pixel: !!(cfg.tags || {}).metaPixel }).replace(/</g, '\\u003c')}</script>
<script src="/static/gh/gh.js?v=${site.v}" defer></script>
${cfg.bodyEnd || ''}
</body></html>`;
}
function crumbs(page) {
  const b = J(page.breadcrumbs, []);
  if (!b.length) return '';
  return `<nav class="crumbs" aria-label="breadcrumbs">${b.map((c, i) => (i === b.length - 1 ? `<span>${esc(plain(c.name))}</span>` : `<a href="${esc(c.url)}">${esc(plain(c.name))}</a>`)).join('<i>/</i>')}</nav>
${ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: b.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: plain(c.name), item: c.url })) })}`;
}

// ---------- картка ----------
const LBL = { 'перевірено на собі': ['ok', 'Перевірено', 'Проверено'], 'набір': ['set', 'Набір', 'Набор'], 'хіт': ['hit', 'Хіт', 'Хит'], 'новинка': ['new', 'Новинка', 'Новинка'], 'міні': ['mini', 'Міні', 'Мини'] };
const labelsHtml = (p, lang) => ((p.labels || []).length ? `<span class="stk">${p.labels.map((k) => `<i class="s-${LBL[k][0]}">${LBL[k][lang === 'ru' ? 2 : 1]}</i>`).join('')}</span>` : '');
const placeholder = (p) => `<span class="ph"><span class="ph-b"><b>${esc(p.brand || '')}</b></span></span>`;
const pre = (p, X, lang) => `<span class="c-st">${p.status === 'preorder' ? esc(tr((X.statuses || {}).preorder, lang)) : p.status === 'out' ? esc(tr((X.statuses || {}).out, lang)) : ''}</span>`;
function card(p, lang, X = {}) {
  const imgs = J(p.images, []);
  const vols = (p.variants || []).length > 1 ? p.variants : [];
  const nm = `${p.brand ? p.brand + ' ' : ''}${p.name}${p.line_name ? ' ' + p.line_name : ''}`;
  // ТЗ ч. 6: без ціни - «Скоро» і без кнопки; «Немає в наявності» - «Повідомити про наявність»; обʼєми - «від X ₴», у кошик обʼєм за замовчуванням або перший доступний
  const pick = vols.length ? [p, ...vols].find((v) => v.status !== 'out' && v.price > 0) : (p.status !== 'out' && p.price > 0 ? p : null);
  const priced = (vols.length ? vols : [p]).filter((v) => v.price > 0);
  const out = vols.length ? vols.every((v) => v.status === 'out') : p.status === 'out';
  const aw = J(p.pdata, {}).award;
  return `<div class="card${out ? ' out' : ''}">
<a class="c-img${imgs[1] ? ' two' : ''}" href="${esc(p.href || p.path)}">${labelsHtml(p, lang)}${awTag(aw)}${imgs[0] ? `<img loading="lazy" decoding="async" src="${esc(imgs[0])}" alt="${esc(nm)}" width="400" height="400">${imgs[1] ? `<img class="alt" loading="lazy" decoding="async" src="${esc(imgs[1])}" alt="" width="400" height="400">` : ''}` : placeholder(p)}</a>
<div class="c-b">${p.brand ? `<span class="c-br">${esc(p.brand)}</span>` : ''}<a class="c-t" href="${esc(p.href || p.path)}">${esc(p.name)}${p.line_name ? `<span>${esc(p.line_name)}</span>` : ''}</a>
<span class="c-for">${esc(p.tagline || '')}</span>${pre(out ? { status: 'out' } : p, X, lang)}
<div class="c-f"><span class="c-p${out ? ' off' : ''}">${!priced.length ? `<b class="c-soon">${t(lang, 'Скоро', 'Скоро')}</b>` : `${p.old_price && !vols.length ? `<s>${money(p.old_price)}</s>` : ''}<b>${vols.length ? t(lang, 'від ', 'от ') : ''}${money(Math.min(...priced.map((v) => v.price)))}</b>`}</span><small>${esc(vols.length ? vols.map((v) => String(v.volume || '').replace(/\s*мл$/, '')).filter(Boolean).join(' / ') + (/мл$/.test(vols[0].volume || '') ? ' мл' : '') : p.volume || '')}</small></div>
${out ? `<button type="button" class="btn btn-k" data-notify="${esc(p.sku)}" data-vol="${esc(p.volume || '')}" data-name="${esc(nm)}" data-brand="${esc(p.brand || '')}"><span>🔔 ${t(lang, 'Повідомити про наявність', 'Сообщить о наличии')}</span></button>` : pick ? `<button type="button" class="btn btn-k" data-add="${esc(pick.sku)}" data-price="${pick.price}" data-name="${esc(nm)}">${ic('bag')}<span>${t(lang, 'Додати в кошик', 'В корзину')}</span></button>` : ''}</div></div>`;
}
const grid = (list, lang, X, cls = '') => `<div class="grid ${cls}">${list.map((p) => card(p, lang, X)).join('')}</div>`;
function seoFaq(page, lang, title, faqFirst) {
  const d = J(page.data, {}), faq = d.faq || [];
  if (!page.body_html && !faq.length) return '';
  // SEO-блок під сіткою (п. 4.3): H2 - з поля seoTitle або першим <h2> у тексті з адмінки; порожнє поле - блоку немає
  let body = page.body_html || '';
  const m = body.match(/^\s*<h2[^>]*>([\s\S]*?)<\/h2>/i);
  if (m && !title) body = body.slice(m[0].length);
  const h2 = title ? `<h2>${accent(title)}</h2>` : m ? `<h2>${m[1]}</h2>` : '';
  const seo = body.trim() ? `<div class="seo">${h2}<div class="text clip">${body}</div><button type="button" class="more" data-expand>${t(lang, 'Читати далі', 'Читать дальше')}</button></div>` : '';
  // головна (faqFirst): спершу «Питання», під ним SEO-текст, на всіх ширинах (п. 4.1)
  return `<section class="seo-b"><div class="wrap seo-in${faqFirst ? ' faq-1' : ''}">${faqFirst ? '' : seo}
${faq.length ? `<div class="faq">${d.faqTitle ? `<h2>${accent(d.faqTitle)}</h2>` : ''}${faq.map((f) => `<details><summary>${esc(f.q)}${ic('plus')}</summary><div>${f.a}</div></details>`).join('')}</div>${ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: String(f.a).replace(/<[^>]+>/g, '') } })) })}` : ''}${faqFirst ? seo : ''}</div></section>`;
}

// ---------- головна ----------
function homePage(site, page, x) {
  const lang = page.lang, cfg = site.cfg, H = cfg.home || {}, d = J(page.data, {});
  const hero = H.hero || {};
  const sec = (title, link, linkT, body, cls = '') => `<section class="hs ${cls}"><div class="wrap"><div class="sec-hr"><h2 class="sec-h">${accent(title)}</h2>${link ? `<a class="more" href="${L(lang, link)}">${esc(linkT)} →</a>` : ''}</div>${body}</div></section>`;
  const heroImgs = x.checked.map((p) => J(p.images, [])[0]).filter(Boolean).slice(0, 3);
  const routine = cfg.routine || [];
  const extraR = cfg.routineExtra || [];
  const sbar = '<div class="sbar" aria-hidden="true"><i></i></div>';
  return head(site, page) + header(site, page) + `
<section class="hero"><div class="wrap hero-in"><div class="hero-t"><span class="kick">${esc(tr(hero.kicker, lang))}</span><h1>${accent(tr(hero.title, lang) || page.h1)}</h1><p>${rich(tr(hero.text, lang)).replace('[[ok]]', `<i class="pill-ok">${t(lang, 'Перевірено', 'Проверено')}</i>`)}</p>
<div class="hero-arch" aria-hidden="true">${[0, 1].map((i) => `<span>${heroImgs[i] ? `<img src="${esc(heroImgs[i])}" alt="" width="150" height="150">` : x.checked[i] ? placeholder(x.checked[i]) : ''}</span>`).join('')}</div>
<div class="hero-b">${(hero.buttons || []).map((b, i) => `<a class="btn${i ? ' btn-ol' : ' btn-w'}" href="${L(lang, b.path)}">${esc(tr(b, lang))}</a>`).join('')}</div></div>
<div class="hero-v">${heroImgs.length ? heroImgs.map((u) => `<span><img src="${esc(u)}" alt="" width="200" height="200"></span>`).join('') : '<span></span><span></span><span></span>'}</div></div>
${x.checked.length ? `<div class="wrap hero-c"><span class="kick">${t(lang, 'Спершу собі, потім тобі', 'Сначала себе, потом тебе')}</span><div class="sec-hr"><h2 class="sec-h">${accent(t(lang, 'Перевірено *на собі*', 'Проверено *на себе*'))}</h2><a class="more" href="${L(lang, '/perevireno-na-sobi/')}">${t(lang, 'Усі перевірені', 'Все проверенные')} →</a></div>${grid(x.checked.slice(0, 8), lang, x, 'g-ok g-strip')}${sbar}</div>` : ''}</section>
${sec(t(lang, 'Догляд *крок за кроком*', 'Уход *шаг за шагом*'), (cfg.catalogHub || {}).path, t(lang, 'Увесь каталог', 'Весь каталог'), `<p class="sec-sub">${t(lang, 'Не треба все й одразу. Почни з кроку, якого тобі бракує.', 'Не нужно всё и сразу. Начни с шага, которого тебе не хватает.')}</p><div class="steps">${routine.map((r, i) => { const tn = tintOf(site, x.tree, r.path) || {}; return `<a style="--tile:${tn.tile}" href="${L(lang, r.path)}"><i>${i + 1}</i><b>${esc(tr(r.long || r, lang))}</b><small>${esc(tr(r.sub, lang))}</small><em class="st-ar">›</em></a>`; }).join('')}</div>${extraR.length ? `<div class="steps-x"><span class="kick">${t(lang, 'Додатково', 'Дополнительно')}</span>${extraR.map((r) => { const tn = tintOf(site, x.tree, r.path) || {}; return `<a style="--tile:${tn.tile}" href="${L(lang, r.path)}">+ ${esc(tr(r, lang))}</a>`; }).join('')}</div>` : ''}`, 'hs-rt')}
${cfg.maskBar && cfg.maskBar.on ? `<section class="hs"><div class="wrap"><a class="mbar" href="${L(lang, cfg.maskBar.path)}"><span class="kick">${t(lang, 'Твоя пауза', 'Твоя пауза')}</span><b>${accent('Маска-*бар*')}</b><p>${t(lang, 'Обери маску на свій вечір: зволожити, заспокоїти чи додати сяйва.', 'Выбери маску на свой вечер: увлажнить, успокоить или добавить сияния.')}</p>${(x.mbNights || []).length ? `<span class="mb-ch">${x.mbNights.map((n, i) => `<i>${t(lang, 'вечір', 'вечер')} ${i + 1} · ${esc(n.task)}</i>`).join('')}</span>` : ''}<span class="btn btn-k">${t(lang, 'Обрати маску', 'Выбрать маску')}</span><span class="mb-sw" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span></a></div></section>` : ''}
${sec(t(lang, 'Підбери *за потребою*', 'Подбери *по потребности*'), (cfg.needsHub || {}).path, t(lang, 'Усі потреби', 'Все потребности'), `<p class="sec-sub">${t(lang, 'Знаєш, що турбує, але не знаєш бренд? Почни звідси.', 'Знаешь, что беспокоит, но не знаешь бренд? Начни отсюда.')}</p><div class="need-g">${needTiles(site, lang, 'need-t big')}</div>`)}
${site.cfg.setsOn && (x.sets || []).length ? sec(t(lang, 'Набори й *рутини*', 'Наборы и *рутины*'), '/nabory/', t(lang, 'Усі набори', 'Все наборы'), `<div class="sets-g">${x.sets.slice(0, 4).map((s) => setCard(site, s, lang)).join('')}</div>`, 'hs-box') : ''}
${x.hits.length ? sec(t(lang, 'Хіти з *Кореї*', 'Хиты из *Кореи*'), '/pidbirky/hity-z-korei/', t(lang, 'Усі хіти', 'Все хиты'), grid(x.hits.slice(0, 4), lang, x, 'g-strip g-4') + sbar, 'hs-box') : ''}
${x.winter.length ? sec(t(lang, 'Зимовий *догляд*', 'Зимний *уход*'), '/momenty/zyma/', t(lang, 'Уся підбірка', 'Вся подборка'), grid(x.winter.slice(0, 8), lang, x, 'g-strip') + sbar, 'hs-box hs-w') : ''}
${(H.adv || []).length ? `<section class="wrap adv">${H.adv.map((a) => `<div>${ic(a.icon || 'check')}<span><b>${esc(tr(a.title, lang))}</b><small>${esc(tr(a.text, lang))}</small></span></div>`).join('')}</section>` : ''}
${sec(t(lang, 'Бренди', 'Бренды'), (cfg.brandsHub || {}).path, t(lang, 'Усі бренди А–Я', 'Все бренды А–Я'), megaBrands(site, lang).replace(/<a class="mm-all"[\s\S]*$/, ''))}
${seoFaq(page, lang, d.seoTitle && tr(d.seoTitle, lang), true)}` + footer(site, page);
}

// ---------- каталог: категорія, потреба, актив, бренд, хаби, підбірки, пошук ----------
function qsWith(base, cur, patch) {
  const q = { ...cur, ...patch };
  const s = Object.entries(q).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return base + (s ? '?' + s : '');
}
const fString = (sel) => Object.entries(sel).filter(([, v]) => v.length).map(([k, v]) => `${k}:${v.join('|')}`).join(';');
const FLAG_T = { 'Перевірено на собі': ['Перевірено на собі', 'Проверено на себе'], 'Наявність': ['Тільки в наявності', 'Только в наличии'] };
function routineStrip(site, lang, T, base) {
  const cfg = site.cfg, r = cfg.routine || [];
  if (!r.length) return '';
  const mine = (p) => { let n = T[base]; while (n) { if (n.path === p) return true; n = n.parent && T[n.parent]; } return false; };
  return `<nav class="rtn" aria-label="routine"><div class="wrap rtn-in"><span class="kick">${t(lang, 'твоя рутина', 'твоя рутина')}</span>${r.map((s, i) => `<a class="${mine(s.path) ? 'on' : ''}" href="${L(lang, s.path)}"><i>${i + 1}</i>${esc(tr(s, lang))}</a>`).join('<span class="ar">→</span>')}${(cfg.routineExtra || []).map((s) => `<a class="x${mine(s.path) ? ' on' : ''}" href="${L(lang, s.path)}">+ ${esc(tr(s, lang))}</a>`).join('')}</div></nav>`;
}
// «Потреба» в товарах коротка («Зморшки»), у фільтрі й чипах - як на плитках головної («Зморшки й пружність»)
function needLabel(site, v, lang) { const n = (site.cfg.needs || []).find((x) => x.rule && x.rule.value === v); return n ? tr(n.long || n, lang) : v; }
const fLabel = (site, k, v, lang) => (k === 'Потреба' ? needLabel(site, v, lang) : v);
function chipList(site, lang, names) {
  return (names || []).map((n) => { const ac = tintFor(site, 'actives', n); const a = ac || tintFor(site, 'needs', n); return a ? `<a class="chip" style="--tile:${a.tile};--accent:${a.accent}" href="${L(lang, a.path)}">${esc(ac ? (lang === 'ru' ? a.ru || n : n) : needLabel(site, n, lang))}</a>` : `<span class="chip">${esc(n)}</span>`; }).join('');
}
function listPage(site, page, products, o) {
  const lang = page.lang, d = J(page.data, {});
  const base = o.base || page.path, ub = langPath(base, 'uk');
  const sel = o.sel || {};
  const cur = { f: fString(sel), price: o.price || '', sort: o.sort || '' };
  const T = o.tree || {};
  const node = T[ub];
  const kind = page.type === 'search' ? 'search' : page.type === 'brand' ? 'brand' : node && node.kind ? node.kind : d.hub || (node && node.hub) || (d.rule && d.rule.all) ? 'hub' : 'category';
  const tn = kind === 'brand' || kind === 'search' ? null : tintOf(site, T, ub);
  const toggle = (k, v) => { const ns = { ...sel, [k]: (sel[k] || []).includes(v) ? sel[k].filter((x) => x !== v) : [...(sel[k] || []), v] }; return qsWith(base, cur, { f: fString(ns) }); };
  const active = Object.entries(sel).flatMap(([k, vs]) => vs.map((v) => [k, v]));
  const presets = site.cfg.pricePresets || [];
  const pLabel = ([a, b]) => (!a ? `${t(lang, 'до', 'до')} ${money(b)}` : !b ? `${t(lang, 'від', 'от')} ${money(a)}` : `${a}–${money(b)}`);
  const opts = [['', t(lang, 'Рекомендуємо', 'Рекомендуем')], ['popular', t(lang, 'Популярні', 'Популярные')], ['price_asc', t(lang, 'Дешевші', 'Дешевле')], ['price_desc', t(lang, 'Дорожчі', 'Дороже')], ['new', t(lang, 'Новинки', 'Новинки')]];
  const nextHref = o.num < o.pages ? qsWith(`${base}filter/page=${o.num + 1}/`, cur, {}) : '';
  const pager = o.pages > 1 ? `<nav class="pager">${Array.from({ length: o.pages }, (_, i) => i + 1).map((n) => (n === o.num ? `<b>${n}</b>` : `<a href="${esc(qsWith(n === 1 ? base : `${base}filter/page=${n}/`, cur, {}))}">${n}</a>`)).join('')}</nav>` : '';
  const facs = o.facets || [];
  const flags = facs.filter((f) => f.flag);
  const fgroup = (f) => {
    if (f.price) return `<div class="fg"><b class="fg-h">${t(lang, 'Ціна', 'Цена')}</b>${presets.map((p) => { const v = `${p[0] || ''}-${p[1] || ''}`; return `<a class="fv${o.price === v ? ' on' : ''}" href="${esc(qsWith(base, cur, { price: o.price === v ? '' : v }))}" rel="nofollow"><i></i>${pLabel(p)}</a>`; }).join('')}
<form class="fprice" method="get" action="${esc(base)}">${cur.f ? `<input type="hidden" name="f" value="${esc(cur.f)}">` : ''}<input name="pmin" inputmode="numeric" placeholder="${t(lang, 'від', 'от')}" value="${esc((o.price || '').split('-')[0] || '')}" aria-label="min"><span>–</span><input name="pmax" inputmode="numeric" placeholder="${t(lang, 'до', 'до')}" value="${esc((o.price || '').split('-')[1] || '')}" aria-label="max"><button class="btn btn-s btn-o">OK</button></form></div>`;
    const vals = f.vals;
    return `<div class="fg"><b class="fg-h">${esc(lang === 'ru' && site.cfg.filterRu && site.cfg.filterRu[f.key] || f.key)}</b>${vals.map((v, i) => `<a class="fv${v.on ? ' on' : ''}${i >= 5 && !v.on ? ' fx' : ''}" href="${esc(toggle(f.key, v.v))}" rel="nofollow"><i></i>${esc(fLabel(site, f.key, v.v, lang))}</a>`).join('')}${vals.length > 5 ? `<button type="button" class="fmore" data-fmore>${t(lang, 'ще', 'ещё')} ${vals.length - 5}</button>` : ''}</div>`;
  };
  const filters = facs.length ? `<aside class="flt" data-flt><div class="flt-h"><b>${t(lang, 'Фільтри', 'Фильтры')}</b>${active.length || o.price ? `<a href="${esc(base)}">${t(lang, 'Скинути', 'Сбросить')}</a>` : ''}<button type="button" class="flt-x" data-flt-x aria-label="close">${ic('close')}</button></div>
${flags.length ? `<div class="fg fg-flags">${flags.map((f) => { const v = (f.vals.find((x) => x.v === 'так' || x.v === 'в наявності') || f.vals[0]); return v ? `<a class="fv${v.on ? ' on' : ''}" href="${esc(toggle(f.key, v.v))}" rel="nofollow"><i></i>${esc(FLAG_T[f.key] ? FLAG_T[f.key][lang === 'ru' ? 1 : 0] : f.key)}</a>` : ''; }).join('')}</div>` : ''}
${facs.filter((f) => !f.flag).map(fgroup).join('')}<button type="button" class="btn btn-k flt-ok" data-flt-x>${t(lang, 'Показати', 'Показать')} ${o.total || 0}</button></aside>` : '';
  // чипи над сіткою: підкатегорії (окремі сторінки) або значення «Потреба» / «Тип засобу» (фільтр, noindex)
  const kids = node ? (node.children || []).filter((k) => !k.hidden) : [];
  const sibs = !kids.length && node && node.parent && T[node.parent] && !T[node.parent].hub ? (T[node.parent].children || []).filter((k) => !k.hidden) : [];
  let chips = '';
  const bLines = kind === 'brand' && (d.headType === 'lines' || (!d.headType && (d.lines || []).length >= 3)) ? d.lines || [] : [];
  if (bLines.length) chips = `<a class="${o.line ? '' : 'on'}" href="${esc(base)}">${t(lang, 'Усі', 'Все')}</a>` + bLines.map((l) => `<a class="${o.line === l.name ? 'on' : ''}" href="${esc(`${base}?liniia=${encodeURIComponent(l.name)}`)}" rel="nofollow">${esc(l.name)}</a>`).join('');
  else if (kids.length || sibs.length) { const parent = kids.length ? node : T[node.parent]; chips = `<a class="${ub === parent.path ? 'on' : ''}" href="${L(lang, parent.path)}">${t(lang, 'Усі', 'Все')}</a>` + (kids.length ? kids : sibs).map((k) => `<a class="${k.path === ub ? 'on' : ''}" href="${L(lang, k.path)}">${esc(tr(k, lang))}</a>`).join(''); }
  else {
    const ck = node && node.needChips ? 'Потреба' : ['need', 'active', 'hub', 'collection', 'brand'].includes(kind) ? 'Тип засобу' : '';
    const f = ck && facs.find((x) => x.key === ck);
    // потреби над сіткою (сироватки, креми, тонери): ряд є, навіть якщо потреба одна; порядок сталий, як у меню потреб (п. 4.5)
    if (f && ck === 'Потреба') { const ord = (site.cfg.needs || []).map((n) => n.rule && n.rule.value); f.vals = f.vals.filter((v) => v.n > 0 || v.on).sort((a, b) => (ord.indexOf(a.v) + 1 || 99) - (ord.indexOf(b.v) + 1 || 99)); }
    if (f && (f.vals.length > 1 || (ck === 'Потреба' && f.vals.length))) chips = `<a class="${(sel[ck] || []).length ? '' : 'on'}" href="${esc(qsWith(base, cur, { f: fString({ ...sel, [ck]: [] }) }))}" rel="nofollow">${t(lang, 'Усі', 'Все')}</a>` + f.vals.map((v) => { const nt = ck === 'Потреба' ? tintFor(site, 'needs', v.v) : null; return `<a class="${v.on ? 'on' : ''}"${nt ? ` style="--tile:${nt.tile}"` : ''} href="${esc(toggle(ck, v.v))}" rel="nofollow">${esc(fLabel(site, ck, v.v, lang))}</a>`; }).join('');
  }
  // шапка сторінки за типом
  const intro = o.intro ? `<p class="intro">${bold(o.intro)}</p>` : '';
  let top;
  if (kind === 'need' || kind === 'active' || kind === 'hub' || kind === 'collection') {
    const cards = d.cards || [];
    const side = kind === 'need' && cards.length ? `<div class="h-side"><span class="kick">${t(lang, 'з чого почати · 3 кроки', 'с чего начать · 3 шага')}</span><ol class="h-steps">${cards.map((c, i) => `<li><i>${i + 1}</i><b>${esc(c.t)}</b><small>${esc(c.x || '')}</small></li>`).join('')}</ol></div>`
      : cards.length && langPath(page.path, 'uk') === '/perevireno-na-sobi/' ? `<div class="h-cards pv-c">${cards.map((c) => `<div><b>${esc(c.t)}</b><p>${esc(c.x || '')}</p></div>`).join('')}</div>`
      : cards.length ? `<div class="h-cards">${cards.map((c) => `<div><b>${esc(c.t)}</b><p>${esc(c.x || '')}</p></div>`).join('')}</div>` : '';
    const kick = kind === 'need' ? t(lang, 'підбір за потребою', 'подбор по потребности') : kind === 'active' ? t(lang, 'підбірка за активом', 'подборка по активу') : d.kicker ? tr(d.kicker, lang) : '';
    top = `<section class="ph-t ph-${kind}"><div class="wrap">${crumbs(page)}<div class="ph-g${side ? ' two' : ''}${side.includes('pv-c') ? ' pv' : ''}"><div>${kick ? `<span class="kick">${esc(kick)}</span>` : ''}<h1>${accent(page.h1)}</h1>${intro}${(d.chips || []).length ? `<div class="chips">${chipList(site, lang, d.chips)}</div>` : ''}</div>${side}</div></div></section>`;
  } else if (kind === 'brand') {
    // праворуч: лінійки (ведуть на пошук «бренд + лінійка»); якщо лінійок немає - «Бренд для задач»: 4 потреби, під які в бренду
    // найбільше товарів (дошка с. 73); якщо й потреб немає - «що є в бренду» (типи засобів)
    // Правило (Лена, ч. 3): тип блоку й плитки беруться з даних (аркуш «Шапки брендів» → d.headType / d.lines / d.needs).
    // Без даних: лінійки з дошки, якщо їх ≥3; інакше «Бренд для задач» лише з власних потреб бренду (2–4, без набору за замовчуванням);
    // менше двох власних потреб - блоку немає, лишається опис.
    const all0 = o.all || [];
    const NS = (site.cfg.needs || []).filter((n) => n.rule);
    const cnt = {};
    for (const p of all0) for (const v of [].concat((p.attrs || {})['Потреба'] || [])) cnt[v] = (cnt[v] || 0) + 1;
    const fixed = (d.needs || []).map((v) => NS.find((n) => n.rule.value === v || n.path === v || tr(n.long || n, 'uk') === v)).filter(Boolean);
    const needs = (fixed.length ? fixed : NS.filter((n) => cnt[n.rule.value]).sort((a, b) => cnt[b.rule.value] - cnt[a.rule.value])).slice(0, 4);
    const headType = d.headType || ((d.lines || []).length >= 3 ? 'lines' : needs.length >= 2 ? 'needs' : 'none');
    const lines = d.lines || [];
    // плитка лінійки веде на каталог бренду з фільтром лінійки (?liniia=, товари за кодами з аркуша «Лінійки»)
    const sq = (l) => `${base}?liniia=${encodeURIComponent(l)}`;
    const right = headType === 'none' ? '' : headType === 'lines' && lines.length ? `<div class="b-side"><span class="kick">${t(lang, 'лінійки', 'линейки')}</span><div class="b-lines">${lines.map((l) => `<a${o.line === l.name ? ' class="on"' : ''} href="${esc(sq(l.name))}" rel="nofollow"><b>${esc(l.name)}</b>${l.sub ? `<small>${esc(l.sub)}</small>` : ''}</a>`).join('')}</div></div>`
      : `<div class="b-side"><span class="kick">${t(lang, 'бренд для задач', 'бренд для задач')}</span><div class="b-needs n${needs.length}">${needs.map((n) => { const tn = tintByName(site, n.tint) || {}; return `<a style="--tile:${tn.tile};--accent:${tn.accent}" href="${L(lang, n.path)}">${needIc(n.path)}<b>${esc(tr(n.long || n, lang))}</b><small>${esc(tr(n.sub, lang))}</small></a>`; }).join('')}</div></div>`;
    top = `<section class="br-t"><div class="wrap">${crumbs(page)}<div class="br-plate${right ? ' two' : ''}"><div>${d.country ? `<span class="kick">${esc(tr(d.country, lang))}</span>` : ''}<h1>${esc(d.brand || page.h1)}</h1>${d.cyrHead || d.cyr ? `<p class="cyr">${esc(d.cyrHead || d.cyr)}</p>` : ''}${intro}</div>${right}</div></div></section>`;
  } else if (kind === 'search') {
    top = `<section class="wrap cat-h">${crumbs(page)}<h1>${products.length ? accent(page.h1) : `${t(lang, 'За запитом', 'По запросу')} «${esc(o.q || '')}» <em>${t(lang, 'нічого не знайшли', 'ничего не нашли')}</em>`}</h1></section>`;
  } else {
    top = `${routineStrip(site, lang, T, ub)}<section class="ph-t ph-cat"><div class="wrap">${crumbs(page)}<h1>${accent(page.h1)}</h1>${intro}</div></section>`;
  }
  // сітка; після другого ряду в категоріях - «під твою задачу» з плитками потреб
  let body;
  if (products.length) {
    const tiles = kind === 'category' && o.num === 1 && products.length > 8 && (site.cfg.needs || []).length ? `<div class="g-break"><h2 class="sec-h">${accent(t(lang, 'Під *твою задачу*', 'Под *твою задачу*'))}</h2><div class="need-g">${needTiles(site, lang)}</div></div>` : '';
    const plain1 = kind === 'category' && o.num === 1 && !active.length && !o.price;
    const pick = ['/potreby/zvolozhennia/', '/potreby/pochervoninnia/', '/potreby/pihmentni-pliamy/', '/potreby/pryshchi/'].map((x) => (site.cfg.needs || []).find((n) => n.path === x)).filter(Boolean);
    const help = plain1 && pick.length ? `<div class="card c-help"><span class="kick">${t(lang, 'підбір', 'подбор')}</span><b>${t(lang, 'Не знаєш, що обрати?', 'Не знаешь, что выбрать?')}</b><p>${t(lang, 'Почни з того, що хочеш змінити. Підкажемо 2–3 засоби під задачу.', 'Начни с того, что хочешь изменить. Подскажем 2–3 средства под задачу.')}</p><span class="c-hc">${pick.map((n) => `<a href="${L(lang, n.path)}">${esc(tr(n, lang))}</a>`).join('')}</span></div>` : '';
    const mb = site.cfg.maskBar || {};
    const mbTile = plain1 && mb.on && ub === '/oblychchia/masky/' ? `<a class="card c-mbar" href="${L(lang, mb.path)}"><span class="kick">${t(lang, 'набір · 7 вечорів', 'набор · 7 вечеров')}</span><b>${t(lang, 'Маска-бар', 'Маска-бар')}</b><p>${t(lang, 'Сім масок на тиждень, на кожен вечір своя задача. Дешевше, ніж поштучно.', 'Семь масок на неделю, на каждый вечер своя задача. Дешевле, чем поштучно.')}</p><span class="btn btn-k btn-s">${t(lang, 'Обрати маска-бар', 'Выбрать маска-бар')}</span></a>` : '';
    const cards = (list) => list.map((p) => card(p, lang, o));
    const first = cards(products.slice(0, 8));
    if (help) first.splice(Math.min(3, first.length), 0, help);
    if (mbTile) first.splice(Math.min(6, first.length), 0, mbTile);
    if (o.needSet && site.cfg.setsOn && kind === 'need' && o.num === 1 && !active.length && !o.price && products.length >= 8) first.push(setCard(site, o.needSet, lang, ' set-wide'));
    body = `<div class="grid">${first.join('')}</div>` + (tiles ? tiles : '') + (products.length > 8 ? grid(products.slice(8), lang, o) : '');
    body += nextHref ? `<div class="more-w"><a class="btn btn-o" href="${esc(nextHref)}" data-more>${t(lang, 'Показати ще', 'Показать ещё')}</a></div>` : '';
  } else if (kind === 'search') {
    body = `<div class="empty"><p>${t(lang, 'Спробуй коротше або назву бренду, можна українською: «скін», «медікуб», «біоденс». Або обери, що турбує шкіру.', 'Попробуй короче или название бренда, можно по-русски: «скин», «медикуб», «биоденс». Или выбери, что беспокоит кожу.')}</p><div class="empty-b"><a class="btn btn-k" href="${L(lang, (site.cfg.catalogHub || {}).path || '/kataloh/')}">${t(lang, 'До каталогу', 'В каталог')}</a><a class="btn btn-o" href="${L(lang, (site.cfg.needsHub || {}).path || '/potreby/')}">${t(lang, 'Підібрати за потребою', 'Подобрать по потребности')}</a></div></div>
${(o.hits || []).length ? `<h2 class="sec-h">${accent(t(lang, 'Хіти, *які шукають*', 'Хиты, *которые ищут*'))}</h2>${grid(o.hits.slice(0, 4), lang, o)}` : ''}`;
  } else if (active.length || o.price) {
    body = `<div class="empty"><h2>${t(lang, 'З такими фільтрами нічого немає', 'С такими фильтрами ничего нет')}</h2><p>${t(lang, 'Прибери один із фільтрів, і щось точно знайдеться.', 'Убери один из фильтров, и что-то точно найдётся.')}</p><a class="btn btn-k" href="${esc(base)}">${t(lang, 'Скинути фільтри', 'Сбросить фильтры')}</a></div>`;
  } else {
    body = `<div class="empty"><h2>${t(lang, 'Тут скоро щось буде', 'Здесь скоро что-то будет')}</h2><p>${t(lang, 'А поки глянь засоби, які ми вже перевірили на собі.', 'А пока посмотри средства, которые мы уже проверили на себе.')}</p><a class="btn btn-k" href="${L(lang, '/perevireno-na-sobi/')}">${t(lang, 'Перевірено на собі', 'Проверено на себе')}</a></div>`;
  }
  const bar = page.type === 'search' ? (products.length ? `<div class="bar"><span class="cnt">${o.total || products.length} ${t(lang, 'засобів', 'средств')}</span></div>` : '') : `<div class="bar">${filters ? `<button type="button" class="btn btn-o btn-s m-flt" data-flt-o>${t(lang, 'Фільтри', 'Фильтры')}${active.length ? ` · ${active.length}` : ''}</button>` : ''}<span class="note">${t(lang, 'Спершу перевірені на собі', 'Сначала проверенные на себе')}</span>
${products.length > 1 ? `<label class="sort"><span>${t(lang, 'Сортування', 'Сортировка')}</span><select data-sort aria-label="sort">${opts.map(([v, n]) => `<option value="${v}"${v === (o.sort || '') ? ' selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}</div>
${active.length || o.price ? `<div class="acts">${active.map(([k, v]) => `<a class="act" href="${esc(toggle(k, v))}" rel="nofollow">${esc(fLabel(site, k, v, lang))} ${ic('close')}</a>`).join('')}${o.price ? `<a class="act" href="${esc(qsWith(base, cur, { price: '' }))}" rel="nofollow">${esc(o.price)} ₴ ${ic('close')}</a>` : ''}</div>` : ''}`;
  const seoTitle = d.seoTitle ? tr(d.seoTitle, lang) : '';
  const others = kind === 'need' || kind === 'active' ? (kind === 'need' ? site.cfg.needs : site.cfg.actives || []).filter((x) => x.path !== ub) : [];
  const otherNav = others.length ? `<section class="wrap others"><span class="kick">${kind === 'need' ? t(lang, 'інші потреби', 'другие потребности') : t(lang, 'інші активи', 'другие активы')}</span><div class="chips">${others.map((x) => { const tn = tintByName(site, x.tint) || {}; return `<a class="chip" style="--tile:${tn.tile || ''};--accent:${tn.accent || ''}" href="${L(lang, x.path)}">${esc(tr(x.long || x, lang))}</a>`; }).join('')}</div></section>` : '';
  return head(site, page, '', tn) + header(site, page) + top + `
<section class="wrap cat-b${filters ? ' has-f' : ''}">${filters}<div class="cat-l">${chips ? `<nav class="subc">${chips}</nav>` : ''}${bar}${body}${pager}</div></section>
${o.num > 1 ? '' : seoFaq(page, lang, seoTitle)}${otherNav}` + footer(site, page);
}
function brandsPage(site, page, brands, X) {
  const lang = page.lang, d = J(page.data, {});
  const cfg = site.cfg, hub = (cfg.brandsHub || {}).path || '/brendy/';
  // з цих брендів є сторінки; бренди лише у фільтрі ведуть на каталог з фільтром «Бренд»
  const withPage = new Map(brands.map((b) => [String(b.d.brand).toLowerCase(), b]));
  const cy = cfg.brandCyr || {}; // аркуш «Бренди кирилицею»: кирилиця в усіх 27 брендів
  const all = [...brands.map((b) => ({ name: b.d.brand || b.h1, cyr: cy[b.d.brand] || b.d.cyr || '', href: b.path })),
    ...(cfg.brandsFilterOnly || []).filter((n) => !withPage.has(n.toLowerCase())).map((n) => ({ name: n, cyr: cy[n] || '', href: qsWith(langPath((cfg.catalogHub || {}).path || '/kataloh/', lang), {}, { f: `Бренд:${n}` }) }))]
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  const letters = {};
  for (const b of all) { const k = b.name[0].toUpperCase(); (letters[k] = letters[k] || []).push(b); }
  const pop = (cfg.brands || []).filter((b) => b.pop || b.mega).slice(0, 6);
  return head(site, page) + header(site, page) + `<section class="wrap cat-h">${crumbs(page)}<h1>${accent(page.h1)}</h1>${d.intro ? `<p class="intro">${d.intro}</p>` : ''}
<nav class="abc">${Object.keys(letters).map((k) => `<a href="#b-${esc(k)}">${esc(k)}</a>`).join('')}</nav>
${pop.length ? `<div class="pop"><span class="kick">${t(lang, 'популярні', 'популярные')}</span>${pop.map((b) => `<a href="${L(lang, hub + b.slug + '/')}">${esc(b.name)}</a>`).join('')}</div>` : ''}</section>
<section class="wrap brands">${Object.entries(letters).map(([k, list]) => `<div class="br-g" id="b-${esc(k)}"><h2>${esc(k)}</h2><div class="br-l">${list.map((b) => `<a href="${esc(b.href)}"${b.href.includes('?') ? ' rel="nofollow"' : ''}><b>${esc(b.name)}</b>${b.cyr ? `<small>${esc(b.cyr)}</small>` : ''}<i>→</i></a>`).join('')}</div></div>`).join('')}</section>` + footer(site, page);
}

// ---------- товар ----------
// Реліз 1: назва, бренд, ціна, обʼєм, фото, наявність, кнопка, характеристики. Опис, «Мій відгук», FAQ, «Ключові активи»,
// «Як використовувати» й рекомендації показуємо лише коли поле заповнене (реліз 2).
// нагорода (ТЗ ч. 6, 4.2): закладка на фото (сторінка й каталог) і блок перед «Чому ми його обрали»
const awYear = (aw) => (String(aw.year || '').match(/\d{4}/) || [''])[0];
const awTag = (aw) => (aw ? `<span class="aw-tag"><small>${esc(aw.prize)}</small><b>${esc(awYear(aw))}${aw.place ? ` · №${esc(aw.place)}` : ''}</b></span>` : '');
function awardBlock(aw, lang) {
  const oyw = /olive/i.test(aw.prize);
  // «№{місце} · {категорія} · {премія} {рік}»: категорія у файлі в називному відмінку (доповнення до паку 1, 30.12)
  const head = aw.place ? `№${esc(aw.place)} · ${esc(aw.cat)} · ${esc(aw.prize)} ${esc(aw.year)}` : `${esc(aw.cat ? aw.cat[0].toUpperCase() + aw.cat.slice(1) : '')} · ${esc(aw.prize)} ${esc(aw.year)}`;
  return `<div class="aw"><b class="aw-n">${aw.place ? `№${esc(aw.place)}` : esc(awYear(aw))}</b><div class="aw-b"><p class="aw-t">${head}</p>${(aw.chips || []).length ? `<div class="aw-c">${aw.chips.map((c) => `<span>${esc(c)}</span>`).join('')}</div>` : ''}${oyw ? `<small>${aw.place ? t(lang, 'місце за покупками в мережі Olive Young', 'место по покупкам в сети Olive Young') : t(lang, 'відзнака мережі Olive Young', 'награда сети Olive Young')}</small>` : ''}</div></div>`;
}
function productPage(site, page, prod, x) {
  const lang = page.lang, d = J(page.data, {});
  const imgs = J(prod.images, []);
  const abs = (u) => (u && u.startsWith('/') ? `https://${site.domain}${u}` : u);
  const G = x.G || {};
  // без ціни (ТЗ ч. 6, розділ 1): «Ціна зʼявиться найближчим часом», без кнопки, лічильника, липкої панелі й Offer у розмітці
  const noPrice = !(prod.price > 0), isOut = prod.status === 'out';
  const canBuy = !isOut && !noPrice;
  // губи й руки: рядка «Тип шкіри» в характеристиках немає (п. 5.6)
  const lipsHands = /^\/(ru\/)?(huby|ruky)\//.test(prod.category_path || '');
  const attrs = Object.entries(prod.attrs || {}).filter(([k]) => !k.startsWith('_') && !['Підбірка', 'Код'].includes(k) && !(lipsHands && k === 'Тип шкіри'));
  const faq = d.faq || [];
  const offer = (v) => ({ '@type': 'Offer', sku: v.sku, price: v.price, priceCurrency: 'UAH', availability: `https://schema.org/${v.status === 'in' ? 'InStock' : v.status === 'preorder' ? 'BackOrder' : 'OutOfStock'}`, url: abs(v.href), itemCondition: 'https://schema.org/NewCondition',
    shippingDetails: { '@type': 'OfferShippingDetails', shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'UA' }, shippingRate: { '@type': 'MonetaryAmount', value: v.price >= (G.freeFrom || 2000) ? 0 : ((G.tariffs || {}).np_branch || 90), currency: 'UAH' }, deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: { '@type': 'QuantitativeValue', minValue: 2, maxValue: 4, unitCode: 'DAY' }, transitTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 3, unitCode: 'DAY' } } },
    hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', applicableCountry: 'UA', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 14, returnMethod: 'https://schema.org/ReturnByMail', returnFees: 'https://schema.org/ReturnShippingFees' } });
  const productLd = {
    '@context': 'https://schema.org', '@type': 'Product', name: plain(page.h1) + (prod.volume && !plain(page.h1).includes(prod.volume) ? `, ${prod.volume}` : ''), ...(prod.volume ? { size: prod.volume } : {}), sku: prod.sku, image: imgs.map(abs), description: page.description || undefined,
    ...(prod.brand ? { brand: { '@type': 'Brand', name: prod.brand } } : {}), ...(prod.barcode ? { gtin: prod.barcode } : {}),
    ...(() => { const pv = (x.variants.length > 1 ? x.variants : [prod]).filter((v) => v.price > 0); return pv.length ? { offers: pv.length > 1 ? pv.map(offer) : offer(pv[0]) } : {}; })(),
  };
  const needs = [].concat((prod.attrs || {})['Потреба'] || []).slice(0, 2);
  // Повний шаблон з дошок Product / ProductM. Немає тексту для блоку: до запуску показуємо шаблон з дошки в [дужках]
  // (cfg.templateTexts = true, клас .tpl), після запуску вимикаємо прапорець, і порожні блоки ховаються.
  const TP = !!site.cfg.templateTexts;
  const tp = (s) => (TP ? `<span class="tpl">${esc(s)}</span>` : '');
  const checked = (prod.labels || []).includes('перевірено на собі');
  const my = d.myReview && (d.myReview[lang] || d.myReview.uk);
  const why = d.why ? bold(tr(d.why, lang)) : '';
  const acts = (d.actives || []).filter((a) => a && a.n);
  const notes = (d.notes || []).filter(Boolean);
  const use = d.use && (d.use.steps || []).length ? d.use : null;
  const li = (arr) => `<ul>${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const tli = (arr) => `<ul class="tpl-l">${arr.map((x) => `<li>${tp(x)}</li>`).join('')}</ul>`;
  const forLine = tr(d.forLine, lang) || forWhomLine(prod, lang);
  const pDesc = page.body_html ? `<div class="text">${page.body_html}</div>` : TP ? `<p>${tp('[Опис від «Контенту», 350–700 знаків, без медичних обіцянок. Перше речення — головний запит: «' + plain(page.h1) + '…». Це й SEO-текст сторінки товару.]')}</p><p>${tp('[Другий абзац: як працює головний актив і чого чекати за 4–8 тижнів.]')}</p>` : '';
  // порожнє поле - немає ні заголовка, ні відступу (п. 5.4): «Текстура й запах», «З чим поєднувати», «Важливо знати», «Мій відгук», «Порада», «Зручно знати», «Що в наборі»
  // «Яка вона на шкірі» (ТЗ ч. 5, 4.1): до 3 чипів; є чипи - абзацу «Текстура й запах» немає
  const chips = (d.chips || []).slice(0, 3);
  const chipsHtml = chips.length ? `<div class="pp-chips"><h2 class="kick">${t(lang, 'яка вона на шкірі', 'какая она на коже')}</h2><div>${chips.map((ch) => `<span>${chipIc(ch)}${esc(ch)}</span>`).join('')}</div></div>` : '';
  const texture = d.texture && !chips.length ? esc(tr(d.texture, lang)) : '';
  const pair = d.pair ? esc(tr(d.pair, lang)) : '';
  const tip = d.tip ? tr(d.tip, lang) : '';
  const handy = d.handy ? tr(d.handy, lang) : '';
  const kit0 = [].concat(d.kit ? (d.kit[lang] || d.kit.uk || d.kit) : []).filter((k) => typeof k === 'string' && k.trim());
  const kit = kit0;
  // «Зручно знати» й «Що в наборі» - одразу під «Ключовими активами» (п. 5.5, 5.6)
  const ppx = `${handy ? `<p class="pp-handy"><b>${t(lang, 'Зручно знати', 'Удобно знать')}:</b> ${esc(handy)}</p>` : ''}${kit.length ? `<div class="pp-kit"><h3 class="kick">${t(lang, 'що в наборі', 'что в наборе')}</h3><ul>${kit.map((k) => `<li>${esc(k)}</li>`).join('')}</ul></div>` : ''}`;
  const fw = (d.forWhom || []).length ? li(d.forWhom) : TP ? tli(['[пункт]', '[пункт]', '[пункт]']) : '';
  const nf = (d.notFor || []).length ? li(d.notFor) : TP ? tli(['[пункт, тут і мінус товару]', '[пункт]']) : '';
  const descMain = pDesc ? `<h3>${t(lang, 'Що це і що робить', 'Что это и что делает')}</h3><div class="pp-clip">${pDesc}</div>${texture || pair ? `<div class="pp-tp">${texture ? `<div><h4>${t(lang, 'Текстура й запах', 'Текстура и запах')}</h4><p>${texture}</p></div>` : ''}${pair ? `<div><h4>${t(lang, 'З чим поєднувати', 'С чем сочетать')}</h4><p>${pair}</p></div>` : ''}</div>` : ''}<button type="button" class="more pp-more" data-expand>${t(lang, 'Читати далі', 'Читать дальше')}</button>` : '';
  const fwHtml = fw || nf ? `${fw ? `<div class="fw-y"><h4>${t(lang, 'Кому підійде', 'Кому подойдёт')}</h4>${fw}</div>` : ''}${nf ? `<div class="fw-n"><h4>${t(lang, 'Кому не підійде', 'Кому не подойдёт')}</h4>${nf}</div>` : ''}` : '';
  const attrHtml = attrs.length ? `<dl>${attrs.map(([k, v]) => `<div><dt>${esc(lang === 'ru' ? (site.cfg.filterRu || {})[k] || k : k)}</dt><dd>${[].concat(v).map((x, vi) => { const a = k === 'Потреба' ? tintFor(site, 'needs', x) : k === 'Актив' ? tintFor(site, 'actives', x) : null; const lb = k === 'Тип шкіри' && /^Для вс/.test(x) ? t(lang, 'усі типи', 'все типы') : (lang === 'ru' && d.attrsRu && [].concat(d.attrsRu[k] || [])[vi]) || fLabel(site, k, x, lang); return a ? `<a href="${L(lang, a.path)}">${esc(lb)}</a>` : esc(lb); }).join(', ')}</dd></div>`).join('')}</dl>` : '';
  const inci = d.inci ? `<p class="inci">${esc(d.inci)}</p>` : TP ? `<p>${tp('[Склад INCI дослівно зі стікера]')}</p>` : '';
  // вкладки на десктопі = акордеон на телефоні (ProductM): одні й ті самі блоки, без дублювання тексту
  const panes = [
    descMain && ['d', 'd', t(lang, 'Опис', 'Описание'), descMain, 'pp-dm'],
    fwHtml && ['d', 'f', t(lang, 'Кому підійде й кому ні', 'Кому подойдёт и кому нет'), fwHtml, 'pp-fwp'],
    inci && ['i', 'i', t(lang, 'Склад (INCI)', 'Состав (INCI)'), inci, ''],
    attrHtml && ['a', 'a', t(lang, 'Характеристики', 'Характеристики'), attrHtml, 'pp-a'],
  ].filter(Boolean);
  const tabNames = { d: t(lang, 'Опис', 'Описание'), i: t(lang, 'Склад (INCI)', 'Состав (INCI)'), a: t(lang, 'Характеристики', 'Характеристики') };
  const tabKeys = [...new Set(panes.map((x) => x[0]))];
  const recTabs = [['s', t(lang, 'Схожі засоби', 'Похожие средства'), x.similar || []], ['p', t(lang, 'З чим поєднувати', 'С чем сочетать'), x.related || []], ['b', `${t(lang, 'Ще від', 'Ещё от')} ${prod.brand || ''}`, x.sameBrand || []]].filter((r) => r[2].length);
  const act0 = [].concat((prod.attrs || {})['Актив'] || []).map((a) => tintFor(site, 'actives', a)).find(Boolean);
  const n0 = needs.find((n) => tintFor(site, 'needs', n));
  const need0 = n0 && tintFor(site, 'needs', n0);
  const needCfg = need0 && (site.cfg.needs || []).find((n) => n.path === need0.path);
  const actCfg = act0 && (site.cfg.actives || []).find((n) => n.path === act0.path);
  // банери (ТЗ ч. 5, 4.3): потреба → інакше підкатегорія; актив → інакше друга потреба, інакше розділ; бренд → інакше «Усі [категорія]».
  // Два банери не ведуть на одну сторінку; банер лише коли на сторінці щонайменше 3 товари.
  const cnt = x.count || (() => 99), used = new Set(), banners = [];
  const node = (nd) => nd && [{ path: nd.path }, tr(nd, lang), '', t(lang, 'Дивитись', 'Смотреть')];
  const n1 = needs[1] && tintFor(site, 'needs', needs[1]);
  // текст банера = H1 сторінки, підпис = перше речення її опису (аркуш «Рекомендації»); якщо сторінки немає - запасний текст
  const info = x.pageInfo || (() => null);
  const first = (txt) => { const m = String(txt || '').replace(/\*\*/g, '').match(/^[\s\S]*?[.!?](\s|$)/); return (m ? m[0] : String(txt || '')).trim(); };
  const add = (...cands) => { for (const b of cands) if (b && b[0] && b[0].path && !used.has(b[0].path) && cnt(b[0].path) >= 3) { used.add(b[0].path); const pi = info(b[0].path); banners.push(pi && pi.h1 ? [b[0], plain(pi.h1), first(pi.intro) || b[2], b[3]] : b); return; } };
  add(need0 && [need0, fLabel(site, 'Потреба', n0, lang), needCfg ? tr(needCfg.sub, lang) : '', t(lang, 'Підібрати', 'Подобрать')], node(x.catNode));
  add(act0 && [act0, actCfg && actCfg.h1 ? tr(actCfg.h1, lang) : `${t(lang, 'Засоби з активом', 'Средства с активом')}: ${lang === 'ru' ? act0.ru || act0.name : act0.name}`, '', t(lang, 'Дивитись', 'Смотреть')],
    n1 && [n1, fLabel(site, 'Потреба', needs[1], lang), '', t(lang, 'Підібрати', 'Подобрать')], node(x.catNode), node(x.topNode));
  add(x.brandPath && [{ path: x.brandPath }, prod.brand, t(lang, 'Усі засоби бренду', 'Все средства бренда'), t(lang, 'До бренду', 'К бренду')],
    x.topNode && [{ path: x.topNode.path }, `${t(lang, 'Усі', 'Все')} ${tr(x.topNode, lang).toLowerCase()}`, '', t(lang, 'Дивитись', 'Смотреть')]);
  const PQ = [['Скільки чекати результату?', 'Сколько ждать результата?'], ['Можна разом із ретинолом?', 'Можно вместе с ретинолом?'], ['Чи можна влітку?', 'Можно ли летом?'], ['Це та сама формула, що раніше?', 'Это та же формула, что раньше?'], ['Як вписати в мою рутину?', 'Как вписать в мою рутину?']];
  const pFaq = faq.length ? faq : TP ? PQ.map(([u, r]) => ({ q: t(lang, u, r), a: tp('[Відповідь від «Контенту», 2–4 речення.]'), tpl: 1 })) : [];
  const gFaq = (site.cfg.productFaq || []).map((f) => ({ q: tr(f.q, lang), a: esc(tr(f.a, lang)) }));
  const faqSec = [[t(lang, 'Про засіб', 'О средстве'), pFaq], [t(lang, 'Оплата й доставка', 'Оплата и доставка'), gFaq]].filter((f) => f[1].length);
  const free = G.freeFrom || 2000;
  const shipLines = [
    ['truck', t(lang, `Безкоштовна доставка від ${money(free)}`, `Бесплатная доставка от ${money(free)}`), t(lang, 'Новою Поштою, менші суми за її тарифом', 'Новой Почтой, меньшие суммы по её тарифу')],
    ['gift', t(lang, 'Пробники в кожному замовленні', 'Пробники в каждом заказе'), t(lang, 'Під твій тип шкіри', 'Под твой тип кожи')],
    ['card', x.canMono ? t(lang, 'Оплата онлайн або при отриманні', 'Оплата онлайн или при получении') : t(lang, 'Оплата при отриманні', 'Оплата при получении'), x.canMono ? 'Картка, Apple Pay, Google Pay' : t(lang, 'Без передоплати, у відділенні Нової Пошти', 'Без предоплаты, в отделении Новой Почты')],
  ];
  const nm = `${prod.brand ? prod.brand + ' ' : ''}${prod.name}${prod.line_name ? ' ' + prod.line_name : ''}`;
  const buyBtn = (cls = '') => `<button type="button" class="btn btn-k ${cls}" data-add="${esc(prod.sku)}" data-with-qty data-price="${prod.price}" data-name="${esc(nm)}">${ic('bag')}<span>${t(lang, 'Додати в кошик', 'Добавить в корзину')}</span></button>`;
  const allFaq = [...faq, ...gFaq];
  const ntfBtn = (cls = '') => `<button type="button" class="btn btn-k ${cls}" data-notify="${esc(prod.sku)}" data-vol="${esc(prod.volume || '')}" data-name="${esc(nm)}"${x.catNode ? ` data-sim="${L(lang, x.catNode.path)}" data-sim-n="${esc(tr(x.catNode, lang).toLowerCase())}"` : ''} data-brand="${esc(prod.brand || '')}"><span>🔔 ${t(lang, 'Повідомити про наявність', 'Сообщить о наличии')}</span></button>`;
  // вибір обʼєму (ТЗ ч. 6, 8.7): чипи за зростанням обʼєму, обраний темний, відсутній перекреслений, але клікабельний; адреса ?variant=30-ml
  const volChips = x.variants.length > 1 ? `<div class="vars">${x.variants.map((v) => `<a class="${v.sku === prod.sku ? 'on' : ''}${v.status === 'out' ? ' off' : ''}" href="${esc(v.href)}" rel="nofollow" data-var${v.sku === prod.sku ? ' aria-current="true"' : ''}>${esc(v.volume || v.sku)}</a>`).join('')}</div>` : '';
  const aw = d.award, awBlock = aw ? awardBlock(aw, lang) : '';
  // галерея: фото → текстура → в руці → «на собі» (лише «Перевірено») → стікер і склад → «активи й кому»
  const GAL = [t(lang, 'фото', 'фото'), t(lang, 'текстура', 'текстура'), t(lang, 'в руці', 'в руке'), checked && t(lang, 'на собі', 'на себе'), t(lang, 'стікер і склад', 'стикер и состав'), t(lang, 'активи й кому', 'активы и кому')].filter(Boolean);
  const thumbs = imgs.length > 1 ? imgs.map((u, i) => `<button type="button" class="${i ? '' : 'on'}" data-img="${i}"><img src="${esc(u)}" alt="" width="72" height="72" loading="lazy"></button>`).join('')
    : '';
  // відгуки покупців (блок «Відгуки»): фільтр за типом шкіри, поки немає - «Будь першою»
  const RV = x.reviews || [];
  const avg = RV.length ? RV.reduce((a, r) => a + r.rating, 0) / RV.length : 0;
  const stars = (n) => `<span class="stars" aria-label="${n}/5">${'★'.repeat(Math.round(n))}<i>${'★'.repeat(5 - Math.round(n))}</i></span>`;
  const SK = [['Жирна', 'Жирная'], ['Комбінована', 'Комбинированная'], ['Суха', 'Сухая'], ['Чутлива', 'Чувствительная']];
  const plural = (n) => (lang === 'ru' ? (n % 10 === 1 && n % 100 !== 11 ? 'отзыв' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'отзыва' : 'отзывов') : (n % 10 === 1 && n % 100 !== 11 ? 'відгук' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'відгуки' : 'відгуків'));
  const rvForm = `<form class="rv-f" data-rv-form hidden><input type="hidden" name="sku" value="${esc(prod.sku)}"><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
<fieldset class="rv-st"><legend>${t(lang, 'Оцінка', 'Оценка')}</legend>${[5, 4, 3, 2, 1].map((n) => `<input type="radio" name="rating" value="${n}" id="rv${n}" required><label for="rv${n}" title="${n}">★</label>`).join('')}</fieldset>
<label>${t(lang, 'Імʼя', 'Имя')}<input name="author" maxlength="40" autocomplete="given-name"></label>
<label>${t(lang, 'Тип шкіри', 'Тип кожи')}<select name="skin"><option value=""></option>${SK.map(([u, r]) => `<option value="${u}">${esc(t(lang, u, r))}</option>`).join('')}</select></label>
<label>${t(lang, 'Відгук', 'Отзыв')}<textarea name="text" rows="4" maxlength="1500" required></textarea></label>
<button class="btn btn-k">${t(lang, 'Надіслати', 'Отправить')}</button><p class="rv-ok" hidden>${t(lang, 'Дякуємо! Відгук зʼявиться після перевірки.', 'Спасибо! Отзыв появится после проверки.')}</p></form>`;
  const rvSec = `<section class="wrap pp-rev" id="reviews" data-rv><div class="rv-h"><h2 class="sec-h">${t(lang, 'Відгуки', 'Отзывы')}</h2>${RV.length ? `<div class="rv-s"><b>${avg.toFixed(1).replace('.', ',')}</b><span>${stars(avg)}<small>${RV.length} ${plural(RV.length)}</small></span></div>` : ''}${d.oy ? `<div class="rv-oy"><b>${esc(d.oy.score)}</b><span>${stars(parseFloat(String(d.oy.score).replace(',', '.')))}<small>Olive Young Global · ${esc(d.oy.count)} ${plural(parseInt(String(d.oy.count).replace(/\D/g, ''), 10) || 0)}${d.oy.date ? ` · ${t(lang, 'дані на', 'данные на')} ${esc(d.oy.date)}` : ''}</small></span></div>` : ''}<div class="rv-b">${RV.length > 3 ? `<button type="button" class="btn btn-o btn-s" data-rv-all>${t(lang, 'Усі відгуки', 'Все отзывы')}</button>` : ''}<button type="button" class="btn btn-k btn-s" data-rv-open>${t(lang, 'Написати відгук', 'Написать отзыв')}</button></div></div>
${RV.length ? `<div class="chips rv-c">${[['', t(lang, 'Усі', 'Все')], ...SK.map(([u, r]) => [u, t(lang, u, r)])].map(([v, n], i) => `<button type="button" class="chip${i ? '' : ' on'}" data-rv-skin="${v}">${esc(n)}</button>`).join('')}</div>
<div class="rv-l">${RV.map((r, i) => `<div class="rv"${i > 2 ? ' data-rv-more hidden' : ''} data-skin="${esc(r.skin || '')}">${stars(r.rating)}<p>${esc(r.text)}</p><small><b>${esc(r.author || t(lang, 'Покупниця', 'Покупательница'))}</b>${r.skin ? ` · ${t(lang, 'шкіра', 'кожа')}: ${esc(r.skin.toLowerCase())}` : ''} · ${new Date(r.created_at).toLocaleDateString('uk-UA')}</small></div>`).join('')}</div>` : `<p class="rv-0">${t(lang, 'Будь першою', 'Будь первой')}</p>`}
${rvForm}</section>`;
  const productLd2 = RV.length ? { ...productLd, aggregateRating: { '@type': 'AggregateRating', ratingValue: Math.round(avg * 10) / 10, reviewCount: RV.length }, review: RV.slice(0, 5).map((r) => ({ '@type': 'Review', reviewRating: { '@type': 'Rating', ratingValue: r.rating }, author: { '@type': 'Person', name: r.author || 'Покупниця' }, reviewBody: r.text })) } : productLd;
  const catName = x.catNode ? tr(x.catNode, lang) : '';
  const ldFaq = allFaq.length ? ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: allFaq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: String(f.a).replace(/<[^>]+>/g, '') } })) }) : '';
  return head(site, page, ld(productLd2) + ldFaq) + header(site, page) + `
<div class="wrap pp-top">${crumbs(page)}</div>
<div class="wrap pp">
<section class="pp-g"><div class="pp-main" data-swipe>${labelsHtml(prod, lang)}${awTag(d.award)}${imgs.length ? imgs.map((u, i) => `<img src="${esc(u)}"${srcs(u)} alt="${esc((d.alts || [])[i] || [`${prod.brand} ${[prod.name, prod.line_name].filter(Boolean).join(' ')}`, prod.volume, frameOf(u, lang)].filter(Boolean).join(', '))}" width="700" height="700"${i ? ' loading="lazy"' : ' fetchpriority="high"'}>`).join('') : placeholder(prod)}</div>
${thumbs ? `<div class="pp-th">${thumbs}</div>` : ''}${imgs.length > 1 ? `<div class="pp-dots" aria-hidden="true">${imgs.map((u, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}</section>
<section class="pp-i">
${prod.brand ? (x.brandPath ? `<a class="pp-br" href="${esc(x.brandPath)}">${esc(prod.brand)} →</a>` : `<span class="pp-br">${esc(prod.brand)}</span>`) : ''}
<h1>${prod.brand ? `${esc(prod.brand)} ` : ''}${esc(prod.name)}${prod.line_name ? ` <em>${esc(prod.line_name)}</em>` : ''}</h1>
${forLine ? `<p class="pp-for">${esc(forLine)}</p>` : ''}
${needs.length ? `<div class="chips">${chipList(site, lang, needs).replace(/<\/a>/g, ' →</a>')}</div>` : ''}
${(x.family || []).length ? `<div class="fam"><span class="kick">${esc(x.famKey === 'Відтінок' ? t(lang, 'Відтінок', 'Оттенок') : t(lang, 'Аромат', 'Аромат'))}</span><div class="vars">${x.family.map((v) => `<a class="${v.sku === prod.sku ? 'on' : ''}${v.status === 'out' ? ' off' : ''}" href="${esc(v.href)}"${v.sku === prod.sku ? ' aria-current="page"' : ''}>${esc([].concat(v.attrs[x.famKey])[0])}</a>`).join('')}</div></div>` : ''}
<div class="pp-p${isOut ? ' off' : ''}">${noPrice ? `<b class="pp-soon">${t(lang, 'Ціна зʼявиться найближчим часом', 'Цена появится в ближайшее время')}</b>` : `${prod.old_price ? `<s>${money(prod.old_price)}</s>` : ''}<b>${money(prod.price)}</b>`}${prod.volume ? `<span>${esc(prod.volume)}</span>` : ''}${d.oy ? `<a class="pp-oy" href="#reviews"><i>★</i> <b>${esc(d.oy.score)}</b> ${t(lang, 'на', 'на')} Olive Young Global</a>` : ''}</div>
<p class="st st-${prod.status}"><i></i>${esc(tr(x.statuses[prod.status], lang))}</p>
${volChips ? `<div class="vol"><span class="vol-l">${t(lang, 'Обʼєм', 'Объём')}</span>${volChips}</div>` : ''}
${canBuy ? `<div class="pp-buy"><div class="qty"><button type="button" data-q="-1" aria-label="-">−</button><input value="1" inputmode="numeric" data-qty aria-label="qty"><button type="button" data-q="1" aria-label="+">+</button></div>${buyBtn('btn-l')}</div>` : isOut ? `${ntfBtn('btn-l pp-ntf')}<p class="pp-ntf-n">${t(lang, 'Напишемо на пошту або у Viber, щойно засіб зʼявиться.', 'Напишем на почту или в Viber, как только средство появится.')}</p>` : ''}
<p class="pp-note">${t(lang, `Доставка Новою Поштою за тарифом перевізника. Безкоштовно від ${money(free)}.`, `Доставка Новой Почтой по тарифу перевозчика. Бесплатно от ${money(free)}.`)}</p>
${awBlock}${why || TP ? `<div class="pp-why"><span class="kick">${t(lang, 'чому ми його обрали', 'почему мы его выбрали')}</span><div class="text">${why || tp('[«Чому ми його обрали» від «Контенту», 200–300 знаків: чому цей товар у нас і кому він. Без мінусів: мінус — у «Кому не підійде».]')}</div></div>` : ''}
${d.my && d.my.text ? `<div class="my my2"><span class="kick">${checked ? '<i class="pill-ok">Перевірено на собі</i> ' : ''}мій відгук</span>${d.my.title ? `<b class="my-t">${esc(d.my.title)}</b>` : ''}${x.myPhoto ? `<img class="my-ph" src="${esc(x.myPhoto)}" alt="" width="72" height="72" loading="lazy">` : ''}<blockquote>${esc(d.my.text)}</blockquote>${d.my.skin || d.my.weeks ? `<p class="my-m">${[d.my.skin ? `${t(lang, 'Моя шкіра', 'Моя кожа')}: ${esc(d.my.skin)}` : '', d.my.weeks ? `${t(lang, 'Користуюсь', 'Пользуюсь')}: ${esc(d.my.weeks)} ${plW(+d.my.weeks, lang)}` : ''].filter(Boolean).join(' · ')}</p>` : ''}${d.my.sign ? `<p class="my-s">${esc(d.my.sign)}</p>` : ''}</div>` : ''}
${site.cfg.setsOn && (x.inSets || []).length ? `<a class="pp-inset" href="${esc(x.inSets[0].href)}"><span class="kick">${t(lang, 'є в наборі', 'есть в наборе')}</span><b>${esc(x.inSets[0].name)}</b><small>${x.inSets[0].n} ${t(lang, 'засоби', 'средства')}${x.inSets[0].cheaper > 0 ? ` · ${t(lang, 'дешевше на', 'дешевле на')} ${money(x.inSets[0].cheaper)}` : ''}</small><i>→</i></a>` : ''}
<ul class="pp-ship">${shipLines.map(([i, b, s]) => `<li>${ic(i)}<span><b>${esc(b)}</b><small>${esc(s)}</small></span></li>`).join('')}</ul>
</section></div>
${acts.length || notes.length || handy || kit.length || TP ? `<section class="wrap pp-info">
${acts.length ? `<div class="pp-acts"><h2 class="kick">${t(lang, 'ключові активи', 'ключевые активы')}</h2>${acts.map((a) => { const at = tintFor(site, 'actives', a.n); const inner = `<span class="dot"></span><b>${esc(at && lang === 'ru' ? at.ru || a.n : a.n)}</b><small>${esc(a.x || '')}</small>`; return at ? `<a style="--tile:${at.tile};--accent:${at.accent}" href="${L(lang, at.path)}">${inner}<i>→</i></a>` : `<div>${inner}</div>`; }).join('')}${chipsHtml}${ppx}</div>` : TP ? `<div class="pp-acts"><h2 class="kick">${t(lang, 'ключові активи', 'ключевые активы')}</h2>${[1, 2, 3].map(() => `<div><span class="dot"></span><b>${tp('[Актив]')}</b><small>${tp('[що робить, 3–6 слів]')}</small></div>`).join('')}${ppx}</div>` : ''}
${!acts.length && !TP && ppx ? `<div class="pp-acts">${ppx}</div>` : ''}
${chips.length && !acts.length ? `<div class="pp-acts">${chipsHtml}</div>` : ''}
${notes.length ? `<div class="pp-notes"><h2 class="kick">${t(lang, 'важливо знати', 'важно знать')}</h2><ul>${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}
</section>` : ''}
${use || TP ? `<section class="wrap"><div class="pp-use"><div class="pu-h"><h2 class="kick">${t(lang, 'як використовувати', 'как использовать')}</h2><b class="pp-when">${use && use.when ? esc(use.when) : tp('[Коли: увечері, щодня]')}</b><p>${use && use.step ? esc(use.step) : tp('[Крок рутини: після чого, перед чим]')}</p>${use && use.how ? `<span class="pp-how"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5s6.5 7.1 6.5 11.8a6.5 6.5 0 0 1-13 0C5.5 9.6 12 2.5 12 2.5z"/></svg>${esc(use.how)}</span>` : ''}</div><ol>${(use ? use.steps : ['[крок]', '[крок]', '[крок]', '[крок]']).map((x2, i) => `<li><i>${i + 1}</i><span>${use ? esc(x2) : tp(x2)}</span></li>`).join('')}</ol>${tip ? `<p class="pp-tip"><b>${t(lang, 'Порада', 'Совет')}:</b> ${esc(tip)}</p>` : ''}</div></section>` : ''}
${panes.length ? `<section class="wrap pp-tabs" data-tabs><div class="tabs-h pp-tl" role="tablist">${tabKeys.map((k, i) => `<button type="button" role="tab" class="${i ? '' : 'on'}" data-tab="${k}">${esc(tabNames[k])}</button>`).join('')}</div><div class="pp-pn">${panes.map(([k, id, n, h, cls], i) => `<details class="pp-d ${cls}" data-pane="${k}" data-acc="${id}" open${k === tabKeys[0] ? '' : ' hidden'}><summary>${esc(n)}${ic('plus')}</summary><div class="pp-db">${h}</div></details>`).join('')}</div></section>` : ''}
${rvSec}
${recTabs.length ? `<section class="pp-rec" data-tabs><div class="wrap"><div class="sec-hr"><h2 class="sec-h">${accent(t(lang, 'Тобі може *підійти*', 'Тебе может *подойти*'))}</h2>${catName && x.catNode ? `<a class="more" href="${L(lang, x.catNode.path)}">${t(lang, 'Усі', 'Все')} ${esc(catName.toLowerCase())} →</a>` : ''}</div><div class="tabs-h">${recTabs.map(([k, n], i) => `<button type="button" class="${i ? '' : 'on'}" data-tab="${k}">${esc(n)}</button>`).join('')}</div>${recTabs.map(([k, , list], i) => `<div class="tab" data-pane="${k}"${i ? ' hidden' : ''}>${list.length ? `${grid(list.slice(0, 8), lang, x, 'g-strip')}<div class="sbar" aria-hidden="true"><i></i></div>` : `<p class="rec-0"><a class="btn btn-o" href="${esc(x.brandPath || `${lang === 'ru' ? '/ru' : ''}/search/?q=${encodeURIComponent(prod.brand || '')}`)}">${t(lang, 'Усі засоби бренду', 'Все средства бренда')} →</a></p>`}</div>`).join('')}</div></section>` : ''}
${banners.length ? `<section class="wrap pp-bans"><div class="pp-ban${banners.length === 2 ? ' two' : ''}">${banners.map(([a, title, sub, go]) => `<a class="${a.tile ? '' : 'pb-br'}" href="${L(lang, a.path)}"${a.tile ? ` style="--tile:${a.tile};--accent:${a.accent}"` : ' style="--tile:#E6DFD3"'}><span class="pb-t"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="pb-go">${esc(go)} →</span></a>`).join('')}</div></section>` : ''}
${faqSec.length ? `<section class="wrap pp-faq"><div class="pp-fq-h"><h2 class="sec-h">${accent(t(lang, 'Маєш *питання?*', 'Есть *вопросы?*'))}</h2><p class="muted">${t(lang, 'Про засіб, оплату й доставку. Не знайшла відповідь? Напиши нам, відповімо в робочий час.', 'О средстве, оплате и доставке. Не нашла ответ? Напиши нам, ответим в рабочее время.')}</p><a class="btn btn-k" href="${L(lang, '/kontakty/')}">${t(lang, 'Написати нам', 'Написать нам')}</a></div><div class="faq">${faqSec.map(([h, list], j) => `<details class="fq-s"${j ? '' : ' open'}><summary><h3>${esc(h)}</h3>${ic('down')}</summary>${list.map((f, i) => `<details${!j && !i ? ' open' : ''}><summary>${esc(f.q)}${ic('plus')}</summary><div>${f.a}</div></details>`).join('')}</details>`).join('')}</div></section>` : ''}
${x.seoHtml ? `<section class="wrap pp-seo"><div class="pp-seo-in"><div class="pp-seo-b text" data-seo>${x.seoHtml}</div><button type="button" class="pp-seo-m" data-seo-t aria-expanded="false"><span>${t(lang, 'Читати далі', 'Читать дальше')} ↓</span><span hidden>${t(lang, 'Згорнути', 'Свернуть')} ↑</span></button></div></section>` : ''}
<div class="sticky-buy${canBuy ? '' : ' sb-out'}${volChips ? ' sb-var' : ''}" data-sticky${!canBuy && !isOut ? ' hidden' : ''}><div class="wrap sb-in">${imgs[0] ? `<img src="${esc(imgs[0])}" alt="" width="44" height="44">` : ''}<span class="sb-n">${prod.brand ? `<small>${esc(prod.brand)}</small>` : ''}${esc(prod.name)}${prod.line_name ? ` <em>${esc(prod.line_name)}</em>` : ''}</span><span class="sb-p">${noPrice ? '' : `<b>${money(prod.price)}</b>`}${volChips ? `<button type="button" class="sb-ch" data-sb-go=".vol">${esc(prod.volume)} · ${t(lang, 'змінити', 'изменить')} ↑</button>` : prod.volume ? `<small>${esc(prod.volume)}</small>` : ''}</span>${volChips ? volChips.replace('class="vars"', 'class="vars sb-v"') : ''}${canBuy ? buyBtn('sb-d') : isOut ? ntfBtn('sb-d') : ''}
${!canBuy ? (isOut ? ntfBtn('sb-m') : '') : `<button type="button" class="btn btn-k sb-m" data-add="${esc(prod.sku)}" data-with-qty data-price="${prod.price}" data-name="${esc(nm)}">${ic('bag')}<span>${t(lang, 'Додати в кошик', 'Добавить в корзину')}${volChips ? '' : `<i>·</i>${money(prod.price)}`}</span></button>`}</div></div>
<script>window.SHOP_PRODUCT=${JSON.stringify({ sku: prod.sku, name: nm, price: prod.price, brand: prod.brand || '' }).replace(/</g, '\\u003c')}</script>` + footer(site, page);
}
// «Для кого» під H1 (дошка Product): з характеристик «Тип шкіри» + «Потреба», якщо немає ручного d.forLine
const SKIN_G = { 'Жирна': ['жирної', 'жирной'], 'Комбінована': ['комбінованої', 'комбинированной'], 'Суха': ['сухої', 'сухой'], 'Чутлива': ['чутливої', 'чувствительной'], 'Нормальна': ['нормальної', 'нормальной'] };
const NEED_W = { 'Прищі й постакне': ['з висипаннями й постакне', 'с высыпаниями и постакне'], 'Почервоніння': ['з почервонінням', 'с покраснением'], 'Пігментні плями': ['з пігментними плямами', 'с пигментными пятнами'], 'Зморшки': ['зі зморшками', 'с морщинами'], 'Мішки й кола під очима': ['з мішками й колами під очима', 'с мешками и кругами под глазами'], 'Зволоження': ['якій бракує зволоження', 'которой не хватает увлажнения'] };
function forWhomLine(p, lang) {
  const a = p.attrs || {}, ix = lang === 'ru' ? 1 : 0, and = lang === 'ru' ? ' и ' : ' й ';
  const sk = [].concat(a['Тип шкіри'] || []);
  const sg = sk.includes('Для всіх') || !sk.length ? null : sk.map((x) => (SKIN_G[x] || [])[ix]).filter(Boolean);
  const nd = [].concat(a['Потреба'] || []).map((x) => (NEED_W[x] || [])[ix]).filter(Boolean).slice(0, 2);
  const join = (arr) => (arr.length > 1 ? arr.slice(0, -1).join(', ') + and + arr[arr.length - 1] : arr[0] || '');
  if (!sg && !nd.length) return '';
  return `${lang === 'ru' ? 'Для' : 'Для'} ${sg && sg.length ? `${join(sg)} ${lang === 'ru' ? 'кожи' : 'шкіри'}` : lang === 'ru' ? 'любого типа кожи' : 'будь-якого типу шкіри'}${nd.length ? ' ' + nd.join(lang === 'ru' ? ' и ' : ' та ') : ''}`;
}

// ---------- блог (дошки «Блог», «Стаття блогу») ----------
const RUBRICS = [['Як користуватися', 'Как пользоваться', 'mint'], ['Актив простими словами', 'Актив простыми словами', 'periwinkle'], ['Перевірено на собі', 'Проверено на себе', 'sage'], ['Рутини', 'Рутины', 'lavender'], ['Питання шкіри', 'Вопросы кожи', 'blush']];
const rubTint = (site, r) => { const x = RUBRICS.find((k) => k[0] === r || k[1] === r); return (x && tintByName(site, x[2])) || {}; };
function postCard(site, a, lang) {
  const d = J(a.data, {}), tn = rubTint(site, d.rubric);
  return `<a class="post" href="${esc(a.path)}" data-rub="${esc(d.rubric || '')}" style="--tile:${tn.tile || ''}"><span class="post-c">${d.cover ? `<img src="${esc(d.cover)}" alt="" width="600" height="400" loading="lazy">` : `<span class="post-br">${(d.brands || []).map((b) => `<i>${esc(b)}</i>`).join('')}</span>`}</span><span class="post-d">${esc([d.rubric, d.min ? `${d.min} ${t(lang, 'хв', 'мин')}` : ''].filter(Boolean).join(' · '))}</span><b>${esc(plain(a.h1))}</b></a>`;
}
function blogPage(site, page, arts) {
  const lang = page.lang, d = J(page.data, {});
  const rubs = RUBRICS.map((r) => (lang === 'ru' ? r[1] : r[0]));
  return head(site, page) + header(site, page) + `<section class="wrap cat-h blog-h">${crumbs(page)}${d.kicker ? `<span class="kick">${esc(d.kicker)}</span>` : ''}<h1>${accent(page.h1)}</h1>${d.intro ? `<p class="intro">${esc(d.intro)}</p>` : ''}
${arts.length ? `<nav class="subc" data-rubs><a class="on" href="#" data-rub="">${t(lang, 'Усі', 'Все')}</a>${rubs.map((r) => `<a href="#" data-rub="${esc(r)}">${esc(r)}</a>`).join('')}</nav>` : ''}</section>
<section class="wrap posts">${arts.length ? arts.map((a) => postCard(site, a, lang)).join('') : `<p class="muted">${t(lang, 'Перші статті вже пишемо.', 'Первые статьи уже пишем.')}</p>`}</section>` + footer(site, page);
}
function articlePage(site, page, products, X) {
  const lang = page.lang, d = J(page.data, {}), tn = rubTint(site, d.rubric);
  let n = 0; const toc = [];
  let html = String(page.body_html || '').replace(/<h2([^>]*)>([\s\S]*?)<\/h2>/gi, (m, a, x) => { n += 1; toc.push([`s${n}`, x.replace(/<[^>]+>/g, '')]); return `<h2 id="s${n}"${a}>${x}</h2>`; });
  const steps = d.steps || [], faq = d.faq || [];
  if (steps.length) toc.push(['how', d.stepsTitle || t(lang, 'Як користуватися', 'Как пользоваться')]);
  if (d.notes) toc.push(['note', t(lang, 'Важливо знати', 'Важно знать')]);
  if (faq.length) toc.push(['faq', t(lang, 'Часті питання', 'Частые вопросы')]);
  const my = d.myReview && tr(d.myReview, lang);
  return head(site, page, ld({ '@context': 'https://schema.org', '@type': 'Article', headline: plain(page.h1), datePublished: d.date, author: { '@type': 'Organization', name: site.name }, image: d.cover ? `https://${site.domain}${d.cover}` : undefined })
    + (faq.length ? ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: String(f.a).replace(/<[^>]+>/g, '') } })) }) : '')) + header(site, page) + `
<article class="wrap art" style="--tile:${tn.tile || ''}">${crumbs(page)}
<header class="art-h"><span class="kick">${esc([d.rubric, d.min ? `${d.min} ${t(lang, 'хв', 'мин')}` : '', d.date || ''].filter(Boolean).join(' · '))}</span><h1>${accent(page.h1)}</h1>${d.lead ? `<p class="lead">${esc(tr(d.lead, lang))}</p>` : ''}<p class="muted">${t(lang, 'Текст', 'Текст')}: Girl hour${d.checked ? ` · ${esc(tr(d.checked, lang))}` : ''}</p></header>
<div class="art-cover">${d.cover ? `<img src="${esc(d.cover)}" alt="" width="1200" height="600">` : `<span class="post-br">${(d.brands || []).map((b) => `<i>${esc(b)}</i>`).join('')}</span>`}</div>
<div class="art-g"><div class="art-b">
${(d.short || []).length ? `<div class="art-short"><span class="kick">${t(lang, 'коротко', 'коротко')}</span><ul>${d.short.map((x) => `<li>${ic('check')}${esc(x)}</li>`).join('')}</ul></div>` : ''}
${toc.length ? `<details class="art-toc-m"><summary>${t(lang, 'У статті', 'В статье')} · ${toc.length}</summary>${toc.map(([id, x]) => `<a href="#${id}">${esc(x)}</a>`).join('')}</details>` : ''}
<div class="text">${legalFill(site, html)}</div>
${steps.length ? `<h2 id="how">${esc(d.stepsTitle || t(lang, 'Як користуватися', 'Как пользоваться'))}</h2><ol class="art-steps">${steps.map((x, i) => `<li><i>${i + 1}</i><span>${esc(x)}</span></li>`).join('')}</ol>` : ''}
${d.notes ? `<div class="note-y" id="note"><b>${t(lang, 'Важливо знати', 'Важно знать')}</b><p>${esc(tr(d.notes, lang))}</p></div>` : ''}
${my ? `<div class="my"><span class="kick">${t(lang, 'мій відгук', 'мой отзыв')}</span><blockquote>${esc(my)}</blockquote></div>` : ''}
${faq.length ? `<div class="faq" id="faq"><h2>${t(lang, 'Часті питання', 'Частые вопросы')}</h2>${faq.map((f) => `<details><summary>${esc(f.q)}${ic('plus')}</summary><div>${esc(f.a)}</div></details>`).join('')}</div>` : ''}
</div>${toc.length ? `<nav class="art-toc"><span class="kick">${t(lang, 'у статті', 'в статье')}</span>${toc.map(([id, x]) => `<a href="#${id}">${esc(x)}</a>`).join('')}</nav>` : ''}</div></article>
${products.length ? `<section class="wrap sec"><h2 class="sec-h">${t(lang, 'Що взяти', 'Что взять')}</h2>${grid(products, lang, X)}</section>` : ''}
${(X.more || []).length ? `<section class="wrap sec"><div class="sec-hr"><h2 class="sec-h">${t(lang, 'Читай також', 'Читай также')}</h2><a class="more" href="${L(lang, '/blog/')}">${t(lang, 'Усі статті', 'Все статьи')} →</a></div><div class="posts">${X.more.map((a) => postCard(site, a, lang)).join('')}</div></section>` : ''}` + footer(site, page);
}

// ---------- «Підбір за потребою» (дошка NeedsAll): плитки сімох потреб і «Вечір з подружкою» ----------
function needsPage(site, page) {
  const lang = page.lang, d = J(page.data, {}), cfg = site.cfg;
  const tile = (n, extra) => { const tn = tintByName(site, n.tint) || {}; const a = n.all || {}; return `<a class="na-t${extra ? ' na-ev' : ''}" style="--tile:${tn.tile || ''};--accent:${tn.accent || ''}" href="${L(lang, n.path)}"><b>${accent(tr(n.long || n, lang))}</b>${a.text ? `<p>${esc(tr(a.text, lang))}</p>` : ''}${(a.chips || []).length ? `<span class="na-c">${a.chips.map((c) => { const ac = tintFor(site, 'actives', c); return `<i>${esc(ac && lang === 'ru' ? ac.ru || c : c)}</i>`; }).join('')}</span>` : ''}<span class="na-go">${t(lang, 'Дивитись', 'Смотреть')} →</span></a>`; };
  return head(site, page) + header(site, page) + `<section class="wrap cat-h">${crumbs(page)}<h1>${accent(page.h1)}</h1>${d.intro ? `<p class="intro">${rich(tr(d.intro, lang))}</p>` : ''}</section>
<section class="wrap na-g">${d.kind === 'actives' ? (cfg.actives || []).map((n) => tile({ ...n, long: n.h1 || n })).join('') : (cfg.needs || []).map((n) => tile(n)).join('') + (cfg.needsExtra ? tile({ ...cfg.needsExtra, long: cfg.needsExtra }, 1) : '')}</section>
${seoFaq(page, lang, '')}` + footer(site, page);
}

// ---------- маска-бар (дошки MaskBar / MaskBarM): 4 варіанти за типом шкіри, перемикач без перезавантаження (?typ=), фото масок у вечорах ----------
// ---------- набори й рутини (ТЗ ч. 5, розділ 6): /nabory/ і /nabory/{назва}/; показуються, коли ввімкнено «показувати набори» ----------
// s = { href, name, for, n, price, sep, cheaper, imgs, need, status }
function setCard(site, s, lang, cls = '') {
  const tn = (s.need && tintFor(site, 'needs', s.need)) || {};
  const coll = s.imgs.slice(0, 4).map((u) => (u ? `<img src="${esc(u)}" alt="" width="160" height="160" loading="lazy">` : '<span class="ph"></span>')).join('');
  return `<a class="set-c${cls}" href="${esc(s.href)}" style="--tile:${tn.tile || '#F5F0EA'};--accent:${tn.accent || ''}"><span class="set-col">${coll}<i class="lbl lbl-set">${t(lang, 'Набір', 'Набор')}</i></span>
<span class="set-b"><b>${esc(s.name)}</b>${s.for ? `<small>${esc(s.for)}</small>` : ''}<span class="set-m">${s.n} ${t(lang, 'засобів', 'средств')}${s.cheaper > 0 ? ` · ${t(lang, 'дешевше на', 'дешевле на')} ${money(s.cheaper)}` : ''}</span>
<span class="set-p">${s.price > 0 ? `<b>${money(s.price)}</b>` : `<b>${t(lang, 'Скоро', 'Скоро')}</b>`}<span class="btn btn-k">${t(lang, 'Обрати', 'Выбрать')}</span></span></span></a>`;
}
function setsPage(site, page, sets, X) {
  const lang = page.lang, d = J(page.data, {}), cfg = site.cfg;
  const needs = [...new Set(sets.map((s) => s.need).filter(Boolean))];
  const mb = cfg.maskBar && cfg.maskBar.on ? `<a class="set-c set-mb" href="${L(lang, cfg.maskBar.path)}"><span class="set-b"><span class="kick">${t(lang, 'набір · 7 вечорів', 'набор · 7 вечеров')}</span><b>${accent('Маска-*бар*')}</b><small>${t(lang, '7 масок на 7 вечорів', '7 масок на 7 вечеров')}</small></span></a>` : '';
  return head(site, page) + header(site, page) + `<section class="sets-h"><div class="wrap">${crumbs(page)}<h1>${accent(page.h1)}</h1>${d.intro ? `<p class="intro">${rich(tr(d.intro, lang))}</p>` : ''}
${(d.plates || []).length ? `<div class="sets-pl">${d.plates.map((p) => `<div><b>${esc(tr(p.title, lang))}</b><small>${esc(tr(p.text, lang))}</small></div>`).join('')}</div>` : ''}</div></section>
<section class="wrap sec">${needs.length > 1 ? `<nav class="subc" data-set-f><a class="on" href="#" data-need="">${t(lang, 'Усі', 'Все')}</a>${needs.map((n) => `<a href="#" data-need="${esc(n)}">${esc(fLabel(site, 'Потреба', n, lang))}</a>`).join('')}</nav>` : ''}
<div class="sets-g">${sets.map((s) => setCard(site, s, lang).replace('<a class="set-c', `<a data-need="${esc(s.need || '')}" class="set-c`)).join('')}${mb}</div>${sets.length ? '' : `<p class="muted">${t(lang, 'Набори скоро зʼявляться.', 'Наборы скоро появятся.')}</p>`}</section>` + seoFaq(page, lang) + footer(site, page);
}
function setPage(site, page, s, X) {
  const lang = page.lang, d = J(page.data, {}), S = d.set || {};
  const tn = (S.need && tintFor(site, 'needs', S.need)) || {};
  const vars = s.variants.length > 1 ? `<div class="vars set-vars">${s.variants.map((v, i) => `<a class="${i === s.vi ? 'on' : ''}" href="${esc(page.path)}${i ? `?v=${i + 1}` : ''}" rel="nofollow">${esc(v.name)}</a>`).join('')}</div>` : '';
  const canBuy = s.price > 0 && s.status !== 'out';
  const steps = s.items.map((p, i) => `<li><i>${i + 1}</i>${p ? `<a class="set-st-img" href="${esc(p.href)}">${J(p.images, [])[0] ? `<img src="${esc(J(p.images, [])[0])}" alt="" width="96" height="96" loading="lazy">` : placeholder(p)}</a>` : ''}<span><small>${esc(p ? tr((X.tree[V0(p.category_path)] || {}), lang) || '' : '')}</small><b>${esc(p ? `${p.brand} ${[p.name, p.line_name].filter(Boolean).join(' ')}` : '')}</b>${S.steps[i] ? `<em>${esc(S.steps[i])}</em>` : ''}${p ? `<a class="more" href="${esc(p.href)}">${t(lang, 'До засобу', 'К средству')} →</a>` : ''}</span></li>`).join('');
  const ld0 = { '@context': 'https://schema.org', '@type': 'Product', name: plain(page.h1), sku: s.sku, brand: { '@type': 'Brand', name: site.name }, ...(s.price > 0 ? { offers: { '@type': 'Offer', price: s.price, priceCurrency: 'UAH', availability: 'https://schema.org/BackOrder', url: `https://${site.domain}${page.path}` } } : {}) };
  return head(site, page, ld(ld0)) + header(site, page) + `<section class="wrap set-pg" style="--tile:${tn.tile || '#F5F0EA'};--accent:${tn.accent || ''}">${crumbs(page)}
<div class="set-top"><div class="set-col big">${s.items.slice(0, 4).map((p) => (p && J(p.images, [])[0] ? `<img src="${esc(J(p.images, [])[0])}" alt="" width="300" height="300">` : p ? placeholder(p) : '')).join('')}<i class="lbl lbl-set">${t(lang, 'Набір', 'Набор')}</i></div>
<div class="set-i"><span class="kick">${t(lang, 'Набір', 'Набор')} · ${s.items.length} ${t(lang, 'кроків', 'шагов')}${S.am && S.pm ? ` · ${t(lang, 'ранок і вечір', 'утро и вечер')}` : ''}</span><h1>${accent(page.h1)}</h1>${page.body_html || ''}
<div class="set-chips">${S.need ? `<span>${esc(fLabel(site, 'Потреба', S.need, lang))}</span>` : ''}${S.for ? `<span>${esc(S.for)}</span>` : ''}</div>
${vars}<p class="pp-p">${s.price > 0 ? `<b>${money(s.price)}</b>${s.sep > s.price ? ` <s>${t(lang, 'окремо', 'отдельно')} ${money(s.sep)}</s> <em class="set-save">${t(lang, 'дешевше на', 'дешевле на')} ${money(s.sep - s.price)}</em>` : ''}` : `<span class="muted">${t(lang, 'Ціна зʼявиться найближчим часом', 'Цена появится в ближайшее время')}</span>`}</p>
<p class="st st-preorder"><i></i>${t(lang, 'Під замовлення: зберемо саме для тебе · пробники в подарунок', 'Под заказ: соберём именно для тебя · пробники в подарок')}</p>
${canBuy ? `<button type="button" class="btn btn-k" data-add="${esc(s.sku)}" data-price="${s.price}" data-name="${esc(plain(page.h1))}">${ic('bag')}<span>${t(lang, 'Додати в кошик', 'Добавить в корзину')}</span></button>` : ''}
${S.how ? `<div class="set-how"><span class="kick">${t(lang, 'як вибирали', 'как выбирали')}</span><p>${esc(S.how)}</p></div>` : ''}</div></div></section>
<section class="wrap sec"><h2 class="sec-h">${accent(t(lang, 'Що *всередині*', 'Что *внутри*'))}</h2><ol class="set-steps">${steps}</ol></section>
${S.am || S.pm || (S.notes || []).length ? `<section class="wrap sec set-use">${S.am ? `<div><span class="kick">${t(lang, 'зранку', 'утром')}</span><p>${esc(S.am)}</p></div>` : ''}${S.pm ? `<div><span class="kick">${t(lang, 'увечері', 'вечером')}</span><p>${esc(S.pm)}</p></div>` : ''}${(S.notes || []).length ? `<div class="note-y"><b>${t(lang, 'Важливо знати', 'Важно знать')}</b><ul>${S.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}</section>` : ''}
${(d.faq || []).length ? `<section class="wrap sec faq"><h2 class="sec-h">${t(lang, 'Часті питання', 'Частые вопросы')}</h2>${d.faq.map((f) => `<details><summary>${esc(f.q)}${ic('plus')}</summary><div>${esc(f.a)}</div></details>`).join('')}</section>` : ''}
${s.others.length ? `<section class="wrap sec"><h2 class="sec-h">${accent(t(lang, 'Інші *набори*', 'Другие *наборы*'))}</h2><div class="sets-g">${s.others.slice(0, 4).map((o) => setCard(site, o, lang)).join('')}</div></section>` : ''}` + footer(site, page);
}
const V0 = (p) => String(p || '').replace(/^\/ru\//, '/');
function maskBarPage(site, page, masks, X) {
  const lang = page.lang, d = J(page.data, {});
  const faq = d.faq || [];
  const V0 = (d.variants || []).length ? d.variants : [{ name: (d.types || [])[0] || '', for: '', often: '', warn: d.warn || '', nights: (d.nights || []).map(([task, nm]) => { const [brand, name] = String(nm).split(' · '); return { task, brand, name }; }) }];
  const sets = X.sets || [], typ = X.typ || 0;
  const hid = (i) => (i === typ ? '' : ' hidden');
  const night = (n, p) => `<li>${p && J(p.images, [])[0] ? `<span class="mb-ph"><img src="${esc(J(p.images, [])[0])}" alt="${esc(`${n.brand} ${n.name}`)}" width="132" height="132" loading="lazy"></span>` : `<span class="mb-ph">${placeholder({ brand: n.brand })}</span>`}<span class="mb-tx"><span class="kick">${t(lang, 'Вечір', 'Вечер')} ${n.i + 1}</span><b>${esc(n.task)}</b><small>${esc(n.brand)} · ${esc(n.name)}</small></span></li>`;
  const price = (s) => (s && s.price ? money(s.price) : `[${t(lang, 'ціна', 'цена')}] ₴`);
  const sep = (s) => (s && s.sep ? money(s.sep) : '[X] ₴');
  const buy = (s, v) => (s && s.price && s.avail ? `<button type="button" class="btn btn-k" data-add="${esc(v.sku)}" data-price="${s.price}" data-name="${esc(`${t(lang, 'Маска-бар', 'Маска-бар')} · ${v.name}`)}">${ic('bag')}<span>${t(lang, 'Додати в кошик', 'В корзину')}</span></button>` : `<span class="btn btn-k off" aria-disabled="true">${ic('bag')}<span>${t(lang, 'Додати в кошик', 'В корзину')}</span></span>`);
  return head(site, page, faq.length ? ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }) : '', tintByName(site, 'blush')) + header(site, page) + `
<div class="wrap pp-top">${crumbs(page)}</div>
<section class="wrap mb-h" data-mb><div class="mb-hero"><div class="mb-l"><span class="kick">${esc(d.kick || '')}</span><h1>${accent(page.h1)}</h1>${d.intro ? `<p class="intro">${rich(d.intro)}</p>` : ''}
<div class="mb-pk mb-pk-m" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7].map((i) => `<i>${i}</i>`).join('')}</div>
<b class="mb-q">${t(lang, 'Який у тебе тип шкіри?', 'Какой у тебя тип кожи?')}</b><div class="mb-t">${V0.map((v, i) => `<a href="${esc(i ? `?typ=${i}` : page.path)}" class="${i === typ ? 'on' : ''}" data-mb-type="${i}" rel="nofollow">${esc(v.name)}</a>`).join('')}</div>
${V0.map((v, i) => `<div class="mb-v" data-mb-v="${i}"${hid(i)}><p class="mb-p"><b>${price(sets[i])}</b> <s>${t(lang, 'окремо', 'отдельно')} ${sep(sets[i])}</s></p>${d.note ? `<p class="st st-in"><i></i>${esc(d.note)}</p>` : ''}
<div class="mb-b">${buy(sets[i], v)}<a class="btn btn-o" href="#mb-in">${t(lang, 'Що всередині', 'Что внутри')} ↓</a></div></div>`).join('')}</div>
<div class="mb-pk" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7].map((i) => `<i>${i}</i>`).join('')}</div></div></section>
<section class="wrap sec" id="mb-in"><div class="sec-hr"><h2 class="sec-h">${accent(t(lang, 'Твої *сім вечорів*', 'Твои *семь вечеров*'))}</h2>${V0.map((v, i) => (v.for || v.often ? `<p class="sec-sub mb-for" data-mb-v="${i}"${hid(i)}>${esc([v.for, v.often && v.often.charAt(0).toLowerCase() + v.often.slice(1)].filter(Boolean).join(' · '))}</p>` : '')).join('')}</div>
${V0.map((v, i) => `<div data-mb-v="${i}"${hid(i)}><ol class="mb-n">${v.nights.map((n, j) => night({ ...n, i: j }, ((sets[i] || {}).prods || [])[j])).join('')}</ol>
${v.warn ? `<p class="note-y"><b>${t(lang, 'Важливо знати', 'Важно знать')}:</b> ${esc(v.warn)}</p>` : ''}</div>`).join('')}</section>
${(d.get || []).length ? `<section class="wrap sec"><h2 class="sec-h">${t(lang, 'Що ти отримаєш', 'Что ты получишь')}</h2><div class="sv-cards">${d.get.map(([b, x]) => `<div><b>${esc(b)}</b><p>${V0.map((v, i) => (/\[X ₴\]/.test(x) ? `<span data-mb-v="${i}"${hid(i)}>${esc(x).replace('[X ₴]', sets[i] && sets[i].sep && sets[i].price ? money(sets[i].sep - sets[i].price) : '[X ₴]')}</span>` : i ? '' : esc(x))).join('')}</p></div>`).join('')}</div></section>` : ''}
${(d.how || []).length ? `<section class="wrap sec"><h2 class="sec-h">${t(lang, 'Як робити маску', 'Как делать маску')}</h2><div class="mb-how">${d.how.map(([h, list]) => `<div><span class="kick">${esc(h)}</span><ol class="art-steps">${list.map((x, i) => `<li><i>${i + 1}</i><span>${esc(x)}</span></li>`).join('')}</ol></div>`).join('')}</div>
${(d.hold || []).length ? `<h3 class="mb-hh">${t(lang, 'Скільки тримати', 'Сколько держать')}</h3><dl class="mb-hold">${d.hold.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}</section>` : ''}
${masks.length ? `<section class="wrap sec"><div class="sec-hr"><h2 class="sec-h">${t(lang, 'Маски з набору поштучно', 'Маски из набора поштучно')}</h2><a class="more" href="${L(lang, '/oblychchia/masky/')}">${t(lang, 'Усі маски', 'Все маски')} →</a></div>${grid(masks.slice(0, 4), lang, X)}</section>` : ''}
${site.cfg.needsExtra ? `<section class="wrap sec"><a class="mb-ev" href="${L(lang, site.cfg.needsExtra.path)}"><span class="kick">${accent(tr(site.cfg.needsExtra, lang))}</span><b>${esc(tr((site.cfg.needsExtra.all || {}).text, lang))}</b><span>${t(lang, 'Обрати маски', 'Выбрать маски')} →</span></a></section>` : ''}
${faq.length ? `<section class="wrap sec faq"><h2 class="sec-h">${t(lang, 'Часті питання', 'Частые вопросы')}</h2>${faq.map((f) => `<details><summary>${esc(f.q)}${ic('plus')}</summary><div>${esc(f.a)}</div></details>`).join('')}</section>` : ''}` + footer(site, page);
}

// ---------- кошик ----------
const freeBar = (lang, free) => `<div class="free" data-free><p data-free-t>${t(lang, `Безкоштовна доставка від ${money(free)}`, `Бесплатная доставка от ${money(free)}`)}</p>${ic('truck', 'fi-t')}${ic('check', 'fi-c')}<i><b></b></i></div>`;
function cartPage(site, page, G) {
  const lang = page.lang, free = G.freeFrom || 2000;
  const skin = (site.cfg.samples || {})[lang] || (site.cfg.samples || {}).uk || [];
  const tar = (G.tariffs || {}).np_branch || 90;
  return head(site, { ...page, robots: 'noindex, nofollow' }) + header(site, page) + `
<div class="wrap cart"><h1>${t(lang, 'Кошик', 'Корзина')} <small data-cart-cnt></small></h1>
<div class="cart-g"><div class="cart-l">
${freeBar(lang, free)}
<div id="lines" class="lines" data-empty="${esc(t(lang, 'Кошик поки порожній. Почни з перевірених на собі або з хітів.', 'Корзина пока пуста. Начни с проверенных на себе или с хитов.'))}"></div>
<div class="empty-w" data-cart-empty hidden><div class="empty"><span class="em-ic">${ic('bag')}</span><h2>${accent(t(lang, 'Тут поки *порожньо*', 'Тут пока *пусто*'))}</h2><p>${t(lang, 'Не знаєш, з чого почати? Обери, що турбує шкіру, і ми підкажемо засоби.', 'Не знаешь, с чего начать? Выбери, что беспокоит кожу, и мы подскажем средства.')}</p><a class="btn btn-k" href="${L(lang, (site.cfg.catalogHub || {}).path || '/kataloh/')}">${t(lang, 'До каталогу', 'В каталог')}</a></div>
${(G.checked || []).length ? `<section class="em-sec"><div class="sec-hr"><h2 class="sec-h">${accent(t(lang, 'Перевірено *на собі*', 'Проверено *на себе*'))}</h2><a class="more" href="${L(lang, '/perevireno-na-sobi/')}">${t(lang, 'Усі перевірені', 'Все проверенные')} →</a></div>${grid(G.checked, lang, G, 'g-strip')}<div class="sbar" aria-hidden="true"><i></i></div></section>` : ''}
<section class="em-sec"><div class="sec-hr"><h2 class="sec-h">${accent(t(lang, 'Підбери *за потребою*', 'Подбери *по потребности*'))}</h2><a class="more" href="${L(lang, (site.cfg.needsHub || {}).path || '/potreby/')}">${t(lang, 'Усі потреби', 'Все потребности')} →</a></div><div class="need-g">${needTiles(site, lang, 'need-t big')}</div></section></div>
${G.samples && skin.length ? `<div class="smp" data-cart-full><b>${ic('gift')} ${t(lang, 'Пробники під твій тип шкіри', 'Пробники под твой тип кожи')}</b><p>${esc(tr(site.cfg.samplesText, lang) || t(lang, 'Кладемо в кожне замовлення безкоштовно. Обери свій тип шкіри.', 'Кладём в каждый заказ бесплатно. Выбери свой тип кожи.'))}</p><div class="chips" data-skin>${skin.map((s) => `<button type="button" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>` : ''}
${G.extra.length ? `<section class="shelf" data-shelf hidden><h2 class="sec-h" data-shelf-h data-a="${esc(accent(t(lang, 'Добери до *безкоштовної доставки*', 'Добавь до *бесплатной доставки*')))}" data-c="${esc(accent(t(lang, 'Ще трохи *для себе*', 'Ещё немного *для себя*')))}"></h2><div class="shelf-l">${G.extra.map((p) => `<div class="sh" data-sku="${esc(p.sku)}"><a href="${esc(p.href)}">${J(p.images, [])[0] ? `<img src="${esc(J(p.images, [])[0])}" alt="" width="80" height="80" loading="lazy">` : placeholder(p)}</a><span><small>${esc(p.brand || '')}</small><a href="${esc(p.href)}">${esc(p.name)}</a><b>${money(p.price)}</b></span><button type="button" class="plus" data-add="${esc(p.sku)}" data-price="${p.price}" data-name="${esc(`${p.brand || ''} ${p.name}`)}" data-quiet aria-label="+">${ic('plus')}</button></div>`).join('')}</div></section>` : ''}
</div>
<aside class="cart-s" data-cart-full><div class="box">
<div class="promo"><input name="promo" autocomplete="off" placeholder="${t(lang, 'Промокод', 'Промокод')}" aria-label="promo" data-promo-in><button type="button" class="btn btn-o btn-s" data-promo>${t(lang, 'Застосувати', 'Применить')}</button><p class="promo-m" data-promo-m hidden></p></div>
<dl class="sum"><dt>${t(lang, 'Товари', 'Товары')} <span data-s="cnt"></span></dt><dd data-s="sum"></dd><dt data-dl>${t(lang, 'Знижка', 'Скидка')}</dt><dd data-s="discount"></dd><dt>${t(lang, 'Доставка', 'Доставка')}</dt><dd data-s="ship"></dd></dl>
<div class="tot"><b>${t(lang, 'Разом', 'Итого')}</b><b data-s="total"></b></div>
<p class="small muted" data-ship-note>${t(lang, `У відділення приблизно ${tar} ₴. Точну суму Нова Пошта порахує за вагою.`, `В отделение примерно ${tar} ₴. Точную сумму Новая Почта посчитает по весу.`)}</p>
<a class="btn btn-k btn-l btn-w" href="${lang === 'ru' ? '/ru' : ''}/checkout/" data-go-co>${t(lang, 'Оформити замовлення', 'Оформить заказ')}</a>
<a class="cart-ret" href="${L(lang, '/obmin-ta-povernennya/')}">${ic('refresh')} ${t(lang, 'Обмін і повернення: умови', 'Обмен и возврат: условия')}</a>
</div></aside></div></div>` + footer(site, page);
}

// ---------- оформлення: одна сторінка без меню й футера ----------
function checkoutPage(site, page, G) {
  const lang = page.lang, cfg = site.cfg, free = G.freeFrom || 2000, tar = G.tariffs || {};
  const sub = { np_branch: t(lang, `приблизно ${tar.np_branch || 90} ₴`, `примерно ${tar.np_branch || 90} ₴`), np_postomat: t(lang, `приблизно ${tar.np_postomat || 100} ₴`, `примерно ${tar.np_postomat || 100} ₴`), np_courier: t(lang, `приблизно ${tar.np_courier || 150} ₴, до дверей`, `примерно ${tar.np_courier || 150} ₴, до двери`) };
  const M = G.methods.filter((m) => G.SHIP_T[m]);
  const help = (cfg.contacts || {}).instagram || '';
  const step = (n, title, body) => `<fieldset class="step"><legend><i>${n}</i>${esc(title)}</legend>${body}</fieldset>`;
  return head(site, { ...page, robots: 'noindex, nofollow' }) + `<body class="gh t-checkout">
<header class="co-hdr"><div class="wrap co-hdr-in"><a href="${lang === 'ru' ? '/ru' : ''}/cart/" class="back">← <span>${t(lang, 'Повернутися в кошик', 'Вернуться в корзину')}</span></a><a class="logo" href="${lang === 'ru' ? '/ru/' : '/'}"><img src="${esc(cfg.logo || '')}" alt="${esc(site.name)}" width="130" height="48"></a>${help ? `<a class="help" href="${esc(help)}" target="_blank" rel="noopener">${t(lang, 'Потрібна допомога? Напиши нам', 'Нужна помощь? Напиши нам')}</a>` : '<span></span>'}</div></header>
<main class="main" id="main"><div class="wrap co">
<h1>${t(lang, 'Оформлення', 'Оформление')}</h1><p class="co-sub">${t(lang, 'Реєструватися не треба. Статус замовлення надішлемо на e-mail.', 'Регистрироваться не нужно. Статус заказа пришлём на e-mail.')}</p>
<div class="co-g"><form id="co" class="co-f" novalidate>
<details class="co-m" data-co-m><summary>${t(lang, 'Показати замовлення', 'Показать заказ')} <b data-s="total"></b></summary><div data-co-lines></div></details>
${step(1, t(lang, 'Контакти', 'Контакты'), `<div class="row2"><label>${t(lang, 'Імʼя', 'Имя')}<input name="first" required autocomplete="given-name"></label><label>${t(lang, 'Прізвище', 'Фамилия')}<input name="last" required autocomplete="family-name"></label></div>
<div class="row2"><label>${t(lang, 'Телефон', 'Телефон')}<span class="tel"><i>+380</i><input name="phone" type="tel" required inputmode="tel" autocomplete="tel-national" placeholder="67 123 45 67"></span><small class="hint">${t(lang, 'Сюди Нова Пошта напише, коли посилка приїде', 'Сюда Новая Почта напишет, когда посылка приедет')}</small></label><label>E-mail<input name="email" type="email" required autocomplete="email" inputmode="email"><small class="hint">${t(lang, 'Сюди надішлемо номер замовлення й посилки', 'Сюда пришлём номер заказа и посылки')}</small></label></div>`)}
${step(2, t(lang, 'Доставка', 'Доставка'), `<div class="opts">${M.map((v, i) => `<label class="opt"><input type="radio" name="method" value="${v}"${i ? '' : ' checked'}><span><b>${esc(tr(G.SHIP_T[v], lang))}</b><small data-tar="${v}">${esc(sub[v] || '')}</small></span></label>`).join('')}</div>
<div class="np row2" data-np><label>${t(lang, 'Місто або село', 'Город или село')}<span class="ac"><input name="city" required autocomplete="off" placeholder="${t(lang, 'Почни вводити назву', 'Начни вводить название')}" data-city><input type="hidden" name="cityRef"><span class="ac-l" hidden></span></span></label>
<label data-wh-l><span data-wh-t data-b="${t(lang, 'Відділення', 'Отделение')}" data-p="${t(lang, 'Поштомат', 'Почтомат')}">${t(lang, 'Відділення', 'Отделение')}</span><span class="ac"><input name="wh" autocomplete="off" placeholder="${t(lang, 'Номер або адреса відділення', 'Номер или адрес отделения')}" data-wh><input type="hidden" name="whRef"><span class="ac-l" hidden></span></span></label>
<label data-addr hidden>${t(lang, 'Адреса', 'Адрес')}<input name="address" placeholder="${t(lang, 'Вулиця, будинок, квартира', 'Улица, дом, квартира')}"></label></div>
<p class="small muted">${t(lang, `Безкоштовно від ${money(free)}. Відправляємо за ${esc(G.shipDays || '2–4')} робочі дні.`, `Бесплатно от ${money(free)}. Отправляем за ${esc(G.shipDays || '2–4')} рабочих дня.`)}</p>
<label class="chk"><input type="checkbox" name="other" data-other> ${t(lang, 'Посилку забере інша людина', 'Посылку заберёт другой человек')}</label>
<div class="row3" data-rcp hidden><label>${t(lang, 'Імʼя', 'Имя')}<input name="r_first" autocomplete="off"></label><label>${t(lang, 'Прізвище', 'Фамилия')}<input name="r_last" autocomplete="off"></label><label>${t(lang, 'Телефон', 'Телефон')}<span class="tel"><i>+380</i><input name="r_phone" type="tel" inputmode="tel"></span></label></div>`)}
${step(3, t(lang, 'Оплата', 'Оплата'), `<div class="opts">${G.canMono ? `<label class="opt"><input type="radio" name="pay" value="mono"><span><b>${t(lang, 'Картка, Apple Pay або Google Pay', 'Карта, Apple Pay или Google Pay')}</b><small>${t(lang, 'Безпечна оплата через monobank', 'Безопасная оплата через monobank')}</small></span></label>` : ''}
<label class="opt"><input type="radio" name="pay" value="cod" checked><span><b>${t(lang, 'Оплата при отриманні', 'Оплата при получении')}</b><small>${t(lang, `Нова Пошта додасть комісію за своїм тарифом, зараз це ${esc(G.codFee || '20 ₴ + 2%')} від суми`, `Новая Почта добавит комиссию по своему тарифу, сейчас это ${esc(G.codFee || '20 ₴ + 2%')} от суммы`)}</small></span></label></div>
<p class="small muted co-loc" data-loc-note hidden>${t(lang, 'У поштоматі оплата в застосунку Нової Пошти, перш ніж відкриється комірка.', 'В почтомате оплата в приложении Новой Почты, прежде чем откроется ячейка.')}</p>`)}
${step(4, t(lang, 'Коментар', 'Комментарий'), `<textarea name="comment" rows="2" placeholder="${t(lang, 'Хочеш щось уточнити? Напиши тут', 'Хочешь что-то уточнить? Напиши здесь')}" aria-label="comment"></textarea>
<label class="chk"><input type="checkbox" name="noCall"> ${t(lang, 'Не дзвоніть мені, краще напишіть', 'Не звоните мне, лучше напишите')}</label>
<p class="smp-l" data-smp-l hidden>${t(lang, 'Пробники', 'Пробники')}: <b></b> · <a href="${lang === 'ru' ? '/ru' : ''}/cart/">${t(lang, 'змінити', 'изменить')}</a></p>`)}
</form>
<aside class="co-s"><div class="box"><h2>${t(lang, 'Твоє замовлення', 'Твой заказ')}</h2><div id="lines" class="lines mini" data-empty="${esc(t(lang, 'Кошик порожній', 'Корзина пуста'))}"></div>
${freeBar(lang, free)}
<div class="promo"><input name="promo" form="co" autocomplete="off" placeholder="${t(lang, 'Промокод', 'Промокод')}" aria-label="promo" data-promo-in><button type="button" class="btn btn-o btn-s" data-promo>${t(lang, 'Застосувати', 'Применить')}</button><p class="promo-m" data-promo-m hidden></p></div>
<dl class="sum"><dt>${t(lang, 'Товари', 'Товары')} <span data-s="cnt"></span></dt><dd data-s="sum"></dd><dt data-dl>${t(lang, 'Знижка', 'Скидка')}</dt><dd data-s="discount"></dd><dt>${t(lang, 'Доставка', 'Доставка')}</dt><dd data-s="ship"></dd></dl>
<div class="tot"><b>${t(lang, 'До сплати', 'К оплате')}</b><b data-s="total"></b></div>
<p class="small muted" data-ship-note>${t(lang, 'Доставку оплатиш окремо, коли забиратимеш посилку.', 'Доставку оплатишь отдельно, когда будешь забирать посылку.')}</p>
<button class="btn btn-k btn-l btn-w" type="submit" form="co" data-submit data-cod="${t(lang, 'Підтвердити замовлення', 'Подтвердить заказ')}" data-mono="${t(lang, 'Оплатити', 'Оплатить')}">${t(lang, 'Підтвердити замовлення', 'Подтвердить заказ')}</button>
<p class="err" data-err hidden></p>
${G.canMono ? `<p class="small muted c" data-mono-note hidden>${t(lang, 'Чек надішлемо на e-mail після оплати.', 'Чек пришлём на e-mail после оплаты.')}</p>` : ''}
<label class="chk"><input type="checkbox" name="news" form="co"> ${esc(tr(cfg.newsConsent, lang) || t(lang, 'Хочу отримувати листи про новинки й акції', 'Хочу получать письма о новинках и акциях'))}</label>
<p class="small muted c">${t(lang, 'Натискаючи кнопку, ти погоджуєшся з', 'Нажимая кнопку, ты соглашаешься с')} <a href="${L(lang, cfg.ofertaPath || '/publichna-oferta/')}" target="_blank" rel="noopener">${t(lang, 'публічною офертою', 'публичной офертой')}</a> ${t(lang, 'і', 'и')} <a href="${L(lang, cfg.policyPath || '/polityka-konfidentsiinosti/')}" target="_blank" rel="noopener">${t(lang, 'політикою конфіденційності', 'политикой конфиденциальности')}</a>.</p>
</div></aside></div></div>` + footer(site, page, true);
}

// ---------- «Дякуємо» ----------
function thanksPage(site, page, o, M) {
  const lang = page.lang, items = J(o.items, []), s = J(o.ship, {}), x = J(o.extra, {});
  const wait = o.status === 'awaiting_payment';
  const paidOnline = o.payment_method === 'mono' && ['paid', 'confirmed', 'shipped', 'delivered'].includes(o.status);
  const pre = items.some((i) => i.preorder && (i.fromStock || 0) < i.qty);
  const c = site.cfg.contacts || {};
  const steps = [[t(lang, 'Перевіряємо', 'Проверяем'), t(lang, 'Дивимось, чи все є. Якщо виникне питання, напишемо або подзвонимо.', 'Смотрим, всё ли есть. Если возникнет вопрос, напишем или позвоним.')], [t(lang, 'Пакуємо', 'Пакуем'), t(lang, 'Кладемо твої засоби й пробники під твій тип шкіри.', 'Кладём твои средства и пробники под твой тип кожи.')], [t(lang, 'Відправляємо', 'Отправляем'), t(lang, 'Номер посилки Нової Пошти прийде на e-mail.', 'Номер посылки Новой Почты придёт на e-mail.')]];
  return head(site, { ...page, robots: 'noindex, nofollow' }) + header(site, page) + `
<section class="wrap ty"><div class="ty-l"><h1>${accent(t(lang, 'Дякуємо, замовлення *прийнято*', 'Спасибо, заказ *принят*'))}</h1>
<p class="ty-n">${t(lang, 'Номер замовлення', 'Номер заказа')}: <b>${o.number}</b></p>
${o.email ? `<p>${t(lang, `Надіслали деталі на ${esc(o.email)}. Якщо листа немає, зазирни у «Спам» або «Промоакції».`, `Отправили детали на ${esc(o.email)}. Если письма нет, загляни в «Спам» или «Промоакции».`)}</p>` : ''}
${wait ? `<div class="note-y"><p>${t(lang, 'Замовлення чекає на оплату.', 'Заказ ждёт оплаты.')}</p><button type="button" class="btn btn-k" data-repay="${o.number}/${esc(o.token)}">${t(lang, 'Оплатити', 'Оплатить')}</button></div>` : ''}
${o.payment_method === 'cod' ? `<p class="note-y">${t(lang, 'Зараз платити нічого не треба. Заплатиш у Новій Пошті, коли забиратимеш посилку.', 'Сейчас платить ничего не нужно. Заплатишь в Новой Почте, когда будешь забирать посылку.')}</p>` : ''}
${pre ? `<p class="note-y">${t(lang, 'Частину засобів привеземо саме для тебе. Напишемо, щойно вони будуть у нас.', 'Часть средств привезём специально для тебя. Напишем, как только они будут у нас.')}</p>` : ''}
<h2 class="sec-h">${t(lang, 'Що далі', 'Что дальше')}</h2><ol class="ty-s">${steps.map(([b, p], i) => `<li><i>${i + 1}</i><span><b>${b}</b><small>${p}</small></span></li>`).join('')}</ol>
${M.survey ? '' : `<div class="fb" data-survey data-n="${o.number}" data-t="${esc(o.token)}"><span class="kick">${t(lang, '1 хвилина', '1 минута')}</span><h2>${t(lang, 'Чи легко було оформити замовлення?', 'Легко ли было оформить заказ?')}</h2>
<p>${t(lang, 'Ми тільки запустилися, і твій коментар допоможе нам стати кращими. Розкажи, що було зручно, а що заважало.', 'Мы только запустились, и твой комментарий поможет нам стать лучше. Расскажи, что было удобно, а что мешало.')}</p>
<div class="fb-r" role="radiogroup">${['😣', '🙁', '😐', '🙂', '😍'].map((e, k) => `<button type="button" data-rate="${k + 1}" aria-label="${k + 1}" role="radio" aria-checked="false">${e}</button>`).join('')}</div><div class="fb-l"><span>${t(lang, 'Було складно', 'Было сложно')}</span><span>${t(lang, 'Все легко', 'Всё легко')}</span></div>
<label class="fb-tl" for="fbT" data-fb-lab data-l1="${t(lang, 'Хочеш щось додати?', 'Хочешь что-то добавить?')}" data-l2="${t(lang, 'Розкажи трохи більше', 'Расскажи чуть подробнее')}">${t(lang, 'Хочеш щось додати?', 'Хочешь что-то добавить?')}</label> <small class="fb-opt">${t(lang, 'необовʼязково', 'необязательно')}</small><textarea id="fbT" maxlength="1000" rows="4" placeholder="${t(lang, 'Що сподобалось, що заважало або не спрацювало? Пиши навіть дрібниці', 'Что понравилось, что мешало или не сработало? Пиши даже мелочи')}"></textarea>
<label class="fb-c"><input type="checkbox" data-fb-ok> ${t(lang, 'Можна написати мені, щоб уточнити', 'Можно написать мне, чтобы уточнить')}</label>
<p class="fb-e" data-fb-err hidden>${t(lang, 'Не вдалося надіслати. Спробуй ще раз', 'Не удалось отправить. Попробуй ещё раз')}</p>
<button type="button" class="btn fb-go" data-sv-send disabled>${t(lang, 'Надіслати', 'Отправить')}</button></div>
<div class="fb fb-done" data-fb-done hidden><span class="fb-ck">${ic('check')}</span><div><h2>${t(lang, 'Дякуємо, що поділилася!', 'Спасибо, что поделилась!')}</h2><p>${t(lang, 'Врахуємо кожне слово. Якщо щось не спрацювало, виправимо, а якщо ти дозволила, напишемо тобі.', 'Учтём каждое слово. Если что-то не сработало, исправим, а если ты разрешила, напишем тебе.')}</p></div></div>`}
<a class="btn btn-o" href="${L(lang, (site.cfg.catalogHub || {}).path || '/kataloh/')}">${t(lang, 'Повернутися в каталог', 'Вернуться в каталог')}</a></div>
<aside class="ty-r"><details class="box" open><summary><b>${t(lang, 'Твоє замовлення', 'Твой заказ')}</b> <span>${o.number}</span></summary>
<table>${items.map((i) => `<tr><td>${i.brand ? `<small>${esc(i.brand)}</small>` : ''}${esc(i.title)}${i.volume ? `, ${esc(i.volume)}` : ''}${i.qty > 1 ? ` × ${i.qty}` : ''}</td><td>${i.gift ? t(lang, 'у подарунок', 'в подарок') : money(i.price * i.qty)}</td></tr>`).join('')}
${x.skin ? `<tr><td>${t(lang, 'Пробники під', 'Пробники под')} ${esc(String(x.skin).toLowerCase())} ${t(lang, 'шкіру', 'кожу')}</td><td>${t(lang, 'у подарунок', 'в подарок')}</td></tr>` : ''}
${o.discount ? `<tr><td>${t(lang, 'Знижка', 'Скидка')} ${esc(o.promo_code || '')}</td><td>−${money(o.discount)}</td></tr>` : ''}<tr><td>${t(lang, 'Доставка', 'Доставка')} · ${esc(tr(M.SHIP_T[s.method], lang))}</td><td>${s.cost === 0 ? t(lang, 'безкоштовно', 'бесплатно') : t(lang, 'за тарифом', 'по тарифу')}</td></tr>
<tr class="tot"><td>${paidOnline ? t(lang, 'Оплачено онлайн', 'Оплачено онлайн') : esc(tr(M.PAY_T[o.payment_method], lang))}</td><td>${money(o.amount)}</td></tr></table></details>
${c.instagram ? `<a class="ty-ig" href="${esc(c.instagram)}" target="_blank" rel="noopener"><b>${t(lang, 'Побачимось в Instagram', 'Увидимся в Instagram')}</b><small>${t(lang, 'Показуємо текстури й розповідаємо, чим користуємось самі.', 'Показываем текстуры и рассказываем, чем пользуемся сами.')}</small><span>${esc(c.instagramName || '')}</span></a>` : ''}</aside></section>
<script>window.SHOP_ORDER=${JSON.stringify({ number: o.number, amount: o.amount, items: items.filter((i) => !i.gift).map((i) => ({ id: i.article, quantity: i.qty, item_price: i.price })) }).replace(/</g, '\\u003c')}</script>` + footer(site, page);
}

// ---------- службові: оферта й політика зі змістом ліворуч, реквізити з адмінки ----------
function legalFill(site, html) {
  const g = site.cfg.legal || {};
  return String(html || '').replace(/\{(fop|ipn|address|email|city|date|telegram)\}/g, (m, k) => esc(g[k] || `[${{ fop: 'ПІБ', ipn: 'ІПН', address: 'адреса', email: 'e-mail', city: 'місто', date: 'дата', telegram: 'посилання' }[k]}]`));
}
function staticPage(site, page, x = {}) {
  const d = J(page.data, {}), lang = page.lang, ub = langPath(page.path, 'uk');
  let html = legalFill(site, page.body_html);
  // «Доставка й оплата»: тарифи й поріг з налаштувань; блок «Онлайн» лише коли онлайн-оплату ввімкнено
  const G = x.G || {};
  html = html.replace(/\{tariff:(\w+)\}/g, (m, k) => esc(String((G.tariffs || {})[k] ?? '—'))).replace(/\{free\}/g, money(G.freeFrom || 2000))
    .replace(/<!--online-->([\s\S]*?)<!--\/online-->/g, (m, b) => (x.canMono ? b : ''))
    .replace(/\{icon:(\w+)\}/g, (m, k) => ic(k));
  // «Про нас» (About / AboutM): H1 усередині першого екрана, праворуч плашка Matcha з лого й полицею «Перевірених»
  const ownH1 = html.includes('{h1}');
  html = html.replace('{h1}', `<h1>${accent(page.h1)}</h1>`).replace('{shelf}', () => { const ph = (x.checked || []).slice(0, 8); return `<div class="ab-shelf"><img class="ab-logo" src="${esc(site.cfg.logo || '')}" alt="" width="180" height="66"><div class="ab-sh">${ph.map((p) => { const im = J(p.images, [])[0]; return `<a href="${esc(p.href)}">${im ? `<img src="${esc(im)}" alt="${esc(p.name)}" loading="lazy">` : placeholder(p)}</a>`; }).join('')}</div>${site.cfg.templateTexts ? `<p class="tpl">[Фото: наша полиця з «Перевіреними», без облич]</p>` : ''}</div>`; });
  const svc = site.cfg.servicePages || [];
  const svNav = svc.includes(ub) ? `<nav class="subc sv-nav">${svc.map((x) => (site.cfg.infoPages || []).find((m) => m.path === x)).filter(Boolean).map((m) => `<a class="${m.path === ub ? 'on' : ''}" href="${L(lang, m.path)}">${esc(tr(m, lang))}</a>`).join('')}</nav>` : '';
  if (d.toc) {
    let n = 0; const toc = [];
    html = html.replace(/<h2([^>]*)>([\s\S]*?)<\/h2>/gi, (m, a, x) => { n += 1; toc.push([n, x.replace(/<[^>]+>/g, '')]); return `<h2 id="s${n}"${a}>${x}</h2>`; });
    return head(site, page) + header(site, page) + `<section class="wrap static legal">${crumbs(page)}${svNav}<h1>${accent(page.h1)}</h1><div class="legal-g"><nav class="toc"><span class="kick">${t(lang, 'на цій сторінці', 'на этой странице')}</span>${toc.map(([i, x]) => `<a href="#s${i}">${esc(x)}</a>`).join('')}</nav><div class="text">${html}</div></div></section>` + footer(site, page);
  }
  return head(site, page) + header(site, page) + `<section class="wrap static sp-${esc(ub.replace(/\//g, '') || 'x')}">${crumbs(page)}${svNav}${ownH1 ? '' : `<h1>${accent(page.h1)}</h1>`}<div class="text">${html}</div></section>` + footer(site, page);
}
function notFound(site, lang, hits = []) {
  const page = { lang, path: lang === 'ru' ? '/ru/' : '/', title: t(lang, 'Сторінку не знайдено', 'Страница не найдена'), robots: 'noindex, follow', canonical: '', type: '404' };
  return head(site, page) + header(site, page) + `<section class="wrap static nf"><span class="nf-n">404</span><h1>${t(lang, 'Такої сторінки немає', 'Такой страницы нет')}</h1><p>${t(lang, 'Можливо, посилання застаріло або в адресі зайва літера. Пошукай засіб за назвою чи брендом або почни з каталогу.', 'Возможно, ссылка устарела или в адресе лишняя буква. Поищи средство по названию или бренду или начни с каталога.')}</p><div class="empty-b"><a class="btn btn-k" href="${L(lang, (site.cfg.catalogHub || {}).path || '/kataloh/')}">${t(lang, 'До каталогу', 'В каталог')}</a><a class="btn btn-o" href="${L(lang, (site.cfg.needsHub || {}).path || '/potreby/')}">${t(lang, 'Підібрати за потребою', 'Подобрать по потребности')}</a></div></section>
${hits.length ? `<section class="wrap sec"><h2 class="sec-h">${accent(t(lang, 'Хіти, *які шукають*', 'Хиты, *которые ищут*'))}</h2>${grid(hits.slice(0, 4), lang, { statuses: {} })}</section>` : ''}` + footer(site, page);
}

module.exports = { setsPage, setPage, homePage, listPage, brandsPage, productPage, blogPage, articlePage, needsPage, maskBarPage, cartPage, checkoutPage, thanksPage, staticPage, notFound, card, esc, money, langPath, legalFill };
