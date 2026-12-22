// 📄 The drawings of a finished game as a PDF: the whole game chain by chain, or just one player's drawings, each with
// the word it was meant to be and what people guessed.
//
// Each page is painted on a canvas and put in the file as a picture, so emoji, any alphabet and every brush look just
// like in the game, and nothing has to be downloaded. (That also means the text in it can't be selected.)
import { drawStrokes, W as PW, H as PH } from './pad.js';

// US Letter, in the units used for painting. SHARP: canvas pixels per unit (about 180 dots an inch on paper).
const Wd = 1224, Ht = 1584, SHARP = 1.25, SIDE = 60, TOP = 96, END = 1524;
const PIC_W = 640, PIC_H = PIC_W * PH / PW;
const CAP = 46, CARD = 66, GAP = 10, AFTER = 26, HEAD = 76;

// ---------------------------------------------------------------- what goes in (no screen code: also used by the test)
// A chain as [{ seat, page, pic, word, favs, guesses: [{ seat, text, ok }] }], one for each drawing. Skipped pages are
// left out; a guess goes with the drawing its player really saw, even when pages in between were skipped.
export function drawingsOf(E, chain) {
  const S = { chains: [chain] }, out = [], by = {};
  chain.pages.forEach((pg, j) => {
    if (!pg || pg.skip) return;
    if (pg.kind === 'draw') {
      out.push(by[j] = { seat: pg.seat, page: j, pic: pg.pic, word: E.promptFor(S, 0, j)?.text || '', favs: chain.res?.favs?.[j] || 0, guesses: [] });
    } else if (pg.kind === 'guess') {
      by[E.promptFor(S, 0, j)?.page]?.guesses.push({ seat: pg.seat, text: pg.text, ok: chain.res?.match?.[j] ?? null });
    }
  });
  return out;
}
// The parts of the PDF: [{ title, note, items }]. seat: only that player's drawings, in the order they made them.
export function partsOf(E, chains, name, seat = null) {
  if (seat != null) {
    const items = chains.flatMap((ch) => drawingsOf(E, ch).filter((d) => d.seat === seat).map((d) => ({ ...d, mine: true, from: name(ch.owner) })));
    items.sort((a, b) => a.page - b.page);
    return items.length ? [{ title: `🎨 ${name(seat)}’s drawings`, items }] : [];
  }
  return chains.map((ch) => ({
    title: `📖 ${name(ch.owner)}’s chain`, start: ch.pages[0]?.text || '',
    note: ch.res?.perfect ? '🌈 Perfect chain!' : ch.res?.home ? '🏠 Came back home!' : '',
    items: drawingsOf(E, ch),
  }));
}
const itemH = (d) => CAP + PIC_H + GAP + Math.max(1, d.guesses.length) * (CARD + GAP) + AFTER;
const headH = (p) => HEAD + (p.start != null ? CARD + AFTER : 0);
// Share the parts out over pages: [[{ y, head: part } | { y, item }]]. A part that doesn't fit in what's left of a
// page starts a new one, so short chains share a page and long ones start at the top.
export function layout(parts) {
  const pages = [[]];
  let y = TOP;
  const turn = () => { pages.push([]); y = TOP; };
  for (const p of parts) {
    const all = headH(p) + p.items.reduce((n, d) => n + itemH(d), 0);
    if (y > TOP && y + all > END) turn();
    pages.at(-1).push({ y, head: p }); y += headH(p);
    for (const d of p.items) {
      if (y > TOP && y + itemH(d) - AFTER > END) turn();
      pages.at(-1).push({ y, item: d }); y += itemH(d);
    }
  }
  return pages;
}

