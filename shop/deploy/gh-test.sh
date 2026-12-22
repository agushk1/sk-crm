#!/bin/bash
# Girl hour: тестова копія на технічній адресі gh.45-67-217-218.sslip.io (Вадим погодив 22.12 «1 ок»).
# Запускати ПІСЛЯ того, як гілка з модулем goods (PR #2) влилась у гілку, з якої оновлюється /opt/shop.
# Сайт gh має staging=true (noindex), листи для нього вимкнені, замовлення не йдуть у бот ключів і CRM SK.
set -e
cd /opt/shop
test -f shop/src/goods/index.js || { echo "goods module not deployed yet"; exit 1; }
sudo -u crm SHOP_DATA=/opt/shop-data node shop/scripts/gh-seed.js gh.45-67-217-218.sslip.io --demo --refresh
sudo -u crm SHOP_DATA=/opt/shop-data node shop/scripts/site-config.js gh shop/sites/gh.json
if ! grep -q '^gh.45-67-217-218.sslip.io' /etc/caddy/Caddyfile; then
  cat >> /etc/caddy/Caddyfile <<'CADDY'

gh.45-67-217-218.sslip.io {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3100
}
CADDY
fi
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -1
systemctl reload caddy
systemctl restart sk-shop
sleep 3
for u in / /oblychchia/syrovatky/ /potreby/pryshchi/ /brendy/ /cart/ /checkout/ /feeds/google.xml; do curl -s -o /dev/null -w "gh $u %{http_code}\n" -H "Host: gh.45-67-217-218.sslip.io" "http://127.0.0.1:3100$u"; done
for h in smart-keys.com.ua buykey.com.ua; do curl -s -o /dev/null -w "$h %{http_code}\n" -H "Host: $h" http://127.0.0.1:3100/; done
for i in 1 2 3 4 5 6 7 8; do c=$(curl -s -o /dev/null -w "%{http_code}" --resolve gh.45-67-217-218.sslip.io:443:127.0.0.1 https://gh.45-67-217-218.sslip.io/ || true); echo "https try $i $c"; [ "$c" = "200" ] && break; sleep 15; done
