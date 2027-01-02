// Малює мініатюри статей BK 900x600 (seed/bk-blog-covers.json: шлях, заголовок, іконка, мітка) у /tmp/bk-blog; потім скопіювати в seed/bk-blog/.
const { chromium } = require('playwright');
const fs = require('fs');
// node tools/blog-covers.js [list.json [outdir]] - інший список (той самий формат) і папка
const posts = JSON.parse(fs.readFileSync(process.argv[2] || require('path').join(__dirname, '..', 'seed', 'bk-blog-covers.json'), 'utf8'));
const OUT = process.argv[3] || '/tmp/bk-blog';
const O = '#ff6f00';
const IC = {
 win: `<g fill="${O}"><rect x="0" y="0" width="46" height="46" rx="4"/><rect x="54" y="0" width="46" height="46" rx="4"/><rect x="0" y="54" width="46" height="46" rx="4"/><rect x="54" y="54" width="46" height="46" rx="4"/></g>`,
 office: `<rect x="8" y="0" width="84" height="100" rx="10" fill="${O}"/><path d="M30 30h40M30 50h40M30 70h26" stroke="#fff" stroke-width="8" stroke-linecap="round"/>`,
 shield: `<path d="M50 0 L95 16 V48 C95 76 74 94 50 100 C26 94 5 76 5 48 V16 Z" fill="${O}"/><path d="M30 50 l14 14 l26 -28" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
 play: `<rect x="0" y="10" width="100" height="70" rx="12" fill="${O}"/><path d="M42 30 L64 45 L42 60 Z" fill="#fff"/><rect x="30" y="88" width="40" height="8" rx="4" fill="${O}"/>`,
 spark: `<path d="M50 0 C54 30 70 46 100 50 C70 54 54 70 50 100 C46 70 30 54 0 50 C30 46 46 30 50 0 Z" fill="${O}"/>`,
 laptop: `<rect x="12" y="8" width="76" height="56" rx="6" fill="${O}"/><rect x="20" y="16" width="60" height="40" rx="3" fill="#0b1d33"/><rect x="0" y="70" width="100" height="10" rx="5" fill="${O}"/>`,
 lock: `<path d="M28 44 V30 a22 22 0 0 1 44 0 V44" stroke="${O}" stroke-width="10" fill="none"/><rect x="14" y="44" width="72" height="56" rx="10" fill="${O}"/><circle cx="50" cy="70" r="8" fill="#fff"/>`,
 pdf: `<path d="M16 0 H66 L88 22 V100 H16 Z" fill="${O}"/><path d="M66 0 V22 H88" fill="#ffb27a"/><text x="52" y="72" font-size="24" font-weight="800" fill="#fff" text-anchor="middle" font-family="Arial">PDF</text>`,
 ssd: `<rect x="0" y="20" width="100" height="60" rx="8" fill="${O}"/><rect x="12" y="32" width="50" height="36" rx="4" fill="#0b1d33"/><circle cx="80" cy="50" r="7" fill="#fff"/>`,
 usb: `<rect x="30" y="0" width="40" height="26" rx="3" fill="#ffb27a"/><rect x="18" y="24" width="64" height="76" rx="12" fill="${O}"/><rect x="40" y="8" width="6" height="8" fill="#0b1d33"/><rect x="54" y="8" width="6" height="8" fill="#0b1d33"/>`,
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const html = (t, ic, tag) => `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box}body{width:900px;height:600px;font-family:'Segoe UI',Arial,'DejaVu Sans',sans-serif;background:linear-gradient(135deg,#0b1d33 0%,#12345c 100%);color:#fff;position:relative;overflow:hidden}
.c1{position:absolute;right:-120px;top:-120px;width:420px;height:420px;border-radius:50%;background:radial-gradient(circle,rgba(255,111,0,.35),rgba(255,111,0,0) 70%)}
.c2{position:absolute;left:-80px;bottom:-140px;width:360px;height:360px;border-radius:50%;border:2px solid rgba(255,178,122,.25)}
.ic{position:absolute;right:70px;top:70px;width:170px;height:170px}
.tag{position:absolute;left:64px;top:74px;background:${O};color:#fff;font-weight:700;font-size:24px;padding:8px 20px;border-radius:30px;letter-spacing:.3px}
h1{position:absolute;left:64px;right:64px;bottom:110px;font-size:50px;line-height:1.14;font-weight:800}
.br{position:absolute;left:64px;bottom:44px;font-size:26px;font-weight:800;color:#ffb27a;letter-spacing:.5px}
.ln{position:absolute;left:64px;bottom:88px;width:80px;height:5px;background:${O};border-radius:3px}
</style></head><body><div class="c1"></div><div class="c2"></div><svg class="ic" viewBox="-5 -5 110 110">${IC[ic]}</svg><span class="tag">${esc(tag)}</span><h1>${esc(t)}</h1><div class="ln"></div><div class="br">buykey.com.ua</div></body></html>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 900, height: 600 } });
  fs.mkdirSync(OUT, { recursive: true });
  for (const [path, t, ic, tag] of posts) {
    await p.setContent(html(t, ic, tag));
    // підігнати шрифт, якщо заголовок задовгий
    await p.evaluate(() => { const h = document.querySelector('h1'); let s = 50; while (h.offsetHeight > 240 && s > 34) { s -= 2; h.style.fontSize = s + 'px'; } });
    const name = path.replace(/^\/ru\//, 'ru-').replace(/\//g, '') + '.jpg';
    await p.screenshot({ path: OUT + '/' + name, type: 'jpeg', quality: 82 });
  }
  await b.close();
})();
