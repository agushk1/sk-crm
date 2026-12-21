#!/bin/bash
# Переїзд BK (Вадим 21.12: «Повністю бк переноси»): бойовий режим магазину - новий ключ магазин->CRM (лише на сервері, у CRM лише хеш), SHOP_LIVE=1, докачка картинок BK.
# Скрипт зафіксовано на коміті c002904 гілки магазину.
git -C /opt/crm fetch -q origin claude/project-thread-dlr6yz && git -C /opt/crm show c002904d48a5a4f1fb9cc609c4a210fce58e5c4a:shop/deploy/bk-live.sh > /tmp/bk-live.sh
bash /tmp/bk-live.sh
