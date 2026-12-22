#!/bin/bash
# Лише читання: статус рахунків mono для неоплачених SK/BK після 12:12Z (чи були спроби оплати і чому не пройшли). Токени не виводяться.
cat > /tmp/inv-st.js <<'JS'
const settings = require('/opt/shop/shop/src/settings');
const D = require('/opt/shop/shop/node_modules/better-sqlite3')('/opt/shop-data/shop.sqlite');
(async () => {
  const rows = D.prepare("SELECT * FROM orders WHERE site IN ('sk','bk') AND created_at>? AND status IN ('awaiting_payment','new')").all(Date.parse('2026-12-22T12:12:00Z'));
  for (const o of rows) {
    const id = o.mono_invoice_id || o.invoice_id || o.pay_ref;
    if (!id) { console.log(o.site, o.number, 'no invoice id', Object.keys(o).filter(k => /inv|pay|mono/.test(k)).join(',')); continue; }
    const r = await fetch('https://api.monobank.ua/api/merchant/invoice/status?invoiceId=' + id, { headers: { 'X-Token': settings.monoToken(o.site) } });
    const j = await r.json();
    console.log(o.site, o.number, 'idlen', String(id).length, String(id).slice(0,4), JSON.stringify(j).slice(0,400)); console.log(o.site, o.number, o.amount, r.status, j.status, j.failureReason || '', j.errCode || '', j.paymentInfo ? (j.paymentInfo.paymentMethod + ' ' + (j.paymentInfo.bank || '')) : '', j.createdDate, j.modifiedDate);
  }
})();
JS
sudo -u crm SHOP_DATA=/opt/shop-data node /tmp/inv-st.js
