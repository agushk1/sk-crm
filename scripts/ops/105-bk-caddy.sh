#!/bin/bash
# Переїзд BK (Вадим 21.12: «Повністю бк переноси»): A-записи buykey.com.ua і www уже на 45.67.217.218 - Caddy з сертифікатом для домену, www -> 301.
# Скрипт зафіксовано на коміті af4fd64 гілки магазину.
git -C /opt/crm fetch -q origin claude/project-thread-dlr6yz && git -C /opt/crm show af4fd64b79f45cb4507f2b2f129e031c8d683315:shop/deploy/bk-caddy.sh > /tmp/bk-caddy.sh
bash /tmp/bk-caddy.sh
