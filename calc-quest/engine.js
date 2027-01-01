// 🧮 Calc Quest: the rules, the solver, the puzzle maker and the save. No DOM (test: node calc-quest/test/engine.test.mjs).
//
// A puzzle is [start, goal, moves, keys]: get from start to goal in that many presses or fewer. `moves` is always the
// fewest it can be done in. A key is [kind, number, number]:
//   ['d', 5] put a 5 on the end     ['+', 3] ['-', 3] ['x', 3] ['/', 3]      ['<'] take off the last digit     ['s', 10, 3] every 10 turns into 3
//   ['r'] backwards                 ['n'] plus and minus swap                ['a'] add up the digits            ['l'] first digit to the end
//   ['e'] last digit to the front   ['m'] 12 → 1221                          ['o'] digits from small to big     ['p', 5] every 5 pops away
//   ['b', 1] the numbers on the other keys go up by 1
import { joinFirst } from '../pinochle/js/leveltimes.js';
import { LEVELS } from './levels.js';
export const COUNT = LEVELS.length, SIZE = 30, TOP = 999999;
export const GROUPS = [['First Presses', '🐣'], ['Times and Share', '✖️'], ['Chop Chop', '✂️'], ['The Swap Shop', '🔁'], ['Backwards Town', '🪞'], ['Below Zero', '🧊'], ['Add It Up', '🧺'], ['Merry-Go-Round', '🎠'], ['Echo Canyon', '🏜️'], ['Sort and Pop', '🎈'], ['Boost Mode', '🚀'], ['Grand Masters', '👑']];
export const level = (n) => LEVELS[n - 1];
export const groupOf = (n) => Math.floor((n - 1) / SIZE);

// ---- the keys ----
// What a key does to the number, or null if it can't (doesn't divide evenly, too big, nothing changes)
export function press(v, [k, a, b], up = 0) {
  const neg = v < 0, D = String(Math.abs(v)), num = (t) => { if (t === '') t = '0'; if (t.length > 6) return null; const n = +t; return neg && n ? -n : n; }, A = a + (k === 's' ? 0 : up); let o = null;
  switch (k) {
    case 'd': o = v === 0 ? A : num(D + A); break; case '+': o = v + A; break; case '-': o = v - A; break; case 'x': o = v * A; break; case '/': o = v % A === 0 ? v / A : null; break;
    case '<': o = num(D.slice(0, -1)); break; case 's': o = D.includes(String(a)) ? num(D.split(String(a)).join(String(b))) : null; break; case 'r': o = num([...D].reverse().join('')); break;
    case 'n': o = v ? -v : null; break; case 'a': o = num(String([...D].reduce((p, c) => p + +c, 0))); break; case 'l': o = num(D.slice(1) + D[0]); break; case 'e': o = num(D.at(-1) + D.slice(0, -1)); break;
    case 'm': o = num(D + [...D].reverse().join('')); break; case 'o': o = num([...D].sort().join('')); break; case 'p': o = D.includes(String(a)) ? num([...D].filter((c) => c !== String(a)).join('')) : null; break;
  }
  return o == null || !Number.isInteger(o) || Math.abs(o) > TOP || o === v ? null : o + 0;
}
const BOOSTS = 'd+-x/';   // the kinds a 🚀 key makes bigger
// The game after a press: { v: the number, up: how much the keys have gone up }, or null
export function after(st, key) { if (key[0] === 'b') return st.up + key[1] <= 9 ? { v: st.v, up: st.up + key[1] } : null; const v = press(st.v, key, BOOSTS.includes(key[0]) ? st.up : 0); return v == null ? null : { v, up: st.up }; }
export const begin = (p) => ({ v: p[0], up: 0 });
export function run(p, moves) { let st = begin(p); for (const i of moves) { st = p[3][i] && after(st, p[3][i]); if (!st) return null; } return st; }
export const solves = (p, moves) => Array.isArray(moves) && moves.length <= p[2] && run(p, moves)?.v === p[1];
// The key's label, and what it does in words
export function label([k, a, b], up = 0) { const n = a + (BOOSTS.includes(k) ? up : 0); return { d: `${n}`, '+': `+${n}`, '-': `−${n}`, x: `×${n}`, '/': `÷${n}`, '<': '⌫', s: `${a}→${b}`, r: 'BACK', n: '+/−', a: 'SUM', l: '◀ ROLL', e: 'ROLL ▶', m: 'ECHO', o: 'SORT', p: `pop ${a}`, b: `all +${a}` }[k]; }
export function explain([k, a, b], up = 0) {
  const n = a + (BOOSTS.includes(k) ? up : 0);
  return { d: `Puts ${n} on the end. 7 turns into 7${n}`, '+': `Adds ${n}`, '-': `Takes away ${n}`, x: `Times ${n}`, '/': `Shares by ${n}. Only works if it comes out even`, '<': 'Chops off the last digit. 123 turns into 12', s: `Every ${a} turns into ${b === '' ? 'nothing' : b}`, r: 'Turns it backwards. 123 turns into 321', n: 'Swaps plus and minus. 5 turns into −5', a: 'Adds up the digits. 123 turns into 6',
    l: 'The first digit goes to the end. 123 turns into 231', e: 'The last digit goes to the front. 123 turns into 312', m: 'Adds its own echo. 12 turns into 1221', o: 'Puts the digits in order. 312 turns into 123', p: `Every ${a} pops away`, b: `The numbers on the other keys go up by ${a}` }[k];
}
export const NAMES = { d: 'Digit', '+': 'Plus', '-': 'Minus', x: 'Times', '/': 'Share', '<': 'Chop', s: 'Swap', r: 'Back', n: 'Plus/Minus', a: 'Sum', l: 'Roll left', e: 'Roll right', m: 'Echo', o: 'Sort', p: 'Pop', b: 'Boost' };

