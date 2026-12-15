#!/bin/bash
# Прибрати номери карток клієнтів з CRM (залишити останні 4 цифри)
cd /opt/crm && sudo -u crm node -e '
const db = require("better-sqlite3")("data/crm.db");
const rows = db.prepare("SELECT id, text FROM messages WHERE text GLOB ?").all("*[0-9][0-9][0-9][0-9]*");
let n = 0;
for (const r of rows) {
  const t = r.text.replace(/\b(?:\d[ -]?){12,15}(\d{4})\b/g, "**** $1");
  if (t !== r.text) { db.prepare("UPDATE messages SET text=? WHERE id=?").run(t, r.id); n++; }
}
db.prepare("UPDATE conversations SET last_text=? WHERE last_text GLOB ?").run("[номер картки приховано]", "*[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*");
console.log("замасковано повідомлень:", n);
'
