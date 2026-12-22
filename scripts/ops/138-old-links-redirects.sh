#!/bin/bash
# Вадим 22.12 «1-2 так»: старі посилання кабінету Хорошопу -> сторінка з поясненням; прибрати 302 з ops 122 для /profile* і /checkout/success, щоб її було видно.
sudo -u crm node -e "
const D=require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
console.log('del', D.prepare(\"DELETE FROM redirects WHERE src LIKE '/profile%' OR src LIKE '/ru/profile%' OR src LIKE '%/checkout/success/'\").run().changes);
"
