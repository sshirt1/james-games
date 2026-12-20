// Bingo rules test: node bingo/test/engine.test.js
import assert from 'node:assert/strict';
import * as E from '../engine.js';
import { THEMES } from '../themes.js';

let n = 0;
const t = (name, f) => { f(); n++; console.log('✓', name); };

t('every theme has 5 columns of at least 15 different items', () => {
  for (const th of THEMES) {
    assert.equal(th.cols.length, 5, th.id);
    for (const c of th.cols) {
      assert.ok(c.items.length >= 15, `${th.id} ${c.name} has ${c.items.length}`);
      const texts = c.items.map((s) => E.item(th, th.cols.indexOf(c) * 100 + c.items.indexOf(s)).t.toLowerCase());
      assert.equal(new Set(texts).size, texts.length, `${th.id} ${c.name} has a repeat`);
      for (const tx of texts) assert.ok(tx.length > 0);
    }
  }
});
t('sports: WNBA has 15 teams, the others more; a 15-team pool picks 15 of each', () => {
  const th = E.themeById('sports');
  assert.deepEqual(th.cols.map((c) => c.items.length), [30, 32, 32, 30, 15]);
  const pool = E.makePool(th, 'abc', 15);
  assert.deepEqual(pool.map((p) => p.length), [15, 15, 15, 15, 15]);
  assert.deepEqual(E.makePool(th, 'abc', 15), pool, 'same seed, same pool');
  assert.equal(E.poolSize(E.makePool(th, 'abc', 0)), 139);
});
t('math facts: the problems give the answers on the card', () => {
  const th = E.themeById('math');
  for (let c = 0; c < 5; c++) for (let i = 0; i < 15; i++) {
    const it = E.item(th, c * 100 + i);
    const v = Function(`return ${it.c.replace('×', '*').replace('÷', '/').replace('−', '-')}`)();
    assert.equal(v, Number(it.t), `${it.c} = ${it.t}`);
  }
});
t('cards: 5 different items per column from that column, free middle, same seed = same card', () => {
  const th = E.themeById('numbers'), pool = E.makePool(th, 's1');
  const a = E.makeCard(pool, 's1', 'p:0'), b = E.makeCard(pool, 's1', 'p:0'), c2 = E.makeCard(pool, 's1', 'p:1');
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c2);
  assert.equal(a[12], E.FREE);
  for (let c = 0; c < 5; c++) {
    const col = [0, 1, 2, 3, 4].map((r) => a[r * 5 + c]).filter((x) => x !== E.FREE);
    assert.equal(new Set(col).size, col.length);
    for (const ref of col) assert.equal(E.colOf(ref), c);
  }
  assert.equal(E.callText(th, a[0]), `B ${E.item(th, a[0]).t}`);
  assert.ok(Number(E.item(th, a[0]).t) <= 15);
  assert.notEqual(E.makeCard(pool, 's1', 'p:0', false)[12], E.FREE);
});
t('patterns: line, corners, blackout and how far away', () => {
  const th = E.themeById('numbers'), pool = E.makePool(th, 's2'), card = E.makeCard(pool, 's2', 'x:0');
  const row = [10, 11, 13, 14].map((i) => card[i]);      // the middle row (with the free middle)
  assert.equal(E.status(card, new Set(row.slice(0, 3)), 'line').away, 1);
  assert.equal(E.status(card, new Set(row), 'line').away, 0);
  assert.equal(E.wonAt(card, [999, ...row], 'line'), 5);
  assert.equal(E.wonAt(card, row.slice(0, 3), 'line'), 0);
  const corners = [0, 4, 20, 24].map((i) => card[i]);
  assert.equal(E.wonAt(card, corners, 'corners'), 4);
  assert.equal(E.wonAt(card, corners, 'blackout'), 0);
  assert.equal(E.wonAt(card, card.filter((x) => x !== E.FREE), 'blackout'), 24);
  assert.equal(E.PATTERNS.find((p) => p.id === 'two').masks.length, 66);
  for (const p of E.PATTERNS) for (const m of p.masks) assert.ok(m > 0 && m < 1 << 25);
});
t('mystery pattern comes from the seed and is never line or blackout', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) { const id = E.mysteryOf('seed' + i); seen.add(id); assert.ok(!['line', 'blackout'].includes(id)); }
  assert.ok(seen.size >= 6);
  assert.equal(E.mysteryOf('same'), E.mysteryOf('same'));
});
t('places: same call shares a place', () => {
  const w = [];
  w.push({ at: 10, pl: E.placeFor(w, 10) });
  w.push({ at: 10, pl: E.placeFor(w, 10) });
  w.push({ at: 14, pl: E.placeFor(w, 14) });
  assert.deepEqual(w.map((x) => x.pl), [1, 1, 2]);
  assert.equal(E.placesFilled(w), 2);
});
t('custom themes are checked and tidied', () => {
  assert.ok(E.cleanCustom({ cols: [] }).error);
  const cols = [0, 1, 2, 3, 4].map((c) => ({ name: 'C' + c, items: ['a', 'b', 'c', 'd', 'e', 'A', ' ', 'x|y'] }));
  const r = E.cleanCustom({ name: 'Mine', cols });
  assert.ok(r.theme);
  assert.deepEqual(r.theme.cols[0].items, ['a', 'b', 'c', 'd', 'e', 'x/y']);
  const few = E.cleanCustom({ cols: cols.map((c, i) => (i === 2 ? { ...c, items: ['a', 'b'] } : c)) });
  assert.match(few.error, /C2/);
  const pool = E.makePool(r.theme, 'q');
  assert.equal(E.makeCard(pool, 'q', 'k').filter((x) => x !== E.FREE).length, 24);
});
t('spreadsheet rows: headers in row 1, emoji split off, notes, and clear errors', () => {
  assert.deepEqual(E.splitEmoji('🍕 Pizza'), { emoji: '🍕', text: 'Pizza' });
  assert.deepEqual(E.splitEmoji('🇨🇦 Canada'), { emoji: '🇨🇦', text: 'Canada' });
  assert.deepEqual(E.splitEmoji('1st place'), { emoji: '', text: '1st place' });
  const items = (p, k) => Array.from({ length: k }, (_, i) => `${p}${i + 1}`);
  const head = ['🐶 Pets', 'Places', 'Foods', 'Games', 'Colors', 'Extra'];
  const body = Array.from({ length: 16 }, (_, r) => head.map((h, c) => (c === 0 && r === 15 ? 'a1' : `${h[0]}${r + 1}`)));
  const r = E.customFromRows('My board', [head, ...body]);
  assert.ok(!r.error, r.error);
  assert.equal(r.theme.cols[0].name, 'Pets');
  assert.equal(r.theme.cols[0].emoji, '🐶');
  assert.equal(r.theme.cols[0].items.length, 16);
  assert.ok(r.notes.some((x) => /A to E/.test(x)));
  assert.equal(r.theme.cols[1].items.length, 16);
  const dup = E.customFromRows('D', [head.slice(0, 5), ...Array.from({ length: 6 }, () => ['x', ...items('y', 4)]), ...items('z', 6).map((z) => [z, 'a', 'b', 'c', 'd'])]);
  assert.ok(dup.error || dup.notes.length);
  assert.deepEqual(E.customFromRows('E', [[], ['', '']]), { empty: true });
  assert.match(E.customFromRows('F', [['A', '', 'C', 'D', '']]).error, /Missing: B, E/);
  const short = E.customFromRows('G', [head.slice(0, 5), ['1', '2', '3', '4', '5']]);
  assert.ok(short.error);
});
t('a whole numbers game: calling everything gives everyone a blackout', () => {
  const th = E.themeById('numbers'), pool = E.makePool(th, 'g');
  const calls = pool.flat();
  for (let p = 0; p < 50; p++) {
    const card = E.makeCard(pool, 'g', `p${p}:0`);
    const at = E.wonAt(card, calls, 'blackout');
    assert.ok(at >= 24 && at <= 75);
    assert.ok(E.wonAt(card, calls, 'line') <= at);
  }
});
console.log(`\n${n} tests passed.`);
