// Разовий вхід у Telegram «Роман»: node scripts/tg-login.js
// Питає номер, код з Telegram і пароль 2FA (якщо є), друкує TG_SESSION для .env
require('dotenv').config();
const { TelegramClient } = require('telegram');
const { StringSession } = require('telegram/sessions');
const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = q => new Promise(r => rl.question(q, r));
(async () => {
  const client = new TelegramClient(new StringSession(''), Number(process.env.TG_API_ID), process.env.TG_API_HASH, {});
  await client.start({
    phoneNumber: () => ask('Номер телефону (+380...): '),
    phoneCode: () => ask('Код з Telegram: '),
    password: () => ask('Пароль двоетапної перевірки (якщо немає - Enter): '),
    onError: e => console.error(e),
  });
  console.log('\nДодай у .env рядок:\nTG_SESSION=' + client.session.save());
  rl.close(); process.exit(0);
})();
