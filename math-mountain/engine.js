// 🏔️ Math Mountain: the topics, the problem makers, checking answers, how a topic is learned, and the save. No DOM
// (test: node math-mountain/test/engine.test.mjs). The lessons are in lessons.js, the pictures in pics.js, the screens in game.js.
//
// A problem is { t: topic, op, a, b, ans, q: what to show, tier, pic?, how: [lines], ch?: answers to tap }.
// op is one of: n (the answer is a), add, sub, mul, div (comes out even), divr (with a remainder, answered 7R2), pv (a tens and
// b ones), pvd (a tenths and b hundredths), pow (a to the power b), root (the b-th root of a). Numbers are kept as strings
// ('3.25'), so 0.1 + 0.2 is 0.3 and nothing is lost to rounding. The database checks every answer again
// (supabase/math_mountain.sql, math_mountain_check()), so the two must agree: the test checks thousands of them.
import * as P from './pics.js';

// ---- exact decimals: a number is [whole number, places], so 3.25 is [325, 2] ----
const p10 = (k) => 10 ** k;
export function fmt(n, k = 0) {
  const neg = n < 0; let s = String(Math.abs(n)).padStart(k + 1, '0');
  if (k) { s = s.slice(0, -k) + '.' + s.slice(-k); s = s.replace(/0+$/, '').replace(/\.$/, ''); }
  return (neg && s !== '0' ? '-' : '') + s;
}
// '3.25' → [325, 2]
export function parse(s) { s = String(s); const neg = s.startsWith('-'), [w, f = ''] = s.replace('-', '').split('.'); return [(neg ? -1 : 1) * Number(w + f || 0), f.length]; }
const same = ([a, k], j) => a * p10(j - k);   // [a, k] written with j places (j ≥ k)
export function add(x, y) { const [a, k] = parse(x), [b, j] = parse(y), m = Math.max(k, j); return fmt(same([a, k], m) + same([b, j], m), m); }
export const sub = (x, y) => add(x, neg(y));
export const neg = (x) => (String(x).startsWith('-') ? String(x).slice(1) : String(x) === '0' ? '0' : '-' + x);
export function mul(x, y) { const [a, k] = parse(x), [b, j] = parse(y); return fmt(a * b, k + j); }
export const places = (x) => parse(x)[1];
export const num = (x) => Number(x);
// x ÷ y if it comes out even within 6 places, otherwise null
export function div(x, y) { const [a, k] = parse(x), [b, j] = parse(y); if (!b) return null; for (let e = 0; e <= 6; e++) { const top = a * p10(j + e), bot = b * p10(k); if (top % bot === 0) return fmt(top / bot, e); } return null; }

// ---- what someone typed ----
// '.50' → '0.5', '007' → '7', '−3' → '-3', '7 r 2' → '7R2'. Gives back null when it isn't a number.
export function clean(s) {
  s = String(s ?? '').trim().replace(/[−–]/g, '-').replace(/\s+/g, '').toUpperCase();
  if (s.includes('R')) { const [q, r] = s.split('R'); const a = clean(q), b = clean(r); return a != null && b != null && !a.includes('.') && !b.includes('.') ? `${a}R${b}` : null; }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = s.startsWith('-'); s = s.replace('-', ''); if (s.startsWith('.')) s = '0' + s;
  let [w, f = ''] = s.split('.'); w = w.replace(/^0+(?=\d)/, ''); f = f.replace(/0+$/, '');
  const o = f ? `${w}.${f}` : w; return n && o !== '0' ? '-' + o : o;
}
export const right = (p, typed) => clean(typed) === clean(p.ans);
// The answer from the numbers, the same way the database works it out
export function answer(op, a, b) {
  switch (op) {
    case 'n': return fmt(...parse(a)); case 'add': return add(a, b); case 'sub': return sub(a, b); case 'mul': return mul(a, b); case 'div': return div(a, b);
    case 'divr': { const x = +a, y = +b; return `${Math.floor(x / y)}R${x % y}`; }
    case 'pv': return String(10 * +a + +b); case 'pvd': return add(fmt(+a, 1), fmt(+b, 2));
    case 'pow': return String((+a) ** +b); case 'root': return String(Math.round((+a) ** (1 / +b)));
  }
  return null;
}