// ---- the solver ----
// Every number that can be reached, with the fewest presses. Gives back Map "v|up" → { v, up, n: presses, ways, from, key }
export function reach(p, most = p[2], st = begin(p), stop = null) {
  const id = (s) => `${s.v}|${s.up}`, seen = new Map([[id(st), { ...st, n: 0, ways: 1 }]]); let edge = [...seen.values()];
  for (let n = 1; n <= most && edge.length; n++) {
    const next = [];
    for (const s of edge) for (let i = 0; i < p[3].length; i++) { const o = after(s, p[3][i]); if (!o) continue; const k = id(o), was = seen.get(k); if (!was) { const e = { ...o, n, ways: s.ways, from: s, key: i }; seen.set(k, e); next.push(e); } else if (was.n === n) was.ways += s.ways; }
    if (stop != null) { const hit = next.find((e) => e.v === stop); if (hit) return hit; } edge = next; if (seen.size > 60000) break;
  }
  return stop != null ? null : seen;
}
const path = (e) => { const o = []; for (; e.from; e = e.from) o.unshift(e.key); return o; };
// The quickest way from here: a list of key numbers, or null
export function solve(p, st = begin(p), left = p[2]) { if (st.v === p[1]) return []; const e = reach(p, left, st, p[1]); return e && path(e); }

// ---- the puzzle maker ----
export function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ORDER = 'd+-x/<psoralemnb', int = (R, a, b) => a + Math.floor(R() * (b - a + 1));
function makeKey(k, R) {
  switch (k) { case 'd': return ['d', R() < .8 ? int(R, 1, 9) : int(R, 10, 60)]; case '+': case '-': return [k, R() < .7 ? int(R, 1, 9) : int(R, 10, 40)]; case 'x': return [k, R() < .75 ? int(R, 2, 5) : int(R, 6, 11)]; case '/': return [k, R() < .8 ? int(R, 2, 5) : int(R, 6, 10)];
    case 's': { const a = R() < .6 ? int(R, 1, 9) : int(R, 10, 39); let b = R() < .8 ? int(R, 0, 9) : int(R, 10, 29); if (b === a) b = (b + 1) % 10; return ['s', a, b]; } case 'p': return ['p', int(R, 0, 9)]; case 'b': return ['b', int(R, 1, 3)]; default: return [k]; }
}
// must: kinds to use, from: more kinds to pick from, keys: how many, par: how many presses, most: the biggest goal.
// Gives back { p, hard } or null. A good puzzle needs all its keys but one (or all of them), and hardly any other way works.
export function make({ must = [], from, keys, par, most = 9999, neg = false, extra = 1 }, R = Math.random) {
  for (let tries = 0; tries < 400; tries++) {
    const kinds = [...must]; while (kinds.length < keys) { const k = from[Math.floor(R() * from.length)]; if ('<rnalemob'.includes(k) && kinds.includes(k)) continue; if (kinds.filter((x) => x === k).length > 1) continue; kinds.push(k); }
    const K = kinds.map((k) => makeKey(k, R)).sort((x, y) => ORDER.indexOf(x[0]) - ORDER.indexOf(y[0]) || x[1] - y[1]), start = R() < .35 ? 0 : R() < .8 ? int(R, 1, 30) : int(R, 31, most > 999 ? 1500 : 200); if (new Set(K.map(String)).size < K.length) continue;
    const base = [start, null, par, K], all = reach(base, par), best = new Map(); if (all.size > 60000) continue;
    for (const e of all.values()) { const b = best.get(e.v); if (!b || e.n < b.n) best.set(e.v, { n: e.n, ways: e.ways, e }); else if (e.n === b.n) b.ways += e.ways; }
    const ok = []; for (const [v, b] of best) { if (b.n !== par || Math.abs(v) > most || (v < 0) !== (neg && R() < .5) || b.ways > 3 + par || v === 0) continue; const m = path(b.e), used = new Set(m); if (used.size < Math.min(keys - extra, par) || !must.every((k) => m.some((i) => K[i][0] === k))) continue; ok.push([v, b.ways]); }
    if (!ok.length) continue; const [goal, ways] = ok[Math.floor(R() * ok.length)]; return { p: [start, goal, par, K], hard: par * Math.log(keys) - Math.log(ways) };
  }
  return null;
}
const PLAIN = ['d', 'd', '+', '+', '-'], MID = [...PLAIN, 'x', 'x', '/', '<', 's', 'r'], ALL = [...PLAIN, 'x', '/', '<', 's', 's', 'r', 'a', 'l', 'e', 'm', 'o', 'p', 'n', 'b'];
// Puzzles for races and challenges
export const DIFFS = { easy: [{ from: PLAIN, keys: 3, par: 3, most: 200 }, { from: [...PLAIN, 'x', '<'], keys: 3, par: 3, most: 500 }], medium: [{ from: MID, keys: 4, par: 4, most: 2000 }, { from: MID, keys: 4, par: 3, most: 2000 }], hard: [{ from: ALL, keys: 5, par: 5 }, { from: ALL, keys: 5, par: 4 }] };
export function makeSet(diff, n, R = Math.random) { const o = []; while (o.length < n) { const d = diff === 'mix' ? ['easy', 'medium', 'hard'][Math.floor(R() * 3)] : diff, L = DIFFS[d], q = make(L[Math.floor(R() * L.length)], R); if (q) o.push(q.p); } return o; }
// Is this really a puzzle? (one that came from another device)
export const okPuzzle = (p) => Array.isArray(p) && p.length === 4 && [p[0], p[1], p[2]].every(Number.isInteger) && p[2] > 0 && p[2] < 12 && Array.isArray(p[3]) && p[3].length > 0 && p[3].length < 10 && p[3].every((k) => Array.isArray(k) && k[0] in NAMES && k.slice(1).every((x) => Number.isInteger(x) && x >= 0 && x < 1000));

