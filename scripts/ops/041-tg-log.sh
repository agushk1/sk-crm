#!/bin/bash
echo "== після старту"; journalctl -u crm --since '2026-12-30 13:39' --no-pager | grep -v baileys | head -n 60 | cut -c1-200
echo "== 11:20-11:55"; journalctl -u crm --since '2026-12-30 11:20' --until '2026-12-30 11:55' --no-pager | grep -v baileys | head -n 40 | cut -c1-200
echo "== reboot причина"; last -x | head -5; journalctl --list-boots | tail -3; grep -iE 'reboot|unattended' /var/log/unattended-upgrades/unattended-upgrades.log 2>/dev/null | tail -5