// ---- helpers for the makers ----
export function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const int = (R, a, b) => a + Math.floor(R() * (b - a + 1)), one = (R, a) => a[Math.floor(R() * a.length)];
const dec = (R, lo, hi) => { let n; do n = int(R, lo, hi); while (n % 10 === 0); return n; };   // doesn't end in 0, so its point stays
const THINGS = ['🍎', '🍪', '🧁', '🐟', '⭐', '🎈', '🍓', '🐞', '🚗', '🦆', '🌸', '🍩'];
const show = (x) => String(x).replace('-', '−');
const S = { add: '+', sub: '−', mul: '×', div: '÷', divr: '÷' };
const sum = (a, op, b) => `${show(a)} ${S[op]} ${b < 0 || String(b).startsWith('-') ? `(${show(b)})` : show(b)}`;
// a typed problem: "3.2 × 0.4 = ?"
const typed = (t, tier, op, a, b, how, extra = {}) => ({ t, tier, op, a: String(a), b: String(b), ans: answer(op, String(a), String(b)), q: `${sum(a, op, b)} = ?`, how, ...extra });
// four answers to tap, for the youngest: the right one and near misses
export function choices(ans, R, lo = 0) { const n = +ans, from = Math.max(lo, n - Math.floor(R() * 4)); return [0, 1, 2, 3].map((d) => [from + d, R()]).sort((a, b) => a[1] - b[1]).map((x) => String(x[0])); }   // four in a row, the right one anywhere among them
const carry = (a, b) => [...String(a)].reverse().some((d, i) => +d + +(String(b)[String(b).length - 1 - i] || 0) > 9);

