// Фото й файли клієнтів: зберігаємо на диск, щоб Claude міг їх переглянути (data/media/<канал>/<файл>)
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, '..', 'data', 'media');

function save(channel, name, buf) {
  if (!buf || !buf.length || buf.length > 15e6) return null;
  const d = path.join(DIR, channel); fs.mkdirSync(d, { recursive: true });
  const safe = String(name || 'file').replace(/[^\w.-]+/g, '_').slice(-60);
  const p = path.join(d, `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safe}`);
  fs.writeFileSync(p, buf); return p;
}
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'application/pdf': '.pdf', 'video/mp4': '.mp4', 'audio/ogg': '.ogg', 'audio/mpeg': '.mp3' };
const ext = mime => EXT[String(mime || '').split(';')[0]] || '';
const isImage = (mime, name) => /^image\//.test(mime || '') || /\.(png|jpe?g|gif|webp|heic)$/i.test(name || '');
module.exports = { save, isImage, ext, DIR };
