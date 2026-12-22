// Залишок вільних ключів автовидачі з бота (GET <botEndpoint>?t=stock -> {артикул: к-сть}), раз на 5 хв.
// Якщо для товару з автовидачею 0 - сайт чесно показує ручний строк (Вадим 22.12). Видачу не змінює.
const cache = {}; // siteId -> { at, map }
async function refresh(site) {
  const ep = site.cfg.botEndpoint || process.env.BOT_ENDPOINT;
  if (!ep || process.env.SHOP_LIVE !== '1') return;
  const c = cache[site.id] = cache[site.id] || { at: 0, map: null };
  if (Date.now() - c.at < 5 * 60e3) return;
  c.at = Date.now();
  try {
    const r = await fetch(ep + (ep.includes('?') ? '&' : '?') + 't=stock', { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    if (j && typeof j === 'object' && !Array.isArray(j) && Object.values(j).every((v) => typeof v === 'number')) c.map = j;
  } catch { /* бот ще не вміє - мовчки ігноруємо */ }
}
// true лише коли бот точно сказав, що вільних ключів менше, ніж треба
function out(site, sku, qty = 1) {
  refresh(site);
  const m = cache[site.id] && cache[site.id].map;
  return !!(m && Object.prototype.hasOwnProperty.call(m, sku) && m[sku] < qty);
}
module.exports = { out, refresh };
