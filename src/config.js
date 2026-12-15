// Налаштування: спершу зі сторінки «Налаштування» (таблиця settings, ключ cfg:NAME), інакше з .env
const db = require('./db');
const get = (k) => { const r = db.prepare('SELECT value FROM settings WHERE key=?').get('cfg:' + k); return (r && r.value !== '') ? r.value : process.env[k]; };
const set = (k, v) => db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run('cfg:' + k, v == null ? '' : String(v));
module.exports = { get, set };
