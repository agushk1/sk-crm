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

## Фізичні товари (Girl hour, `sites/gh.json`)

Модуль `src/goods/` вмикається лише для сайтів з `"physical": true`; SK і BK ідуть старим шляхом.
- Залишки в штуках (`products.stock`, NULL = не рахуємо), списання в одній транзакції із замовленням, повернення при скасуванні; неоплачені онлайн-замовлення скасовуються через 25 год.
- Кошик і окрема сторінка `/checkout/`: Нова Пошта (відділення, поштомат, курʼєр, тарифи «приблизно» з `goods.tariffs`) з пошуком міст і відділень (`/api/np/*`), оплата при отриманні (MonoPay лише якщо `'mono'` є в `goods.pay` і є токен сайту), безкоштовна доставка від `goods.freeFrom`, полиця добивки 50–279 ₴ (`goods.shelf`), пробники під тип шкіри, промокоди відсотком на конкретні товари (`promo_codes.skus`), флай-кошик, банер cookies (аналітика лише після згоди).
- Розділи за деревом `catalog`/`collections` (товар у кількох розділах через `products.cats`), правила (`rule.attr`/`rule.sticker`/`rule.all`), потреби й активи зі своїм відтінком (`cfg.tints`), бренди `/brendy/<slug>/` і хаб А–Я, фільтри з `products.attrs` (`cfg.filters`, `cfg.filtersHub`, у вузла `filters`), мітки (максимум 2, «Новинка» живе `newDays`), Meta Pixel / GA4 / Clarity (`tags.*`).
- Оператор: `/admin/goods/` (той самий вхід, що й `/admin/`): замовлення, статуси, ТТН і статус НП, залишки й ціни, промокоди, розсилка, реквізити ФОП (підставляються у футер, оферту й контакти), ключ НП, сповіщення в Telegram.
- Замовлення не йдуть у бот автовидачі ключів і в CRM Smart Keys.
- Створення: `node scripts/gh-seed.js <домен> [--demo]` (повторний запуск не перезаписує сторінки).
