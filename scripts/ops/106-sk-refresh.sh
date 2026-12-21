#!/bin/bash
# Підготовка переїзду SK (Вадим 21.12: «і підготуй вже все зазделегідь для міграції ск»): свіжий знімок Хорошопу -> лише ТЕСТОВИЙ SK
# (sk.45-67-217-218.sslip.io), приховати зняте, докачати картинки, поки домен на Хорошопі. Живий сайт, DNS, оплати не чіпає.
# Скрипт зафіксовано на коміті 25229c2 гілки магазину.
git -C /opt/crm fetch -q origin claude/project-thread-dlr6yz && git -C /opt/crm show 25229c21c7f84d6fb88b35d5d789302d16f9309b:shop/deploy/sk-refresh.sh > /tmp/sk-refresh.sh
bash /tmp/sk-refresh.sh
