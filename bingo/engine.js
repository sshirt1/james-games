// Bingo rules: cards, win patterns and checking. No screen or network code here (game.js has that),
// so `node bingo/test/engine.test.js` can test it.
//
// A card is made from a seed, so it never has to be sent anywhere: the host (and the backup host) build every
// player's cards from the round's seed and the player's id, and can see who has bingo before they do.
// A square holds a "ref": column * 100 + the item's place in that column's list (-1 is the free space).
import { THEMES, parseItem } from './themes.js';

// ---------------------------------------------------------------- seeded random numbers
export function hash(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}
export function rng(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : hash(String(seed));
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(list, rand) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------------------------------------------------------------- themes
export const FREE = -1;
export const themeById = (id) => THEMES.find((t) => t.id === id) || null;

// A custom theme (typed in by the host, or read from a spreadsheet) is checked and tidied before use.
// Returns { theme, notes } or { error }. `notes` says what was changed (repeats, shortened text…).
// An item can start with an emoji ("🍕 Pizza"): the emoji is shown above the text on the card.
const EMOJI_LEAD = /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\uFE0F|\u20E3|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*)\s*/u;
export const MAX_ITEMS = 60, MAX_TEXT = 60, MAX_HEAD = 30;
export function splitEmoji(text) {
  const t = String(text ?? '').trim(), m = t.match(EMOJI_LEAD);
  return m && m[0].length < t.length ? { emoji: m[1], text: t.slice(m[0].length).trim() } : { emoji: '', text: t };
}
export function cleanCustom(raw) {
  const cols = Array.isArray(raw?.cols) ? raw.cols.slice(0, 5) : [];
  if (cols.length !== 5) return { error: 'A theme needs 5 columns.' };
  const COLORS = ['#1c7ed6', '#e03131', '#2f9e44', '#f08c00', '#7048e8'];
  const out = [], notes = [];
  for (let c = 0; c < 5; c++) {
    const rawName = String(cols[c].name || '').trim();
    const name = rawName.slice(0, MAX_HEAD) || `Column ${c + 1}`;
    if (rawName.length > MAX_HEAD) notes.push(`The name “${rawName}” was shortened to “${name}”.`);
    const seen = new Set(), items = [];
    let repeats = 0, long = 0, over = 0;
    for (const line of (Array.isArray(cols[c].items) ? cols[c].items : [])) {
      const { emoji, text } = splitEmoji(String(line).replace(/\|/g, '/'));
      if (!text) continue;
      if (text.length > MAX_TEXT) long++;
      const t = text.slice(0, MAX_TEXT);
      if (seen.has(t.toLowerCase())) { repeats++; continue; }
      if (items.length >= MAX_ITEMS) { over++; continue; }
      seen.add(t.toLowerCase());
      items.push(emoji ? `${t}|${emoji}` : t);
    }
    if (items.length < 5) return { error: `“${name}” needs at least 5 items (it has ${items.length}).` };
    if (repeats) notes.push(`“${name}”: ${repeats} repeat${repeats > 1 ? 's' : ''} left out.`);
    if (long) notes.push(`“${name}”: ${long} long item${long > 1 ? 's' : ''} shortened to ${MAX_TEXT} letters.`);
    if (over) notes.push(`“${name}”: only the first ${MAX_ITEMS} items are used (${over} left out).`);
    out.push({ name, emoji: String(cols[c].emoji || '').trim().slice(0, 8) || ['🔵', '🔴', '🟢', '🟠', '🟣'][c], color: COLORS[c], items });
  }
  return { theme: { id: 'custom', name: String(raw.name || '').trim().slice(0, 30) || 'My theme', emoji: '✏️', custom: true, cols: out }, notes };
}

