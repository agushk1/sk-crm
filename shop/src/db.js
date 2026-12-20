// База магазину: один файл SQLite на всі сайти (site = 'sk' | 'bk' | ...)
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DIR = process.env.SHOP_DATA || path.join(__dirname, '..', 'data');
fs.mkdirSync(DIR, { recursive: true });
const db = new Database(path.join(DIR, 'shop.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,            -- sk, bk
  domain TEXT UNIQUE NOT NULL,    -- smart-keys.com.ua
  name TEXT NOT NULL,
  config TEXT NOT NULL DEFAULT '{}'  -- JSON: меню, контакти, теги, mono, тема
);

-- Будь-яка сторінка сайту за точним шляхом (/slug/ або /ru/slug/)
CREATE TABLE IF NOT EXISTS pages (
  site TEXT NOT NULL,
  path TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'uk',
  type TEXT NOT NULL,             -- home | product | category | article | page | blog
  sku TEXT,                       -- для product
  title TEXT, description TEXT, keywords TEXT, robots TEXT, canonical TEXT,
  h1 TEXT,
  og TEXT, alternates TEXT, breadcrumbs TEXT,  -- JSON
  body_html TEXT,                 -- опис / текст статті / SEO-текст розділу
  data TEXT NOT NULL DEFAULT '{}',-- JSON: features, products, date, cover...
  published INTEGER NOT NULL DEFAULT 1,
  in_sitemap INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER,
  PRIMARY KEY (site, path)
);
CREATE INDEX IF NOT EXISTS pages_type ON pages(site, type, lang);
CREATE INDEX IF NOT EXISTS pages_sku ON pages(site, sku);

-- Товар (спільний для uk/ru сторінок)
CREATE TABLE IF NOT EXISTS products (
  site TEXT NOT NULL,
  sku TEXT NOT NULL,              -- артикул (win11pro) - ключ для автовидачі
  name_uk TEXT, name_ru TEXT,
  price INTEGER NOT NULL,         -- грн
  old_price INTEGER,
  in_stock INTEGER NOT NULL DEFAULT 1,
  category_path TEXT,             -- /windows-11/
  images TEXT NOT NULL DEFAULT '[]',
  stickers TEXT NOT NULL DEFAULT '[]',
  brand TEXT,
  delivery TEXT NOT NULL DEFAULT 'auto', -- auto | manual
  grp TEXT,                       -- група модифікацій (артикул основного товару)
  hs_id INTEGER,                  -- id товару в Хорошопі (для звірки при переїзді)
  needs_article INTEGER NOT NULL DEFAULT 0, -- 1 = справжній артикул модифікації ще не взятий з експорту
  updated_at INTEGER,
  PRIMARY KEY (site, sku)
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site TEXT NOT NULL,
  sku TEXT,                       -- NULL = відгук про магазин
  lang TEXT,
  author TEXT, rating INTEGER, text TEXT,
  created_at TEXT,                -- ISO з часовим поясом, як у Хорошопі
  approved INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS reviews_sku ON reviews(site, sku);

CREATE TABLE IF NOT EXISTS redirects (
  site TEXT NOT NULL, src TEXT NOT NULL, dst TEXT NOT NULL, code INTEGER NOT NULL DEFAULT 301,
  PRIMARY KEY (site, src)
);

CREATE TABLE IF NOT EXISTS orders (
  site TEXT NOT NULL,
  number INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',  -- new | awaiting_payment | paid | issued | refunded | cancelled
  amount INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0, promo_code TEXT,
  payment_method TEXT,            -- mono | fop
  mono_invoice_id TEXT, paid_at INTEGER,
  name TEXT, email TEXT, phone TEXT, comment TEXT, lang TEXT,
  items TEXT NOT NULL,            -- JSON [{article,title,qty,price}]
  utm TEXT, gclid TEXT, referrer TEXT, landing_page TEXT,
  token TEXT NOT NULL,            -- для сторінки «Дякуємо» без входу
  crm_synced INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (site, number)
);
CREATE INDEX IF NOT EXISTS orders_invoice ON orders(mono_invoice_id);

CREATE TABLE IF NOT EXISTS promo_codes (
  site TEXT NOT NULL, code TEXT NOT NULL, percent INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1,
  expires TEXT,                   -- YYYY-MM-DD включно
  PRIMARY KEY (site, code)
);

CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
`);

const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

module.exports = { db, J, DIR };
