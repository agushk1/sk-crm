// Новий магазин на тому ж двигуні однією командою (21.12 - «нові сайти майже без витрат»):
//   node scripts/new-site.js <id> <domain> "<Назва>" [--from sk] [--copy-catalog]
// Створює sites/<id>.json з конфігу-зразка (меню, каталог, тема) і запис сайту в базі.
// З --copy-catalog копіює товари й сторінки товарів/розділів (ціни можна змінити в адмінці).
// Далі: DNS домену на сервер + блок у Caddyfile (ops-скрипт), тексти й логотип - в адмінці.
const fs = require('fs');
const path = require('path');
const { db } = require('../src/db');

const args = process.argv.slice(2);
const [id, domain, name] = args.filter((a) => !a.startsWith('--'));
const from = (args.find((a) => a.startsWith('--from=')) || '--from=sk').split('=')[1];
if (!id || !domain || !name || !/^[a-z0-9]{2,10}$/.test(id)) { console.log('usage: node scripts/new-site.js <id> <domain> "<Назва>" [--from=sk] [--copy-catalog]'); process.exit(1); }
if (db.prepare('SELECT 1 FROM sites WHERE id=?').get(id)) { console.log('site exists:', id); process.exit(1); }

const tpl = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sites', from + '.json'), 'utf8'));
const cfg = { ...tpl, name, aliases: [], tags: {}, orderStart: 0, gcrMerchant: null, roasEndpoint: null, botEndpoint: tpl.botEndpoint, promoBanner: null, subDefaults: null };
fs.writeFileSync(path.join(__dirname, '..', 'sites', id + '.json'), JSON.stringify(cfg, null, 1));
db.prepare('INSERT INTO sites(id, domain, name, config) VALUES(?,?,?,?)').run(id, domain, name, JSON.stringify(cfg));
console.log('site created', id, domain);

if (args.includes('--copy-catalog')) {
  db.transaction(() => {
    const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name).filter((c) => c !== 'site');
    const pc = cols('products'), gc = cols('pages');
    const np = db.prepare(`INSERT OR IGNORE INTO products(site,${pc.join(',')}) SELECT ?,${pc.join(',')} FROM products WHERE site=?`).run(id, from).changes;
    const ng = db.prepare(`INSERT OR IGNORE INTO pages(site,${gc.join(',')}) SELECT ?,${gc.join(',')} FROM pages WHERE site=? AND type IN ('product','category','home','page')`).run(id, from).changes;
    // посилання canonical/hreflang/og на старий домен -> новий
    const old = db.prepare('SELECT domain FROM sites WHERE id=?').get(from).domain;
    db.prepare("UPDATE pages SET canonical=replace(canonical,?,?), alternates=replace(alternates,?,?), og=replace(og,?,?) WHERE site=?").run(old, domain, old, domain, old, domain, id);
    console.log('copied products', np, 'pages', ng);
  })();
}
