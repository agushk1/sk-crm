# Захист SSH від підбору пароля
apt-get install -y -qq fail2ban
systemctl enable --now fail2ban
fail2ban-client status sshd || true
