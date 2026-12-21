#!/bin/bash
# Бібліотеки, яких бракує Viber (ALSA тощо), і перезапуск
export DEBIAN_FRONTEND=noninteractive
apt-get install -y -q libasound2t64 libnss3 libxkbcommon-x11-0 libxcb-cursor0 libxcb-icccm4 libxcb-image0 libxcb-keysyms1 libxcb-randr0 libxcb-render-util0 libxcb-shape0 libxcb-xinerama0 libxcb-xkb1 libxcomposite1 libxdamage1 libxrandr2 libxtst6 libgbm1 libegl1 libgl1 libpulse0 libxss1 libsecret-1-0 libnotify4 >/dev/null 2>&1
echo "== бракує:"; ldd /opt/viber/Viber /opt/viber/lib/*.so* 2>/dev/null | grep 'not found' | sort -u
systemctl restart viber; sleep 25
systemctl is-active viber
journalctl -u viber -n 15 --no-pager | tail -15
