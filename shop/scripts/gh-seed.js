// Магазин Girl hour на власному двигуні: сайт, розділи UA/RU з тими самими адресами, що були на Хорошопі,
// бренди (/brand/<slug>/), інфосторінки. Можна запускати повторно: існуючі сторінки не перезаписує,
// тож правки в адмінці зберігаються. Конфіг - sites/gh.json (його й далі оновлює site-config.js).
//   node scripts/gh-seed.js [домен] [--demo]   (--demo: 10 демо-товарів з позначкою ДЕМО для перевірки)
const fs = require('fs');
const path = require('path');
const { db } = require('../src/db');
require('../src/goods'); // міграції колонок (виконуються при підключенні модуля)

const ID = 'gh';
const args = process.argv.slice(2);
const domain = args.find((a) => !a.startsWith('--')) || 'girlhour.com.ua';
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sites', ID + '.json'), 'utf8'));
const now = Date.now();

const site = db.prepare('SELECT * FROM sites WHERE id=?').get(ID);
if (!site) { db.prepare('INSERT INTO sites(id, domain, name, config) VALUES(?,?,?,?)').run(ID, domain, cfg.name, JSON.stringify(cfg)); console.log('site created', ID, domain); }
else console.log('site exists', ID, site.domain);
const D = (site && site.domain) || domain;
// Листи SK/BK (кошик, відгук, строк ключа) написані під ключі - для косметики вимкнені, доки не буде своїх
db.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES(?,?)").run('set:' + ID, JSON.stringify({ mails: { cart: false, expiry: false, review: false, stock: false }, upsellPercent: 0, nextPromoPercent: 0 }));

const ins = db.prepare(`INSERT OR IGNORE INTO pages(site,path,lang,type,sku,title,description,h1,alternates,breadcrumbs,body_html,data,published,in_sitemap,sort,updated_at)
  VALUES (@site,@path,@lang,@type,@sku,@title,@description,@h1,@alternates,@breadcrumbs,@body_html,@data,@published,@in_sitemap,@sort,@updated_at)`);
const ru = (p) => '/ru' + p;
const alt = (p) => JSON.stringify({ uk: `https://${D}${p}`, ru: `https://${D}${ru(p)}` });
const home = { uk: { name: 'Головна', url: '/' }, ru: { name: 'Главная', url: '/ru/' } };
let n = 0;
function page(p, type, names, o = {}) {
  for (const lang of ['uk', 'ru']) {
    const h1 = (o.h1 && o.h1[lang]) || names[lang];
    const crumbs = [home[lang], ...(o.trail || []).map((c) => ({ name: c[lang], url: lang === 'ru' ? ru(c.path) : c.path })), { name: names[lang], url: lang === 'ru' ? ru(p) : p }];
    n += ins.run({
      site: ID, path: lang === 'ru' ? (p === '/' ? '/ru/' : ru(p)) : p, lang, type, sku: o.sku || null,
      title: (o.title && o.title[lang]) || (type === 'home' ? (lang === 'ru' ? 'Girl hour: корейская и украинская косметика с доставкой по Украине' : 'Girl hour: корейська та українська косметика з доставкою по Україні')
        : lang === 'ru' ? `${h1}: купить с доставкой по Украине | Girl hour` : `${h1}: купити з доставкою по Україні | Girl hour`),
      description: (o.desc && o.desc[lang]) || (lang === 'ru' ? `${h1} в Girl hour: проверенные корейские и украинские средства, пробники в каждом заказе, бесплатная доставка от 1000 ₴.` : `${h1} у Girl hour: перевірені корейські та українські засоби, пробники в кожному замовленні, безкоштовна доставка від 1000 ₴.`),
      h1, alternates: alt(p), breadcrumbs: type === 'home' ? '[]' : JSON.stringify(crumbs), body_html: (o.body && o.body[lang]) || '',
      data: JSON.stringify(o.data || {}), published: 1, in_sitemap: o.noindex ? 0 : 1, sort: o.sort || 0, updated_at: now,
    }).changes;
  }
}

