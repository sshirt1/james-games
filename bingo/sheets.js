// Spreadsheets for custom boards: read Excel (.xlsx) and CSV files, and make the template to fill in.
// No library: an .xlsx file is a zip of XML files, which the browser can unzip (DecompressionStream)
// and read (DOMParser). Old .xls files and Numbers files can't be read; the message says to export them.

const NOT_EXCEL = 'This file can’t be read. Save it as an Excel workbook (.xlsx) or a CSV file and try again. (In Numbers or Google Sheets: File → Export / Download → Excel or CSV.)';

// Every sheet in the file: [{ name, rows: [[cell text, …], …] }]. A CSV file is one sheet named after the file.
export async function readSheets(file) {
  if (file.size > 5e6) throw new Error('That file is too big (over 5 MB). A board only needs 5 columns of words.');
  const base = file.name.replace(/\.[^.]+$/, '');
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0x50 && buf[1] === 0x4b) return readXlsx(buf, base);   // "PK": a zip, so .xlsx
  if (buf[0] === 0xd0 && buf[1] === 0xcf) throw new Error(NOT_EXCEL);   // old .xls
  const text = new TextDecoder().decode(buf);
  if (/\u0000/.test(text.slice(0, 2000))) throw new Error(NOT_EXCEL);
  return [{ name: base, rows: parseCSV(text) }];
}

// ---------------------------------------------------------------- CSV
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const count = (ch) => first.split(ch).length - 1;
  const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// ---------------------------------------------------------------- .xlsx
