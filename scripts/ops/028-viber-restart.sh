#!/bin/bash
# Перезапуск Viber, щоб підхопився новий notify.py (фото у CRM)
systemctl restart viber; sleep 20; systemctl is-active viber; tail -n 3 /opt/viber-home/notify.log
