#!/bin/bash
# Лише читання: чи CRM розібрала відповіді на лист «Усе запрацювало?» (зірка -> відгук), 2.01
journalctl -u crm --since "today" --no-pager | grep -E "star-review|shop-review" | tail -30
