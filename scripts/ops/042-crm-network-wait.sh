#!/bin/bash
mkdir -p /etc/systemd/system/crm.service.d
printf '[Unit]\nWants=network-online.target\nAfter=network-online.target\n' > /etc/systemd/system/crm.service.d/network.conf
systemctl daemon-reload
systemctl is-enabled systemd-networkd-wait-online.service 2>/dev/null; systemctl is-enabled NetworkManager-wait-online.service 2>/dev/null
echo ok
