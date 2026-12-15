#!/bin/bash
journalctl -u crm --since "2 hours ago" --no-pager | grep -i "whatsapp\|baileys" | grep -v -i "token" | tail -40 | cut -c1-400
