#!/bin/bash
# Діагностика Viber: чи живий notify.py, чи були сповіщення, що в журналі
echo "== notify.log"; tail -n 30 /opt/viber-home/notify.log
echo "== процеси"; ps -eo pid,etime,cmd | grep -E 'notify.py|Viber|dbus-daemon' | grep -v grep | cut -c1-160
echo "== systemctl"; systemctl is-active viber viber-x
echo "== journal viber"; journalctl -u viber --since '-2 days' --no-pager | tail -n 25 | cut -c1-220
echo "== вікна"; DISPLAY=:99 xdotool search --name '.' getwindowname %@ 2>/dev/null | head; DISPLAY=:99 xdotool getactivewindow getwindowname 2>&1
echo "== WM"; ps -eo cmd | grep -Ei 'openbox|fluxbox|xfwm|matchbox' | grep -v grep
echo "== crm viber conv"; sqlite3 /opt/crm/data/crm.db "select id,title,datetime(last_in_at/1000,'unixepoch') from conversations where channel='viber' order by id desc limit 10; select count(*) from messages m join conversations c on c.id=m.conv_id where c.channel='viber';"