// ---- the topics, kindergarten to 8th grade ----
// g: grade (0 is kindergarten). kind: 'tap' shows four answers to tap. keys: extra keypad keys ('.', '-', 'R').
// make(tier 1–3, R): a problem. Tiers get harder; practice moves up and down them by itself.
export const GRADES = ['Kindergarten', '1st grade', '2nd grade', '3rd grade', '4th grade', '5th grade', '6th grade', '7th grade', '8th grade'];
export const CAMPS = ['🏕️ Base Camp', '🌲 Pine Woods', '🦌 Meadow', '🪨 Rocky Ridge', '🌉 Rope Bridge', '❄️ Snow Line', '🧊 Ice Cave', '🦅 Eagle Cliff', '🏔️ The Summit'];
export const TOPICS = [
  { id: 'count', g: 0, name: 'Counting', e: '🍎', kind: 'tap', make(tier, R) {
    const n = tier === 1 ? int(R, 1, 5) : tier === 2 ? int(R, 4, 10) : int(R, 9, 20), e = one(R, THINGS);
    return { t: 'count', tier, op: 'n', a: String(n), b: '0', ans: String(n), q: 'How many?', pic: P.things(n, e), ch: choices(n, R, 1), how: [`Touch each ${e} once and count: 1, 2, 3… The last number you say is how many. There are ${n}.`] }; } },
  { id: 'add10', g: 0, name: 'Adding to 10', e: '➕', kind: 'tap', make(tier, R) {
    const top = tier === 1 ? 5 : 10, a = int(R, tier === 3 ? 2 : 0, top - 1), b = int(R, 1, top - a), e = one(R, THINGS);
    return { ...typed('add10', tier, 'add', a, b, [`Start at ${a}, then count on ${b} more: ${Array.from({ length: b }, (_, i) => a + i + 1).join(', ')}. That's ${a + b}.`]), pic: P.addPic(a, b, e), ch: choices(a + b, R) }; } },
  { id: 'sub10', g: 0, name: 'Taking away', e: '➖', kind: 'tap', make(tier, R) {
    const top = tier === 1 ? 5 : 10, a = int(R, tier === 3 ? 5 : 2, top), b = int(R, 1, a - (tier === 1 ? 1 : 0)), e = one(R, THINGS);
    return { ...typed('sub10', tier, 'sub', a, b, [`Start with ${a}. Take away ${b}. Count what's left: ${a - b}.`]), pic: P.subPic(a, b, e), ch: choices(a - b, R) }; } },
  { id: 'add20', g: 1, name: 'Adding to 20', e: '🔟', make(tier, R) {
    let a, b; if (tier === 1) { a = int(R, 1, 9); b = 10 - a + int(R, -3, 0); if (b < 1) b = 1; } else if (tier === 2) { a = int(R, 6, 9); b = int(R, 11 - a, 9); } else { a = int(R, 3, 15); b = int(R, 2, 20 - a); }
    const need = 10 - a, how = a < 10 && a + b > 10 && b > need ? [`Make a ten first: ${a} + ${need} = 10.`, `${b} is ${need} and ${b - need}, so add the other ${b - need}: 10 + ${b - need} = ${a + b}.`] : [`Start at the bigger number and count on: ${a + b}.`];
    return { ...typed('add20', tier, 'add', a, b, how), pic: tier === 1 ? P.tenFrames(a, b) : null }; } },
  { id: 'sub20', g: 1, name: 'Subtracting to 20', e: '↩️', make(tier, R) {
    const a = tier === 1 ? int(R, 5, 12) : int(R, 11, 20), b = tier === 1 ? int(R, 1, Math.min(5, a)) : tier === 2 ? int(R, a - 9, 9) : int(R, 2, a);
    return typed('sub20', tier, 'sub', a, b, a > 10 && a - b < 10 ? [`Take away down to 10 first: ${a} − ${a - 10} = 10.`, `Then take away the rest, ${b - (a - 10)}: 10 − ${b - (a - 10)} = ${a - b}.`] : [`Count back ${b} from ${a}: ${a - b}.`], { pic: tier === 1 ? P.subPic(a, b, one(R, THINGS)) : null }); } },
  { id: 'tens', g: 1, name: 'Tens and ones', e: '🧱', make(tier, R) {
    const t = tier === 1 ? int(R, 1, 4) : int(R, 1, 9), o = tier === 3 ? int(R, 0, 9) : int(R, 1, 9);
    return { t: 'tens', tier, op: 'pv', a: String(t), b: String(o), ans: answer('pv', t, o), q: tier === 3 ? `${t} ten${t > 1 ? 's' : ''} and ${o} one${o === 1 ? '' : 's'} = ?` : 'What number is this?', pic: tier === 3 ? null : P.blocks(t, o),
      how: [`Each ten is a stick of 10. ${t} ten${t > 1 ? 's' : ''} is ${t * 10}.`, `Add the ${o} one${o === 1 ? '' : 's'}: ${t * 10} + ${o} = ${t * 10 + o}.`] }; } },
  { id: 'add100', g: 2, name: 'Adding bigger numbers', e: '🧮', make(tier, R) {
    let a, b; do { a = tier === 3 ? int(R, 100, 899) : int(R, 11, 79); b = tier === 3 ? int(R, 25, 999 - a) : int(R, 10, 99 - a); } while (b < 10 || (tier === 1) === carry(a, b));
    return typed('add100', tier, 'add', a, b, [`Line them up: ones under ones, tens under tens.`, `Add the ones first. If they make 10 or more, carry 1 ten over.`, `${a} + ${b} = ${a + b}.`], { pic: P.stack(String(a), String(b), '+') }); } },
  { id: 'sub100', g: 2, name: 'Subtracting bigger numbers', e: '🪜', make(tier, R) {
    let a, b, borrow; do { a = tier === 3 ? int(R, 200, 999) : int(R, 30, 99); b = int(R, 10, a - 5); borrow = +String(a).at(-1) < +String(b).at(-1); } while ((tier === 1) === borrow);
    return typed('sub100', tier, 'sub', a, b, [`Line them up and start with the ones.`, borrow ? `${String(a).at(-1)} take away ${String(b).at(-1)} doesn't work, so borrow 1 ten: it becomes 1${String(a).at(-1)} ones.` : `Take away the ones, then the tens.`, `${a} − ${b} = ${a - b}.`], { pic: P.stack(String(a), String(b), '−') }); } },
  { id: 'groups', g: 3, name: 'Equal groups', e: '📦', make(tier, R) {
    const a = int(R, 2, tier === 1 ? 3 : 5), b = int(R, 2, tier === 3 ? 6 : 5), e = one(R, THINGS);
    return { ...typed('groups', tier, 'mul', a, b, [`There are ${a} boxes with ${b} in each.`, `Count by ${b}s: ${Array.from({ length: a }, (_, i) => b * (i + 1)).join(', ')}.`, `${a} × ${b} = ${a * b}.`]), q: `${a} boxes of ${b}. How many in all?`, pic: P.groups(a, b, e) }; } },
  { id: 'times', g: 3, name: 'Times tables', e: '✖️', make(tier, R) {
    const a = tier === 1 ? one(R, [2, 5, 10]) : tier === 2 ? one(R, [3, 4, 6]) : one(R, [6, 7, 8, 9, 11, 12]), b = int(R, tier === 3 ? 3 : 1, tier === 3 ? 12 : 10), [x, y] = R() < .5 ? [a, b] : [b, a];
    const tip = { 2: 'Times 2 is doubling.', 5: 'Times 5 ends in 5 or 0. It is half of times 10.', 10: 'Times 10: put a 0 on the end.', 4: 'Times 4 is double, then double again.', 9: 'Times 9 is times 10, take away one group.', 11: 'Times 11 is times 10, plus one more group.', 6: 'Times 6 is times 5, plus one more group.' }[a];
    return typed('times', tier, 'mul', x, y, [...(tip ? [tip] : []), `${x} × ${y} = ${x * y}.`]); } },
  { id: 'share', g: 3, name: 'Sharing equally', e: '🍪', make(tier, R) {
    const n = int(R, 2, tier === 1 ? 3 : 5), each = int(R, 1, tier === 3 ? 6 : 4), e = one(R, ['🍪', '🍓', '🧁', '🍬']);
    return { ...typed('share', tier, 'div', n * each, n, [`Give one ${e} to each plate, again and again, until they're all gone.`, `Each plate gets ${each}. So ${n * each} ÷ ${n} = ${each}.`]), q: `Share ${n * each} ${e} on ${n} plates. How many on each?`, pic: P.share(n * each, n, e) }; } },
  { id: 'divide', g: 3, name: 'Division facts', e: '➗', make(tier, R) {
    const b = tier === 1 ? one(R, [2, 5, 10]) : tier === 2 ? int(R, 2, 6) : int(R, 6, 12), q = int(R, tier === 3 ? 3 : 1, tier === 3 ? 12 : 10);
    return typed('divide', tier, 'div', b * q, b, [`Think of times: what times ${b} makes ${b * q}?`, `${q} × ${b} = ${b * q}, so ${b * q} ÷ ${b} = ${q}.`]); } },
  { id: 'mulbig', g: 4, name: 'Multiplying bigger numbers', e: '🏗️', make(tier, R) {
    const a = tier === 1 ? int(R, 12, 49) : tier === 2 ? int(R, 102, 499) : int(R, 12, 59), b = tier === 3 ? int(R, 11, 39) : int(R, 2, 9);
    const how = tier === 3 ? [`Split ${b} into ${b - (b % 10)} and ${b % 10}.`, `${a} × ${b - (b % 10)} = ${a * (b - (b % 10))} and ${a} × ${b % 10} = ${a * (b % 10)}.`, `Add them: ${a * b}.`] : [`Split ${a} into ${String(a).length === 3 ? `${a - (a % 100)}, ${(a % 100) - (a % 10)} and ${a % 10}` : `${a - (a % 10)} and ${a % 10}`}.`, `Multiply each part by ${b}, then add: ${a * b}.`];
    return typed('mulbig', tier, 'mul', a, b, how); } },
  { id: 'longdiv', g: 4, name: 'Long division', e: '🚂', keys: 'R', make(tier, R) {
    const b = int(R, 2, tier === 3 ? 9 : 6), q = tier === 3 ? int(R, 21, 160) : int(R, 11, 30), r = tier === 1 ? 0 : int(R, 1, b - 1), a = b * q + r;
    const p = typed('longdiv', tier, tier === 1 ? 'div' : 'divr', a, b, [`How many ${b}s fit in ${a}? Try ${q}: ${q} × ${b} = ${q * b}.`, r ? `${a} − ${q * b} = ${r} left over. That's the remainder.` : 'Nothing is left over.', r ? `So it's ${q} R ${r}. Type ${q}, then R, then ${r}.` : `So ${a} ÷ ${b} = ${q}.`]);
    return { ...p, q: r ? `${a} ÷ ${b} = ? R ?` : p.q }; } },
  { id: 'tenths', g: 4, name: 'Tenths and hundredths', e: '💯', keys: '.', make(tier, R) {
    const a = int(R, tier === 1 ? 1 : 0, 9), b = tier === 1 ? 0 : int(R, a ? 0 : 1, 9), v = answer('pvd', a, b);
    return { t: 'tenths', tier, op: 'pvd', a: String(a), b: String(b), ans: v, q: tier === 1 ? 'How much is colored? Write it as a decimal.' : tier === 2 ? 'How much is colored? Write it as a decimal.' : `${a} tenths and ${b} hundredths = ?`, pic: tier === 3 ? null : P.hundred(a * 10 + b, tier === 1),
      how: [tier === 1 ? `The square is cut into 10 strips. ${a} strips is ${a} tenths: 0.${a}.` : `The square has 100 little squares. ${a * 10 + b} are colored: ${a * 10 + b} hundredths.`, `Tenths go right after the point, hundredths next: ${v}.`] }; } },
  { id: 'decadd', g: 5, name: 'Adding and subtracting decimals', e: '🎯', keys: '.', make(tier, R) {
    const k1 = tier === 1 ? 1 : 2, k2 = tier === 3 ? one(R, [0, 1]) : k1, x = fmt(dec(R, 3, tier === 1 ? 99 : 999), k1), y = k2 ? fmt(dec(R, 2, tier === 1 ? 99 : 999), k2) : String(int(R, 1, 99)), op = R() < .5 ? 'add' : 'sub';
    const [a, b] = op === 'sub' && num(x) < num(y) ? [y, x] : [x, y];
    return typed('decadd', tier, op, a, b, [`Line up the decimal points, one under the other.`, places(a) !== places(b) ? `Fill the empty places with 0s: ${a} and ${b} have different places, so write them with the same number of digits after the point.` : `Then ${op === 'add' ? 'add' : 'subtract'} like whole numbers.`, `Bring the point straight down: ${answer(op, a, b)}.`], { pic: P.stack(a, b, op === 'add' ? '+' : '−') }); } },
  { id: 'dec10', g: 5, name: 'Times and divide by 10, 100, 1000', e: '🚀', keys: '.', make(tier, R) {
    const m = tier === 1 ? '10' : one(R, ['10', '100', '1000']), a = fmt(int(R, 2, 999), R() < .2 ? 0 : tier === 1 ? 1 : int(R, 1, 2)), op = tier === 3 || R() < .5 ? one(R, ['mul', 'div']) : 'mul', z = m.length - 1;
    return typed('dec10', tier, op, a, m, [`${m} has ${z} zero${z > 1 ? 's' : ''}, so the digits jump ${z} place${z > 1 ? 's' : ''}.`, op === 'mul' ? 'Times makes it bigger: the point moves right.' : 'Divide makes it smaller: the point moves left.', `${a} → ${answer(op, a, m)}.`], { pic: P.shift(a, op === 'mul' ? z : -z) }); } },
  { id: 'decmul', g: 5, name: 'Multiplying decimals', e: '✨', keys: '.', make(tier, R) {
    let a, b; if (tier === 1) { a = String(int(R, 2, 9)); b = fmt(dec(R, 1, 19), 1); } else if (tier === 2) { a = fmt(int(R, 1, 9), 1); b = fmt(dec(R, 2, R() < .6 ? 9 : 25), 1); } else { a = fmt(dec(R, 11, 499), 2); b = R() < .5 ? String(int(R, 2, 9)) : fmt(int(R, 2, 9), 1); }
    if (R() < .5) [a, b] = [b, a]; const [x, k] = parse(a), [y, j] = parse(b), whole = x * y;
    return typed('decmul', tier, 'mul', a, b, [`Forget the points for now: ${x} × ${y} = ${whole}.`, `Count the digits after the points: ${k} in ${a} and ${j} in ${b}, ${k + j} in all.`, `Put the point back so ${k + j} digit${k + j > 1 ? 's are' : ' is'} after it: ${mul(a, b)}.`], { pic: tier === 2 && num(a) < 1 && num(b) < 1 ? P.grid(x, y) : null }); } },
  { id: 'decdiv', g: 5, name: 'Dividing decimals by whole numbers', e: '🍕', keys: '.', make(tier, R) {
    let a, b; if (tier === 1) { b = int(R, 2, 6); let n; do n = b * int(R, 2, 19); while (n % 10 === 0); a = fmt(n, 1); } else if (tier === 2) { b = int(R, 2, 9); let n; do n = b * int(R, 11, 199); while (n % 10 === 0); a = fmt(n, 2); } else { b = one(R, [2, 4, 5, 8]); let n; do n = int(R, 3, 49); while (n % b === 0); a = String(n); }
    const q = div(a, String(b));
    return typed('decdiv', tier, 'div', a, b, tier === 3 ? [`${a} doesn't share out evenly, so write it as ${a}.00 and keep going.`, `Divide like normal, and put the point in the answer right above the point in ${a}.00.`, `${a} ÷ ${b} = ${q}.`] : [`Divide like whole numbers: ${parse(a)[0]} ÷ ${b} = ${parse(a)[0] / b}.`, `Put the point in the answer right above the point in ${a}.`, `${a} ÷ ${b} = ${q}.`], { pic: tier === 1 ? P.money(a, b) : null }); } },
  { id: 'divdec', g: 6, name: 'Dividing by a decimal', e: '🔭', keys: '.', make(tier, R) {
    let a, b; if (tier === 1) { b = one(R, ['0.1', '0.2', '0.5', '0.25']); a = String(b === '0.25' ? int(R, 1, 6) : int(R, 1, 9)); } else if (tier === 2) { b = fmt(int(R, 2, 9), 1); a = mul(b, String(int(R, 2, 12))); } else { b = fmt(R() < .5 ? int(R, 2, 9) : dec(R, 11, 25), 2); a = mul(b, String(int(R, 2, 30))); }
    const k = places(b), m = String(p10(k)), a2 = mul(a, m), b2 = mul(b, m);
    return typed('divdec', tier, 'div', a, b, [`Make the number you divide by a whole number: move both points ${k} place${k > 1 ? 's' : ''} right (times ${m}).`, `${a} ÷ ${b} is the same as ${a2} ÷ ${b2}.`, `${a2} ÷ ${b2} = ${div(a, b)}.`]); } },
  { id: 'decmix', g: 6, name: 'Decimal mix', e: '🎲', keys: '.', make(tier, R) {
    const pickT = one(R, ['decadd', 'decmul', 'decdiv', 'divdec']), p = topic(pickT).make(tier, R); return { ...p, t: 'decmix' }; } },
  { id: 'negadd', g: 7, name: 'Adding and subtracting negatives', e: '🌡️', keys: '-', make(tier, R) {
    let a, b; const op = tier === 1 ? 'add' : one(R, ['add', 'sub']); do { a = int(R, tier === 3 ? -25 : -9, tier === 3 ? 25 : 9); b = int(R, tier === 3 ? -25 : -9, tier === 3 ? 25 : 9); } while (!a || !b || (a > 0 && b > 0 && (op === 'add' || a >= b)) || (tier === 1 && b < 0 && a < 0 && R() < .5));
    const v = +answer(op, a, b), how = op === 'sub' && b < 0 ? [`Taking away a negative is the same as adding: ${show(a)} − (${show(b)}) = ${show(a)} + ${-b}.`, `${show(a)} + ${-b} = ${show(v)}.`] : [`Start at ${show(a)} on the number line.`, `${(op === 'add') === (b > 0) ? 'Go right (up)' : 'Go left (down)'} ${Math.abs(b)}.`, `You land on ${show(v)}.`];
    return typed('negadd', tier, op, a, b, how, { pic: tier < 3 ? P.line(a, op === 'add' ? b : -b) : null }); } },
  { id: 'negmul', g: 7, name: 'Multiplying and dividing negatives', e: '🧲', keys: '-', make(tier, R) {
    let x, y; do { x = int(R, -(tier === 1 ? 6 : 12), tier === 1 ? 6 : 12); y = int(R, -(tier === 1 ? 6 : 12), tier === 1 ? 6 : 12); } while (!x || !y || (x > 0 && y > 0));
    const op = tier === 1 ? 'mul' : one(R, ['mul', 'div']), [a, b] = op === 'mul' ? [x, y] : [x * y, y], v = +answer(op, a, b), signs = (a < 0) === (b < 0);
    return typed('negmul', tier, op, a, b, [`First ignore the signs: ${Math.abs(a)} ${S[op]} ${Math.abs(b)} = ${Math.abs(v)}.`, signs ? 'Same signs give a positive answer.' : 'Different signs give a negative answer.', `So it's ${show(v)}.`]); } },
  { id: 'powers', g: 8, name: 'Squares, cubes and roots', e: '🟦', make(tier, R) {
    if (tier === 1) { const a = int(R, 2, 12); return { ...typed('powers', tier, 'pow', a, 2, [`${a}² means ${a} × ${a}.`, `${a} × ${a} = ${a * a}.`]), q: `${a}² = ?`, pic: a <= 6 ? P.square(a) : null }; }
    if (tier === 2) { const a = int(R, 2, 15); return { t: 'powers', tier, op: 'root', a: String(a * a), b: '2', ans: String(a), q: `√${a * a} = ?`, how: [`√ asks: what number times itself makes ${a * a}?`, `${a} × ${a} = ${a * a}, so √${a * a} = ${a}.`] }; }
    const a = int(R, 2, 6); if (R() < .5) return { ...typed('powers', tier, 'pow', a, 3, [`${a}³ means ${a} × ${a} × ${a}.`, `${a} × ${a} = ${a * a}, and ${a * a} × ${a} = ${a ** 3}.`]), q: `${a}³ = ?` };
    return { t: 'powers', tier, op: 'root', a: String(a ** 3), b: '3', ans: String(a), q: `∛${a ** 3} = ?`, how: [`∛ asks: what number times itself 3 times makes ${a ** 3}?`, `${a} × ${a} × ${a} = ${a ** 3}, so it's ${a}.`] }; } },
];
export const topic = (id) => TOPICS.find((x) => x.id === id);
export const index = (id) => TOPICS.findIndex((x) => x.id === id);
export const make = (id, tier, R = Math.random) => topic(id).make(Math.min(3, Math.max(1, tier)), R);
export const keysFor = (id) => topic(id).keys || '';
// the most Bricks a topic can ever pay, the same as the database (math_mountain_grade() * 5 + 10)
export const brickCap = (id) => 10 + 5 * topic(id).g;

