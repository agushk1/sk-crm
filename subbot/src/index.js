// Запуск: long polling Telegram + фонові задачі. Налаштування - .env (див. README).
const fs = require('fs');
const path = require('path');
const envFile = process.env.SUBBOT_ENV || path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) for (const l of fs.readFileSync(envFile, 'utf8').split('\n')) {
  const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const tg = require('./tg');
const bot = require('./bot');
const jobs = require('./jobs');
const shop = require('./shop');
const { kvGet, kvSet } = require('./db');

async function main() {
  const me = await tg.call('getMe', {});
  process.env.TG_BOT_USERNAME = me.username;
  console.log(`subbot @${me.username}, оплата: ${shop.TEST() ? 'ТЕСТ (без грошей)' : 'магазин ' + (process.env.SHOP_URL || 'https://smart-keys.com.ua')}`);
  await tg.call('setMyCommands', { commands: [
    { command: 'menu', description: 'Меню' }, { command: 'my', description: 'Мої підписки' }, { command: 'support', description: 'Підтримка' },
  ] }).catch(() => {});
  await tg.call('deleteWebhook', {}).catch(() => {});
  jobs.start();
  let offset = Number(kvGet('tg_offset') || 0);
  for (;;) {
    try {
      const ups = await tg.call('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] });
      for (const up of ups) {
        offset = up.update_id + 1;
        kvSet('tg_offset', offset);
        await bot.onUpdate(up);
      }
    } catch (e) {
      console.error('poll', e.message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
