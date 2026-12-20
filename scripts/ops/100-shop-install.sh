#!/bin/bash
# Тестовий магазин (гілка переїзду з Хорошопу) на сервері CRM: /opt/shop, /opt/shop-data, sk-shop :3100, Caddy *.sslip.io.
# Вадим погодив 20.12 (картка). Інсталятор зафіксовано на переглянутому коміті 2f2b22b.
git -C /opt/crm fetch -q origin claude/project-thread-dlr6yz && git -C /opt/crm show 2f2b22b191591aa380cc8aeeba0d959d15bbfc22:shop/deploy/install.sh > /tmp/shop-install.sh
bash /tmp/shop-install.sh
