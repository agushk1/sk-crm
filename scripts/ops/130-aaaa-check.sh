#!/bin/bash
# Лише читання: AAAA (IPv6) і CAA для SK/BK - чи не ведуть телефони (IPv6 мобільних мереж) на старий Хорошоп.
for h in smart-keys.com.ua www.smart-keys.com.ua buykey.com.ua www.buykey.com.ua; do for r in 8.8.8.8 1.1.1.1; do echo "$r $h AAAA: $(dig +short +time=3 @$r $h AAAA | tr '\n' ' ') CAA: $(dig +short +time=3 @$r $h CAA | tr '\n' ' ')"; done; done
for h in smart-keys.com.ua buykey.com.ua; do a=$(dig +short @8.8.8.8 $h AAAA | head -1); [ -n "$a" ] && echo "via v6 $h: $(curl -s -6 -o /dev/null -m 10 -w '%{http_code} %{ssl_verify_result}' https://$h/ 2>&1) ; $(curl -s -6 -m 10 https://$h/ 2>/dev/null | grep -o '<title>[^<]*' | head -1)"; done
ip -6 addr show scope global | grep inet6 | head -3