// ---------------------------------------------------------------- the file
// A PDF with one JPEG filling each page. jpegs: [{ bytes, w, h }]. → Uint8Array
export function pdfOf(jpegs, title) {
  const enc = new TextEncoder(), parts = [], at = [];
  let size = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n, ...body) => { at[n] = size; put(`${n} 0 obj\n`); body.forEach(put); put('\nendobj\n'); };
  const hex = 'FEFF' + Array.from({ length: title.length }, (_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('');
  put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${jpegs.length} /Kids [${jpegs.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
  obj(3, `<< /Title <${hex}> /Producer (James Games) >>`);
  jpegs.forEach((j, i) => {
    const n = 4 + i * 3, draw = 'q 612 0 0 792 0 0 cm /P Do Q';
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /P ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`);
    obj(n + 1, `<< /Type /XObject /Subtype /Image /Width ${j.w} /Height ${j.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.bytes.length} >>\nstream\n`, j.bytes, '\nendstream');
    obj(n + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });
  const xref = size;
  put(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${at.length} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// ---------------------------------------------------------------- painting the pages
const FONT = 'ui-rounded, "SF Pro Rounded", system-ui, -apple-system, sans-serif';
// One line of text, made smaller (and at worst cut short) to fit in w.
function line(ctx, text, x, y, w, px, { color = '#0d3b47', weight = 800, align = 'left' } = {}) {
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  const set = () => { ctx.font = `${weight} ${px}px ${FONT}`; };
  set();
  while (ctx.measureText(text).width > w && px > 17) { px -= 1; set(); }
  if (ctx.measureText(text).width > w) { let t = [...text]; while (t.length && ctx.measureText(t.join('') + '…').width > w) t.pop(); text = t.join('') + '…'; }
  ctx.fillText(text, x, y);
}
function box(ctx, x, y, w, h, fill, edge) {
  const r = 18;
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.stroke();
}
const said = (t) => `“${t}”`;
function paintHead(ctx, p, y) {
  const w = Wd - SIDE * 2;
  line(ctx, p.title, SIDE, y + 30, p.note ? w - 330 : w, 42, { weight: 900 });
  if (p.note) line(ctx, p.note, Wd - SIDE, y + 32, 320, 26, { align: 'right', color: '#2b8a3e' });
  if (p.start == null) return;
  y += HEAD;
  box(ctx, SIDE, y, w, CARD, '#fff3bf', '#fcc419');
  line(ctx, `🌱 Start word: ${said(p.start)}`, Wd / 2, y + CARD / 2 + 1, w - 40, 32, { weight: 900, align: 'center' });
}
function paintItem(ctx, d, y, pics, name) {
  const x = (Wd - PIC_W) / 2, w = 860, cx = (Wd - w) / 2;
  line(ctx, d.mine ? `✏️ Meant to be: ${said(d.word)}` : `✏️ ${name(d.seat)} drew ${said(d.word)}`, Wd / 2, y + CAP / 2 - 2, Wd - SIDE * 2, 30, { align: 'center' });
  if (d.mine) line(ctx, `from ${d.from}’s chain`, x + PIC_W + 18, y + CAP + 18, SIDE + x - 90, 20, { color: '#5c7c85', weight: 700 });
  if (d.favs) line(ctx, `❤️ × ${d.favs}`, x + PIC_W + 18, y + CAP + (d.mine ? 54 : 20), 180, 26, { color: '#c2255c' });
  y += CAP;
  drawStrokes(ctx, pics[d.pic] || [], x, y, PIC_W);
  ctx.strokeStyle = '#96b3ba'; ctx.lineWidth = 3; ctx.strokeRect(x, y, PIC_W, PIC_H);
  y += PIC_H + GAP;
  for (const g of d.guesses) {
    box(ctx, cx, y, w, CARD, g.ok ? '#ebfbee' : '#f1f6f7', g.ok ? '#51cf66' : '#c5d6da');
    line(ctx, `🤔 ${name(g.seat)} guessed ${said(g.text)}${g.ok ? ' ✅' : ''}`, Wd / 2, y + CARD / 2 + 1, w - 40, 30, { align: 'center' });
    y += CARD + GAP;
  }
  if (!d.guesses.length) line(ctx, 'Nobody guessed this one', Wd / 2, y + CARD / 2, w, 24, { align: 'center', color: '#5c7c85', weight: 700 });
}

// parts: partsOf(…). pics: drawing id -> strokes. name(seat). onPage(done, all): how far it is. → a PDF Blob
export async function makePDF({ parts, pics, name, title, date, onPage = () => {} }) {
  const pages = layout(parts), jpegs = [];
  const cv = document.createElement('canvas');   // one canvas for every page: iPads run out of room with many
  cv.width = Math.round(Wd * SHARP); cv.height = Math.round(Ht * SHARP);
  const ctx = cv.getContext('2d');
  for (let i = 0; i < pages.length; i++) {
    onPage(i, pages.length);
    await new Promise((r) => setTimeout(r, 0));   // let the screen keep up
    ctx.setTransform(SHARP, 0, 0, SHARP, 0, 0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, Wd, Ht);
    line(ctx, '📞 Doodle Telephone', SIDE, 50, 600, 26, { color: '#16697a', weight: 900 });
    line(ctx, date, Wd - SIDE, 50, 400, 22, { color: '#5c7c85', weight: 700, align: 'right' });
    for (const b of pages[i]) { if (b.head) paintHead(ctx, b.head, b.y); else paintItem(ctx, b.item, b.y, pics, name); }
    line(ctx, `James Games · ${i + 1} of ${pages.length}`, Wd / 2, Ht - 32, 600, 20, { color: '#5c7c85', weight: 700, align: 'center' });
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.88));
    if (!blob) throw new Error('no picture');
    jpegs.push({ bytes: new Uint8Array(await blob.arrayBuffer()), w: cv.width, h: cv.height });
  }
  cv.width = cv.height = 0;
  return new Blob([pdfOf(jpegs, title)], { type: 'application/pdf' });
}
