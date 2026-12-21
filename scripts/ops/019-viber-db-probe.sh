#!/bin/bash
# Чи зашифрована база Viber і що в config.db / data.db (лише назви таблиць і колонок)
D=/opt/viber-home/.ViberPC
for f in $D/config.db $D/380967363663/data.db $D/380967363663/viber.db; do echo "== $f"; head -c 16 "$f" | od -c | head -1; sqlite3 -readonly "file:$f?mode=ro" '.tables' 2>&1 | head -5; done
sqlite3 -readonly "file:$D/config.db?mode=ro" "SELECT name, sql FROM sqlite_master WHERE type='table';" 2>&1 | cut -c1-300 | head -30
ls -la $D $D/380967363663 | head -40
/opt/viber/Viber --version 2>/dev/null | head -2; dpkg -s viber | grep Version
