// 🔐 The code board and keyboard, shared by Cryptograms and Cryptogram Race (../cryptograms-race/). Styles: style.css.
import { AZ } from './engine.js';
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const codeMark = (c, nums) => (nums ? AZ.indexOf(c) + 1 : c);
// p: a puzzle from engine.js. g: { code letter: guess }. sel: the chosen space (-1 for none). fixed(code): can't be changed. bad: codes shown in red.
export function tilesHTML(p, { g, sel = -1, fixed = () => false, bad = [], nums = 0 }) {
  const c = p.order[sel];
  return p.words.map((w) => `<span class="w">${w.map((t) => (t.p ? `<span class="p">${esc(t.p)}</span>` : `<button class="t ${t.c === c ? 'same' : ''} ${t.i === sel ? 'on' : ''} ${fixed(t.c) ? 'fix' : ''} ${bad.includes(t.c) ? 'bad' : ''}" data-i="${t.i}" style="--i:${t.i}" tabindex="-1" aria-label="Code ${codeMark(t.c, nums)}${g[t.c] ? `, ${g[t.c]}` : ', empty'}"><b>${g[t.c] || ''}</b><i>${codeMark(t.c, nums)}</i></button>`)).join('')}</span>`).join('');
}
export function keysHTML(g, c, fixed) {
  const used = Object.fromEntries(Object.entries(g).map(([x, a]) => [a, x]));
  return ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((r, k) => `<div>${[...r].map((l) => `<button data-l="${l}" class="${used[l] && used[l] === c ? 'now' : used[l] ? 'used' : ''}" ${used[l] && fixed(used[l]) ? 'disabled' : ''}>${l}</button>`).join('')}${k === 2 ? '<button class="del" data-l="del" aria-label="Erase">⌫</button>' : ''}</div>`).join('');
}
// The biggest tiles that fit in the paper without scrolling (long quotes on a phone scroll)
export function fitTiles(p, board, paper, top = 54) {
  const long = Math.max(...p.words.map((w) => w.length)); let s = Math.min(top, Math.floor(board.clientWidth / long) - 2); const low = Math.min(s, 24);
  for (; s > low; s--) { board.style.setProperty('--s', `${s}px`); if (paper.scrollHeight <= paper.clientHeight) break; }
  board.style.setProperty('--s', `${s}px`);
}
export const moreBelow = (paper) => paper.scrollHeight - paper.clientHeight - paper.scrollTop >= 24;
export const countText = (p, c, nums) => { const x = p.count[c]; return `${nums ? 'Number ' : ''}${codeMark(c, nums)} is in this quote ${x === 1 ? 'once' : x === 2 ? 'twice' : `${x} times`}`; };
// 🎓 The practice quote and what to say about each letter, in order
export const PRACTICE = ['A dog and a cat.', 'OG'];
export const LESSON = [
  ['A', 'One lonely letter', '<p>A word with just <b>one letter</b> is almost always <b>A</b> or <b>I</b>. This one is <b>A</b>. Watch it fill in everywhere!</p>'],
  ['N', 'A word you know', '<p>A little word that starts with A, in the middle of a sentence. It’s <b>AND</b>! Type <b>N</b>.</p>'],
  ['D', 'Finish the word', '<p>Now the <b>D</b>. Look: it’s in another word too!</p>'],
  ['C', 'Use the clues', '<p>“A DOG AND A <b>_A_</b>.” What animal goes with a dog? Type <b>C</b>.</p>'],
  ['T', 'Last one!', '<p>Type <b>T</b> to finish it.</p>'],
];
