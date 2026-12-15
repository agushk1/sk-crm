// Нагадування: чат без відповіді довше ALERT_MINUTES -> повідомлення Вадиму в Telegram через бота.
const cfg = require('./config');
const db = require('./db');
const LABEL = { telegram: 'Telegram', whatsapp: 'WhatsApp', viber: 'Viber', email: 'Пошта' };

const notify = (t) => require('./crmbot').notify(t);

function start() {
  const minutes = Number(cfg.get('ALERT_MINUTES') || 10);
  const repeat = Number(cfg.get('ALERT_REPEAT_MINUTES') || 120);
  setInterval(async () => {
    const t = Date.now();
    const rows = db.prepare(`
      SELECT c.*, cl.name AS client_name FROM conversations c LEFT JOIN clients cl ON cl.id=c.client_id
      WHERE c.ignored=0 AND c.last_in_at IS NOT NULL AND c.last_in_at > IFNULL(c.last_out_at,0)
        AND c.last_in_at < ? AND c.last_in_at > ? AND (c.alerted_at IS NULL OR c.alerted_at < ?)
        AND NOT EXISTS (SELECT 1 FROM drafts d WHERE d.conv_id=c.id AND d.status='new')`).all(t - minutes * 60e3, t - 24 * 3600e3, t - repeat * 60e3);
    for (const c of rows) {
      const mins = Math.round((t - c.last_in_at) / 60e3);
      const url = cfg.get('PUBLIC_URL') ? `\n${cfg.get('PUBLIC_URL')}/#c${c.id}` : '';
      await notify(`Без відповіді ${mins} хв - ${LABEL[c.channel] || c.channel}, ${c.client_name || c.title}:\n«${(c.last_text || '').slice(0, 200)}»${url}`);
      db.prepare('UPDATE conversations SET alerted_at=? WHERE id=?').run(t, c.id);
    }
  }, 60e3);
}
module.exports = { start, notify };
