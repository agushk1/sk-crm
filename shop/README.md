# sk-shop - власна платформа магазинів Smart Keys

Замінює Хорошоп для smart-keys.com.ua (SK), buykey.com.ua (BK) і майбутніх сайтів. Один процес Node обслуговує всі домени (за заголовком Host), одна база SQLite.

## Що вміє
- Сторінки за тими самими адресами, що на Хорошопі: `/slug/`, `/ru/slug/`, без слеша - 301 на слеш, пагінація `/розділ/filter/page=N/`.
- Ті самі title, description, keywords, H1, canonical, hreflang, og, мікророзмітка Product/Offer/AggregateRating/Review/BreadcrumbList/Article.
- Sitemap тими ж шляхами: `/sitemap.xml` -> `/content/export/<домен>/{pages,news,catalog}-sitemap.xml`.
- Картинки тими ж шляхами `/content/images/...` (файли в `data/media/<site>/`).
- Модифікації товару (1 рік / 2 роки, кількість ПК) - окремі сторінки, кнопки між ними.
- Кошик, оформлення, промокоди, оплата MonoPay (API еквайрингу, вебхук з перевіркою X-Sign), переказ на ФОП.
- Замовлення -> CRM (`/api/shop/orders`, заголовок X-Shop-Key) і в бот автовидачі (той самий формат `sk_order`, що слав скрипт Хорошопу; призначення платежу `<домен> Замовлення №N`).
- Фід Google Merchant `/feeds/google.xml`.
- GA4, Google Ads, Clarity, Bing UET - ті самі ID; подія purchase на сторінці замовлення.
- Адмін-API для Claude: ціни, наявність, назви (`/api/admin/*`, заголовок X-Admin-Key).

## Перенесення сайту
1. Краул живого сайту (tools/crawl.py поза репо) -> `parsed.json` (tools/parse.py).
2. `node scripts/import-crawl.js sk smart-keys.com.ua parsed.json sites/sk.json`
3. Картинки - у `data/media/sk/content/images/...` (поки їх немає, `MEDIA_FALLBACK=1` тимчасово бере з Хорошопу).

## Змінні середовища
`SHOP_PORT` (3100), `SHOP_DATA` (каталог бази і медіа), `MONO_TOKEN_SK`, `MONO_TOKEN_BK`, `CRM_SHOP_KEY`, `ADMIN_KEY_SHA256`, `SHOP_DEFAULT_SITE` (лише для локальної перевірки).
