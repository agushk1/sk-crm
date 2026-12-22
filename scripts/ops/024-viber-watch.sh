#!/bin/bash
# 1) налаштування сповіщень у config.db Viber; 2) сервіс, що логує нові вікна (спливашки Viber)
for DB in $(find /opt/viber-home -maxdepth 4 -name 'config.db'); do echo "== $DB"; sqlite3 -readonly "file:$DB?mode=ro" '.tables'
  for t in $(sqlite3 -readonly "file:$DB?mode=ro" '.tables'); do sqlite3 -readonly "file:$DB?mode=ro" "select * from $t" 2>/dev/null | grep -i -E 'notif|popup|sound|preview|focus' | cut -c1-150 | sed "s/^/$t: /"; done; done
cat > /etc/systemd/system/viber-watch.service <<'U'
[Unit]
Description=Viber window watcher (diag)
After=viber-x.service
[Service]
ExecStart=/opt/crm/scripts/viber/watch-windows.sh
Restart=always
[Install]
WantedBy=multi-user.target
U
systemctl daemon-reload; systemctl enable --now viber-watch; sleep 3; systemctl is-active viber-watch; tail -n 5 /opt/viber-home/windows.log
