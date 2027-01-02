#!/bin/bash
# Лише читання: джерела відгуків після 14:00
journalctl -u crm --since "14:00" --no-pager | grep -E "star-review|\[review\]|shop-review" | tail -30
