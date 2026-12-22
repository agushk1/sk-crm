// лише читання: стан SK перед перемиканням (секрети не друкуються)
process.chdir('/opt/shop/shop');
const { db } = require('/opt/shop/shop/src/db');
const settings = require('/opt/shop/shop/src/settings');
const pay = require('/opt/shop/shop/src/pay');
(async () => {
  const o = {};
  o.mono_sk = !!settings.monoToken('sk'); o.mono_bk = !!settings.monoToken('bk');
  try { const d = await pay.merchantDetails(settings.monoToken('sk')); o.mono_sk_merchant = d.merchantName || d.name || Object.keys(d).join('/'); } catch (e) { o.mono_sk_err = e.message; }
  const st = settings.get('sk'); o.settings_keys = Object.keys(st).filter(k => st[k] && /secret|endpoint|roas|ga4|mail|from/i.test(k));
  o.seq = db.prepare("SELECT k,v FROM kv WHERE k LIKE 'order_seq_%'").all();
  o.orders = db.prepare("SELECT site,status,COUNT(*) n,MIN(number) mi,MAX(number) ma FROM orders GROUP BY site,status").all();
  o.promos = db.prepare("SELECT site,COUNT(*) n FROM promo_codes GROUP BY site").all();
  o.reviews = db.prepare("SELECT site,COUNT(*) n FROM reviews GROUP BY site").all();
  o.instock = db.prepare("SELECT site,SUM(in_stock) i,COUNT(*) n FROM products GROUP BY site").all();
  o.redirects = db.prepare("SELECT site,COUNT(*) n FROM redirects GROUP BY site").all();
  console.log(JSON.stringify(o, null, 1));
})();
