// Товари з фіду сайту SK (оновлення щогодини) - щоб у відповіді давати пряме посилання й ціну, а не головну сторінку (Вадим 30.12)
const FEED = 'https://smart-keys.com.ua/marketplace-integration/google-feed/b573742161465e3a2deba881f9129298?langId=3';
let items = [], loaded = 0;
const un = s => String(s || '').replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
async function load() {
  if (Date.now() - loaded < 3600e3 && items.length) return;
  try {
    const x = await (await fetch(FEED, { signal: AbortSignal.timeout(15e3) })).text();
    const it = [...x.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
      const g = k => un((m[1].match(new RegExp(`<g:${k}>([\\s\\S]*?)</g:${k}>`)) || [])[1]);
      return { title: g('title'), link: g('link'), price: g('price').replace(' UAH', ' грн'), stock: g('availability') === 'in_stock', type: g('product_type') };
    }).filter(i => i.stock && i.link);
    if (it.length) { items = it; loaded = Date.now(); }
  } catch (e) { console.error('[catalog]', e.message); }
}
const norm = s => String(s || '').toLowerCase().replace(/офіс|офис/g, 'office').replace(/віндовс|виндовс|вінд|винд/g, 'windows').replace(/майкрософт|microsoft/g, 'microsoft').replace(/ворд/g, 'word').replace(/ексель|эксель/g, 'excel');
// Найближчі товари до тексту розмови (до 8 рядків «назва - ціна - посилання»)
async function match(text) {
  await load();
  const words = [...new Set(norm(text).split(/[^a-zа-яіїєґ0-9+]+/i).filter(w => w.length >= 3 || /^\d{2,4}$/.test(w)))];
  if (!words.length) return [];
  return items.map(i => { const t = norm(i.title + ' ' + i.type); return { i, s: words.filter(w => t.includes(w)).length }; })
    .filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 8).map(({ i }) => `${i.title} - ${i.price} - ${i.link}`);
}
module.exports = { match, load };
