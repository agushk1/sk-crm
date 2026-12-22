// Наявність ключів автовидачі з бота (GET <botEndpoint>?t=stock&site=SK -> {ok, items: {артикул: bool}}), раз на 5 хв.
// Якщо для товару з автовидачею 0 - сайт чесно показує ручний строк (Вадим 22.12). Видачу не змінює.
const cache = {}; // siteId -> { at, map }
async function refresh(site) {
  const ep = site.cfg.botEndpoint || process.env.BOT_ENDPOINT;
  if (!ep || process.env.SHOP_LIVE !== '1') return;
  const c = cache[site.id] = cache[site.id] || { at: 0, map: null };
  if (Date.now() - c.at < 5 * 60e3) return;
  c.at = Date.now();
  try {
    // усі товари з автовидачею, щоб бот порахував і комплекти/пакети за частинами
    const skus = require('./db').db.prepare("SELECT sku FROM products WHERE site=? AND in_stock=1 AND COALESCE(delivery,'auto')<>'manual'").all(site.id).map((x) => x.sku);
    const r = await fetch(ep + (ep.includes('?') ? '&' : '?') + 't=stock&site=' + site.id.toUpperCase() + (skus.length ? '&a=' + encodeURIComponent(skus.join(',')) : ''), { signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    c.map = j && j.ok && j.items && typeof j.items === 'object' ? j.items : null; // помилка - як звичайна автовидача
  } catch { /* бот ще не вміє - мовчки ігноруємо */ }
}
// true лише коли бот точно сказав false (вільного ключа/спільного ключа/посилання нема). Бот версії 49: {ok, items: {артикул: true|false}}
function out(site, sku) {
  refresh(site);
  const m = cache[site.id] && cache[site.id].map;
  return !!(m && m[sku] === false);
}
module.exports = { out, refresh };
