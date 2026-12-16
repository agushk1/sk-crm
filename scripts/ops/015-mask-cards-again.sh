#!/bin/bash
# Ще раз прибрати номери карток (16 цифр) з повідомлень, чернеток і останнього тексту розмов
cd /opt/crm && sudo -u crm node -e '
const db = require("better-sqlite3")("data/crm.db");
const re = /\b\d{4}([ -]?)\d{4}\1\d{4}\1(\d{4})\b/g;
let n = 0;
for (const [tbl, col] of [["messages", "text"], ["drafts", "text"], ["conversations", "last_text"]]) {
  for (const r of db.prepare(`SELECT id, ${col} AS t FROM ${tbl} WHERE ${col} GLOB ?`).all("*[0-9][0-9][0-9][0-9]*")) {
    const t = String(r.t).replace(re, "**** $2");
    if (t !== r.t) { db.prepare(`UPDATE ${tbl} SET ${col}=? WHERE id=?`).run(t, r.id); n++; }
  }
}
console.log("замасковано:", n);
'
