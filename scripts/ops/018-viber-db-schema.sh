#!/bin/bash
# Де Viber Desktop тримає базу і яка схема (лише читання, без тексту повідомлень)
find /opt/viber-home -maxdepth 4 -name '*.db' -printf '%p %s\n' 2>/dev/null
DB=$(find /opt/viber-home -maxdepth 4 -name 'viber.db' | head -1)
[ -n "$DB" ] && sqlite3 -readonly "file:$DB?mode=ro" '.tables' && for t in Events Messages Contact ChatInfo ChatRelation; do echo "== $t"; sqlite3 -readonly "file:$DB?mode=ro" "PRAGMA table_info($t);" | cut -d'|' -f2,3 | tr '\n' ' '; echo; sqlite3 -readonly "file:$DB?mode=ro" "SELECT COUNT(*) FROM $t;"; done
