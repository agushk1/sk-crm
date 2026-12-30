// Імпорт паків карток Girl hour (ТЗ, частина 6): файл girlhour-import-pak*.xlsx → scripts/gh-data/pak*.json (аркуші «Імпорт карток» і «Імпорт карток RU»,
// ключі = номери колонок 1–78). Викликається з gh-seed.js при кожному запуску. Ключ товару = «Код» (артикул у магазині = код).
// Повторний імпорт оновлює лише заповнені колонки: порожня ціна чи фото у файлі не стирають те, що вже внесено в адмінці.
// «Публікація: ні» = товар і сторінка є, але сторінка вимкнена (у списках немає, пряме посилання 404).
const fs = require('fs');
const path = require('path');

// назви з аркуша «Довідники» (категорія, підкатегорія) → адреси розділів сайту. Підкатегорії сироваток, кремів і тонерів = головна потреба;
// поки таких розділів на сайті немає, товар лягає в категорію.
const CAT_PATH = {
  'Вмивання': '/oblychchia/vmyvannia/', 'Тонери й есенції': '/oblychchia/tonery-i-esentsii/', 'Пади': '/oblychchia/pady/', 'Сироватки й ампули': '/oblychchia/syrovatky/',
  'Креми для обличчя': '/oblychchia/kremy/', 'Догляд навколо очей': '/oblychchia/dohliad-navkolo-ochei/', 'Маски для обличчя': '/oblychchia/masky/',
  'Патчі на прищі': '/oblychchia/patchi-vid-pryshchiv/', 'SPF': '/oblychchia/spf/', 'Губи': '/huby/', 'Руки': '/ruky/', 'Мініатюри й тревел': '/miniatiury-i-trevel/',
};
const SUB_PATH = {
  'Пінки й гелі': '/oblychchia/vmyvannia/pinky-i-heli/', 'Гідрофільні олії': '/oblychchia/vmyvannia/hidrofilni-olii/',
  'Очищувальні бальзами': '/oblychchia/vmyvannia/ochyshchuvalni-balzamy/', 'Ензимна пудра': '/oblychchia/vmyvannia/enzymna-pudra/',
};
const lines = (s) => String(s || '').split(/\n+/).map((x) => x.trim()).filter(Boolean);
const list = (s) => String(s || '').split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// «Гель для вмивання Green Plum Cleanser» → тип «Гель для вмивання» + лінійка «Green Plum Cleanser» (H1 = бренд + тип + лінійка курсивом)
const split = (n) => { const m = String(n || '').match(/[A-Za-z0-9]/); return m ? [n.slice(0, m.index).trim(), n.slice(m.index).trim()] : [String(n || '').trim(), '']; };
const yes = (v) => /^(так|да)$/i.test(String(v || '').trim());
const vol = (v) => parseFloat(String(v || '').replace(',', '.')) || 0;
const body = (s) => String(s || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

const HOME = { uk: { name: 'Головна', url: '/' }, ru: { name: 'Главная', url: '/ru/' } };
const findIn = (all) => { const find = (p, list = all, trail = []) => { for (const c of list) { if (c.path === p) return [...trail, c]; const r = find(p, c.children || [], c.hub ? trail : [...trail, c]); if (r) return r; } return null; }; return find; };

// Запис рядків карток (спільний для сіду й імпорту в адмінці). all = [{ u: рядок UA, r: рядок RU або {} }], ключі = номери колонок 1–78.
// mode 'seed': порожня ціна чи фото не стирають внесене в адмінці. mode 'import': ціна й фото змінюються, лише коли їхня колонка є у файлі (has[5], has[63]).
function writeRows({ db, ID, D, cfg, now }, all, { mode = 'seed', has = {}, tag = '' } = {}) {
  const CAT = { path: (cfg.catalogHub || {}).path || '/kataloh/', uk: 'Каталог', ru: 'Каталог' };
  const find = findIn([...(cfg.catalog || [])]), home = HOME;
  const needVal = (x) => { const v = (cfg.needs || []).map((n) => n.rule && n.rule.value).filter(Boolean).find((v2) => x.toLowerCase().startsWith(v2.toLowerCase())); return v || cap(x); };
  const actVal = (x) => { const v = (cfg.actives || []).map((n) => n.rule && n.rule.value).filter(Boolean).find((v2) => v2.toLowerCase() === x.toLowerCase()); return v || cap(x); };
  const upP = db.prepare(`INSERT INTO products(site,sku,grp,name_uk,name_ru,line_name,brand,volume,price,old_price,in_stock,stock,avail_status,category_path,cats,images,stickers,delivery,attrs,tagline_uk,tagline_ru,barcode,updated_at,created_at)
    VALUES (@site,@sku,@grp,@name_uk,@name_ru,@line_name,@brand,@volume,@price,@old_price,0,NULL,@avail,@cat,@cats,@images,@stickers,'manual',@attrs,@tag_uk,@tag_ru,@barcode,@t,@t)
    ON CONFLICT(site,sku) DO UPDATE SET grp=excluded.grp, name_uk=excluded.name_uk, name_ru=excluded.name_ru, line_name=excluded.line_name, brand=excluded.brand, volume=excluded.volume,
      price=CASE WHEN @hasPrice THEN excluded.price ELSE products.price END, old_price=CASE WHEN @hasPrice THEN excluded.old_price ELSE products.old_price END,
      avail_status=excluded.avail_status, category_path=excluded.category_path, cats=excluded.cats, images=CASE WHEN @hasImg THEN excluded.images ELSE products.images END,
      stickers=excluded.stickers, attrs=excluded.attrs, tagline_uk=excluded.tagline_uk, tagline_ru=excluded.tagline_ru, barcode=COALESCE(excluded.barcode, products.barcode), updated_at=excluded.updated_at`);
  const upPage = db.prepare(`INSERT INTO pages(site,path,lang,type,sku,title,description,h1,alternates,breadcrumbs,body_html,data,published,in_sitemap,sort,updated_at)
    VALUES (@site,@path,@lang,'product',@sku,@title,@description,@h1,@alternates,@breadcrumbs,@body_html,@data,@published,@published,0,@t)
    ON CONFLICT(site,path) DO UPDATE SET type='product', sku=excluded.sku, title=excluded.title, description=excluded.description, h1=excluded.h1, alternates=excluded.alternates,
      breadcrumbs=excluded.breadcrumbs, body_html=excluded.body_html, data=excluded.data, published=excluded.published, in_sitemap=excluded.in_sitemap, updated_at=excluded.updated_at`);
  db.exec('CREATE TABLE IF NOT EXISTS goods_rows (site TEXT NOT NULL, code TEXT NOT NULL, lang TEXT NOT NULL, row TEXT, updated_at INTEGER, PRIMARY KEY (site, code, lang))');
  // сирі рядки сіду: RU-файл, що прийде пізніше, бере характеристики з UA (розділ 8)
  if (mode === 'seed') { const ins = db.prepare('INSERT INTO goods_rows(site,code,lang,row,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(site,code,lang) DO UPDATE SET row=excluded.row'); for (const { u, r } of all) { ins.run(ID, String(u[1]), 'uk', JSON.stringify(u), now); if (r && r[1]) ins.run(ID, String(u[1]), 'ru', JSON.stringify(r), now); } }
  const cats = new Set(), order = {}, codes = {}, skipped = [];
  let nP = 0, nShown = 0, row = 0;
  {
    const grpMain = {}; // група варіантів → основний товар (найбільший обʼєм, ТЗ 8.7: за замовчуванням 210 мл)
    for (const { u } of all) if (u[15]) { const g = String(u[15]); if (!grpMain[g] || vol(u[14]) > vol(grpMain[g][14])) grpMain[g] = u; }
    db.transaction(() => {
      for (const { u, r } of all) {
        row++;
        const code = String(u[1]), grp = u[15] ? (mode === 'import' ? String(u[15]).replace(/\.0$/, '') : String(grpMain[String(u[15])][1])) : null, isMain = !grp || grp === code;
        const cat = SUB_PATH[u[51]] || CAT_PATH[u[50]];
        if (!cat) { skipped.push(code); console.log('pak: невідома категорія', code, u[50], u[51]); continue; }
        const extra = list(u[68]).map((c) => CAT_PATH[c] || SUB_PATH[c]).filter(Boolean);
        [cat, ...extra].forEach((c) => cats.add(c));
        const published = yes(u[3]) ? 1 : 0;
        const [tU, lU] = split(u[10]), [tR] = split(r[10] || u[10]);
        const attrs = {
          'Тип засобу': u[52] ? [String(u[52])] : undefined, 'Формат': u[53] ? [cap(String(u[53]))] : undefined,
          'Тип шкіри': list(u[55]).length ? list(u[55]) : undefined, 'Потреба': list(u[56]).map(needVal), 'Актив': list(u[57]).map(actVal),
          'Знімає макіяж і SPF': u[58] || undefined, 'Без ретиноїдів': u[59] || undefined, 'Країна': u[60] || undefined, 'Код': code,
        };
        for (const k of Object.keys(attrs)) if (attrs[k] === undefined || (Array.isArray(attrs[k]) && !attrs[k].length)) delete attrs[k];
        const stickers = [...(yes(u[54]) ? ['Перевірено на собі'] : []), ...lines(u[61]).flatMap(list)];
        const price = Math.round(+u[5] || 0), old = Math.round(+u[6] || 0);
        const photos = lines(u[63]).flatMap(list);
        upP.run({ site: ID, sku: code, grp, name_uk: tU, name_ru: tR, line_name: lU, brand: u[9] || '', volume: u[14] || '', price, old_price: old > price ? old : null,
          avail: /немає|нет/i.test(u[4] || '') ? 'out' : 'preorder', cat, cats: JSON.stringify(extra), images: JSON.stringify(photos), stickers: JSON.stringify(stickers),
          attrs: JSON.stringify(attrs), tag_uk: u[13] || null, tag_ru: r[13] || u[13] || null, barcode: u[8] ? String(u[8]) : null, t: now - row * 1000, hasPrice: mode === 'import' ? (has[5] ? 1 : 0) : price > 0 ? 1 : 0, hasImg: mode === 'import' ? (has[63] ? 1 : 0) : photos.length ? 1 : 0 });
        nP++;
        codes[code] = published;
        if (!isMain) continue; // варіант обʼєму: без своєї сторінки (сторінка основного товару групи)
        if (published) { nShown++; for (const c of [cat, ...extra]) (order[c] = order[c] || []).push(code); if (cat !== CAT_PATH[u[50]] && CAT_PATH[u[50]]) (order[CAT_PATH[u[50]]] = order[CAT_PATH[u[50]]] || []).push(code); }
        // адреса товару після першого запису не змінюється (ТЗ ч. 5, 2.2), навіть якщо назву виправили
        const was = db.prepare("SELECT path FROM pages WHERE site=? AND sku=? AND lang='uk' AND type='product'").get(ID, code);
        const p = was ? was.path : `/${slug(`${u[9]} ${lU || tU}`)}/`;
        const chain = (find(cat) || []);
        const trail = [CAT, ...chain.map((c) => ({ path: c.path, uk: c.uk, ru: c.ru }))];
        if (!r[1] && mode === 'seed') db.prepare('DELETE FROM pages WHERE site=? AND path=?').run(ID, '/ru' + p);
        const hasRu = !!r[1] || (mode === 'import' && !!db.prepare('SELECT 1 FROM pages WHERE site=? AND path=?').get(ID, '/ru' + p)); // немає рядка RU - RU-сторінки немає (301 на UA, без hreflang ru і sitemap; ТЗ ч. 5, розділ 8)
        for (const lang of hasRu ? ['uk', 'ru'] : ['uk']) {
          const x = lang === 'ru' ? { ...u, ...r } : u; // RU: тексти з аркуша RU; бренд, склад INCI і «Мій відгук» лишаються українськими (ТЗ 8.8)
          const nm = lang === 'ru' ? tR : tU;
          const h1 = x[11] ? String(x[11]) : `${u[9]} ${nm}${lU ? ' ' + lU : ''}`; // H1 з файлу, порожньо = бренд + назва
          const pp = lang === 'ru' ? '/ru' + p : p;
          const crumbs = [home[lang], ...trail.map((c) => ({ name: c[lang], url: lang === 'ru' ? '/ru' + c.path : c.path })), { name: `${u[9]} ${nm}`, url: pp }];
          const faq = [38, 40, 42, 44, 46].filter((k) => x[k] && x[k + 1]).map((k) => ({ q: String(x[k]), a: esc(x[k + 1]) }));
          const seoT = x[48] ? String(x[48]) : ''; // SEO title з файлу як є (ТЗ ч. 5, 4.7)
          const data = {
            feed: { google_product_category: '567' }, code,
            forLine: x[12] || undefined, why: x[18] ? esc(x[18]) : undefined,
            // «Мій відгук» (ТЗ ч. 5, 4.2): текст, моя шкіра, тижнів, фото 72×72; без тексту блоку немає
            my: u[19] ? { title: u[65] || '', text: String(u[19]), sign: u[66] || '', skin: x[20] || u[20] || '', weeks: u[21] ? String(u[21]) : '', photo: u[22] ? String(u[22]) : '' } : undefined,
            chips: String(x[25] || '').split(/\s*·\s*|\n+/).map((c) => c.trim()).filter(Boolean).slice(0, 3), // «Яка вона на шкірі» (4.1)
            alts: String(x[64] || '').split(/\s*\|\s*/).map((c) => c.trim()).filter(Boolean),
            actives: lines(x[23]).map((a) => { const i = a.indexOf(':'); return i > 0 ? { n: cap(a.slice(0, i).trim()), x: a.slice(i + 1).trim() } : { n: a, x: '' }; }),
            handy: x[24] || undefined, notes: lines(x[26]), texture: x[28] || undefined, forWhom: lines(x[29]), notFor: lines(x[30]),
            use: lines(x[33]).length ? { when: x[31] || '', step: x[32] || '', steps: lines(x[33]), how: x[67] || '' } : undefined,
            tip: x[34] || undefined, pair: x[35] || undefined, related: String(u[36] || '').split(/[\s,;]+/).filter((c) => /^\d+$/.test(c)), inci: u[37] || undefined, faq, title: seoT || undefined, kit: lines(x[62]),
            award: u[69] && yes(u[74]) ? { prize: String(u[69]), year: String(u[70] || ''), place: u[71] ? String(u[71]) : '', cat: String(x[72] || u[72] || ''), chips: String(x[73] || u[73] || '').split(/\s*;\s*/).filter(Boolean) } : undefined,
            oy: u[75] && u[76] ? { score: String(u[75]), count: String(u[76]), date: String(u[77] || '') } : undefined,
            seo: x[78] || undefined,
            attrsRu: lang === 'ru' ? { 'Тип засобу': r[52] ? [String(r[52])] : undefined, 'Формат': r[53] ? [cap(String(r[53]))] : undefined, 'Тип шкіри': list(r[55]), 'Потреба': list(r[56]), 'Актив': list(r[57]), 'Знімає макіяж і SPF': r[58], 'Без ретиноїдів': r[59], 'Країна': r[60] } : undefined,
          };
          if (data.attrsRu) for (const k of Object.keys(data.attrsRu)) if (!data.attrsRu[k] || (Array.isArray(data.attrsRu[k]) && !data.attrsRu[k].length)) delete data.attrsRu[k];
          upPage.run({ site: ID, path: pp, lang, sku: code, title: seoT || '', description: x[49] ? String(x[49]) : '', h1, alternates: JSON.stringify(hasRu ? { uk: `https://${D}${p}`, ru: `https://${D}/ru${p}` } : { uk: `https://${D}${p}` }),
            breadcrumbs: JSON.stringify(crumbs), body_html: body(x[27]), data: JSON.stringify(data), published, t: now });
        }
      }
    })();
  }
  return { cats, order, codes, nP, nShown, skipped };
}

module.exports = function importPaks({ db, ID, D, cfg, now }) {
  const dir = path.join(__dirname, 'gh-data');
  const files = fs.readdirSync(dir).filter((f) => /^pak\d+\.json$/.test(f)).sort();
  if (!files.length) return { cats: new Set() };
  const cats = new Set(), order = {}, codes = {};
  let nP = 0, nShown = 0;
  for (const f of files) {
    const J = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const RU = Object.fromEntries((J.ru || []).map((r) => [String(r[1]), r]));
    const res = writeRows({ db, ID, D, cfg, now }, (J.uk || []).map((r) => ({ u: r, r: RU[String(r[1])] || {} })));
    res.cats.forEach((c) => cats.add(c)); Object.assign(codes, res.codes); nP += res.nP; nShown += res.nShown;
    for (const [c, o] of Object.entries(res.order)) order[c] = [...(order[c] || []), ...o];
  }
  // ручний порядок «Рекомендуємо» = порядок рядків у файлі (ТЗ, розділ 2): data.order на сторінках розділів (UA і RU)
  const setOrder = db.prepare("UPDATE pages SET data=json_set(COALESCE(data,'{}'),'$.order',json(@o)) WHERE site=@site AND path IN (@p, '/ru' || @p)");
  for (const [c, o] of Object.entries(order)) setOrder.run({ site: ID, p: c, o: JSON.stringify(o) });
  console.log(`pak: ${nP} товарів, ${nShown} сторінок показано`);
  return { cats, codes };
};
module.exports.writeRows = writeRows;
module.exports.CAT_PATH = CAT_PATH;
module.exports.SUB_PATH = SUB_PATH;