async function unzip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error(NOT_EXCEL);
  const files = new Map();
  let p = dv.getUint32(end + 16, true);
  for (let k = dv.getUint16(end + 10, true); k > 0; k--) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error(NOT_EXCEL);
    const nl = dv.getUint16(p + 28, true);
    files.set(new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl)),
      { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), at: dv.getUint32(p + 42, true) });
    p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const start = f.at + 30 + dv.getUint16(f.at + 26, true) + dv.getUint16(f.at + 28, true);
    const data = buf.subarray(start, start + f.size);
    if (f.method === 0) return new TextDecoder().decode(data);
    if (f.method !== 8 || !window.DecompressionStream) throw new Error(f.method === 8 ? 'This browser is too old to open Excel files. Save the file as CSV instead.' : NOT_EXCEL);
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}
const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
const tags = (el, name) => [...el.getElementsByTagNameNS('*', name)];
const textOf = (el) => tags(el, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');
// "C12" -> column 2 (from 0)
const colIndex = (ref) => { let n = 0; for (const ch of ref.match(/^[A-Z]+/i)?.[0].toUpperCase() || 'A') n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

async function readXlsx(buf, base) {
  const read = await unzip(buf);
  const wbText = await read('xl/workbook.xml');
  if (!wbText) throw new Error(NOT_EXCEL);
  const rels = new Map();
  const relText = await read('xl/_rels/workbook.xml.rels');
  if (relText) for (const r of tags(xml(relText), 'Relationship')) rels.set(r.getAttribute('Id'), r.getAttribute('Target'));
  const ssText = await read('xl/sharedStrings.xml');
  const shared = ssText ? tags(xml(ssText), 'si').map(textOf) : [];
  const out = [];
  for (const sh of tags(xml(wbText), 'sheet')) {
    if (sh.getAttribute('state') === 'hidden' || sh.getAttribute('state') === 'veryHidden') continue;
    const rid = sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sh.getAttribute('r:id');
    let target = rels.get(rid) || '';
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    const sheetText = await read(target);
    if (!sheetText) continue;
    const rows = [];
    let r = -1;
    for (const row of tags(xml(sheetText), 'row')) {
      r = row.getAttribute('r') ? Number(row.getAttribute('r')) - 1 : r + 1;
      const cells = (rows[r] = []);
      let c = -1;
      for (const el of [...row.children].filter((x) => x.localName === 'c')) {
        c = el.getAttribute('r') ? colIndex(el.getAttribute('r')) : c + 1;
        const t = el.getAttribute('t'), v = tags(el, 'v')[0]?.textContent ?? '';
        let val = '';
        if (t === 's') val = shared[Number(v)] ?? '';
        else if (t === 'inlineStr') val = textOf(el);
        else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
        else if (t === 'e') val = '';
        else if (t === 'str') val = v;
        else val = v !== '' && Number.isFinite(Number(v)) ? String(Number(v)) : v;
        cells[c] = val;
      }
    }
    for (let i = 0; i < rows.length; i++) rows[i] = rows[i] || [];
    out.push({ name: sh.getAttribute('name') || base, rows });
  }
  // A workbook with one sheet called "Sheet1" is named after the file instead.
  if (out.length === 1 && /^sheet\s*\d*$/i.test(out[0].name)) out[0].name = base;
  return out;
}

// ---------------------------------------------------------------- the template
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// A zip with no compression (simple, and Excel opens it fine).
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let at = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), crc = crc32(d);
    const head = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, 0, 2], [12, 33, 2], [14, crc, 4], [18, d.length, 4], [22, d.length, 4], [26, n.length, 2], [28, 0, 2]]
      .forEach(([o, v, w]) => (w === 4 ? head.setUint32(o, v, true) : head.setUint16(o, v, true)));
    const cd = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, 0, 2], [14, 33, 2], [16, crc, 4], [20, d.length, 4], [24, d.length, 4], [28, n.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, at, 4]]
      .forEach(([o, v, w]) => (w === 4 ? cd.setUint32(o, v, true) : cd.setUint16(o, v, true)));
    parts.push(new Uint8Array(head.buffer), n, d);
    central.push(new Uint8Array(cd.buffer), n);
    at += 30 + n.length + d.length;
  }
  const cdSize = central.reduce((s, x) => s + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, cdSize, 4], [16, at, 4], [20, 0, 2]]
    .forEach(([o, v, w]) => (w === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true)));
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const escX = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// sheets: [{ name, rows: [[text]] }] -> an .xlsx Blob (row 1 bold and frozen, wide columns).
export function makeXlsx(sheets) {
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${NS} xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${escX(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet ${NS}><fonts count="2"><font><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF3BF"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
  ];
  sheets.forEach((s, i) => {
    const rows = s.rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => (v === '' || v == null ? '' : `<c r="${String.fromCharCode(65 + c)}${r + 1}" t="inlineStr"${r === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${escX(v)}</t></is></c>`)).join('')}</row>`).join('');
    files.push([`xl/worksheets/sheet${i + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="5" width="26" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`]);
  });
  return zip(files);
}

// The template: one example board to type over (row 1 = the 5 column names, 15 items under each).
export function templateXlsx() {
  const cols = [
    ['🐶 Pets', ['Dog', 'Cat', 'Hamster', 'Goldfish', 'Parrot', 'Rabbit', 'Turtle', 'Guinea pig', 'Lizard', 'Snake', 'Horse', 'Ferret', 'Frog', 'Mouse', 'Chicken']],
    ['🏖️ Places', ['Beach', 'Park', 'Zoo', 'Library', 'School', 'Grandma’s house', 'Pool', 'Farm', 'Mall', 'Campsite', 'Lake', 'Museum', 'Bakery', 'Movie theater', 'Aquarium']],
    ['🍕 Foods', ['Pizza', 'Tacos', 'Pasta', 'Soup', 'Salad', 'Burgers', 'Sushi', 'Pancakes', 'Curry', 'Chili', 'Fried rice', 'Stew', 'Waffles', 'Bagels', 'Nachos']],
    ['🎲 Games', ['Tag', 'Chess', 'Checkers', 'Hide and seek', 'Charades', 'Puzzles', 'Dominoes', 'Marbles', 'Hopscotch', 'Kickball', 'Jump rope', 'Card games', 'Freeze tag', 'Simon says', 'I spy']],
    ['🎨 Colors', ['Red', 'Blue', 'Green', 'Yellow', 'Purple', 'Orange', 'Pink', 'Black', 'White', 'Gray', 'Brown', 'Gold', 'Silver', 'Teal', 'Navy']],
  ];
  const rows = [cols.map((c) => c[0]), ...Array.from({ length: 15 }, (_, i) => cols.map((c) => c[1][i]))];
  return makeXlsx([{ name: 'My board', rows }]);
}