page('/', 'home', { uk: 'Girl hour', ru: 'Girl hour' }, { h1: { uk: 'Догляд і енергія на кожен момент дня', ru: 'Уход и энергия на каждый момент дня' } });
// розділи з деревом крихт
function walk(list, trail) {
  (list || []).forEach((c, i) => {
    page(c.path, 'category', { uk: c.uk, ru: c.ru }, { trail, h1: c.h1, data: c.rule ? { rule: c.rule } : {}, sort: i });
    walk(c.children, [...trail, c]);
  });
}
walk(cfg.catalog, []);
walk(cfg.collections, []);
// бренди
page('/brand/', 'page', { uk: 'Бренди', ru: 'Бренды' }, { h1: { uk: 'Бренди *Girl hour*', ru: 'Бренды *Girl hour*' } });
for (const b of cfg.brands || []) page(`/brand/${b.slug}/`, 'brand', { uk: b.name, ru: b.name }, { trail: [{ path: '/brand/', uk: 'Бренди', ru: 'Бренды' }], data: { brand: b.name, group: b.group },
  h1: { uk: `${b.name}: косметика бренду`, ru: `${b.name}: косметика бренда` }, title: { uk: `${b.name}: купити оригінал в Україні | Girl hour`, ru: `${b.name}: купить оригинал в Украине | Girl hour` } });

// інфосторінки (тексти можна змінити в адмінці; «____» - місця для реквізитів)
const INFO = {
  '/dostavka-i-oplata/': {
    uk: `<h2>Доставка</h2><ul><li><b>Нова Пошта</b>: у відділення, поштомат або курʼєром. Відправляємо щодня, доставка 1-2 дні.</li><li><b>Безкоштовно</b> від 1 000 ₴ у кошику. До цієї суми доставку оплачуєте за тарифами Нової Пошти при отриманні.</li><li><b>Самовивіз</b>: студія DOÁN, Бровари, ____. Безкоштовно.</li></ul><h2>Оплата</h2><ul><li><b>При отриманні</b>: готівкою або карткою у відділенні. Нова Пошта бере комісію за грошовий переказ (20 ₴ + 2%).</li><li><b>Карткою онлайн</b>: Apple Pay, Google Pay, Visa, Mastercard.</li></ul><p>У кожне замовлення кладемо 3-5 пробників під ваш тип шкіри.</p>`,
    ru: `<h2>Доставка</h2><ul><li><b>Новая Почта</b>: в отделение, почтомат или курьером. Отправляем ежедневно, доставка 1-2 дня.</li><li><b>Бесплатно</b> от 1 000 ₴ в корзине. До этой суммы доставку оплачиваете по тарифам Новой Почты при получении.</li><li><b>Самовывоз</b>: студия DOÁN, Бровары, ____. Бесплатно.</li></ul><h2>Оплата</h2><ul><li><b>При получении</b>: наличными или картой в отделении. Новая Почта берёт комиссию за денежный перевод (20 ₴ + 2%).</li><li><b>Картой онлайн</b>: Apple Pay, Google Pay, Visa, Mastercard.</li></ul><p>В каждый заказ кладём 3-5 пробников под ваш тип кожи.</p>`,
  },
  '/obmin-i-povernennia/': {
    uk: `<p>Якщо прийшов не той товар, пошкоджена упаковка або брак, напишіть нам протягом 14 днів після отримання: замінимо товар або повернемо гроші, доставку оплачуємо ми.</p><p>Косметику належної якості, за законом, не обмінюють і не повертають (постанова КМУ № 172), тому, будь ласка, перевіряйте посилку у відділенні.</p><p>Контакти для звернень: ____</p>`,
    ru: `<p>Если пришёл не тот товар, повреждена упаковка или брак, напишите нам в течение 14 дней после получения: заменим товар или вернём деньги, доставку оплачиваем мы.</p><p>Косметику надлежащего качества по закону не обменивают и не возвращают (постановление КМУ № 172), поэтому, пожалуйста, проверяйте посылку в отделении.</p><p>Контакты для обращений: ____</p>`,
  },
  '/oferta/': { uk: '<p>Публічна оферта ФОП ____ (ІПН ____). Текст оферти додамо після погодження з юристами.</p>', ru: '<p>Публичная оферта ФЛП ____ (ИНН ____). Текст оферты добавим после согласования с юристами.</p>' },
  '/kontakty/': { uk: '<p>Телефон: ____<br>Instagram: ____<br>Telegram: ____<br>Самовивіз: студія DOÁN, Бровари, ____</p>', ru: '<p>Телефон: ____<br>Instagram: ____<br>Telegram: ____<br>Самовывоз: студия DOÁN, Бровары, ____</p>' },
  '/pro-nas/': {
    uk: '<p>Привіт! Я Олена, і Girl hour - це мій магазин догляду та енергії на кожен момент дня. Тут лише корейські хіти й українські бренди, які я спершу перевірила на собі.</p><p>У кожне замовлення кладу пробники під ваш тип шкіри, щоб ви могли спробувати щось нове без ризику.</p>',
    ru: '<p>Привет! Я Елена, и Girl hour - это мой магазин ухода и энергии на каждый момент дня. Здесь только корейские хиты и украинские бренды, которые я сначала проверила на себе.</p><p>В каждый заказ кладу пробники под ваш тип кожи, чтобы вы могли попробовать что-то новое без риска.</p>',
  },
};
for (const m of cfg.infoPages || []) page(m.path, 'page', { uk: m.uk, ru: m.ru }, { body: INFO[m.path] || {}, noindex: m.path === '/oferta/' });

