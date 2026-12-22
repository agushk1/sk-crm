const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DIR = process.env.SUBBOT_DATA || path.join(__dirname, '..', 'data');
fs.mkdirSync(DIR, { recursive: true });
const db = new Database(process.env.SUBBOT_DB || path.join(DIR, 'subbot.sqlite'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,          -- Telegram user id
  username TEXT, first_name TEXT, email TEXT,
  src_first TEXT, src_last TEXT,   -- рекламна мітка: перша і остання (ad_xxx)
  ref_by INTEGER,                  -- хто запросив
  state TEXT,                      -- очікування вводу: email:<sku> тощо
  promo TEXT,                      -- особистий промокод-бонус за друга (застосовується до наступного замовлення)
  blocked INTEGER DEFAULT 0,
  created_at INTEGER, last_seen INTEGER
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL, sku TEXT NOT NULL, title TEXT, months INTEGER,
  price INTEGER, amount INTEGER, cost INTEGER, promo TEXT, autopay INTEGER DEFAULT 0,
  email TEXT, src TEXT, renew_of INTEGER,
  shop_number INTEGER, shop_token TEXT, pay_url TEXT,
  status TEXT NOT NULL DEFAULT 'new', -- new | awaiting_payment | paid | issued | cancelled | refunded
  data TEXT,                          -- видані дані (ключ/логін), як показали клієнту
  test INTEGER DEFAULT 0,
  created_at INTEGER, paid_at INTEGER, issued_at INTEGER, expires_at INTEGER,
  nudged INTEGER DEFAULT 0, reminded TEXT DEFAULT '[]', ref_rewarded INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, type TEXT, src TEXT, data TEXT, at INTEGER
);
CREATE INDEX IF NOT EXISTS events_type ON events(type, at);
CREATE TABLE IF NOT EXISTS support (       -- пересланe адміну повідомлення -> чий це чат
  admin_msg_id INTEGER PRIMARY KEY, user_id INTEGER, order_id INTEGER, at INTEGER
);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
`);

const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const event = (user_id, type, src, data) => db.prepare('INSERT INTO events(user_id,type,src,data,at) VALUES (?,?,?,?,?)').run(user_id, type, src || null, data ? JSON.stringify(data) : null, Date.now());
const kvGet = (k) => { const r = db.prepare('SELECT v FROM kv WHERE k=?').get(k); return r ? r.v : null; };
const kvSet = (k, v) => db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(v));

module.exports = { db, J, event, kvGet, kvSet, DIR };
