// Склад бота. Ціна - завжди з магазину SK (правило: ціни клієнтам лише з сайту);
// fallback - лише для тестового режиму і на випадок, коли магазин не відповів.
// cost - наша закупка в грн за цей строк (для /stats і маржі, клієнту не показуємо).
// delivery: auto - бот автовидачі видає сам за 1-5 хв; manual - видаємо вручну.
// kind: invite (запрошення на пошту), account (готовий акаунт), code (код активації).
const ITEMS = [
  {
    id: 'canva', name: 'Canva Pro', kind: 'invite', delivery: 'auto', wait: 'до 5 хвилин',
    about: 'Усі функції Pro: преміум-шаблони, фото і відео без водяних знаків, видалення фону, Magic Studio.',
    how: 'Запрошення в команду Canva Pro на вашу пошту. Ваш акаунт і дизайни лишаються вашими.',
    terms: [
      { months: 1, sku: 'canvapro', price: 149, cost: 48 },
      { months: 3, sku: 'canvapro-3m', price: 399, cost: 48 },
      { months: 6, sku: 'canvapro-6m', price: 699, cost: 48 },
      { months: 12, sku: 'canvapro-12m', price: 999, cost: 48 },
    ],
  },
  {
    id: 'netflix', name: 'Netflix 4K', kind: 'account', delivery: 'manual', wait: '15-60 хвилин, уночі - зранку',
    about: 'Netflix у якості 4K з українською озвучкою та субтитрами, на телевізорі, ноутбуці чи телефоні.',
    how: 'Готовий акаунт з окремим профілем, який повністю ваш. Код входу отримуєте самі за посиланням з інструкції.',
    terms: [
      { months: 1, sku: 'netflix4k', price: 249, cost: 100 },
      { months: 3, sku: 'netflix4k-3m', price: 649, cost: 250 },
      { months: 6, sku: 'netflix4k-6m', price: 999, cost: 450 },
      { months: 12, sku: 'netflix4k-12m', price: 1999, cost: 750 },
    ],
  },
  {
    id: 'm365', name: 'Microsoft 365 Personal', kind: 'account', delivery: 'auto', wait: 'до 5 хвилин',
    about: 'Word, Excel, PowerPoint, Outlook і OneDrive на 12 місяців. ПК, Mac, телефон.',
    how: 'Готовий акаунт Microsoft з підпискою на 12 місяців.',
    terms: [{ months: 12, sku: 'm365personal', price: 599, cost: 95 }],
  },
  {
    id: 'm365family', name: 'Microsoft 365 Family на вашу пошту', kind: 'invite', delivery: 'manual', wait: 'до 30 хвилин, уночі - зранку',
    about: 'Word, Excel, PowerPoint, Outlook і місце в OneDrive зі спільного сховища на 12 місяців.',
    how: 'Запрошення в сімейну підписку на ваш власний акаунт Microsoft.',
    terms: [{ months: 12, sku: 'm365family', price: 1099, cost: 475 }],
  },
  {
    id: 'capcut', name: 'CapCut Pro', kind: 'account', delivery: 'manual', wait: '15-60 хвилин, уночі - зранку',
    about: 'Монтаж без водяних знаків, преміум-ефекти, шаблони і ШІ-інструменти CapCut.',
    how: 'Готовий акаунт CapCut Pro на 1 місяць.',
    terms: [{ months: 1, sku: 'capcutpro', price: 449, cost: 82 }],
  },
  {
    id: 'prime', name: 'Prime Video', kind: 'account', delivery: 'manual', wait: '15-60 хвилин, уночі - зранку',
    about: 'Фільми і серіали Prime Video, зокрема власні проєкти Amazon.',
    how: 'Готовий акаунт Prime Video.',
    terms: [
      { months: 1, sku: 'primevideo', price: 199, cost: 74 },
      { months: 3, sku: 'primevideo-3m', price: 549, cost: 74 },
      { months: 6, sku: 'primevideo-6m', price: 999, cost: 74 },
      { months: 12, sku: 'primevideo-12m', price: 1799, cost: 148 },
    ],
  },
  {
    id: 'duolingo', name: 'Duolingo Super', kind: 'invite', delivery: 'manual', wait: '15-60 хвилин, уночі - зранку',
    about: 'Без реклами, безлімітні життя, персональні тренування помилок.',
    how: 'Запрошення в сімейну підписку на ваш акаунт Duolingo. Прогрес лишається вашим.',
    terms: [{ months: 12, sku: 'duolingosuper', price: 799, cost: 434 }],
  },
  {
    id: 'grammarly', name: 'Grammarly Pro', kind: 'account', delivery: 'manual', wait: '15-60 хвилин, уночі - зранку',
    about: 'Перевірка граматики і стилю англійською, переписування речень, перевірка тону.',
    how: 'Акаунт Grammarly Pro на 12 місяців.',
    // артикул на SK уточнити (сторінка /grammarly-pro-1-rik/); поки магазин його не знає - картка прихована
    terms: [{ months: 12, sku: 'grammarlypro', price: 1499, cost: 380 }],
  },
  {
    id: 'adobecc', name: 'Adobe Creative Cloud Pro', kind: 'code', delivery: 'manual', wait: '15-60 хвилин, уночі - зранку',
    about: 'Photoshop, Illustrator, Premiere Pro, Acrobat та інші програми Adobe.',
    how: 'Код активації на 1 місяць на ваш акаунт Adobe.',
    terms: [{ months: 1, sku: 'adobecc', price: 999, cost: 479 }],
  },
];

const bySku = {};
for (const it of ITEMS) for (const t of it.terms) bySku[t.sku] = { item: it, term: t };

// Ціни і наявність з магазину: оновлюються раз на 10 хв (shop.products)
const live = {}; // sku -> { price, in_stock, name }
function applyLive(rows) {
  for (const r of rows) live[r.sku] = { price: r.price, in_stock: !!r.in_stock, name: r.name };
}
const priceOf = (t) => (live[t.sku] && live[t.sku].price) || t.price;
const termOk = (t, strict) => (strict ? !!(live[t.sku] && live[t.sku].in_stock) : !live[t.sku] || live[t.sku].in_stock);
// strict: у бойовому режимі показуємо лише те, що магазин підтвердив як «В наявності»
function visible(strict) {
  return ITEMS.map((it) => ({ ...it, terms: it.terms.filter((t) => termOk(t, strict)) })).filter((it) => it.terms.length);
}
const allSkus = () => Object.keys(bySku);

function monthsLabel(n) {
  if (n === 12) return '12 місяців';
  return n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'місяць' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'місяці' : 'місяців');
}
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

module.exports = { ITEMS, bySku, applyLive, priceOf, visible, allSkus, monthsLabel, fmt, live };
