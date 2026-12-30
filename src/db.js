// База даних CRM (SQLite). Нові зміни схеми - лише додавати в MIGRATIONS у кінець.
const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'crm.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const MIGRATIONS = [
  `CREATE TABLE statuses (
     id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, color TEXT DEFAULT '#888', sort INTEGER DEFAULT 0);
   INSERT INTO statuses (name,color,sort) VALUES
     ('Новий','#3b82f6',1),('Питання','#a855f7',2),('Чекає оплату','#f59e0b',3),
     ('Оплачено','#10b981',4),('Видано','#059669',5),('Проблема','#ef4444',6),
     ('Повернення','#6b7280',7),('Постійний','#0ea5e9',8);
   CREATE TABLE clients (
     id INTEGER PRIMARY KEY,
     name TEXT, phone TEXT, email TEXT,
     tg_id TEXT, tg_username TEXT, wa_id TEXT, viber_id TEXT,
     status TEXT DEFAULT 'Новий',
     fields TEXT DEFAULT '{}',
     notes TEXT DEFAULT '',
     created_at INTEGER, updated_at INTEGER);
   CREATE INDEX ix_cl_phone ON clients(phone);
   CREATE INDEX ix_cl_email ON clients(email);
   CREATE TABLE conversations (
     id INTEGER PRIMARY KEY,
     client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
     channel TEXT NOT NULL, external_id TEXT NOT NULL, title TEXT,
     last_in_at INTEGER, last_out_at INTEGER, last_text TEXT,
     unread INTEGER DEFAULT 0, alerted_at INTEGER, archived INTEGER DEFAULT 0,
     ignored INTEGER DEFAULT 0, -- не клієнт (постачальник, свої): без нагадувань
     UNIQUE(channel, external_id));
   CREATE TABLE messages (
     id INTEGER PRIMARY KEY,
     conv_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
     direction TEXT NOT NULL, text TEXT, ts INTEGER NOT NULL,
     external_id TEXT, author TEXT, meta TEXT,
     UNIQUE(conv_id, external_id));
   CREATE INDEX ix_msg_conv ON messages(conv_id, ts);
   CREATE TABLE orders (
     id INTEGER PRIMARY KEY,
     client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
     shop TEXT, number TEXT, product TEXT, amount REAL, status TEXT,
     email TEXT, phone TEXT, name TEXT, created_at INTEGER, raw TEXT,
     UNIQUE(shop, number));
   CREATE TABLE templates (id INTEGER PRIMARY KEY, title TEXT, text TEXT);
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);`,
  // 1: чернетки відповідей від Claude, які Вадим погоджує
  `CREATE TABLE drafts (
     id INTEGER PRIMARY KEY, conv_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
     text TEXT, created_at INTEGER, status TEXT DEFAULT 'new', tg_message_id INTEGER, for_msg_id INTEGER);`,
  // 2: замовлення з власного магазину (і аналітика)
  ['currency TEXT', 'payment_method TEXT', 'paid_at INTEGER', 'issued_at INTEGER', 'utm_source TEXT', 'utm_medium TEXT', 'utm_campaign TEXT',
   'utm_term TEXT', 'utm_content TEXT', 'gclid TEXT', 'items TEXT', 'note TEXT', 'lang TEXT', 'promo_code TEXT', 'discount REAL',
   'mono_invoice_id TEXT', 'referrer TEXT', 'landing_page TEXT', 'updated_at INTEGER', 'source TEXT']
    .map(c => `ALTER TABLE orders ADD COLUMN ${c};`).join('\n') + '\nCREATE INDEX IF NOT EXISTS orders_created ON orders(created_at);',
  // 3: «Веде Claude» - Claude сам відповідає клієнту в цій розмові
  `ALTER TABLE conversations ADD COLUMN autopilot INTEGER DEFAULT 0;`,
  // 4: журнал автовідповідей (Вадим 30.12 увімкнув для всіх нових повідомлень; звіт щодня)
  `CREATE TABLE auto_log (id INTEGER PRIMARY KEY, conv_id INTEGER, ts INTEGER, kind TEXT, reason TEXT, text TEXT);`,
];

db.exec('CREATE TABLE IF NOT EXISTS _migrations (n INTEGER PRIMARY KEY)');
const done = new Set(db.prepare('SELECT n FROM _migrations').all().map(r => r.n));
MIGRATIONS.forEach((sql, i) => {
  if (done.has(i)) return;
  db.transaction(() => { db.exec(sql); db.prepare('INSERT INTO _migrations (n) VALUES (?)').run(i); })();
});

// Разово 22.12: чати, де клієнт лише подякував, - з «Без відповіді»; службові листи - у «Не клієнти»
if (!db.prepare("SELECT 1 FROM settings WHERE key='cleanup_wait_1'").get()) {
  const THANKS = /(дяку|спасиб|благодар|вийшло|получилось|працює|активирован|активувал|підійшов|взаємно|👍|🙏|🤝|^\s*\+)/i;
  const rows = db.prepare('SELECT id, channel, last_text, title FROM conversations WHERE ignored=0 AND last_in_at > IFNULL(last_out_at,0)').all();
  for (const c of rows) {
    const t = String(c.last_text || '');
    if (c.channel === 'email' && /^Тема: (Invitation from|Price update)/.test(t)) db.prepare('UPDATE conversations SET ignored=1 WHERE id=?').run(c.id);
    else if (t.length < 160 && !t.includes('?') && THANKS.test(t.replace(/^Тема:.*\n/, '')))
      db.prepare('UPDATE conversations SET last_out_at=last_in_at, alerted_at=NULL, unread=0 WHERE id=?').run(c.id);
  }
  db.prepare("INSERT INTO settings (key,value) VALUES ('cleanup_wait_1', ?)").run(String(Date.now()));
}
module.exports = db;
