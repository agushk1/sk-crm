// Оновлює конфіг сайту в базі з sites/<id>.json (без зміни сторінок і товарів)
const fs = require('fs');
const { db } = require('../src/db');
const [id, file] = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
const r = db.prepare('UPDATE sites SET config=?, name=? WHERE id=?').run(JSON.stringify(cfg), cfg.name || id, id);
console.log(id, r.changes ? 'config updated' : 'site not found');