// A board from a spreadsheet: row 1 has the 5 column names (A to E), and each column's items go down
// underneath. Returns { theme, notes } , { error } or { empty: true } for an empty sheet.
export function customFromRows(name, rows) {
  const cell = (r, c) => String(rows[r]?.[c] ?? '').trim();
  if (!rows.some((r) => (r || []).some((x) => String(x ?? '').trim()))) return { empty: true };
  const head = [0, 1, 2, 3, 4].map((c) => cell(0, c));
  const found = head.filter(Boolean).length;
  if (found < 5) {
    const missing = head.map((h, c) => (h ? '' : 'ABCDE'[c])).filter(Boolean).join(', ');
    return { error: `Row 1 needs 5 column names, in cells A1 to E1. Missing: ${missing}.` };
  }
  const extra = (rows[0] || []).slice(5).filter((x) => String(x ?? '').trim()).length;
  const cols = head.map((h, c) => {
    const { emoji, text } = splitEmoji(h);
    return { name: text, emoji, items: rows.slice(1).map((r) => String(r?.[c] ?? '')) };
  });
  const res = cleanCustom({ name, cols });
  if (res.error) return res;
  if (extra) res.notes.unshift(`Only columns A to E are used: ${extra} more column${extra > 1 ? 's were' : ' was'} left out.`);
  return res;
}
// The items of a saved custom theme, as the host would type them ("🍕 Pizza").
export const itemLine = (s) => { const [t, e] = String(s).split('|'); return e ? `${e} ${t}` : t; };

const parsed = new WeakMap();
function cols(theme) {
  let p = parsed.get(theme);
  if (!p) { p = theme.cols.map((c) => c.items.map(parseItem)); parsed.set(theme, p); }
  return p;
}
export const item = (theme, ref) => (ref === FREE ? null : cols(theme)[Math.floor(ref / 100)]?.[ref % 100] || null);
export const colOf = (ref) => Math.floor(ref / 100);

// What the caller shows and says for a ref.
export function callText(theme, ref) {
  const it = item(theme, ref), col = theme.cols[colOf(ref)];
  if (!it) return '?';
  if (theme.numbers) return `${col.name} ${it.t}`;
  return `${col.name}: ${it.c || it.t}`;
}
export function sayText(theme, ref) {
  const it = item(theme, ref), col = theme.cols[colOf(ref)];
  if (!it) return '';
  if (theme.numbers) return `${col.name}. ${it.t}`;
  if (it.say) return `${col.name}. ${it.say}`;
  if (it.c) return `${col.name}. ${it.c}`;
  return `${col.name}. ${it.s && !theme.emojiOnly ? it.s + ' ' : ''}${it.t}`;
}

// The items in play this round, per column. With poolSize 15, a column with more items (like the 32 NFL
// teams) uses 15 of them, picked from the round's seed; poolSize 0 uses them all.
export function makePool(theme, seed, poolSize = 15) {
  return theme.cols.map((col, c) => {
    const all = col.items.map((_, i) => c * 100 + i);
    if (!poolSize || all.length <= poolSize) return all;
    return shuffled(all, rng(`${seed}|pool|${c}`)).slice(0, poolSize).sort((a, b) => a - b);
  });
}
export const poolSize = (pool) => pool.reduce((n, p) => n + p.length, 0);

// One card: 25 squares, row by row; square 12 (the middle) is free when `free` is on.
export function makeCard(pool, seed, key, free = true) {
  const cells = new Array(25);
  for (let c = 0; c < 5; c++) {
    const pick = shuffled(pool[c], rng(`${seed}|${key}|${c}`)).slice(0, 5);
    for (let r = 0; r < 5; r++) cells[r * 5 + c] = pick[r] ?? FREE;
  }
  if (free) cells[12] = FREE;
  return cells;
}
// The card keys for a player: "<player id>:<card number>".
export const cardKey = (pid, k) => `${pid}:${k}`;

// ---------------------------------------------------------------- patterns
const bit = (r, c) => 1 << (r * 5 + c);
const ROWS = [0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].reduce((m, c) => m | bit(r, c), 0));
const COLS = [0, 1, 2, 3, 4].map((c) => [0, 1, 2, 3, 4].reduce((m, r) => m | bit(r, c), 0));
const D1 = [0, 1, 2, 3, 4].reduce((m, i) => m | bit(i, i), 0);
const D2 = [0, 1, 2, 3, 4].reduce((m, i) => m | bit(i, 4 - i), 0);
const LINES = [...ROWS, ...COLS, D1, D2];
const ALL = (1 << 25) - 1;
const pairs = (list) => list.flatMap((a, i) => list.slice(i + 1).map((b) => a | b));