// ---- learning a topic ----
// Each topic has points from 0 to 100. A right answer on the first try adds 4, 7 or 10 (by tier); a miss takes 3 away.
// Past 70 only tier 3 counts, so a topic is 🏅 mastered at 100 only after the hardest problems. ⭐ at 35, ⭐⭐ at 70.
export const ROUND = 8, GAIN = [0, 4, 7, 10], LOSE = 3;
export const stars = (pts) => (pts >= 100 ? 3 : pts >= 70 ? 2 : pts >= 35 ? 1 : 0);
export function score(pts, tier, ok) { if (!ok) return Math.max(0, pts - LOSE); const add = GAIN[tier]; if (pts >= 70 && tier < 3) return pts; return Math.min(tier < 3 ? 70 : 100, pts + add); }
// The tier for the next problem: up after 2 right in a row, down after 2 misses in a row
export function nextTier(tier, streak) { if (streak >= 2 && tier < 3) return [tier + 1, 0]; if (streak <= -2 && tier > 1) return [tier - 1, 0]; return [tier, streak]; }
// Where a topic starts: its saved tier, or tier 2 for a placed-into stop
export const startTier = (st, known = false) => Math.min(3, Math.max(1, st?.tr || (known ? 2 : 1)));

// ---- 🧭 find my spot: climbs while they're right, then checks every stop where they land ----
// It starts at the grade they picked with two stops, then climbs a grade at a time with one stop each while they're right,
// as far as 8th. While they're doing well, a miss gets one more problem from that stop, so a slip isn't held against them.
// A stop missed (or "I don't know") is one to learn, and then every other stop in that grade is asked too: a grade with one
// stop to learn and two or more right still climbs on. Where the climb stops, it also asks every stop it skipped in the grade
// below, so each stop near where they land has its own answer (and the grade below any stop they missed lower down). Missing at the start, it steps down a grade at a time (one
// miss is enough there) until a grade goes right, then asks every stop of that grade and the one above it. At most 15.
// Only stops answered right are checked off; the first stop is the lowest one they missed.
export const CHECK = ['add10', 'add20', 'add100', 'times', 'longdiv', 'decmul', 'divdec', 'negadd', 'powers'];   // asked first in each grade
export const CHECK_MAX = 15;
const inGrade = (g) => { const c = CHECK[g]; return [c, ...TOPICS.filter((x) => x.g === g && x.id !== c).map((x) => x.id)]; };
const firstTwo = (g) => inGrade(g).slice(0, 2);
// state: { g: grade being checked, dir: 'up' | 'down', q: stops still to ask, t: the stop being asked, n: asked, r: { stop: { y, n, k } }, hi: highest grade got through, fin }
export const checkStart = (g) => { g = Math.min(8, Math.max(0, Math.floor(+g) || 0)); return { g, dir: 'up', q: firstTwo(g), t: null, n: 0, r: {}, hi: -1, fin: false }; };
// 'yes', 'no', 'wait' (one miss, asking again) or undefined (not asked)
export function checkStatus(s, id) { const x = s.r[id]; if (!x) return undefined; if (x.k || x.n >= 2) return 'no'; if (x.y) return 'yes'; return 'wait'; }
const unasked = (s, g) => inGrade(g).filter((id) => !s.r[id] && !s.q.includes(id));
const gradeCount = (s, g, st) => [...new Set(inGrade(g))].filter((id) => checkStatus(s, id) === st).length;
export function checkAnswer(s, ok, skip = false) {
  s.n++; const id = s.t, x = (s.r[id] ||= { y: 0, n: 0 }), g = topic(id).g;
  if (ok) { x.y++; return; }
  x.n++; if (skip) x.k = 1;
  const doingWell = s.dir === 'up' && Object.values(s.r).some((v) => v.y) && gradeCount(s, g, 'no') === 0;
  if (checkStatus(s, id) === 'wait') { if (doingWell) { s.q.unshift(id); return; } x.n = 2; }   // a slip gets one more problem from the same stop
  if (s.fin) return;
  if (s.dir === 'down' || (s.hi < 0 && gradeCount(s, g, 'no') >= 2)) s.q = s.q.filter((t) => topic(t).g !== g);   // clearly too hard for now: step down
  else s.q.push(...unasked(s, g));   // a stop to learn: ask every stop in this grade
}
// → the stop to ask next, or null when done
export function checkNext(s) {
  if (s.n >= CHECK_MAX) return null;
  if (s.q.length) return (s.t = s.q.shift());
  if (s.fin) {   // a miss lower down: ask every stop of that grade and the one below it too
    const m = TOPICS.find((x) => { const st = checkStatus(s, x.id); return st === 'no' || st === 'wait'; });
    const more = m ? [m.g, m.g - 1].filter((g) => g >= 0).flatMap((g) => unasked(s, g)) : [];
    if (!more.length) return null;
    s.q = more; return checkNext(s);
  }
  const finish = (gs) => { s.fin = true; s.q = [...new Set(gs.filter((g) => g >= 0 && g <= 8).flatMap((g) => unasked(s, g)))]; return checkNext(s); };
  const y = gradeCount(s, s.g, 'yes'), no = gradeCount(s, s.g, 'no');
  if (no === 0 || (no === 1 && y >= 2)) {
    s.hi = Math.max(s.hi, s.g);
    if (s.dir === 'up' && s.g < 8) { s.g++; s.q = [CHECK[s.g]]; return checkNext(s); }
    return finish(s.dir === 'down' ? [s.g + 1, s.g] : [s.g - 1]);   // the grade they land in and the one below it, every stop
  }
  if (s.dir === 'up' && s.hi >= 0) return finish([s.g, s.hi]);
  if (s.g === 0) return finish([0]);
  s.dir = 'down'; s.g--; s.q = firstTwo(s.g); return checkNext(s);
}
// → { placed: the grade of the first stop (8 if none), pk: the stops they got right, pf: the first stop, the lowest one missed ('' for none) }
export function checkResult(s) {
  const pk = TOPICS.filter((x) => checkStatus(s, x.id) === 'yes').map((x) => x.id);
  const miss = TOPICS.find((x) => checkStatus(s, x.id) === 'no' || checkStatus(s, x.id) === 'wait');
  return { placed: miss ? miss.g : 8, pk, pf: miss ? miss.id : '' };
}

