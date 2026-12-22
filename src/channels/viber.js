// Viber на особистий номер через посередника (e-chat.tech): він шле вхідні на наш webhook
const cfg = require('../config');
// POST /hooks/viber?key=HOOK_KEY, а відповіді ми шлемо через його API.
// Точний формат e-chat уточнимо після підключення номера - тут розбір з запасом під кілька полів.
const hub = require('../hub');

function parseIncoming(body) {
  const b = body || {};
  const m = b.message || b.data || b;
  const phone = m.phone || m.from || m.sender?.phone || m.chat_id || m.sender?.id;
  const text = m.text || m.message || m.body || '';
  return { phone: String(phone || ''), name: m.name || m.sender?.name, text, id: m.id || m.message_id, out: !!(m.out || m.from_me) };
}

module.exports = function viberRoutes(app) {
  app.post('/hooks/viber', (req, res) => {
    if (req.query.key !== process.env.HOOK_KEY) return res.sendStatus(403);
    const m = parseIncoming(req.body);
    const f = req.body && req.body.file;
    const files = f && f.data ? [require('../media').save('viber', f.name || 'photo.jpg', Buffer.from(String(f.data), 'base64'))].filter(Boolean) : [];
    if (m.phone && m.text) hub.ingest('viber', m.phone, { id: m.phone, phone: m.phone, name: m.name },
      { direction: m.out ? 'out' : 'in', text: m.text, externalId: m.id, author: m.out ? 'телефон/Viber' : m.name, meta: files.length ? { files } : undefined });
    res.json({ ok: true });
  });
  if (!cfg.get('VIBER_SEND_URL')) {
    // Viber Desktop на сервері (без посередника)
    hub.channels.viber = { send: (conv, text) => require('./viber-desktop').send(conv, text) };
  } else {
    hub.channels.viber = {
      async send(conv, text) {
        const r = await fetch(cfg.get('VIBER_SEND_URL'), {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (cfg.get('VIBER_API_KEY') || '') },
          body: JSON.stringify({ phone: conv.external_id, text }),
        });
        if (!r.ok) throw new Error('Viber: ' + r.status + ' ' + (await r.text()).slice(0, 200));
        return null;
      },
    };
  }
};