export const PATTERNS = [
  { id: 'line', name: 'Line', emoji: '➖', desc: 'Any row, column or diagonal', masks: LINES },
  { id: 'two', name: 'Two lines', emoji: '🟰', desc: 'Any two rows, columns or diagonals', masks: pairs(LINES) },
  { id: 'corners', name: 'Four corners', emoji: '📐', desc: 'All 4 corner squares', masks: [bit(0, 0) | bit(0, 4) | bit(4, 0) | bit(4, 4)] },
  { id: 'x', name: 'Big X', emoji: '❌', desc: 'Both diagonals', masks: [D1 | D2] },
  { id: 'plus', name: 'Plus', emoji: '➕', desc: 'The middle row and the middle column', masks: [ROWS[2] | COLS[2]] },
  { id: 'frame', name: 'Picture frame', emoji: '🖼️', desc: 'All the squares around the edge', masks: [ROWS[0] | ROWS[4] | COLS[0] | COLS[4]] },
  { id: 'stamp', name: 'Postage stamp', emoji: '📮', desc: 'A 2 × 2 block in any corner', masks: [[0, 0], [0, 3], [3, 0], [3, 3]].map(([r, c]) => bit(r, c) | bit(r, c + 1) | bit(r + 1, c) | bit(r + 1, c + 1)) },
  { id: 't', name: 'Letter T', emoji: '🇹', desc: 'The top row and the middle column', masks: [ROWS[0] | COLS[2]] },
  { id: 'l', name: 'Letter L', emoji: '🇱', desc: 'The left column and the bottom row', masks: [COLS[0] | ROWS[4]] },
  { id: 'blackout', name: 'Blackout', emoji: '⬛', desc: 'Every square on the card', masks: [ALL] },
];
export const MYSTERY = { id: 'mystery', name: 'Mystery pattern', emoji: '❓', desc: 'A secret pattern. It’s shown when someone wins!' };
export const patternById = (id) => PATTERNS.find((p) => p.id === id) || PATTERNS[0];
// The secret pattern behind "mystery" comes from the round's seed (never line or blackout).
export function mysteryOf(seed) {
  const opts = PATTERNS.filter((p) => !['line', 'blackout'].includes(p.id));
  return opts[Math.floor(rng(`${seed}|mystery`)() * opts.length)].id;
}
export const realPattern = (patternId, seed) => (patternId === 'mystery' ? mysteryOf(seed) : patternId);

// ---------------------------------------------------------------- checking
const pop = (x) => { let n = 0; while (x) { x &= x - 1; n++; } return n; };
export function markMask(cells, called) {
  let m = 0;
  for (let i = 0; i < 25; i++) if (cells[i] === FREE || called.has(cells[i])) m |= 1 << i;
  return m;
}
// How a card is doing: { away: squares still needed for the closest way to win (0 = bingo), mask: that way }.
export function status(cells, called, patternId) {
  const marked = markMask(cells, called);
  let best = { away: 99, mask: 0 };
  for (const m of patternById(patternId).masks) {
    const away = pop(m & ~marked);
    if (away < best.away) best = { away, mask: m };
    if (!away) break;
  }
  return best;
}
// The call (1 = the first call) that completed a card, or 0 if it hasn't won yet.
export function wonAt(cells, calls, patternId) {
  const called = new Set();
  const masks = patternById(patternId).masks;
  let marked = 0;
  for (let i = 0; i < 25; i++) if (cells[i] === FREE) marked |= 1 << i;
  if (masks.some((m) => (m & ~marked) === 0)) return calls.length ? 1 : 0;
  for (let k = 0; k < calls.length; k++) {
    called.add(calls[k]);
    for (let i = 0; i < 25; i++) if (cells[i] === calls[k]) marked |= 1 << i;
    if (masks.some((m) => (m & ~marked) === 0)) return k + 1;
  }
  return 0;
}

// Places: winners who completed (or, when players call bingo, claimed) on the same call share a place.
export function placeFor(winners, onCall) {
  const earlier = new Set(winners.filter((w) => w.at < onCall).map((w) => w.at));
  return earlier.size + 1;
}
export const placesFilled = (winners) => new Set(winners.map((w) => w.pl)).size;
