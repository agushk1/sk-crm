#!/bin/bash
# Діагностика: останні логи CRM (бот, канали)
journalctl -u crm -n 80 --no-pager | grep -v -i "pass\|token" | cut -c1-300
