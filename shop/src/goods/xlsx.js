// Мінімальне читання XLSX без залежностей (імпорт карток Girl hour, ТЗ ч. 5, розділ 2): zip → sharedStrings + аркуші → рядки-масиви.
// Підтримує те, що дає Excel / Google Таблиці: спільні рядки, inlineStr, числа, формули з кешованим значенням, перенесення рядків у комірці.
const zlib = require('zlib');

// ліміти (зауваження байкі до PR 9): розбір синхронний і в спільному з SK/BK процесі, тому файл до 5 МБ,
// до 2000 частин у архіві, кожна частина після розпаковки до 40 МБ, разом до 80 МБ (захист від zip-бомби)
const MAX_ENTRIES = 2000, MAX_PART = 40 * 1024 * 1024, MAX_TOTAL = 80 * 1024 * 1024;
function unzip(buf) {
  // кінець центрального каталогу: підпис 0x06054b50 у останніх 64 КБ
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Це не файл XLSX');
  const n = buf.readUInt16LE(e + 10);
  if (n > MAX_ENTRIES) throw new Error('Забагато частин у файлі');
  let total = 0;
  let p = buf.readUInt32LE(e + 16);
  const files = {};
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Пошкоджений XLSX');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('utf8');
    const lnl = buf.readUInt16LE(off + 26), lxl = buf.readUInt16LE(off + 28), start = off + 30 + lnl + lxl;
    const raw = buf.slice(start, start + csize);
    const usize = buf.readUInt32LE(p + 24);
    if (usize > MAX_PART) throw new Error('Завеликий файл після розпаковки');
    files[name] = () => { const out = method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MAX_PART }) : raw; total += out.length; if (total > MAX_TOTAL) throw new Error('Завеликий файл після розпаковки'); return out.toString('utf8'); };
    p += 46 + nl + xl + cl;
  }
  return files;
}
const unx = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, c) => String.fromCodePoint(+c)).replace(/&#x([0-9a-f]+);/gi, (m, c) => String.fromCodePoint(parseInt(c, 16))).replace(/&amp;/g, '&');
const textOf = (x) => { const t = []; x.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, (m, v) => { t.push(v); return m; }); return unx(t.join('')); };
const colNum = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

// → { 'Назва аркуша': [[комірки рядка 1], [рядка 2], ...] } (рядки за номером, порожні рядки - порожні масиви)
function readXlsx(buf) {
  const f = unzip(buf);
  const ss = f['xl/sharedStrings.xml'] ? (f['xl/sharedStrings.xml']().match(/<si>[\s\S]*?<\/si>/g) || []).map(textOf) : [];
  const wb = f['xl/workbook.xml'] ? f['xl/workbook.xml']() : '';
  const rels = f['xl/_rels/workbook.xml.rels'] ? f['xl/_rels/workbook.xml.rels']() : '';
  const relMap = {};
  rels.replace(/<Relationship\b[^>]*>/g, (m) => { const id = (m.match(/Id="([^"]+)"/) || [])[1], t = (m.match(/Target="([^"]+)"/) || [])[1]; if (id && t) relMap[id] = t.replace(/^\/?xl\//, '').replace(/^\//, ''); return m; });
  const out = {};
  wb.replace(/<sheet\b[^>]*>/g, (m) => {
    const name = unx((m.match(/name="([^"]*)"/) || [])[1] || ''), rid = (m.match(/r:id="([^"]+)"/) || [])[1];
    const file = 'xl/' + (relMap[rid] || '');
    if (!f[file]) return m;
    const rows = [];
    const xml = f[file]();
    xml.replace(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g, (rm, ra, body) => {
      const rn = +(((ra || '').match(/\br="(\d+)"/) || [])[1]) || rows.length + 1;
      const cells = [];
      String(body || '').replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (cm, ca, cb) => {
        const ref = (ca.match(/\br="([A-Z]+\d+)"/) || [])[1], t = (ca.match(/\bt="([^"]+)"/) || [])[1] || 'n';
        const i = ref ? colNum(ref) : cells.length;
        const v = ((cb || '').match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let val = null;
        if (t === 's') val = v != null ? ss[+v] : null;
        else if (t === 'inlineStr') val = textOf(cb || '');
        else if (t === 'b') val = v === '1';
        else if (t === 'str' || t === 'e') val = v != null ? unx(v) : null;
        else if (v != null) { const num = +v; val = Number.isFinite(num) ? num : unx(v); }
        cells[i] = val;
        return cm;
      });
      rows[rn - 1] = cells;
      return rm;
    });
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    out[name] = rows;
    return m;
  });
  return out;
}

module.exports = { readXlsx };
