#!/bin/bash
# Лише читання: сервер на 6cdfa97 (форма «Ключ не працює» -> CRM, Вадим 31.12 «можеш прямо зараз»), журнал без помилок.
git -C /opt/shop log --oneline -1
grep -c "api/shop/claim" /opt/shop/shop/src/extra.js
systemctl is-active sk-shop
journalctl -u sk-shop --since "-5 min" --no-pager | grep -i "error\|claim" | tail -10
