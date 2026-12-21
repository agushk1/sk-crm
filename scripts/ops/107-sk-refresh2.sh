#!/bin/bash
# Повтор 106 (впав на старій схемі promo_codes, транзакція відкотилась, нічого не змінено). Підготовка переїзду SK
# (Вадим 21.12: «і підготуй вже все зазделегідь для міграції ск»): лише ТЕСТОВИЙ SK, живий сайт, DNS, оплати не чіпає.
# Код магазину на сервері вже з колонкою expires (гілка, коміт 5571397).
git -C /opt/crm fetch -q origin claude/project-thread-dlr6yz && git -C /opt/crm show 5571397c998643bfca9da48a573f7e8c9203c901:shop/deploy/sk-refresh.sh > /tmp/sk-refresh.sh
git -C /opt/shop log --oneline -1
bash /tmp/sk-refresh.sh
