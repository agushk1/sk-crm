#!/bin/bash
# SK: Caddy для smart-keys.com.ua (сертифікат Let's Encrypt), www -> 301 на без www. Запускати ПІСЛЯ зміни A-записів @ і www на 45.67.217.218.
# crm.smart-keys.com.ua - окремий блок, не чіпаємо.
set -e
if ! grep -q '^smart-keys.com.ua' /etc/caddy/Caddyfile; then
  cat >> /etc/caddy/Caddyfile <<'CADDY'

smart-keys.com.ua {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3100
}
www.smart-keys.com.ua {
	redir https://smart-keys.com.ua{uri} 301
}
CADDY
fi
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -1
systemctl reload caddy
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
  c=$(curl -s -o /dev/null -w "%{http_code}" --resolve smart-keys.com.ua:443:127.0.0.1 https://smart-keys.com.ua/ || true)
  echo "try $i https $c"; [ "$c" = "200" ] && break; sleep 15
done
curl -s -o /dev/null -w "www %{http_code} %{redirect_url}\n" --resolve www.smart-keys.com.ua:443:127.0.0.1 https://www.smart-keys.com.ua/windows-11-pro/ || true
curl -s -o /dev/null -w "crm %{http_code}\n" https://crm.smart-keys.com.ua/ || true
journalctl -u caddy -n 15 --no-pager | grep -i -E "smart-keys|error|certif" | tail -8
dig +short A smart-keys.com.ua @a.ns.services
