# Перевірка стану сервера після встановлення
uname -a; uptime; free -h | head -2; df -h / | tail -1
systemctl is-active crm caddy
journalctl -u crm -n 30 --no-pager
journalctl -u caddy -n 15 --no-pager
sed -E 's/=.*/=***/' /opt/crm/.env
