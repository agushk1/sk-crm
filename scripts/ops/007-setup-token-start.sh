#!/bin/bash
# Запуск `claude setup-token` у tmux від користувача crm; посилання для входу - у лог
command -v tmux >/dev/null || apt-get install -y -q tmux >/dev/null
sudo -u crm tmux kill-session -t st 2>/dev/null
sudo -u crm -H tmux new-session -d -s st -x 400 -y 60 'cd ~ && claude setup-token; sleep 3600'
sleep 15
sudo -u crm tmux capture-pane -t st -p -J | grep -v '^\s*$' | tail -30
