#!/bin/bash
# Перезавантаження на нове ядро (Pending kernel upgrade). Позначаємо виконаним заздалегідь, щоб не зациклитись.
touch /var/lib/crm-ops/004-reboot.sh
systemctl is-enabled crm caddy
echo "reboot через 1 хв"
shutdown -r +1 "CRM: reboot на нове ядро"
