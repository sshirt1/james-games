// 🏔️ Math Mountain's pictures: HTML and SVG strings for the problems and the lessons (no DOM). Look: style.css (.pic…).
const rep = (n, f) => Array.from({ length: Math.max(0, n) }, (_, i) => f(i)).join('');
const show = (x) => String(x).replace('-', '−');
// n things in rows of 5
export const things = (n, e) => `<div class="pic rows">${rep(Math.ceil(n / 5), (r) => `<span>${rep(Math.min(5, n - r * 5), () => `<i>${e}</i>`)}</span>`)}</div>`;
export const addPic = (a, b, e) => `<div class="pic join"><span class="grp">${rep(a, () => `<i>${e}</i>`) || '&nbsp;'}</span><b>+</b><span class="grp">${rep(b, () => `<i>${e}</i>`)}</span></div>`;
export const subPic = (a, b, e) => `<div class="pic join"><span class="grp">${rep(a - b, () => `<i>${e}</i>`)}${rep(b, () => `<i class="gone">${e}</i>`)}</span></div>`;
// two ten frames: a dots in blue, then b more in orange
export function tenFrames(a, b) {
  const cells = (from) => rep(10, (i) => { const k = from + i; return `<i class="${k < a ? 'f1' : k < a + b ? 'f2' : ''}"></i>`; });
  return `<div class="pic frames"><span class="tf">${cells(0)}</span>${a + b > 10 ? `<span class="tf">${cells(10)}</span>` : ''}</div>`;
}
// tens sticks and ones cubes
export const blocks = (t, o) => `<div class="pic blocks">${rep(t, () => `<span class="ten">${rep(10, () => '<i></i>')}</span>`)}<span class="ones">${rep(o, () => '<i></i>')}</span></div>`;
// a sum written one number under the other, lined up at the decimal point
export function stack(a, b, sym, ans = '') {
  const parts = [a, b, ans].filter((x) => x !== ''), dec = Math.max(...parts.map((x) => (String(x).split('.')[1] || '').length)), pad = (x) => { const [w, f = ''] = String(x).split('.'); return { w, f: dec ? (f ? '.' + f : ' ').padEnd(dec + 1, ' ') : '' }; };
  const rows = parts.map(pad), wide = Math.max(...rows.map((r) => r.w.length));
  const line = (r, s = '') => `<div><span class="op">${s}</span>${r.w.padStart(wide, ' ').replace(/ /g, '&nbsp;')}${r.f.replace(/ /g, '&nbsp;')}</div>`;
  return `<div class="pic stack">${line(rows[0])}${line(rows[1], sym)}<hr>${ans !== '' ? line(rows[2]) : `<div>&nbsp;</div>`}</div>`;
}
// a boxes with b things in each
export const groups = (a, b, e) => `<div class="pic boxes">${rep(a, () => `<span class="box">${rep(b, () => `<i>${e}</i>`)}</span>`)}</div>`;
// total things to share on n plates; dealt: how many are on the plates so far
export const share = (total, n, e, dealt = 0) => `<div class="pic share"><div class="pile">${rep(total - dealt, () => `<i>${e}</i>`) || '✨'}</div><div class="plates">${rep(n, (p) => `<span class="plate">${rep(Math.floor(dealt / n) + (p < dealt % n ? 1 : 0), () => `<i>${e}</i>`) || '&nbsp;'}</span>`)}</div></div>`;
// a square of 100: the first n colored (strips: tenths only, as 10 tall strips)
export function hundred(n, strips = false) {
  let s = '<svg class="pic hund" viewBox="0 0 102 102" role="img" aria-label="A square cut into 100 little squares">';
  for (let c = 0; c < 10; c++) for (let r = 0; r < 10; r++) { const k = c * 10 + r; s += `<rect x="${1 + c * 10}" y="${1 + r * 10}" width="10" height="10" class="${k < n ? 'on' : ''}"/>`; }
  if (strips) for (let c = 1; c < 10; c++) s += `<line x1="${1 + c * 10}" y1="1" x2="${1 + c * 10}" y2="101" class="thick"/>`;
  return s + '<rect x="1" y="1" width="100" height="100" class="edge"/></svg>';
}
// 0.x × 0.y on a square of 100: x columns blue, y rows yellow, where they meet is the answer (green)
export function grid(x, y) {
  let s = `<svg class="pic hund" viewBox="0 0 102 102" role="img" aria-label="${x} tenths across and ${y} tenths down: ${x * y} little squares where they cross">`;
  for (let c = 0; c < 10; c++) for (let r = 0; r < 10; r++) s += `<rect x="${1 + c * 10}" y="${1 + r * 10}" width="10" height="10" class="${c < x && r < y ? 'both' : c < x ? 'col' : r < y ? 'row' : ''}"/>`;
  return s + '<rect x="1" y="1" width="100" height="100" class="edge"/></svg>';
}
// the place-value chart: a number, and where its digits go when they jump z places (left is bigger)
const PLACES = ['thousands', 'hundreds', 'tens', 'ones', 'tenths', 'hundredths', 'thousandths'];
function digits(v) { const [w, f = ''] = String(v).replace('-', '').split('.'), o = {}; [...w].reverse().forEach((d, i) => { o[3 - i] = d; }); [...f].forEach((d, i) => { o[4 + i] = d; }); return o; }
export function shift(a, z, after = null) {
  const v = after, A = digits(a), cols = PLACES.map((_, i) => i).filter((i) => i >= 0);
  const row = (D) => `<tr>${cols.map((i) => `<td class="${i === 3 ? 'pt' : ''}">${D[i] ?? ''}</td>`).join('')}</tr>`;
  return `<div class="pic place"><table><tr>${cols.map((i) => `<th class="${i === 3 ? 'pt' : ''}">${PLACES[i]}</th>`).join('')}</tr>${row(A)}${v !== null ? row(digits(v)) : ''}</table><p class="arrow">${z > 0 ? `Each digit jumps ${z} to the left ⬅️` : `Each digit jumps ${-z} to the right ➡️`}</p></div>`;
}
// $a shared by b friends
export const money = (a, b) => `<div class="pic join"><span class="cash">💵 $${Number(a).toFixed(2)}</span><b>÷</b><span class="grp">${rep(b, () => '<i>🙂</i>')}</span></div>`;
// a number line from about a to a + move, with a hop
export function line(a, move) {
  const lo = Math.min(a, a + move, 0) - 1, hi = Math.max(a, a + move, 0) + 1, n = hi - lo, W = 300, x = (v) => 10 + (v - lo) * (W - 20) / n, end = a + move;
  let s = `<svg class="pic nline" viewBox="0 0 ${W} 70" role="img" aria-label="A number line: start at ${show(a)} and move ${move > 0 ? 'right' : 'left'} ${Math.abs(move)}"><line x1="6" y1="50" x2="${W - 6}" y2="50" class="ax"/>`;
  const step = n > 30 ? 5 : n > 16 ? 2 : 1;
  for (let v = lo; v <= hi; v++) { const big = v % step === 0; s += `<line x1="${x(v)}" y1="${big ? 43 : 46}" x2="${x(v)}" y2="${big ? 57 : 54}" class="${v === 0 ? 'zero' : 'tk'}"/>`; if (big) s += `<text x="${x(v)}" y="68" class="${v === 0 ? 'zero' : ''}">${show(v)}</text>`; }
  s += `<path d="M${x(a)} 44 Q${(x(a) + x(end)) / 2} ${8} ${x(end)} 44" class="hop"/><circle cx="${x(a)}" cy="50" r="5" class="from"/>`;
  return s + '</svg>';
}
// a × a as a square of dots
export const square = (a) => `<div class="pic sq" style="--n:${a}">${rep(a * a, () => '<i></i>')}</div>`;
// an answer shown under the problem when it's done (stack with the answer filled in)
export const worked = (p) => (p.op === 'add' || p.op === 'sub') && /stack/.test(p.pic || '') ? stack(p.a, p.b, p.op === 'add' ? '+' : '−', p.ans) : '';
// big math lines for a lesson, one under the other: eq('3 × 4 = 12', '0.<u>3</u> × 0.<u>4</u> = 0.<u>12</u>')
export const eq = (...lines) => `<div class="pic eq">${lines.map((l) => `<div>${l}</div>`).join('')}</div>`;
