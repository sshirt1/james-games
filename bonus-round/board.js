// 🎁 The puzzle board, the letter picker and the keyboard, shared by Bonus Round and Bonus Round Race (../bonus-round-race/). Styles: style.css.
import { GIVEN, NEED, count, canPick, isVowel, shown } from './engine.js';
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// p: a puzzle from engine.js. picks: the letters picked so far that are showing. g: { place: typed letter }. sel: the chosen space (-1 for none).
// all: show the answer. A watcher's puzzle has '' for the letters they can't see yet.
export function tilesHTML(p, { picks = '', g = {}, sel = -1, all = false }) {
  const s = shown(picks);
  return p.words.map((w) => `<span class="w">${w.map((t) => {
    if (t.p) return `<span class="p">${esc(t.p)}</span>`;
    const open = s.has(t.a), mine = picks.includes(t.a) && open, l = open || all ? t.a : g[t.i] || '';
    return `<button class="t ${open ? (mine ? 'pick' : 'open') : g[t.i] ? (all && g[t.i] !== t.a ? 'late' : 'typed') : all ? 'late' : 'hid'} ${t.i === sel ? 'on' : ''}" data-i="${t.i}" style="--i:${t.i}" tabindex="-1" ${open ? 'disabled' : ''} aria-label="${l || 'Hidden letter'}">${l}</button>`;
  }).join('')}</span>`).join('');
}
const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
// Picking: RSTLNE are taken, your picks are gold (tap one again to put it back)
export const pickKeysHTML = (picks) => ROWS.map((r) => `<div>${[...r].map((l) => { const on = picks.includes(l); return `<button data-l="${l}" class="${isVowel(l) ? 'vow' : ''} ${on ? 'now' : ''}" ${on || canPick(picks, l) ? '' : 'disabled'} ${on ? 'aria-pressed="true"' : ''}>${l}</button>`; }).join('')}</div>`).join('');
// Typing: letters that already show everywhere are dim. They can't be hidden anywhere, so tapping one just does nothing.
export const typeKeysHTML = (picks) => { const s = shown(picks); return ROWS.map((r, k) => `<div>${[...r].map((l) => `<button data-l="${l}" class="${s.has(l) ? 'used' : ''}">${l}</button>`).join('')}${k === 2 ? '<button class="del" data-l="del" aria-label="Erase">⌫</button>' : ''}</div>`).join(''); };
// The four places for your letters
export function rackHTML(picks) {
  const c = [...picks].filter((l) => !isVowel(l)), v = [...picks].filter(isVowel), slot = (l, vow) => `<span class="slot ${vow ? 'vow' : ''} ${l ? 'has' : ''}">${l || ''}</span>`;
  return `<span class="given" aria-label="${[...GIVEN].join(' ')} are showing">${GIVEN}</span><b>+</b>${[0, 1, 2].map((i) => slot(c[i], false)).join('')}${slot(v[0], true)}`;
}
export function pickText(picks) {
  const c = NEED.c - count(picks, false), v = NEED.v - count(picks, true);
  return !c && !v ? 'Ready? Show your letters!' : `Pick ${[c ? `${c} consonant${c > 1 ? 's' : ''}` : '', v ? '1 vowel' : ''].filter(Boolean).join(' and ')}`;
}
// The biggest tiles that fit without scrolling
export function fitTiles(p, board, paper, top = 60) {
  const long = Math.max(...p.words.map((w) => w.length)); let s = Math.min(top, Math.floor(board.clientWidth / long) - 3); const low = Math.min(s, 20);
  for (; s > low; s--) { board.style.setProperty('--s', `${s}px`); if (paper.scrollHeight <= paper.clientHeight) break; }
  board.style.setProperty('--s', `${s}px`);
}
// 🎓 The practice puzzle: which letters to pick, then which to type
export const PRACTICE = '1:BIRTHDAY CAKE';
export const LESSON_PICK = [
  ['C', 'Pick a consonant', '<p>You get <b>3 consonants</b>. Good ones show up in lots of words. Tap <b>C</b>.</p>'],
  ['H', 'Another one', '<p><b>H</b> often comes after T, like in <b>TH</b>.</p>'],
  ['D', 'One more', '<p>The last consonant: tap <b>D</b>.</p>'],
  ['A', 'Now a vowel', '<p>You get <b>1 vowel</b>: A, I, O or U. E is showing already. Tap <b>A</b>.</p>'],
];
export const LESSON_TYPE = [
  ['B', 'You know it!', '<p>It’s a food, and it goes “<b>_ _ RTHDA _</b>”. <b>BIRTHDAY CAKE!</b> Type the missing letters. First, <b>B</b>.</p>'],
  ['I', 'Keep typing', '<p>It jumps to the next empty space by itself. Type <b>I</b>.</p>'],
  ['Y', 'Skip what’s showing', '<p>The letters that show are skipped, so next is <b>Y</b>.</p>'],
  ['K', 'Last one!', '<p>CA<b>K</b>E. Type <b>K</b>!</p>'],
];
