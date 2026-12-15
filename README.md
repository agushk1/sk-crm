# CRM Smart Keys

Власна CRM: одна стрічка чатів (Telegram «Роман», WhatsApp, Viber, пошта support@), картка клієнта зі статусом, полями і замовленнями, нагадування Вадиму про чати без відповіді, чернетки Claude з кнопками в боті.

## Як влаштовано
- `src/db.js` - база SQLite. Нові таблиці/колонки додавати НОВИМ елементом у кінець MIGRATIONS (старі не змінювати).
- `src/hub.js` - усі канали складають повідомлення сюди (`ingest`), відправка - `send`.
- `src/channels/*.js` - канали. Новий канал (Instagram тощо) = новий файл з тим самим інтерфейсом: `hub.ingest(...)` на вхідні + `hub.channels.<назва> = { send(conv, text) }`.
- `src/alerts.js` - нагадування про чати без відповіді (ALERT_MINUTES).
- `src/crmbot.js` - бот CRM у Telegram: нагадування, чернетки з кнопками «Надіслати / Змінити / Пропустити».
- `src/assistant.js` - необов'язкові миттєві чернетки через Claude API (вмикається ANTHROPIC_API_KEY).
- `knowledge/*.md` - правила відповідей клієнтам (читаються при кожній чернетці).
- `public/` - веб-сторінка CRM (працює з телефона).

## API
- Бот автовидачі: `POST /api/orders` (заголовок X-Api-Key: API_KEY) `{shop, number, product, amount, status, email, phone, name}`.
- Claude: `/api/agent/waiting`, `/api/agent/conv/:id`, `/api/agent/search?q=`, `POST /api/agent/draft {conv_id,text}`, `POST /api/agent/send`, `PUT /api/agent/client/:id` (X-Api-Key: AGENT_KEY).
- Viber (e-chat): `POST /hooks/viber?key=HOOK_KEY`.

## Встановлення
1. Ubuntu 24.04, домен або піддомен (A-запис на IP сервера).
2. Скопіювати папку на сервер, `sudo bash scripts/install-ubuntu.sh crm.домен`.
3. Скрипт сам створює `/opt/crm/.env` з випадковими ключами і показує пароль входу.
4. Решта - на сторінці CRM «Налаштування»: токен бота, пошта, Telegram і WhatsApp QR-кодом, Viber (e-chat).
Логи: `journalctl -u crm -f`.
