#!/bin/bash
# Viber -> CRM через сповіщення робочого столу (база Viber Desktop зашифрована)
export DEBIAN_FRONTEND=noninteractive
apt-get install -y -q python3-dbus python3-gi xclip >/dev/null
sed -i 's#^ExecStart=.*#ExecStart=/usr/bin/dbus-run-session -- /opt/crm/scripts/viber/viber-run.sh#' /etc/systemd/system/viber.service
grep -q '^EnvironmentFile=' /etc/systemd/system/viber.service || sed -i 's#^\[Service\]#[Service]\nEnvironmentFile=/opt/crm/.env#' /etc/systemd/system/viber.service
systemctl daemon-reload && systemctl restart viber
sleep 20
systemctl is-active viber; cat /opt/viber-home/notify.log 2>/dev/null | tail -5
