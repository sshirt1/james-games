// What goes into the 📄 PDFs, how it's shared out over pages, and the file itself. Run: node doodle-telephone/test/pdf.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { drawingsOf, partsOf, layout, pdfOf } from '../pdf.js';
const E = createRequire(import.meta.url)('../engine.js');
const name = (k) => ['Ann', 'Ben', 'Cat', 'Dan'][k] ?? `P${k}`;
const word = (seat, text) => ({ kind: 'word', seat, text }), draw = (seat, id) => ({ kind: 'draw', seat, pic: id }), guess = (seat, text) => ({ kind: 'guess', seat, text });
const skip = (pg) => ({ kind: pg.kind, seat: pg.seat, skip: true });

const A = { owner: 0, pages: [word(0, 'cat'), draw(0, '0.1'), guess(1, 'dog'), draw(2, '0.3'), guess(3, 'dog')], res: { match: { 2: false, 4: true }, favs: { 3: 2 } } };
assert.deepEqual(drawingsOf(E, A), [
  { seat: 0, page: 1, pic: '0.1', word: 'cat', favs: 0, guesses: [{ seat: 1, text: 'dog', ok: false }] },
  { seat: 2, page: 3, pic: '0.3', word: 'dog', favs: 2, guesses: [{ seat: 3, text: 'dog', ok: true }] }]);
// the 2nd drawing was skipped: both guesses were about the first one
const B = { owner: 1, pages: [word(1, 'sun'), draw(1, '1.1'), guess(2, 'egg'), skip(draw(3)), guess(0, 'sun')], res: null };
assert.deepEqual(drawingsOf(E, B).map((d) => [d.word, d.guesses.map((g) => g.text)]), [['sun', ['egg', 'sun']]]);
// the guess was skipped: the next person drew the start word again; and the last guess was skipped too
const C = { owner: 2, pages: [word(2, 'boat'), draw(2, '2.1'), skip(guess(3)), draw(0, '2.3'), skip(guess(1))], res: null };
assert.deepEqual(drawingsOf(E, C).map((d) => [d.word, d.guesses.length]), [['boat', 0], ['boat', 0]]);

// just one player's drawings, in the order they made them
const mine = partsOf(E, [C, A, B], name, 0);
assert.equal(mine.length, 1); assert.match(mine[0].title, /Ann’s drawings/);
assert.deepEqual(mine[0].items.map((d) => [d.pic, d.word, d.from]), [['0.1', 'cat', 'Ann'], ['2.3', 'boat', 'Cat']]);
assert.deepEqual(partsOf(E, [B], name, 3), [], 'nothing to export for someone whose drawing was skipped');
assert.equal(partsOf(E, [A, B, C], name).length, 3);

// real games of every size: every drawing and guess is there once, and nothing runs off a page
for (let n = 3; n <= 16; n++) {
  const S = E.newGame({ players: Array.from({ length: n }, (_, k) => ({ name: `P${k}` })), words: {} }, n);
  while (E.working(S)) {
    for (const k of S.ring) {
      if (S.phase === 'word') E.pickWord(S, k, 0);
      else if (S.phase === 'draw') E.drawDone(S, k, [{ c: '#212529', w: 5, p: [1, 1, 9, 9] }]);
      else E.guessDone(S, k, `guess ${k}`);
    }
    E.endRound(S);
  }
  const chains = S.chains.map((ch, c) => ({ owner: ch.owner, res: null, pages: ch.pages.map((pg, j) => (pg.kind === 'draw' ? { ...pg, pic: E.picId(c, j) } : pg)) }));
  const parts = partsOf(E, chains, name), items = parts.flatMap((p) => p.items), pages = layout(parts);
  assert.equal(new Set(items.map((d) => d.pic)).size, Object.keys(S.pics).length);
  assert.ok(items.every((d) => d.guesses.length === 1 && d.word));
  assert.equal(pages.flat().filter((b) => b.item).length, items.length);
  assert.ok(pages.every((p) => p.length && p.every((b) => !b.item || b.y + 46 + 480 + 10 + 66 <= 1524)), 'fits on the page');
  assert.ok(pages.every((p) => !p.at(-1).head), 'no title alone at the bottom of a page');
  for (let k = 0; k < n; k++) assert.equal(partsOf(E, chains, name, k)[0].items.length, S.nRounds / 2);
}

// the file: every object is where the table at the end says it is
const file = Buffer.from(pdfOf([{ bytes: new Uint8Array([255, 216, 1, 2]), w: 10, h: 20 }, { bytes: new Uint8Array([255, 216, 3]), w: 10, h: 20 }], 'Zoë’s 🎨'));
const txt = file.toString('latin1');
const xref = Number(/startxref\n(\d+)/.exec(txt)[1]);
assert.equal(txt.slice(xref, xref + 4), 'xref');
[...txt.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].forEach((m, i) => assert.ok(txt.startsWith(`${i + 1} 0 obj`, Number(m[1]))));
assert.match(txt, /\/Count 2/);
console.log('pdf checks passed');
