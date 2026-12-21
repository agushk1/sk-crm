#!/bin/bash
# Переїзд BK (Вадим 21.12: «Повністю бк переноси»): краул buykey.com.ua з сервера в /opt/shop-data/bk - лише читання сайту.
# Скрипт зафіксовано на коміті 234741b гілки магазину.
git -C /opt/crm fetch -q origin claude/project-thread-dlr6yz && git -C /opt/crm show 234741bb1251093ad2524f27028209c9d1c192e5:shop/deploy/bk-crawl.sh > /tmp/bk-crawl.sh
bash /tmp/bk-crawl.sh
