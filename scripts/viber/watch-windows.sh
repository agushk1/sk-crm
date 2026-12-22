#!/bin/bash
# Логує нові вікна X на :99 (шукаємо, чи Viber показує власні спливаючі сповіщення)
export DISPLAY=:99; LOG=/opt/viber-home/windows.log; prev=""
while true; do
  cur=$(xdotool search --onlyvisible --name '.' 2>/dev/null | sort)
  for w in $(comm -13 <(echo "$prev") <(echo "$cur")); do
    echo "$(date '+%F %T') new $w $(xdotool getwindowname $w 2>/dev/null) $(xdotool getwindowgeometry $w 2>/dev/null | tr '\n' ' ')" >> $LOG
  done
  prev="$cur"; sleep 1
done
