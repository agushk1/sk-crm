#!/bin/bash
# Переїзд BK (Вадим 21.12: «Повністю бк переноси»): повторний краул buykey.com.ua з обходом JS-перевірки - лише читання сайту.
# Скрипт зафіксовано на коміті bbf1185 гілки магазину.
git -C /opt/crm fetch -q origin claude/project-thread-dlr6yz && git -C /opt/crm show bbf1185e27368ea9d95e9059c1472d040bccb31c:shop/deploy/bk-crawl2.sh > /tmp/bk-crawl2.sh
bash /tmp/bk-crawl2.sh
