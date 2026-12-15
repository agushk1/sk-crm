#!/bin/bash
# Вводимо одноразовий код входу в claude setup-token, токен - одразу в налаштування CRM (у лог не виводимо)
CODE='kfvIbxa2UdvIWrnYzsNr14OEgKwF5mBLaHuiVPXUlY9FM7oY#tsuNgPyVPeiUw9TmL9zDGnlgtavA02KlZnxrOR6QnPM'
sudo -u crm tmux send-keys -t st -l "$CODE"
sleep 1; sudo -u crm tmux send-keys -t st Enter
sleep 20
OUT=$(sudo -u crm tmux capture-pane -t st -p -J -S -200)
TOK=$(echo "$OUT" | tr -d ' \n' | grep -oE 'sk-ant-oat[0-9A-Za-z_-]+' | head -1)
if [ -n "$TOK" ]; then
  sqlite3 /opt/crm/data/crm.db "INSERT OR REPLACE INTO settings (key,value) VALUES ('cfg:CLAUDE_CODE_OAUTH_TOKEN','$TOK');"
  echo "токен збережено (довжина ${#TOK})"
  sudo -u crm tmux kill-session -t st
  # перевірка
  R=$(cd /tmp && sudo -u crm -H env CLAUDE_CODE_OAUTH_TOKEN="$TOK" timeout 120 claude -p "Відповідь одним словом: працює" 2>&1 | tail -3)
  echo "тест: $R"
  systemctl restart crm
else
  echo "токен не знайдено, екран:"; echo "$OUT" | grep -v '^\s*$' | tail -15 | sed -E 's/sk-ant-[0-9A-Za-z_-]+/sk-ant-***/g'
fi
