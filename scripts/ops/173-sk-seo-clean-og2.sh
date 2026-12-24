#!/bin/bash
# Повтор 172 (там синтаксична помилка, нічого не змінено): og і keywords розділів SK. Старі - /opt/shop-data/seo-og-2412-state.json
set -e; W=/tmp/seo173; rm -rf $W; mkdir -p $W
cat > $W/tx.js <<'JSEOF'
// трансформація текстів розділів SK після чистки 24.12
const B = ['CorelDRAW Graphics Suite','CorelDRAW Technical Suite','CorelDRAW','Corel PDF Fusion','CapCut Pro','CapCut','Movavi Gecata','Movavi','Camtasia','Wondershare Filmora','Filmora','XSplit','Nero Video','Nero','EaseUS Data Recovery Wizard','EaseUS Todo Backup','EaseUS Partition Master','EaseUS','Acronis True Image','Acronis','Stellar','Disk Drill','Recuva','O&amp;O DiskRecovery','O&amp;O','CCleaner','Avast Cleanup','AVG TuneUp','IObit','WiseCare 365','AnyDesk','Disney+','Lovable','Duolingo Max'];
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
cat > $W/ov.js <<'JSEOF'
const UT_UK = '<ul>\n<li><strong>Віртуалізація</strong> - Parallels Desktop: Windows на Mac без перезавантаження</li>\n<li><strong>Відновлення даних</strong> - Wondershare Recoverit</li>\n</ul>';
const UT_RU = '<ul>\n<li><strong>Виртуализация</strong> - Parallels Desktop: Windows на Mac без перезагрузки</li>\n<li><strong>Восстановление данных</strong> - Wondershare Recoverit</li>\n</ul>';
const OV = {
 '/utylity/': { title: 'Купити Parallels Desktop, Recoverit - утиліти | Smart Keys', description: 'Ліцензії Parallels Desktop для запуску Windows на Mac і Wondershare Recoverit для відновлення даних. Доставка на e-mail або в месенджер до 5 хвилин.',
   pre: [[/<ul>\s*<li><strong>Очищення та оптимізація<\/strong>[\s\S]*?<\/ul>/, UT_UK], [/<p>Програми, які прискорюють[^<]*<\/p>/, "<p>Програми для роботи з комп'ютером: Windows на Mac через Parallels Desktop і відновлення випадково видалених файлів.</p>"]] },
 '/ru/utylity/': { title: 'Купить Parallels Desktop, Recoverit - утилиты | Smart Keys', description: 'Лицензии Parallels Desktop для запуска Windows на Mac и Wondershare Recoverit для восстановления данных. Доставка на e-mail или в мессенджер до 5 минут.',
   pre: [[/<ul>\s*<li><strong>Очистка и оптимизация<\/strong>[\s\S]*?<\/ul>/, UT_RU], [/<p>Программы, которые ускоряют[^<]*<\/p>/, '<p>Программы для работы с компьютером: Windows на Mac через Parallels Desktop и восстановление случайно удалённых файлов.</p>']] },
 '/video-ta-montazh/': { title: 'Купити Adobe Premiere Pro - відеомонтаж | Smart Keys', description: 'Ліцензії та підписки для відеомонтажу: Adobe Premiere Pro на 1–12 місяців. Доставка на e-mail або в месенджер до 5 хвилин.',
   pre: [[/<p>Від швидкого монтажу[^<]*<\/p>/, '<p>Професійний монтаж відео в Adobe Premiere Pro: від роликів для соцмереж до фільмів.</p>']] },
 '/ru/video-ta-montazh/': { title: 'Купить Adobe Premiere Pro - видеомонтаж | Smart Keys', description: 'Лицензии и подписки для видеомонтажа: Adobe Premiere Pro на 1–12 месяцев. Доставка на e-mail или в мессенджер до 5 минут.',
   pre: [[/<p>От быстрого монтажа[^<]*<\/p>/, '<p>Профессиональный монтаж видео в Adobe Premiere Pro: от роликов для соцсетей до фильмов.</p>']] },
 '/hrafichnyi-dyzain/': { pre: [[/Photoshop, Illustrator або CorelDRAW\./, 'Photoshop або Illustrator.']], desc: [[/ і CorelDRAW Graphics Suite/, '']] },
 '/ru/hrafichnyi-dyzain/': { pre: [[/Photoshop, Illustrator или CorelDRAW\./, 'Photoshop или Illustrator.']], desc: [[/ и CorelDRAW Graphics Suite/, '']] },
 '/3d-ta-proiektuvannia/': { desc: [[/ і CorelDRAW Technical Suite/, '']] },
 '/ru/3d-ta-proiektuvannia/': { desc: [[/ и CorelDRAW Technical Suite/, '']] },
 '/vidnovlennia-danykh-i-bekap/': { title: 'Купити Wondershare Recoverit - відновлення даних | Smart Keys', description: 'Ліцензія Wondershare Recoverit на рік: відновлення видалених файлів, фото й відео. Доставка на e-mail або в месенджер до 5 хвилин.' },
 '/ru/vidnovlennia-danykh-i-bekap/': { title: 'Купить Wondershare Recoverit - восстановление данных | Smart Keys', description: 'Лицензия Wondershare Recoverit на год: восстановление удалённых файлов, фото и видео. Доставка на e-mail или в мессенджер до 5 минут.' },
 '/pdf-redaktory/': { desc: [[/ і безстроковий Corel PDF Fusion/, '']] },
 '/ru/pdf-redaktory/': { desc: [[/ и бессрочный Corel PDF Fusion/, '']] },
 '/pro-nas/': { pre: [[/антивірусів, VPN, /g, '']] },
 '/ru/pro-nas/': { pre: [[/антивирусов, VPN, /g, '']] },
};
const GEN = ['/pdf-redaktory/','/3d-ta-proiektuvannia/','/video-ta-montazh/','/hrafichnyi-dyzain/','/vidnovlennia-danykh-i-bekap/','/hbo-max/','/vyvchennia-mov/','/utylity/','/dyzain-i-kreatyv/','/ai-servisy/','/videoservisy-ta-stryminh/'];
module.exports = { OV, PATHS: [...new Set([...GEN, ...GEN.map((p) => '/ru' + p), '/pro-nas/', '/ru/pro-nas/'])], GEN: new Set([...GEN, ...GEN.map((p) => '/ru' + p)]) };
JSEOF
cat > $W/og.js <<'JSEOF'
const [dbp, snap, dry] = process.argv.slice(2);
const D = require('better-sqlite3')(dbp); const T = require('./tx.js'); const { PATHS } = require('./ov.js');
const re = /(CorelDRAW|Corel|CapCut|Movavi|Disney|Lovable|Duolingo Max|дуолінго макс|AnyDesk|CCleaner|Acronis|Avast|AVG|IObit|Stellar|Disk Drill|Recuva|EaseUS|антивірус|антивирус|VPN|капкат|корел)/i;
const old = []; let n = 0;
for (const path of PATHS) {
  const p = D.prepare("SELECT path,title,description,keywords,og FROM pages WHERE site='sk' AND path=?").get(path); if (!p) continue;
  old.push({ path, keywords: p.keywords, og: p.og });
  let og = {}; try { og = JSON.parse(p.og || '{}'); } catch (e) {}
  for (const k of Object.keys(og)) { if (/title$/.test(k)) og[k] = p.title; else if (/description$/.test(k)) og[k] = p.description; }
  let kw = (p.keywords || '').split(',').map((s) => s.trim()).filter((s) => s && !re.test(s)).join(', ');
  if (path.endsWith('/utylity/') && !/parallels/i.test(kw)) kw = (path.startsWith('/ru/') ? 'parallels desktop купить, ' : 'parallels desktop купити, ') + kw;
  const ogs = JSON.stringify(og);
  if (ogs !== p.og || kw !== (p.keywords || '')) { n++; console.log('##', path, '| kw:', kw.slice(0, 120), '| og keys', Object.keys(og).join(','));
    if (dry !== 'dry') D.prepare("UPDATE pages SET og=?,keywords=? WHERE site='sk' AND path=?").run(ogs, kw, path); }
}
if (dry !== 'dry') require('fs').writeFileSync(snap, JSON.stringify(old));
console.log('changed', n);
JSEOF
cp /opt/shop-data/shop.sqlite /opt/shop-data/shop.sqlite.bak-seoog2412b-$(date +%H%M)
chown -R crm $W; cd /opt/shop/shop && sudo -u crm NODE_PATH=/opt/shop/shop/node_modules node $W/og.js /opt/shop-data/shop.sqlite /opt/shop-data/seo-og-2412-state.json
