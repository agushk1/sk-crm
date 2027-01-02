// Малює картинки товарів у стилі BK (пастельний фон, нахилена картка бренду), 600x600 -> /tmp/bk-cards/<sku>.jpg
// node tools/bk-cards.js ; потім скопіювати в seed/bk-cards/
const { chromium } = require('playwright');
const fs = require('fs');
let L = [
  ['primevideo', '#1a98ff', 'P', 'Amazon', 'Prime Video', '1 місяць · акаунт', 'Prime Video на 1 місяць', 'Готовий акаунт на e-mail'],
  ['hbomax', '#5b2bd0', 'H', 'Warner Bros.', 'HBO Max', '3 місяці · Standard', 'HBO Max на 3 місяці', 'Готовий акаунт на e-mail'],
  ['sweettv', '#e4007c', 'S', 'Sweet TV', 'Sweet TV', 'Тариф M · 1 місяць', 'Sweet TV тариф M', 'Код активації на e-mail'],
  ['mcafeeis', '#c8102e', 'M', 'McAfee', 'Internet Security', '12 місяців · 1 ПК', 'McAfee Internet Security', 'Ліцензійний ключ на e-mail'],
  ['avastpremium-1y1pc', '#f26b21', 'a', 'Avast', 'Premium Security', '12 місяців · 1 ПК', 'Avast Premium Security', 'Ліцензійний ключ на e-mail'],
  ['avastultimate', '#e2531a', 'a', 'Avast', 'Ultimate', '12 місяців · 1 ПК', 'Avast Ultimate', 'Антивірус + VPN + Cleanup'],
  ['malwarebytes', '#0a3fd1', 'M', 'Malwarebytes', 'Premium', '12 місяців · 1 ПК', 'Malwarebytes Premium', 'Ліцензійний ключ на e-mail'],
  ['trendmicro', '#d71920', 'T', 'Trend Micro', 'Maximum Security', '12 місяців', 'Trend Micro Maximum', 'Ключ для кількох пристроїв'],
  ['capcutpro', '#1c1c1c', 'C', 'CapCut', 'CapCut Pro', '1 місяць', 'CapCut Pro на 1 місяць', 'Без водяного знака'],
  ['adobeacrobatprodc', '#b30b00', 'A', 'Adobe', 'Acrobat Pro DC', '12 місяців', 'Adobe Acrobat Pro DC', 'Повний редактор PDF'],
  ['filmora-1y', '#0aa37f', 'F', 'Wondershare', 'Filmora', '12 місяців', 'Filmora на 1 рік', 'Відеоредактор для ПК'],
  ['camtasia', '#1f8a3b', 'C', 'TechSmith', 'Camtasia', '12 місяців', 'Camtasia на 1 рік', 'Запис екрана і монтаж'],
  ['ccleaner', '#c2185b', 'C', 'Piriform', 'CCleaner Pro', '12 місяців · 1 ПК', 'CCleaner Professional', 'Очищення і прискорення'],
  ['iobitasc', '#1976d2', 'i', 'IObit', 'Advanced SystemCare', 'Pro · 12 місяців', 'Advanced SystemCare Pro', 'Оптимізація Windows'],
  ['acronis', '#1d5bbf', 'A', 'Acronis', 'True Image', '12 місяців · 1 ПК', 'Acronis True Image', 'Резервні копії диска'],
  ['purevpn', '#6a3df0', 'P', 'PureVPN', 'PureVPN', '12 місяців · 10 пристроїв', 'PureVPN на 1 рік', 'До 10 пристроїв'],
  ['hmavpn', '#d99a00', 'H', 'HMA', 'HMA VPN', '12 місяців · 10 пристроїв', 'HMA VPN на 1 рік', '190+ країн'],
  ['1password', '#1a73e8', '1', '1Password', '1Password', '12 місяців', '1Password на 1 рік', 'Менеджер паролів'],
  ['vspro2022', '#68217a', 'V', 'Microsoft', 'Visual Studio', 'Professional 2022', 'Visual Studio Pro 2022', 'Безстроковий ключ'],
  ['winserverdc-2025', '#0067b8', 'W', 'Microsoft', 'Windows Server', '2025 Datacenter', 'Windows Server 2025 DC', 'Безстроковий ключ'],
  ['sqlserver2016', '#a4262c', 'S', 'Microsoft', 'SQL Server', '2016 Standard', 'SQL Server 2016 Standard', 'Безстроковий ключ'],
  ['visio2019', '#3955a3', 'V', 'Microsoft', 'Visio 2019', 'Professional', 'Visio 2019 Professional', 'Ключ на 1 ПК, безстроково'],
  ['project2019', '#31752f', 'P', 'Microsoft', 'Project 2019', 'Professional', 'Project 2019 Professional', 'Ключ на 1 ПК, безстроково'],
];
// node tools/bk-cards.js list.json - намалювати картки зі списку [[sku, колір, літера, бренд, назва, підпис, заголовок, підзаголовок], ...]
if (process.argv[2]) L = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const page = (c, ch, brand, name, sub, cap, cap2, pill) => `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box}body{width:600px;height:600px;font-family:'Inter','Segoe UI',Arial,sans-serif;position:relative;overflow:hidden;
background:radial-gradient(circle at 15% 10%, ${c}40, transparent 55%),radial-gradient(circle at 90% 85%, #c9d8ff, transparent 55%),#f4f5fa}
.bk{position:absolute;left:150px;top:62px;width:300px;height:380px;border-radius:26px;background:${c}33;transform:rotate(8deg)}
.cd{position:absolute;left:140px;top:58px;width:300px;height:380px;border-radius:26px;background:linear-gradient(160deg, ${c} 0%, ${c}dd 60%, ${c}aa 100%);transform:rotate(-4deg);box-shadow:0 18px 40px ${c}55;color:#fff;padding:30px}
.ic{width:58px;height:58px;border-radius:14px;background:#fff;color:${c};font-weight:900;font-size:34px;display:flex;align-items:center;justify-content:center}
.br{margin-top:22px;font-size:15px;opacity:.85}.nm{margin-top:4px;max-width:240px;font-size:44px;line-height:1.02;font-weight:900;letter-spacing:-.5px}
.sb{margin-top:12px;font-size:17px;opacity:.95}
.pl{position:absolute;left:30px;bottom:30px;display:flex;gap:8px}.pl span{border:1.5px solid #ffffffaa;border-radius:20px;padding:4px 12px;font-size:13px}
.c1{position:absolute;left:0;right:0;bottom:52px;text-align:center;font-weight:800;font-size:21px;color:#17172b}
.c2{position:absolute;left:0;right:0;bottom:28px;text-align:center;font-size:15px;color:#555}
</style></head><body><div class="bk"></div><div class="cd"><div class="ic">${ch}</div><div class="br">${brand}</div><div class="nm">${name}</div><div class="sb">${sub}</div><div class="pl"><span>${pill || (/акаунт|Готовий акаунт/.test(sub + cap2) ? 'Акаунт на e-mail' : 'Ключ на e-mail')}</span></div></div>
<div class="c1">${cap}</div><div class="c2">${cap2}</div></body></html>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 600, height: 600 } });
  fs.mkdirSync('/tmp/bk-cards', { recursive: true });
  for (const [sku, ...a] of L) {
    await p.setContent(page(...a));
    await p.evaluate(() => { const n = document.querySelector('.nm'); let s = 44; while ((n.offsetHeight > 140 || n.scrollWidth > 240) && s > 26) { s -= 2; n.style.fontSize = s + 'px'; } });
    await p.screenshot({ path: `/tmp/bk-cards/${sku}.jpg`, type: 'jpeg', quality: 85 });
  }
  await b.close();
})();
