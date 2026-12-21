#!/bin/bash
# BK: Caddy для buykey.com.ua (сертифікат Let's Encrypt), www -> 301 на без www. Запускати ПІСЛЯ зміни A-записів на 45.67.217.218.
set -e
if ! grep -q '^buykey.com.ua' /etc/caddy/Caddyfile; then
  cat >> /etc/caddy/Caddyfile <<'CADDY'

buykey.com.ua {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3100
}
www.buykey.com.ua {
	redir https://buykey.com.ua{uri} 301
}
CADDY
fi
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -1
systemctl reload caddy
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
  c=$(curl -s -o /dev/null -w "%{http_code}" --resolve buykey.com.ua:443:127.0.0.1 https://buykey.com.ua/ || true)
  echo "try $i https $c"; [ "$c" = "200" ] && break; sleep 15
done
curl -s -o /dev/null -w "www %{http_code} %{redirect_url}\n" --resolve www.buykey.com.ua:443:127.0.0.1 https://www.buykey.com.ua/windows-11-professional/ || true
journalctl -u caddy -n 15 --no-pager | grep -i -E "buykey|error|certif" | tail -8
