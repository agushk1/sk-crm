#!/bin/bash
# Лише читання: стан 3102/3103 у mono, пошта/товар для листа (Вадим «Напиши їм»).
cat > /tmp/inv-st2.js <<'JS'
const settings = require('/opt/shop/shop/src/settings');
const D = require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
(async () => {
  for (const o of D.prepare("SELECT * FROM orders WHERE site='sk' AND number IN (3102,3103)").all()) {
    const r = await fetch('https://api.monobank.ua/api/merchant/invoice/status?invoiceId=' + o.mono_invoice_id, { headers: { 'X-Token': settings.monoToken('sk') } });
    const j = await r.json();
    console.log(o.number, o.status, o.amount, o.email, o.name, JSON.parse(o.items).map(i => i.title + ' x' + i.qty).join('; '), 'mono:', j.status, 'created', j.createdDate, 'url https://pay.monobank.ua/' + o.mono_invoice_id);
  }
})();
JS
sudo -u crm SHOP_DATA=/opt/shop-data node /tmp/inv-st2.js
