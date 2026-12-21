#!/bin/bash
# Запуск усередині dbus-run-session: спершу наш сервер сповіщень, потім Viber
python3 /opt/crm/scripts/viber/notify.py &
sleep 1
exec /opt/viber/Viber