// ---------- демо-товари (лише з --demo; позначені «ДЕМО», видалити перед запуском) ----------
if (args.includes('--demo')) {
  const P = [
    ['demo-001', 'Ензимна пудра з центелою, 50 г', 'Энзимная пудра с центеллой, 50 г', 'SKIN1004', 520, 590, '/enzymna-pudra/', ['/centella/', '/zranku/'], 12, ['хіт', 'перевірено'], { 'Тип шкіри': ['Нормальна', 'Суха', 'Жирна', 'Комбінована', 'Чутлива'], 'Компонент': ['Центела'], 'Країна': 'Корея', 'Підійде для': ['Зранку після вмивання'], 'Для кого': 'для щоденного мʼякого очищення' }],
    ['demo-002', 'Бальзам для губ з пептидами, 10 мл', 'Бальзам для губ с пептидами, 10 мл', 'UNICO', 289, null, '/balzamy-dlia-gub/', ['/peptydy/', '/zyma/', '/z-soboiu/'], 25, ['ua', 'перевірено'], { 'Компонент': ['Пептиди'], 'Країна': 'Україна', 'Підійде для': ['Зима', 'З собою в сумку'], 'Для кого': 'для сухих і обвітрених губ' }],
    ['demo-003', 'Гідрогелева маска з колагеном', 'Гидрогелевая маска с коллагеном', 'Biodance', 145, null, '/gidrogelevi-masky/', ['/kolagen/', '/vvecheri/', '/pered-vazhlyvym-dnem/'], 40, ['хіт'], { 'Тип шкіри': ['Суха', 'Нормальна'], 'Компонент': ['Колаген'], 'Країна': 'Корея', 'Підійде для': ['Ввечері перед сном', 'Перед важливим днем'] }],
    ['demo-004', 'Гідрогелеві патчі PDRN, 60 шт.', 'Гидрогелевые патчи PDRN, 60 шт.', 'Medicube', 690, null, '/gidrogelevi-patchi/', ['/pdrn/', '/zranku/'], 8, ['new'], { 'Тип шкіри': ['Нормальна', 'Суха', 'Жирна'], 'Компонент': ['PDRN'], 'Країна': 'Корея', 'Підійде для': ['Зранку після вмивання'] }],
    ['demo-005', 'Нічна маска для губ, 20 г', 'Ночная маска для губ, 20 г', 'TOCOBO', 410, null, '/masky-dlia-gub/', ['/vvecheri/', '/zyma/'], 3, ['перевірено'], { 'Країна': 'Корея', 'Підійде для': ['Ввечері перед сном', 'Зима'] }],
    ['demo-006', 'Тонер-пади з центелою, 70 шт.', 'Тонер-пэды с центеллой, 70 шт.', 'SKIN1004', 780, 860, '/vmyvannia/', ['/centella/', '/zranku/'], 6, [], { 'Тип шкіри': ['Жирна', 'Комбінована', 'Чутлива'], 'Компонент': ['Центела'], 'Країна': 'Корея', 'Підійде для': ['Зранку після вмивання'] }],
    ['demo-007', 'Крем для рук з маслом ши, 50 мл', 'Крем для рук с маслом ши, 50 мл', 'Hollyskin', 165, null, '/krem-dlia-ruk/', ['/zyma/', '/z-soboiu/'], 30, ['ua'], { 'Країна': 'Україна', 'Підійде для': ['Зима', 'З собою в сумку'] }],
    ['demo-008', 'Сухий шампунь для обʼєму, 100 мл', 'Сухой шампунь для объёма, 100 мл', 'Mermade', 199, null, '/sukhyi-shampun/', ['/pislia-zaniattia/', '/v-dorogu/'], 15, ['ua'], { 'Країна': 'Україна', 'Підійде для': ['Після заняття', 'В дорогу'] }],
    ['demo-009', 'Протеїновий батончик «Кокос», 40 г', 'Протеиновый батончик «Кокос», 40 г', 'Power', 75, null, '/batonchyky/', ['/pislia-zaniattia/', '/z-soboiu/'], 0, ['до 100 ₴'], { 'Країна': 'Україна', 'Підійде для': ['Після заняття'] }],
    ['demo-010', 'Сонцезахисний стік SPF 50, 18 г', 'Солнцезащитный стик SPF 50, 18 г', 'Beauty of Joseon', 640, null, '/spf/', ['/v-dorogu/'], 5, ['new'], { 'Тип шкіри': ['Нормальна', 'Жирна', 'Комбінована'], 'Країна': 'Корея', 'Підійде для': ['В дорогу'] }],
  ];
  const insP = db.prepare(`INSERT OR IGNORE INTO products(site,sku,name_uk,name_ru,price,old_price,in_stock,stock,category_path,cats,images,stickers,brand,delivery,attrs,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,'[]',?,?,'manual',?,?)`);
  const desc = {
    uk: (nm) => `<h2>Опис</h2><p>ДЕМО-опис засобу «${nm}». Тут буде текст від Олени: для кого, що робить і чому він у Girl hour.</p><h2>Як використовувати</h2><p>Нанесіть на чисту шкіру, розподіліть легкими рухами.</p><h2>Склад</h2><p>Water, Glycerin, ...</p>`,
    ru: (nm) => `<h2>Описание</h2><p>ДЕМО-описание средства «${nm}». Здесь будет текст от Елены: для кого, что делает и почему оно в Girl hour.</p><h2>Как использовать</h2><p>Нанесите на чистую кожу, распределите лёгкими движениями.</p><h2>Состав</h2><p>Water, Glycerin, ...</p>`,
  };
  const all = [...(cfg.catalog || []), ...(cfg.collections || [])];
  const find = (p, list = all, trail = []) => { for (const c of list) { if (c.path === p) return [...trail, c]; const r = find(p, c.children || [], [...trail, c]); if (r) return r; } return null; };
  P.forEach(([sku, uk, ruN, brand, price, old, cat, cats, stock, st, attrs], i) => {
    insP.run(ID, sku, 'ДЕМО · ' + uk, 'ДЕМО · ' + ruN, price, old, stock > 0 ? 1 : 0, stock, cat, JSON.stringify(cats), JSON.stringify(st), brand, JSON.stringify(attrs), now - i * 1000);
    const slug = `/${sku}-${(uk.toLowerCase().match(/[a-zа-яіїєґ0-9]+/gi) || []).slice(0, 4).join('-').replace(/[^a-z0-9-]/g, (c) => ({ а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia' }[c] ?? ''))}/`;
    const trail = (find(cat) || []).map((c) => ({ path: c.path, uk: c.uk, ru: c.ru }));
    page(slug, 'product', { uk: 'ДЕМО · ' + uk, ru: 'ДЕМО · ' + ruN }, { sku, trail, body: { uk: desc.uk(uk), ru: desc.ru(ruN) }, noindex: true, data: { feed: { google_product_category: '2915' } } });
  });
  db.prepare("UPDATE pages SET data=json_set(data,'$.hits',json(?)) WHERE site=? AND type='home'").run(JSON.stringify(['demo-001', 'demo-002', 'demo-003', 'demo-004', 'demo-005', 'demo-006', 'demo-007', 'demo-008']), ID);
  console.log('demo products', P.length);
}
console.log('pages added', n);
