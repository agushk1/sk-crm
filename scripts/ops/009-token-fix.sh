#!/bin/bash
# Токен міг склеїтися з текстом після нього: пробуємо коротші варіанти, зберігаємо робочий
DB=/opt/crm/data/crm.db
T=$(sqlite3 $DB "SELECT value FROM settings WHERE key='cfg:CLAUDE_CODE_OAUTH_TOKEN'")
echo "довжина $T: ${#T}"
# хвіст без секрету: лише літери після позиції 100, приховані цифри
echo "хвіст (маска): $(echo "${T:100}" | sed 's/[0-9]/#/g')"
for L in $(seq ${#T} -1 90); do
  C=${T:0:$L}
  case "$C" in *AA) ;; *) continue;; esac
  R=$(cd /tmp && sudo -u crm -H env CLAUDE_CODE_OAUTH_TOKEN="$C" timeout 90 claude -p "Скажи одним словом: працює" 2>&1 | tail -1)
  echo "L=$L: $R"
  if ! echo "$R" | grep -qi "401\|invalid\|error"; then
    sqlite3 $DB "UPDATE settings SET value='$C' WHERE key='cfg:CLAUDE_CODE_OAUTH_TOKEN'"; echo "ЗБЕРЕЖЕНО L=$L"; systemctl restart crm; exit 0
  fi
done
echo "робочого варіанту не знайдено"
