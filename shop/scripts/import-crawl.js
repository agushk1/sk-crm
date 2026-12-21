// Імпорт сайту з краулу Хорошопу (parsed.json з tools/parse.py) у базу магазину.
// Використання: node scripts/import-crawl.js <site-id> <domain> <parsed.json> [site-config.json]
const fs = require('fs');
const { db } = require('../src/db');

const [siteId, domain, file, cfgFile] = process.argv.slice(2);
if (!siteId || !domain || !file) { console.error('usage: import-crawl.js <site> <domain> <parsed.json> [config.json]'); process.exit(1); }
const pages = JSON.parse(fs.readFileSync(file, 'utf8'));
const cfg = cfgFile ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : {};
const rel = (u) => (u ? String(u).replace(/^https?:\/\/[^/]+/, '') : u);
const now = Date.now();

db.prepare(`INSERT INTO sites(id, domain, name, config) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET domain=excluded.domain, name=excluded.name, config=excluded.config`)
  .run(siteId, domain, cfg.name || domain, JSON.stringify(cfg));

const upPage = db.prepare(`INSERT INTO pages(site,path,lang,type,sku,title,description,keywords,robots,canonical,h1,og,alternates,breadcrumbs,body_html,data,sort,updated_at)
VALUES(@site,@path,@lang,@type,@sku,@title,@description,@keywords,@robots,@canonical,@h1,@og,@alternates,@breadcrumbs,@body_html,@data,@sort,@updated_at)
ON CONFLICT(site,path) DO UPDATE SET lang=excluded.lang,type=excluded.type,sku=excluded.sku,title=excluded.title,description=excluded.description,keywords=excluded.keywords,robots=excluded.robots,canonical=excluded.canonical,h1=excluded.h1,og=excluded.og,alternates=excluded.alternates,breadcrumbs=excluded.breadcrumbs,body_html=excluded.body_html,data=excluded.data,updated_at=excluded.updated_at`);
const upProd = db.prepare(`INSERT INTO products(site,sku,grp,hs_id,needs_article,name_uk,name_ru,price,old_price,in_stock,category_path,images,stickers,brand,delivery,updated_at)
VALUES(@site,@sku,@grp,@hs_id,@needs_article,@name_uk,@name_ru,@price,@old_price,@in_stock,@category_path,@images,@stickers,@brand,@delivery,@updated_at)
ON CONFLICT(site,sku) DO UPDATE SET name_uk=COALESCE(excluded.name_uk,name_uk),name_ru=COALESCE(excluded.name_ru,name_ru),price=excluded.price,old_price=excluded.old_price,in_stock=excluded.in_stock,category_path=excluded.category_path,images=excluded.images,stickers=excluded.stickers,brand=excluded.brand,updated_at=excluded.updated_at`);
const addReview = db.prepare('INSERT INTO reviews(site,sku,lang,author,rating,text,created_at) VALUES(?,?,?,?,?,?,?)');
const addRedirect = db.prepare('INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,?)');

// Модифікації (1 рік / 2 роки ...) на Хорошопі мають власні URL, але в HTML показують артикул основного товару.
// Ключ товару: артикул, а для другої і далі модифікації - артикул~id, доки не підтягнемо справжні артикули з експорту адмінки.
const byArticle = {};
for (const p of pages) if (p.type === 'product' && p.product_id) (byArticle[p.article || p.sku] ||= new Set()).add(p.product_id);
// Справжні артикули модифікацій з адмінки Хорошопу (slug -> article), seed/<site>-articles.json
const artFile = require('path').join(__dirname, '..', 'seed', `${siteId}-articles.json`);
const ARTS = fs.existsSync(artFile) ? JSON.parse(fs.readFileSync(artFile, 'utf8')) : {};
const skuOf = (p) => {
  const slug = p.path.replace(/^\/(ru\/)?|\/$/g, '');
  if (ARTS[slug]) return ARTS[slug];
  const art = p.article || p.sku;
  const ids = [...(byArticle[art] || [])].map(Number).sort((a, b) => a - b);
  return ids.length > 1 && Number(p.product_id) !== ids[0] ? `${art}~${p.product_id}` : art;
};
const pathToSku = {};
for (const p of pages) if (p.type === 'product') pathToSku[p.path] = skuOf(p);
const manual = new RegExp(cfg.manualRe || '$^');

