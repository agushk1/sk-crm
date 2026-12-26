#!/bin/bash
# Sweet TV - видалити всі картки на SK і BK (Вадим 26.12 «Та всі видаляй»), 302 на /videoservisy-ta-stryminh/, розділ /sweet-tv/ сховати, текст стримінгу без Sweet TV. Замовлення не чіпаємо. Знімок: /opt/shop-data/sweet-2612-state.json
set -e; git -C /opt/shop log --oneline -1; grep -c sweettv /opt/shop/shop/seed/bk-new-products.json || true
W=/tmp/sw181; rm -rf $W; mkdir -p $W
cat > $W/tx2.js <<'JSEOF'
// трансформація текстів розділів SK після чистки 24.12
const B = ['SWEET.TV','Sweet.tv','Sweet TV','Sweet\u00a0TV'];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BR = new RegExp('(' + B.map(esc).join('|') + ')', 'i');
const BRg = new RegExp('(' + B.map(esc).join('|') + ')', 'gi');
const stripTags = (s) => s.replace(/<[^>]+>/g, '');
function dropTokens(s) { // прибрати бренди з переліків «A, B, C і D»
  let o = s;
  for (const b of B) { const e = esc(b);
    o = o.replace(new RegExp(',\\s*' + e + '(?=[\\s,.<|-]|$)', 'g'), '')
         .replace(new RegExp(e + ',\\s*', 'g'), '')
         .replace(new RegExp('\\s+(і|и|та|or|чи|или)\\s+' + e + '(?=[\\s,.<|-]|$)', 'g'), '')
         .replace(new RegExp(e + '\\s+(і|и|та)\\s+', 'g'), ''); }
  return o.replace(/\s{2,}/g, ' ');
}
function body(h) {
  if (!h) return h;
  // ЧаПи: h3 + p, де питання чи відповідь (без тексту посилань) про прибраний бренд
  h = h.replace(/<h3>([^<]*)<\/h3>\s*<p>([\s\S]*?)<\/p>\n?/g, (m, q, a) => (BR.test(q) || BR.test(a.replace(/<a [^>]*>[\s\S]*?<\/a>/g, '')) ? '' : m));
  // пункти списку без посилань
  h = h.replace(/<li>((?:(?!<\/li>)[\s\S])*)<\/li>\n?/g, (m, t) => {
    if (/<a /.test(t) || !BR.test(t)) return m;
    const sm = t.match(/^<strong>([^<]*)<\/strong>\s*-\s*([\s\S]*)$/);
    if (sm && BR.test(sm[1])) return '';
    if (sm) { const rest = dropTokens(sm[2]).trim(); return BR.test(rest) || !stripTags(rest).trim() ? '' : m.replace(sm[2], rest); }
    const r = dropTokens(t); return BR.test(r) ? '' : m.replace(t, r);
  });
  // абзаци та заголовки без посилань: прибрати бренди з переліків
  h = h.replace(/<(p|h2)>((?:(?!<\/\1>)[\s\S])*)<\/\1>/g, (m, tg, t) => (/<a /.test(t) || !BR.test(t) ? m : `<${tg}>${dropTokens(t)}</${tg}>`));
  h = h.replace(/<ul>\s*<\/ul>\n?/g, '');
  return h;
}
module.exports = { body, dropTokens, BR, BRg };
JSEOF
cat > $W/sweet.js <<'JSEOF'
const [dbp, snap] = process.argv.slice(2);
const D = require('better-sqlite3')(dbp); const T = require('./tx2.js');
const J = (s, d) => { try { return JSON.parse(s) ?? d; } catch (e) { return d; } };
const state = { products: [], pages: [], cats: [], texts: [], redirects: [] };
const ordCount = (s) => D.prepare("SELECT count(*) n FROM orders WHERE site=? AND items LIKE '%sweettv%'").get(s).n;
const add302 = D.prepare('INSERT OR REPLACE INTO redirects(site,src,dst,code) VALUES(?,?,?,302)');
D.transaction(() => {
  for (const site of ['sk', 'bk']) {
    const before = ordCount(site);
    const skus = D.prepare("SELECT * FROM products WHERE site=? AND sku LIKE 'sweettv%'").all(site);
    for (const p of skus) {
      state.products.push(p);
      for (const pg of D.prepare("SELECT * FROM pages WHERE site=? AND sku=? AND type='product'").all(site, p.sku)) {
        state.pages.push(pg);
        const dst = pg.lang === 'ru' ? '/ru/videoservisy-ta-stryminh/' : '/videoservisy-ta-stryminh/';
        add302.run(site, pg.path, dst);
        D.prepare("UPDATE redirects SET dst=? WHERE site=? AND dst=?").run(dst, site, pg.path);
      }
      D.prepare("DELETE FROM pages WHERE site=? AND sku=? AND type='product'").run(site, p.sku);
      D.prepare('DELETE FROM products WHERE site=? AND sku=?').run(site, p.sku);
      console.log(site, 'deleted', p.sku);
    }
    const del = new Set(skus.map((p) => p.sku));
    for (const c of D.prepare("SELECT path,data FROM pages WHERE site=? AND type IN ('category','home')").all(site)) {
      const d = J(c.data, {}); let ch = false;
      for (const k of ['products', 'hits']) if (Array.isArray(d[k]) && d[k].some((s) => del.has(typeof s === 'string' ? s : s && s.sku))) { d[k] = d[k].filter((s) => !del.has(typeof s === 'string' ? s : s && s.sku)); ch = true; }
      if (ch) { state.cats.push({ path: c.path, data: c.data }); D.prepare('UPDATE pages SET data=? WHERE site=? AND path=?').run(JSON.stringify(d), site, c.path); console.log(site, 'list cleaned', c.path); }
    }
    for (const cp of ['/sweet-tv/', '/ru/sweet-tv/']) {
      const c = D.prepare('SELECT path,published FROM pages WHERE site=? AND path=?').get(site, cp); if (!c) continue;
      state.cats.push({ path: cp, published: c.published });
      D.prepare('UPDATE pages SET published=0 WHERE site=? AND path=?').run(site, cp);
      const dst = cp.startsWith('/ru/') ? '/ru/videoservisy-ta-stryminh/' : '/videoservisy-ta-stryminh/';
      add302.run(site, cp, dst); D.prepare("UPDATE redirects SET dst=? WHERE site=? AND dst=?").run(dst, site, cp);
      console.log(site, 'category hidden + 302', cp);
    }
    for (const path of ['/videoservisy-ta-stryminh/', '/ru/videoservisy-ta-stryminh/']) {
      const p = D.prepare("SELECT path,title,description,body_html,og,keywords FROM pages WHERE site=? AND path=?").get(site, path); if (!p) continue;
      const t = T.dropTokens(p.title || ''), d = T.dropTokens(p.description || ''), b = T.body(p.body_html || '');
      const kw = (p.keywords || '').split(',').map((s) => s.trim()).filter((s) => s && !/sweet/i.test(s)).join(', ');
      const og = J(p.og, {}); for (const k of Object.keys(og)) { if (/title$/.test(k)) og[k] = t; if (/description$/.test(k)) og[k] = d; }
      if (t !== p.title || d !== p.description || b !== p.body_html || kw !== (p.keywords || '')) {
        state.texts.push({ site, ...p });
        D.prepare('UPDATE pages SET title=?,description=?,body_html=?,keywords=?,og=? WHERE site=? AND path=?').run(t, d, b, kw, JSON.stringify(og), site, path);
        console.log(site, 'text', path, '|', t, '|', d.slice(0, 80), '| left', (b.replace(/<a [^>]*>[\s\S]*?<\/a>/g, '').match(T.BRg) || []).length);
      }
    }
    console.log(site, 'orders with sweettv before/after', before, ordCount(site));
  }
})();
require('fs').writeFileSync(snap, JSON.stringify(state));
JSEOF
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-sweet2612-$(date +%H%M)
chown -R crm $W; cd /opt/shop/shop && sudo -u crm NODE_PATH=/opt/shop/shop/node_modules node $W/sweet.js /opt/shop-data/shop.sqlite /opt/shop-data/sweet-2612-state.json
for h in smart-keys.com.ua buykey.com.ua; do for p in sweet-tv/ sweet-tv-l-12m/ sweet-tv-taryf-m-1-misiats/ videoservisy-ta-stryminh/; do curl -s -o /dev/null -w "$h/$p %{http_code} %{redirect_url}\n" -H "Host: $h" http://127.0.0.1:${SHOP_PORT:-3100}/$p; done; done
