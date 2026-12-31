#!/bin/bash
# Лише читання: що сталося з тестом 197 (лист відгуку Вадиму) і пошуком ланцюжка.
journalctl -u crm --since "-40 min" --no-pager | grep -E "shop-mail|thread|shop-review|429|email\]" | tail -20