let n = { pages: 0, products: 0, reviews: 0, redirects: 0 };
db.transaction(() => {
  db.prepare('DELETE FROM reviews WHERE site=? AND sku IS NOT NULL').run(siteId); // відгуки товарів перезаливаємо з краулу
  const reviewSeen = new Set();
  for (const [i, p] of pages.entries()) {
    if (p.status !== '200') {
      if (p.status === '301' && p.location) { addRedirect.run(siteId, rel(p.url), rel(p.location), 301); n.redirects++; }
      continue;
    }
    const base = {
      site: siteId, path: p.path, lang: p.lang, type: p.type === 'page' ? (/\/blog\/$/.test(p.path) ? 'blog' : 'page') : p.type, sku: null,
      title: p.title, description: p.description, keywords: p.keywords, robots: p.robots, canonical: p.canonical,
      h1: p.h1, og: JSON.stringify(p.og || {}), alternates: JSON.stringify(p.alternates || {}),
      breadcrumbs: JSON.stringify((p.breadcrumbs || []).map((b) => ({ name: b.name, url: rel(b.url) }))), body_html: '', data: '{}', sort: i, updated_at: now,
    };
    let data = {};
    if (p.type === 'product') {
      const sku = skuOf(p);
      base.sku = sku;
      base.body_html = p.description_html;
      data = { features: p.features, tabs: p.tabs, digitalInfo: p.digital_info, category: p.category, mods: p.modifications || [] };
      const name = (p.breadcrumbs || []).slice(-1)[0]?.name || p.h1;
      upProd.run({
        site: siteId, sku, grp: p.article || p.sku, hs_id: Number(p.product_id) || null, needs_article: sku.includes('~') ? 1 : 0, name_uk: p.lang === 'uk' ? name : null, name_ru: p.lang === 'ru' ? name : null,
        price: Math.round(Number(p.price) || 0), old_price: p.old_price ? parseInt(String(p.old_price).replace(/\D/g, ''), 10) || null : null,
        in_stock: /InStock/i.test(p.availability || '') ? 1 : 0, category_path: rel((p.breadcrumbs || []).slice(-2)[0]?.url) || null,
        images: JSON.stringify((p.images || []).filter(Boolean).map(rel)), stickers: JSON.stringify(p.stickers || []), brand: p.brand || null,
        delivery: manual.test(p.path) ? 'manual' : 'auto', updated_at: now,
      });
      n.products++;
      for (const r of p.reviews || []) {
        const k = [sku, r.author, r.date, r.text].join('|');
        if (reviewSeen.has(k)) continue; // uk і ru показують ті самі відгуки
        reviewSeen.add(k);
        addReview.run(siteId, sku, p.lang, r.author, parseInt(r.rating, 10) || 5, r.text, r.date); n.reviews++;
      }
    } else if (p.type === 'category') {
      base.body_html = p.seo_html;
      data = { products: (p.products || []).map((u) => pathToSku[rel(u)]).filter(Boolean), subcats: (p.subcats || []).map((s) => ({ name: s.name, url: rel(s.url) })) };
    } else if (p.type === 'article') {
      base.body_html = p.body_html;
      data = { date: p.date, modified: p.modified, cover: rel(p.cover) };
    } else if (p.type === 'home') {
      base.body_html = p.seo_html;
      data = { hits: (p.hits || []).map((u) => pathToSku[rel(u)]).filter(Boolean), banners: (p.banners || []).map((b) => ({ img: rel(b.img), img2x: rel((b.img2x || [])[0]), alt: b.alt, href: rel(b.href) })) };
    } else {
      base.body_html = p.body_html;
    }
    base.data = JSON.stringify(data);
    upPage.run(base); n.pages++;
  }
  // Повні відгуки (tools/reviews.py): магазин і товари, де в HTML було лише 5
  const rvFile = process.env.REVIEWS_FILE || require('path').join(__dirname, '..', 'seed', `${siteId}-reviews.json`);
  if (fs.existsSync(rvFile)) {
    const all = JSON.parse(fs.readFileSync(rvFile, 'utf8'));
    for (const [url, list] of Object.entries(all)) {
      const path = rel(url);
      const sku = path === '/store-reviews/' ? null : pathToSku[path];
      if (path !== '/store-reviews/' && !sku) continue;
      if (sku) db.prepare('DELETE FROM reviews WHERE site=? AND sku=?').run(siteId, sku);
      else db.prepare('DELETE FROM reviews WHERE site=? AND sku IS NULL').run(siteId);
      for (const r of list) { addReview.run(siteId, sku, 'uk', r.author, parseInt(r.rating, 10) || 5, r.text, r.date); n.reviews++; }
    }
  }
  const prFile = require('path').join(__dirname, '..', 'seed', `${siteId}-promo.json`);
  if (fs.existsSync(prFile)) for (const c of JSON.parse(fs.readFileSync(prFile, 'utf8')))
    db.prepare('INSERT OR REPLACE INTO promo_codes(site,code,percent,active,expires) VALUES(?,?,?,1,?)').run(siteId, c.code, c.percent, c.expires || null);
})();
console.log(n);
