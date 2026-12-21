#!/bin/bash
# Переїзд BK (Вадим 21.12: «Повністю бк переноси»): розбір краулу й імпорт у тестовий магазин (bk.45-67-217-218.sslip.io). Живий сайт не чіпає.
# Скрипт зафіксовано на коміті e461f44 гілки магазину.
git -C /opt/crm fetch -q origin claude/project-thread-dlr6yz && git -C /opt/crm show e461f44817abf2982652b87718704e023c23b367:shop/deploy/bk-import.sh > /tmp/bk-import.sh
sleep 70  # дочекатися, поки shop-update підтягне гілку e461f44
bash /tmp/bk-import.sh
