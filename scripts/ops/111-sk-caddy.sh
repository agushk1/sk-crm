#!/bin/bash
# SK перемикання (Вадим 22.12: «переїзд так»): A @ і www -> 45.67.217.218 змінено в adm.tools; тепер Caddy і сертифікат для smart-keys.com.ua.
set -e
sleep 20
until [ "$(dig +short A smart-keys.com.ua @a.ns.services | head -1)" = "45.67.217.218" ]; do sleep 10; done
git -C /opt/shop show ee0be6004cdcd43ee75404957032a44f23e58be8:shop/deploy/sk-caddy.sh > /tmp/sk-caddy.sh
bash /tmp/sk-caddy.sh
for p in / /ru/ /windows-11-pro/ /microsoft-365-family/ /store-reviews/ /blog/ /robots.txt /sitemap.xml "/marketplace-integration/google-feed/b573742161465e3a2deba881f9129298?langId=3"; do curl -s -o /dev/null -w "$p %{http_code}\n" --resolve smart-keys.com.ua:443:127.0.0.1 "https://smart-keys.com.ua$p"; done
curl -s --resolve smart-keys.com.ua:443:127.0.0.1 https://smart-keys.com.ua/ | grep -o -E "G-8S0KDGBBXT|AW-18492382432|ywp0mmnr81|97282421|noindex" | sort | uniq -c
