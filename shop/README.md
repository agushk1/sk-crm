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

## Адмінка

`/admin/` на будь-якому домені магазину (працює з товарами цього сайту).
- Вхід за паролем. Перший пароль ставиться за одноразовим посиланням `/admin/#setup=<токен>`; хеш токена - у `admin-auth.json`, сам токен - у `/mnt/project-files/crm-private/shop-admin-setup.txt`.
- Ключ API для Claude/скриптів: заголовок `X-Admin-Key` (ключ у `crm-private/shop-admin-key.txt`, хеш у `admin-auth.json`). Ендпоінти: `/admin/api/products` (GET, PATCH /:sku, GET/PUT /:sku, POST - новий/копія), `/admin/api/pages`, `/admin/api/page`, `/admin/api/promo`, `/admin/api/reviews`, `/admin/api/upload`.
- Новий товар створюється прихованим (published=0, немає в наявності), щоб не з'явився напівготовим.
- Замовлення й аналітика - у CRM.
