#!/bin/bash
# Лише читання: сторінка Windows 11 Pro зі старого Хорошопу (за старою IP) - мобільна і ПК версії, для порівняння з новим сайтом.
UA_M='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
for ip in 51.68.97.214 51.68.107.5; do
  c=$(curl -s -o /tmp/hm.html -w '%{http_code}' -m 20 -k --resolve smart-keys.com.ua:443:$ip -A "$UA_M" -b 'challenge_passed=1;challenge_passed_cat=defaultHash' https://smart-keys.com.ua/windows-11-pro/); echo "$ip mobile $c $(wc -c </tmp/hm.html)"; [ "$c" = 200 ] && break
done
curl -s -o /tmp/hd.html -m 20 -k --resolve smart-keys.com.ua:443:$ip -A 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36' -b 'challenge_passed=1;challenge_passed_cat=defaultHash' https://smart-keys.com.ua/windows-11-pro/; echo "desktop $(wc -c </tmp/hd.html)"
echo "HM64 $(gzip -9c /tmp/hm.html | base64 -w0)"