// ---- ☀️ the daily warm-up: 5 problems from stops they've been working on ----
export const WARM = 5;
export function warmTopics(d) {
  const going = TOPICS.filter((x) => d.tp[x.id]?.p > 0 || d.tp[x.id]?.m), next = nextStop(d);
  const list = [...going.map((x) => x.id), ...(next ? [next] : [])]; return list.length ? list : ['add10'];
}
export function warmup(d, R = Math.random) { const T = warmTopics(d); return Array.from({ length: WARM }, (_, i) => { const id = T[Math.floor(R() * T.length)], st = d.tp[id]; return make(id, st?.m ? 3 : startTier(st, known(d, id)), R); }); }

// ---- the save ----  tp: { topic: { p: points, tr: tier, m: when mastered, r: rounds, l: 1 lesson seen } }
// grade: the grade they picked (-1 not yet), placed: the grade the check put them in (-1 not yet), pk: the stops the check found
// they know, pf: the first stop it found ('' none left, null: an older check, where every stop below placed counts as known);
// the three are kept together, so a newer check replaces them all. pt: when, days: { 'YYYY-MM-DD': warm-up right }
export const empty = () => ({ tp: {}, grade: -1, placed: -1, pk: [], pf: null, pt: 0, days: {}, set: { mute: 0 }, st: 0 });
export const day = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function merge(a, b) {
  const o = empty(), n = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0));
  for (const x of [a, b]) { if (!x) continue;
    for (const [id, v] of Object.entries(x.tp || {})) { if (!topic(id) || !v) continue; const w = o.tp[id] || {};
      o.tp[id] = { p: Math.max(w.p || 0, n(v.p, 100)), tr: Math.max(w.tr || 1, n(v.tr, 3) || 1), r: Math.max(w.r || 0, n(v.r, 1e6)), ...(v.m || w.m ? { m: Math.max(w.m || 0, n(v.m, 9e15)) || 1 } : {}), ...(v.l || w.l ? { l: 1 } : {}) }; }
    o.grade = Math.max(o.grade, Math.min(8, Math.floor(+x.grade) >= 0 ? Math.floor(+x.grade) : -1)); if ((+x.pt || 0) >= o.pt && Math.floor(+x.placed) >= 0) { o.placed = Math.min(8, Math.floor(+x.placed)); o.pk = [...new Set((Array.isArray(x.pk) ? x.pk : []).filter((id) => typeof id === 'string' && topic(id)))]; o.pf = x.pf === '' || (typeof x.pf === 'string' && topic(x.pf)) ? x.pf : null; o.pt = n(x.pt, 9e15); }   // the newest check wins, so a spot that was too high can come down
    for (const [k, v] of Object.entries(x.days || {})) if (/^\d{4}-\d\d-\d\d$/.test(k)) o.days[k] = Math.max(o.days[k] || 0, n(v, WARM));
    if ((+x.st || 0) >= o.st) { o.st = n(x.st, 9e15); o.set = { mute: x.set?.mute ? 1 : 0 }; } }
  const keep = Object.keys(o.days).sort().slice(-120); o.days = Object.fromEntries(keep.map((k) => [k, o.days[k]]));
  return o;
}
export const mastered = (d, id) => !!d.tp[id]?.m;
export const known = (d, id) => !!d.pk?.includes(id) || (d.pf == null && topic(id).g < d.placed);   // what 🧭 Find my spot found they know: ✔️
export const done = (d, id) => !!d.tp[id]?.m || known(d, id);
// The next stop on the climb: the first one not mastered or known, from the first stop the check found
export function nextStop(d) {
  if (d.pf === '') return null;   // the check found nothing to learn: any stop can still be picked
  const at = d.pf ? TOPICS.findIndex((x) => x.id === d.pf) : TOPICS.findIndex((x) => x.g >= Math.max(0, d.placed));
  return (TOPICS.find((x, i) => i >= at && !done(d, x.id)) || TOPICS.find((x) => !done(d, x.id)))?.id || null;
}
// 🔥 days in a row with the warm-up done (today, or up to yesterday if today's isn't done yet)
export function streak(d, now = Date.now()) { let n = 0, t = now; if (!d.days[day(t)]) t -= 864e5; while (d.days[day(t)]) { n++; t -= 864e5; } return n; }
// what the account's frontier is in the database: the highest grade placed into or mastered
export const frontier = (d) => Math.max(d.placed, ...TOPICS.filter((x) => d.tp[x.id]?.m).map((x) => x.g), 0);
