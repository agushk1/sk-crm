#!/bin/bash
# Старі чати (подяки з історії) - не нагадувати
sqlite3 /opt/crm/data/crm.db "UPDATE conversations SET alerted_at=9e15 WHERE last_in_at > IFNULL(last_out_at,0);" && echo ok
