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
      description: (o.desc && o.desc[lang]) || (lang === 'ru' ? `${h1} в Girl hour: проверенные корейские и украинские средства, пробники в каждом заказе, бесплатная доставка от 2000 ₴.` : `${h1} у Girl hour: перевірені корейські та українські засоби, пробники в кожному замовленні, безкоштовна доставка від 2000 ₴.`),
      h1, alternates: alt(p), breadcrumbs: type === 'home' ? '[]' : JSON.stringify(crumbs), body_html: (o.body && o.body[lang]) || '',
      data: JSON.stringify(o.data || {}), published: 1, in_sitemap: o.noindex ? 0 : 1, sort: o.sort || 0, updated_at: now,
    }).changes;
  }
}

page('/', 'home', { uk: 'Girl hour', ru: 'Girl hour' }, { h1: { uk: 'Корейська й українська косметика, перевірена на собі', ru: 'Корейская и украинская косметика, проверенная на себе' } });
// розділи з деревом крихт
function walk(list, trail) {
  (list || []).forEach((c, i) => {
    page(c.path, 'category', { uk: c.uk, ru: c.ru }, { trail, h1: c.h1, data: c.rule ? { rule: c.rule } : {}, sort: i });
    walk(c.children, [...trail, c]);
  });
}
walk(cfg.catalog, []);
walk(cfg.needs, []);
walk(cfg.actives, []);
walk(cfg.collections, []);
// бренди
page('/brand/', 'page', { uk: 'Бренди', ru: 'Бренды' }, { h1: { uk: 'Бренди *Girl hour*', ru: 'Бренды *Girl hour*' } });
for (const b of cfg.brands || []) page(`/brand/${b.slug}/`, 'brand', { uk: b.name, ru: b.name }, { trail: [{ path: '/brand/', uk: 'Бренди', ru: 'Бренды' }], data: { brand: b.name, group: b.group },
  h1: { uk: `${b.name}: косметика бренду`, ru: `${b.name}: косметика бренда` }, title: { uk: `${b.name}: купити оригінал в Україні | Girl hour`, ru: `${b.name}: купить оригинал в Украине | Girl hour` } });

