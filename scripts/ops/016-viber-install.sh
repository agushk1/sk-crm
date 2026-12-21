#!/bin/bash
# Viber Desktop на сервері: віртуальний екран Xvfb :99, Viber від користувача crm, вхід QR з телефону Вадима (варіант 1, Вадим 21.12)
set -e
export DEBIAN_FRONTEND=noninteractive
apt-get update -q >/dev/null
apt-get install -y -q xvfb xdotool imagemagick sqlite3 dbus-x11 fonts-dejavu-core fonts-noto-color-emoji wget >/dev/null
cd /tmp && wget -q -O viber.deb https://download.cdn.viber.com/desktop/Linux/viber.deb
apt-get install -y -q ./viber.deb >/dev/null 2>&1 || { apt-get -f install -y -q >/dev/null; apt-get install -y -q ./viber.deb; }
dpkg -L viber | grep -E '/Viber$|bin/viber' | head
mkdir -p /opt/viber-home && chown crm:crm /opt/viber-home
cat > /etc/systemd/system/viber-x.service <<'U'
[Unit]
Description=Virtual display for Viber
[Service]
User=crm
ExecStart=/usr/bin/Xvfb :99 -screen 0 1366x900x24 -nolisten tcp
Restart=always
[Install]
WantedBy=multi-user.target
U
cat > /etc/systemd/system/viber.service <<'U'
[Unit]
Description=Viber Desktop (support number)
After=viber-x.service
Requires=viber-x.service
[Service]
User=crm
Environment=DISPLAY=:99 HOME=/opt/viber-home QT_QPA_PLATFORM=xcb QTWEBENGINE_CHROMIUM_FLAGS=--no-sandbox QTWEBENGINE_DISABLE_SANDBOX=1
ExecStartPre=/bin/sleep 2
ExecStart=/usr/bin/dbus-run-session -- /opt/viber/Viber
Restart=always
RestartSec=10
[Install]
WantedBy=multi-user.target
U
systemctl daemon-reload
systemctl enable --now viber-x viber
sleep 20
systemctl is-active viber-x viber || true
journalctl -u viber -n 25 --no-pager | tail -25
sudo -u crm DISPLAY=:99 import -window root /opt/viber-home/screen.png && ls -la /opt/viber-home/screen.png
