// Голосові клієнтів -> текст на нашому сервері (faster-whisper, scripts/whisper/transcribe.py), без зовнішніх сервісів.
// По одному файлу за раз і з низьким пріоритетом (nice), щоб не заважати магазинам. Текст дописується в повідомлення: «🎤 …».
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const db = require('./db');
const PY = '/opt/whisper/bin/python', SCRIPT = path.join(__dirname, '..', 'scripts', 'whisper', 'transcribe.py');
const AUDIO = /\.(ogg|oga|opus|mp3|m4a|wav|aac|amr|webm|mp4a)$/i;
let chain = Promise.resolve();

const available = () => fs.existsSync(PY);
function run(file) {
  return new Promise((ok, no) => execFile('nice', ['-n', '15', PY, SCRIPT, file], { timeout: 300e3, maxBuffer: 5e6 },
    (e, out) => { if (e) return no(e); try { ok(JSON.parse(String(out).trim().split('\n').pop())); } catch (x) { no(x); } }));
}
function enqueue(msgId, files) {
  const audio = (files || []).filter(f => AUDIO.test(f));
  if (!audio.length || !available()) return;
  chain = chain.then(async () => {
    const parts = [];
    for (const f of audio) {
      try { const r = await run(f); if (r.text) parts.push(r.text); } catch (e) { console.error('[voice]', e.message); }
    }
    if (!parts.length) return;
    const m = db.prepare('SELECT * FROM messages WHERE id=?').get(msgId);
    if (!m) return;
    const t = parts.join('\n');
    let meta = {}; try { meta = JSON.parse(m.meta || '{}'); } catch {}
    meta.transcript = t;
    const text = `${(m.text || '').replace(/\s*\[вкладення\]\s*$/, '').trim()}\n🎤 ${t}`.trim();
    db.prepare('UPDATE messages SET text=?, meta=? WHERE id=?').run(text, JSON.stringify(meta), msgId);
    const c = db.prepare('SELECT * FROM conversations WHERE id=?').get(m.conv_id);
    const hub = require('./hub');
    if (c && c.last_in_at === m.ts) db.prepare('UPDATE conversations SET last_text=? WHERE id=?').run(text, c.id);
    hub.bus.emit('update', { convId: m.conv_id });
    // Чернетку вже написали без тексту голосового - переписати (лише якщо клієнт ще чекає)
    if (m.direction === 'in' && c && c.last_in_at > (c.last_out_at || 0) && !c.ignored
      && db.prepare(`SELECT 1 FROM drafts WHERE conv_id=? AND created_at>=? `).get(c.id, m.ts))
      require('./assistant').draft(c.id).catch(e => console.error('[voice] draft', e.message));
    console.log('[voice]', msgId, t.length);
  }).catch(e => console.error('[voice]', e.message));
}
module.exports = { enqueue, run, available, AUDIO };