// інфосторінки (тексти можна змінити в адмінці; «____» - місця для реквізитів)
const INFO = {
  '/dostavka-i-oplata/': {
    uk: `<h2>Доставка</h2><ul><li><b>Нова Пошта</b>: у відділення, поштомат або курʼєром. Відправляємо щодня, доставка 1-2 дні.</li><li><b>Безкоштовно</b> від 2 000 ₴ у кошику. До цієї суми доставку оплачуєте за тарифами Нової Пошти при отриманні.</li><li><b>Самовивіз</b>: студія DOÁN, Бровари, ____. Безкоштовно.</li></ul><h2>Оплата</h2><ul><li><b>При отриманні</b>: готівкою або карткою у відділенні. Нова Пошта бере комісію за грошовий переказ (20 ₴ + 2%).</li><li><b>Карткою онлайн</b>: Apple Pay, Google Pay, Visa, Mastercard.</li></ul><p>У кожне замовлення кладемо 3-5 пробників під ваш тип шкіри.</p>`,
    ru: `<h2>Доставка</h2><ul><li><b>Новая Почта</b>: в отделение, почтомат или курьером. Отправляем ежедневно, доставка 1-2 дня.</li><li><b>Бесплатно</b> от 2 000 ₴ в корзине. До этой суммы доставку оплачиваете по тарифам Новой Почты при получении.</li><li><b>Самовывоз</b>: студия DOÁN, Бровары, ____. Бесплатно.</li></ul><h2>Оплата</h2><ul><li><b>При получении</b>: наличными или картой в отделении. Новая Почта берёт комиссию за денежный перевод (20 ₴ + 2%).</li><li><b>Картой онлайн</b>: Apple Pay, Google Pay, Visa, Mastercard.</li></ul><p>В каждый заказ кладём 3-5 пробников под ваш тип кожи.</p>`,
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
for (const m of (cfg.infoPages || []).filter((x) => x.path !== '/blog/')) page(m.path, 'page', { uk: m.uk, ru: m.ru }, { body: INFO[m.path] || {}, noindex: m.path === '/oferta/' });

// блог: 4 перші статті Олени зʼявляться тут; поки - сторінка-список
page('/blog/', 'blog', { uk: 'Блог', ru: 'Блог' }, { h1: { uk: 'Блог *Girl hour*', ru: 'Блог *Girl hour*' } });

// ---------- демо-товари (лише з --demo; позначені «ДЕМО», видалити перед запуском) ----------
if (args.includes('--demo')) {
  // [sku, grp, назва UA, назва RU, бренд, обʼєм, ціна, стара, розділ, stock, статус, стікери, атрибути, «Для кого» UA/RU]
  const P = [
    ['demo-001', null, 'Ензимна пудра Madagascar Centella', 'Энзимная пудра Madagascar Centella', 'SKIN1004', '50 г', 520, 590, '/enzymna-pudra/', 12, '', ['Хіт', 'Перевірено на собі'], { 'Тип шкіри': ['Нормальна', 'Жирна', 'Комбінована', 'Чутлива'], 'Потреба': ['Пілінги', 'Почервоніння'], 'Актив': ['Центела'], 'Країна': 'Корея' }, ['для чутливої шкіри щодня', 'для чувствительной кожи каждый день']],
    ['demo-002', 'demo-002', 'Сироватка з ретинолом Retinal Shot', 'Сыворотка с ретинолом Retinal Shot', 'Medicube', '30 мл', 890, null, '/syrovatky-dlia-oblychchia/', 4, '', ['Новинка'], { 'Тип шкіри': ['Нормальна', 'Суха', 'Комбінована'], 'Потреба': ['Зморшки й пружність', 'Пігментація й рівний тон'], 'Актив': ['Ретинол', 'Пептиди'], 'Країна': 'Корея' }, ['для першого знайомства з ретинолом', 'для первого знакомства с ретинолом']],
    ['demo-002-50', 'demo-002', 'Сироватка з ретинолом Retinal Shot', 'Сыворотка с ретинолом Retinal Shot', 'Medicube', '50 мл', 1290, null, '/syrovatky-dlia-oblychchia/', 0, 'preorder', ['Новинка'], { 'Тип шкіри': ['Нормальна', 'Суха', 'Комбінована'], 'Потреба': ['Зморшки й пружність'], 'Актив': ['Ретинол', 'Пептиди'], 'Країна': 'Корея' }, ['для першого знайомства з ретинолом', 'для первого знакомства с ретинолом']],
    ['demo-003', null, 'Сироватка з ніацинамідом і цинком', 'Сыворотка с ниацинамидом и цинком', 'Anua', '30 мл', 760, 850, '/syrovatky-dlia-oblychchia/', 9, '', ['Хіт'], { 'Тип шкіри': ['Жирна', 'Комбінована'], 'Потреба': ['Прищі й постакне', 'Пігментація й рівний тон'], 'Актив': ['Ніацинамід'], 'Країна': 'Корея' }, ['для жирної шкіри з постакне', 'для жирной кожи с постакне']],
    ['demo-004', null, 'Гідрогелеві патчі під очі PDRN', 'Гидрогелевые патчи под глаза PDRN', 'Medicube', '60 шт.', 690, null, '/dohliad-navkolo-ochei/', 8, '', ['Новинка'], { 'Тип шкіри': ['Нормальна', 'Суха', 'Жирна'], 'Потреба': ['Мішки й кола під очима'], 'Актив': ['PDRN', 'Колаген'], 'Країна': 'Корея' }, ['для ранку після короткого сну', 'для утра после короткого сна']],
    ['demo-005', null, 'Тонер-пади з центелою', 'Тонер-пэды с центеллой', 'SKIN1004', '70 шт.', 780, null, '/pady-dlia-oblychchia/', 0, 'preorder', ['Перевірено на собі'], { 'Тип шкіри': ['Жирна', 'Комбінована', 'Чутлива'], 'Потреба': ['Почервоніння', 'Зволоження'], 'Актив': ['Центела', 'BHA'], 'Країна': 'Корея' }, ['для заспокоєння після сонця', 'для успокоения после солнца']],
    ['demo-006', null, 'Гідрофільна олія Ginseng', 'Гидрофильное масло Ginseng', 'Beauty of Joseon', '210 мл', 840, null, '/gidrofilni-olii/', 6, '', [], { 'Тип шкіри': ['Суха', 'Нормальна'], 'Потреба': ['Зволоження'], 'Країна': 'Корея' }, ['для вечірнього зняття SPF', 'для вечернего снятия SPF']],
    ['demo-007', null, 'Крем для рук з маслом ши', 'Крем для рук с маслом ши', 'Hollyskin', '50 мл', 165, null, '/krem-dlia-ruk/', 30, '', ['Міні'], { 'Потреба': ['Зволоження'], 'Країна': 'Україна' }, ['для сумки взимку', 'для сумки зимой']],
    ['demo-008', null, 'Сонцезахисний стік Matte SPF 50', 'Солнцезащитный стик Matte SPF 50', 'Beauty of Joseon', '18 г', 640, null, '/spf/', 5, '', ['Хіт'], { 'Тип шкіри': ['Нормальна', 'Жирна', 'Комбінована'], 'Потреба': ['Пігментація й рівний тон'], 'Країна': 'Корея' }, ['для оновлення SPF поверх макіяжу', 'для обновления SPF поверх макияжа']],
    ['demo-009', null, 'Патчі на прищі Clear Spot', 'Патчи от прыщей Clear Spot', 'Petitfee', '72 шт.', 210, null, '/patchi-vid-pryshchiv/', 0, '', [], { 'Тип шкіри': ['Жирна', 'Комбінована'], 'Потреба': ['Прищі й постакне'], 'Актив': ['BHA'], 'Країна': 'Корея' }, ['для запаленого прищика за ніч', 'для воспалённого прыщика за ночь']],
    ['demo-010', null, 'Рутина «Чиста шкіра»: пінка, тонер, сироватка', 'Рутина «Чистая кожа»: пенка, тонер, сыворотка', 'Girl hour', '3 засоби', 1690, 1940, '/nabory/', 3, '', ['Набір', 'Перевірено на собі'], { 'Тип шкіри': ['Жирна', 'Комбінована'], 'Потреба': ['Прищі й постакне'], 'Актив': ['Ніацинамід', 'BHA'] }, ['для жирної шкіри від А до Я', 'для жирной кожи от А до Я']],
    ['gift-mask', null, 'Тканинна маска (подарунок до першого замовлення)', 'Тканевая маска (подарок к первому заказу)', 'Girl hour', '1 шт.', 0, null, '', 50, '', [], {}, ['', '']],
  ];
  const insP = db.prepare(`INSERT OR IGNORE INTO products(site,sku,grp,name_uk,name_ru,brand,volume,price,old_price,in_stock,stock,avail_status,category_path,cats,images,stickers,delivery,attrs,tagline_uk,tagline_ru,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'[]','[]',?,'manual',?,?,?,?)`);
  const desc = {
    uk: (nm) => `<h2>Опис</h2><p>ДЕМО-опис засобу «${nm}». Тут буде текст від Олени: для кого, що робить і чому він у Girl hour.</p><h2>Як використовувати</h2><p>Нанесіть на чисту шкіру, розподіліть легкими рухами.</p><h2>Склад</h2><p>Water, Glycerin, ...</p>`,
    ru: (nm) => `<h2>Описание</h2><p>ДЕМО-описание средства «${nm}». Здесь будет текст от Елены: для кого, что делает и почему оно в Girl hour.</p><h2>Как использовать</h2><p>Нанесите на чистую кожу, распределите лёгкими движениями.</p><h2>Состав</h2><p>Water, Glycerin, ...</p>`,
  };
  const faq = { uk: [{ q: 'Чи підійде для чутливої шкіри?', a: 'ДЕМО-відповідь: так, але почніть з 2-3 разів на тиждень.' }, { q: 'Як поєднувати з іншими засобами?', a: 'ДЕМО-відповідь: після тонера, перед кремом.' }], ru: [{ q: 'Подойдёт ли для чувствительной кожи?', a: 'ДЕМО-ответ: да, но начните с 2-3 раз в неделю.' }, { q: 'Как сочетать с другими средствами?', a: 'ДЕМО-ответ: после тонера, перед кремом.' }] };
  const my = { uk: 'ДЕМО. Користуюсь цим засобом другий місяць: шкіра рівніша, а ранкові висипання майже зникли.', ru: 'ДЕМО. Пользуюсь этим средством второй месяц: кожа ровнее, а утренние высыпания почти исчезли.' };
  const all = [...(cfg.catalog || []), ...(cfg.collections || [])];
  const find = (p, list = all, trail = []) => { for (const c of list) { if (c.path === p) return [...trail, c]; const r = find(p, c.children || [], [...trail, c]); if (r) return r; } return null; };
  const tl = (x) => (x.toLowerCase().match(/[a-zа-яіїєґ0-9]+/gi) || []).slice(0, 5).join('-').replace(/[^a-z0-9-]/g, (c) => ({ а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia' }[c] ?? ''));
  P.forEach(([sku, grp, uk, ruN, brand, vol, price, old, cat, stock, avail, st, attrs, tag], i) => {
    insP.run(ID, sku, grp, 'ДЕМО · ' + uk, 'ДЕМО · ' + ruN, brand, vol, price, old, stock > 0 ? 1 : 0, stock, avail || null, cat, JSON.stringify(st), JSON.stringify(attrs), tag[0] || null, tag[1] || null, now - i * 1000);
    if (grp && grp !== sku) return; // варіант обʼєму: без своєї сторінки
    const trail = (find(cat) || []).map((c) => ({ path: c.path, uk: c.uk, ru: c.ru }));
    const data = { feed: { google_product_category: '567' }, ...(sku === 'gift-mask' ? {} : { faq: '$', myReview: st.includes('Перевірено на собі') ? my : undefined }) };
    page(`/${tl(brand + ' ' + uk)}/`, 'product', { uk: brand + ' ДЕМО · ' + uk, ru: brand + ' ДЕМО · ' + ruN }, { sku, trail, body: { uk: desc.uk(uk), ru: desc.ru(ruN) }, noindex: true, data });
  });
  // FAQ мовою сторінки
  for (const lang of ['uk', 'ru']) db.prepare(`UPDATE pages SET data=json_set(data,'$.faq',json(?)) WHERE site=? AND type='product' AND lang=? AND json_extract(data,'$.faq')='$'`).run(JSON.stringify(faq[lang]), ID, lang);
  db.prepare("UPDATE pages SET published=1, in_sitemap=0 WHERE site=? AND sku='gift-mask'").run(ID);
  db.prepare("UPDATE pages SET data=json_set(data,'$.hits',json(?)) WHERE site=? AND type='home'").run(JSON.stringify(['demo-001', 'demo-002', 'demo-003', 'demo-004', 'demo-005', 'demo-008', 'demo-010', 'demo-006']), ID);
  console.log('demo products', P.length);
}
console.log('pages added', n);
