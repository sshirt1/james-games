// 🧮 The calculator itself, shared by Calc Quest and Calc Quest Race (../calc-quest-race/). Styles: style.css.
import { label, explain, NAMES, begin, after, solve } from './engine.js';
const KIND = { d: 'k-d', '+': 'k-p', '-': 'k-p', x: 'k-p', '/': 'k-p', b: 'k-b', '<': 'k-c', p: 'k-c' };
export const show = (v) => String(v).replace('-', '−');
const size = (v) => { const n = show(v).length; return n > 6 ? 'xs' : n > 4 ? 's' : ''; };
// The screen: the goal, the number and the presses left
export function screenHTML(p, st, used, { won = false, note = '' } = {}) {
  const left = p[2] - used;
  return `<div class="scr ${won ? 'won' : left <= 0 ? 'out' : ''}"><div class="goal"><span>🎯 GOAL</span><b>${show(p[1])}</b></div><div class="num ${size(st.v)}" aria-live="polite">${show(st.v)}</div>
    <div class="left"><span class="dots" role="img" aria-label="${left} presses left">${Array.from({ length: p[2] }, (_, i) => `<i class="${i < left ? 'on' : ''}"></i>`).join('')}</span><span>${note || (left === 1 ? '1 press left' : `${left} presses left`)}</span></div></div>`;
}
export function keysHTML(p, st, { hint = -1, off = false } = {}) {
  const n = p[3].length;
  return `<div class="pad n${n}">${p[3].map((k, i) => { const t = label(k, st.up); return `<button class="key ${KIND[k[0]] || 'k-s'} ${hint === i ? 'hint' : ''} ${t.length > 5 ? 'sm' : ''}" data-key="${i}" ${off ? 'disabled' : ''} aria-label="${explain(k, st.up).replace(/"/g, '')}">${t.replace('→', '<em>→</em>')}</button>`; }).join('')}</div>`;
}
// Why a key did nothing
export function why(st, k) {
  if (k[0] === '/') { const n = k[1] + st.up; return st.v === 0 ? 'Zero stays zero' : `${show(st.v)} doesn’t share evenly by ${n}`; } if (k[0] === 's' || k[0] === 'p') return `There’s no ${k[1]} in ${show(st.v)}`; if (k[0] === 'b') return 'The keys can’t go any higher';
  if (['r', 'a', 'l', 'e', 'o', 'n', '<'].includes(k[0]) || (st.v === 0 && k[0] !== 'd')) return 'That wouldn’t change it'; return 'Too big for the screen!';
}
// A board: the presses so far, with undo, and hints that always help (if you're stuck, going back is the hint)
export class Board {
  constructor(p, moves = []) { this.p = p; this.moves = []; this.sts = [begin(p)]; for (const i of moves) this.press(i); }
  get st() { return this.sts.at(-1); } get used() { return this.moves.length; } get won() { return this.st.v === this.p[1]; } get left() { return this.p[2] - this.used; }
  press(i) { const k = this.p[3][i]; if (!k || this.won || this.left <= 0) return false; const o = after(this.st, k); if (!o) return false; this.moves.push(i); this.sts.push(o); return true; }
  undo() { if (!this.moves.length || this.won) return false; this.moves.pop(); this.sts.pop(); return true; }
  clear() { if (this.won) return; this.moves = []; this.sts.length = 1; }
  // { key: which to press, back: how many presses were taken back first }
  hint() { let back = 0; for (;;) { const s = solve(this.p, this.st, this.left); if (s) return { key: s[0], back }; if (!this.moves.length) return null; this.moves.pop(); this.sts.pop(); back++; } }
}
export const helpList = (p, st = begin(p)) => `<ul class="hlp">${p[3].map((k) => `<li><span class="key ${KIND[k[0]] || 'k-s'}">${label(k, st.up)}</span><span><b>${NAMES[k[0]]}</b><br>${explain(k, st.up)}</span></li>`).join('')}</ul>`;
