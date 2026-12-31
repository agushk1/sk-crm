#!/bin/bash
uptime; systemctl is-active crm viber; systemctl show crm -p ActiveEnterTimestamp -p NRestarts
journalctl -u crm --since '2026-12-30 21:40' --no-pager | grep -v baileys | grep -vE '^\s+at |errno|code:|syscall|address|port:|^\s*\}' | head -n 40 | cut -c1-220
echo ...; journalctl -u crm --since '-20 min' --no-pager | grep -v baileys | tail -n 25 | cut -c1-220
