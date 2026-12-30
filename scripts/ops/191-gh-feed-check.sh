#!/bin/bash
# Лише читання: чи відкривається /feed.xml на тестовій копії GirlHour (PR 8). Нічого не змінює.
for u in /feed.xml /ru/feed.xml /feeds/google.xml /robots.txt; do curl -s -o /tmp/ghf.out -w "gh $u %{http_code} %{content_type} %{size_download}\n" -H "Host: gh.45-67-217-218.sslip.io" "http://127.0.0.1:3100$u"; head -c 400 /tmp/ghf.out; echo; echo "items: $(grep -c '<item' /tmp/ghf.out)"; done
for h in smart-keys.com.ua buykey.com.ua; do curl -s -o /tmp/r.out -w "$h robots %{http_code} %{size_download}\n" -H "Host: $h" http://127.0.0.1:3100/robots.txt; md5sum /tmp/r.out; done