// ---- the save ----  done: { level: { s: 3 = ✅ no hints (less = 💡 a hint was used), t: best seconds, f: first time, for good (with PEN for each hint; none on levels solved before 2027), u: when } }   sp: [level, seconds, hints] spent so far on the level not solved yet   hl: the last level a hint was used on before solving it   saw: kinds of key already explained   set: { mute }, st: when set last changed
export const PEN = 20;   // seconds a 💡 adds, in levels and challenges
export const empty = () => ({ done: {}, hl: 0, saw: '', set: { mute: 0 }, st: 0 });
// ✅ or 💡 is settled the first time a level is solved: after that they've seen the answer. A hint counts even if they leave the level and come back.
export const mark = (d, n, hints) => d.done[n]?.s || (hints || d.hl === n ? 1 : 3);
export function merge(a, b) {
  const o = empty(), n = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0));
  for (const x of [a, b]) { if (!x) continue;
    for (const [k, v] of Object.entries(x.done || {})) if (/^\d{1,3}$/.test(k) && +k >= 1 && +k <= COUNT && v) { const d = o.done[k]; o.done[k] = { s: Math.max(d?.s || 1, n(v.s, 3)), t: Math.min(d?.t || 86400, n(v.t, 86400) || 86400), u: Math.max(d?.u || 0, n(v.u, 9e15)), ...joinFirst(d?.f, v.f, 999999) }; }
    if (Array.isArray(x.sp)) { const s = [n(x.sp[0], COUNT), n(x.sp[1], 86400), n(x.sp[2], 99)], w = o.sp || [0, 0, 0], k = [0, 1, 2].find((i) => s[i] !== w[i]); if (s[0] && k != null && s[k] > w[k]) o.sp = s; }
    o.hl = Math.max(o.hl, n(x.hl, COUNT)); o.saw = [...new Set(o.saw + String(x.saw || ''))].filter((c) => c in NAMES).join(''); if ((+x.st || 0) >= o.st) { o.st = n(x.st, 9e15); o.set = { mute: x.set?.mute ? 1 : 0 }; } }
  if (o.sp && o.done[o.sp[0]]) delete o.sp;
  return o;
}
// One level at a time, so friends can compare how far they are: only the first unsolved one is open, plus all the solved ones.
export const nextUp = (done) => { for (let n = 1; n <= COUNT; n++) if (!done[n]) return n; return 0; };
export const opened = (done) => new Set([...Object.keys(done).map(Number), nextUp(done)].filter((n) => n >= 1 && n <= COUNT));
