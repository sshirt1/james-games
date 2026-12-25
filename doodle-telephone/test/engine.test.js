// Rules checks: node doodle-telephone/test/engine.test.js
const E = require('../engine.js');
const WORDS = require('../words.js');
const assert = require('assert');
const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i }));
let ok = 0; const t = (name, f) => { f(); ok++; console.log('✓', name); };
const opts = (o) => ({ words: WORDS, level: 'mix', ...o });
const ink = [{ c: '#212529', w: 12, p: [10, 10, 50, 50] }];

// Plays every round: each start word is picked (choice 0), each drawing has ink, each guess is guessFor(seat, prompt).
function playAll(S, guessFor = (k, word) => word) {
  for (const k of S.ring) assert.equal(E.pickWord(S, k, 0), null);
  assert.equal(E.endRound(S), null);
  while (E.working(S)) {
    for (const k of S.ring) {
      const w = S.work[k];
      if (S.phase === 'draw') { S.cur[k] = ink; assert.equal(E.drawDone(S, k), null); }
      else {
        const pr = E.promptFor(S, w.chain, S.round);
        const word = E.promptFor(S, w.chain, pr.page).text;   // what that drawing was meant to be
        assert.equal(E.guessDone(S, k, guessFor(k, word)), null);
      }
    }
    assert.equal(E.waitingFor(S).length, 0);
    E.endRound(S);
  }
}
// Shows every chain to the end (the host taps ▶), returning each chain's result.
function showAll(S, each = () => {}) {
  while (S.phase === 'reveal') { each(S); E.skip(S); }
}

t('needs 3 players', () => {
  assert.throws(() => E.newGame(opts({ players: P(2) })), /3 players/);
});

t('word lists are clean, big and kid-sized', () => {
  let total = 0; const seen = new Set();
  for (const l of ['easy', 'medium', 'hard']) {
    assert.ok(WORDS[l].length > 150, l);
    total += WORDS[l].length;
    for (const { w, kind } of WORDS[l]) {
      assert.match(w, /^[a-z]+( [a-z]+)*$/, w);
      assert.ok(w.length <= 36, w);
      assert.ok(kind, w);
      assert.ok(!seen.has(w), 'twice: ' + w); seen.add(w);
    }
  }
  assert.ok(total >= 600, `only ${total} words`);
});

t('forgiving check: capitals, a/the, plurals, spaces and one typo are fine', () => {
  assert.ok(E.same('ice cream', 'Ice-Cream!'));
  assert.ok(E.same('ice cream', 'icecream'));
  assert.ok(E.same('a dog on a skateboard', 'Dog on skateboards'));
  assert.ok(E.same('the bunny', 'bunnies'));
  assert.ok(E.same('elephant', 'elephent'));      // one letter changed
  assert.ok(E.same('elephant', 'elephnat'));      // swapped
  assert.ok(!E.same('elephant', 'elefnat'));      // two off
  assert.ok(!E.same('cat', 'bat'));               // short words must be exact
  assert.ok(!E.same('cat', ''));
  assert.ok(!E.same('dog', 'puppy'));
});

t('even players: you draw your own word first; every chain ends on a guess', () => {
  const S = E.newGame(opts({ players: P(4) }), 3);
  assert.equal(S.ownerDraws, true);
  assert.equal(S.nRounds, 4);
  assert.equal(S.phase, 'word');
  for (const k of S.ring) assert.equal(S.work[k].choices.length, 3);
  playAll(S);
  assert.equal(S.phase, 'reveal');
  S.chains.forEach((ch, c) => {
    assert.deepEqual(ch.pages.map((p) => p.kind), ['word', 'draw', 'guess', 'draw', 'guess']);
    assert.equal(ch.pages[0].seat, ch.owner);
    assert.equal(ch.pages[1].seat, ch.owner, 'the owner draws first');
    // Everyone has exactly one page after the word, in the passing order.
    const p = S.ring.indexOf(ch.owner);
    assert.deepEqual(ch.pages.slice(1).map((pg) => pg.seat), [0, 1, 2, 3].map((i) => S.ring[(p + S.hops[i]) % 4]));
  });
});

t('mixed order: every chain meets everyone once, and you hardly ever follow the same person twice', () => {
  for (let n = 3; n <= 16; n++) for (let seed = 1; seed <= 40; seed++) {
    const S = E.newGame(opts({ players: P(n) }), seed), first = S.ownerDraws ? 1 : 0, rows = S.chains.map(() => []);
    for (let r = first; r <= S.nRounds; r++) for (const k of S.ring) rows[E.chainFor(S, k, r)].push(k);
    const all = P(n).map((_, k) => k), after = {};
    rows.forEach((row, c) => {
      assert.equal(row[0], S.chains[c].owner);
      assert.deepEqual(row.slice().sort((a, b) => a - b), all, 'everyone once in a chain');
      row.slice(1).forEach((k, j) => { const key = row[j] + '>' + k; after[key] = (after[key] || 0) + 1; });
    });
    for (let j = 0; j < n; j++) assert.deepEqual(rows.map((row) => row[j]).sort((a, b) => a - b), all, 'a different spot in each chain');
    const twice = Object.values(after).filter((x) => x > 1);
    if (n === 3) continue;   // only two orders exist, both go round
    assert.ok(twice.every((x) => x === 2), `n=${n}`);
    assert.equal(twice.length, n % 2 ? n : 0, `n=${n} seed=${seed}`);
  }
});

t('a game saved before the mixed order still goes round in a circle', () => {
  const S = E.newGame(opts({ players: P(5) }), 9); delete S.hops;
  for (let r = 0; r <= 4; r++) S.ring.forEach((k, p) => assert.equal(E.chainFor(S, k, r), (p - r + 5) % 5));
});

t('odd players: you only pick the word; the next person draws it', () => {
  const S = E.newGame(opts({ players: P(5) }), 4);
  assert.equal(S.ownerDraws, false);
  assert.equal(S.nRounds, 4);
  playAll(S);
  S.chains.forEach((ch) => {
    assert.deepEqual(ch.pages.map((p) => p.kind), ['word', 'draw', 'guess', 'draw', 'guess']);
    const p = S.ring.indexOf(ch.owner);
    assert.deepEqual(ch.pages.slice(1).map((pg) => pg.seat), [1, 2, 3, 4].map((i) => S.ring[(p + S.hops[i]) % 5]));
    assert.ok(!ch.pages.slice(1).some((pg) => pg.seat === ch.owner), 'the owner does not draw or guess on their own chain');
  });
});

t('three players: word, drawing, guess', () => {
  const S = E.newGame(opts({ players: P(3) }), 5);
  assert.equal(S.nRounds, 2);
  playAll(S);
  for (const ch of S.chains) assert.deepEqual(ch.pages.map((p) => p.kind), ['word', 'draw', 'guess']);
});

t('everyone works on a different chain each round', () => {
  for (const n of [3, 4, 6, 7, 16]) {
    const S = E.newGame(opts({ players: P(n) }), n);
    for (let r = 0; r <= S.nRounds; r++) {
      const chains = S.ring.map((k) => E.chainFor(S, k, r));
      assert.equal(new Set(chains).size, n, `round ${r} with ${n}`);
    }
  }
});

t('start words: pick, write your own, new words, and the host’s choice of which', () => {
  const S = E.newGame(opts({ players: P(3), start: 'both' }), 6);
  const [a, b, c] = S.ring;
  const first = S.work[a].choices.slice();
  assert.equal(new Set(first).size, 3);
  assert.equal(E.reroll(S, a), null);
  assert.notDeepEqual(S.work[a].choices, first);
  for (let i = 1; i < E.REROLLS; i++) E.reroll(S, a);
  assert.match(E.reroll(S, a), /No more/);
  assert.equal(E.pickWord(S, a, 1), null);
  assert.match(E.writeWord(S, b, '   '), /Write/);
  assert.equal(E.writeWord(S, b, '  My  cat  Fluffy '), null);
  assert.equal(S.work[b].text, 'My cat Fluffy');
  assert.equal(E.undoDone(S, b), null);
  assert.equal(S.work[b].done, false);
  E.setDraft(S, b, 'a purple cow');
  E.setDraft(S, c, '');
  E.endRound(S);                                // time's up
  const word = (k) => S.chains[E.chainFor(S, k, 0)].pages[0];
  assert.equal(word(b).text, 'a purple cow');   // what they had typed
  assert.equal(word(c).how, 'auto');            // nothing: one of their choices
  assert.equal(word(c).text, S.chains[E.chainFor(S, c, 0)].pages[0].text);

  const W = E.newGame(opts({ players: P(3), start: 'write' }), 7);
  assert.equal(W.work[W.ring[0]].choices, undefined);
  assert.match(E.pickWord(W, W.ring[0], 0), /Write your own/);
  const K = E.newGame(opts({ players: P(3), start: 'pick' }), 8);
  assert.match(E.writeWord(K, K.ring[0], 'anything'), /Pick/);
});

t('the 3 choices are different kinds and not used twice', () => {
  const S = E.newGame(opts({ players: P(16), level: 'easy' }), 9);
  const all = S.ring.flatMap((k) => S.work[k].choices);
  assert.equal(new Set(all).size, all.length);
  const kind = Object.fromEntries(WORDS.easy.map((x) => [x.w, x.kind]));
  for (const k of S.ring) assert.equal(new Set(S.work[k].choices.map((w) => kind[w])).size, 3);
});

t('a page nobody did is skipped, and the next person works from the newest real page', () => {
  const S = E.newGame(opts({ players: P(4) }), 10);
  for (const k of S.ring) E.pickWord(S, k, 0);
  E.endRound(S);
  // Round 1 (drawing): ring[0] draws nothing.
  for (const k of S.ring) { if (k !== S.ring[0]) { S.cur[k] = ink; E.drawDone(S, k); } }
  E.endRound(S);
  const c = E.chainFor(S, S.ring[0], 1);
  assert.equal(S.chains[c].pages[1].skip, true);
  // Round 2 (guess): whoever has chain c has no drawing to guess.
  const g = S.ring.find((k) => S.work[k].chain === c);
  assert.equal(E.promptFor(S, c, 2), null);
  E.guessDone(S, g, 'anything at all');
  E.endRound(S);                                     // the others typed nothing: skipped
  // Round 3 (drawing): chain c's next drawer draws the newest text (that guess).
  assert.equal(E.promptFor(S, c, 3).text, 'anything at all');
  const other = (c + 1) % 4;
  assert.equal(S.chains[other].pages[2].skip, true);
  assert.equal(E.promptFor(S, other, 3).text, S.chains[other].pages[0].text);   // back to the start word
});

t('the show: owner taps through, checks, favorites and points', () => {
  const S = E.newGame(opts({ players: P(4) }), 11);
  playAll(S);                                         // everyone guesses exactly right
  const R = S.rev, ch = S.chains[0], owner = ch.owner;
  assert.equal(R.c, 0); assert.equal(R.step, 0);
  const notOwner = S.ring.find((k) => k !== owner);
  assert.match(E.next(S, notOwner), /owner/);
  for (let i = 1; i <= S.nRounds; i++) assert.equal(E.next(S, owner), null);
  assert.deepEqual(Object.keys(R.checks), ['2:match', '4:match']);
  assert.equal(R.stage, 'steps');
  assert.equal(E.verdict(S, '2:match'), true);
  assert.equal(E.next(S, owner), null);               // straight on to the favorites
  assert.equal(S.rev.stage, 'fav');
  assert.match(E.judge(S, owner, '4:match', false), /Not now/);
  // Favorites: not your own drawing.
  const d1 = ch.pages[1].seat, d3 = ch.pages[3].seat;
  assert.match(E.fav(S, d1, 1), /someone else/);
  assert.equal(E.fav(S, d3, 1), null);
  // Favorites count here, so the show waits for everyone's vote (the host can go on).
  assert.match(E.next(S, owner), /Everyone picks/);
  assert.match(E.next(S, 0, true), /Everyone picks/);
  assert.equal(E.fav(S, d1, 3), null);                // (with 4 players the owner drew page 1)
  const [a, b] = E.favWaiting(S);
  S.players[a].away = true;                           // away or taken out: not waited for
  E.removePlayer(S, b);
  assert.deepEqual(E.favWaiting(S), []);
  S.players[a].away = false; E.bringBack(S, b);
  assert.equal(E.favWaiting(S).length, 2);
  E.fav(S, a, 1); E.fav(S, b, 1);
  E.next(S, owner);
  assert.equal(S.rev.stage, 'sum');
  const res = ch.res;
  assert.equal(res.perfect, true);
  assert.equal(res.home, true);
  assert.deepEqual(res.match, { 2: true, 4: true });
  // Points: 2 matches (+1 guesser +1 artist each), 4 favorites, perfect: everyone +2.
  const expect = Object.fromEntries(S.ring.map((k) => [k, 2]));
  for (const j of [2, 4]) { expect[ch.pages[j].seat] += 1; expect[ch.pages[j - 1].seat] += 1; }
  expect[d1] += 3; expect[d3] += 1;
  assert.deepEqual(Object.fromEntries(S.ring.map((k) => [k, S.players[k].score])), expect);
  assert.equal(S.players[owner].stats.homes, 1);
  assert.equal(S.players[d1].stats.favs + S.players[d3].stats.favs, 4);
  E.next(S, owner);
  assert.equal(S.rev.c, 1);
  showAll(S);
  assert.equal(S.phase, 'over');
  assert.ok(S.winners.length >= 1);
  for (const k of S.ring) assert.equal(S.players[k].stats.perfect, 4);
});

t('points the host turned off don’t count; no points at all means no winner', () => {
  const S = E.newGame(opts({ players: P(3), score: { match: false, home: true, fav: false, team: true } }), 12);
  playAll(S);
  showAll(S);
  for (const k of S.ring) assert.equal(S.players[k].score, 6);   // 3 perfect chains; coming home scores nothing
  for (const k of S.ring) assert.equal(S.players[k].stats.homes, 1);   // (but it still counts for the medals)
  const L = E.newGame(opts({ players: P(3), score: { match: false, fav: false, team: false } }), 13);
  playAll(L);
  showAll(L);
  assert.deepEqual(L.winners, []);
  for (const k of L.ring) assert.equal(L.players[k].score, 0);
  assert.ok(L.players.some((p) => p.stats.matches > 0), 'stats still count');
});

t('a wrong guess: no match, not perfect, and the host can change the computer’s check', () => {
  const S = E.newGame(opts({ players: P(3) }), 14);
  playAll(S, () => 'zzz nothing like it');
  E.next(S, 0, true); E.next(S, 0, true);            // show the drawing and the guess
  assert.equal(E.verdict(S, '2:match'), false);
  const owner = S.chains[0].owner;
  const someone = S.ring.find((k) => k !== owner && k !== 0);
  if (someone != null) assert.match(E.judge(S, someone, '2:match', true), /host or the chain/);
  assert.equal(E.judge(S, owner, '2:match', true), null);   // "that counts!"
  assert.equal(E.verdict(S, '2:match'), true);
  E.next(S, 0, true); E.skip(S);   // favorites, points
  assert.equal(S.chains[0].res.match[2], true);
});

t('a chain that goes off track but ends on its start word is perfect; one that ends elsewhere, or has a skipped page, is not', () => {
  for (const [last, skipped, perfect] of [['Snowman', false, true], ['igloo', false, false], ['snowman', true, false]]) {
    const S = E.newGame(opts({ players: P(4), start: 'write', score: { match: false, fav: false, team: true } }), 21);
    for (const k of S.ring) E.writeWord(S, k, 'snowman');
    E.endRound(S);
    for (const g of ['ghost', last]) {
      for (const k of S.ring) if (!(skipped && g === last)) S.cur[k] = [{ c: '#212529', w: 5, p: [1, 1, 9, 9] }];
      E.endRound(S);
      for (const k of S.ring) E.guessDone(S, k, g);
      E.endRound(S);
    }
    showAll(S);
    for (const ch of S.chains) { assert.equal(ch.res.match[2], false, 'ghost was a wrong guess'); assert.equal(ch.res.perfect, perfect, `${last} ${skipped}`); }
    for (const k of S.ring) { assert.equal(S.players[k].stats.perfect, perfect ? 4 : 0); assert.equal(S.players[k].score, perfect ? 8 : 0); }
  }
});

t('chain owner decides: ▶ waits for ✅ or ❌ (the host can go on)', () => {
  const S = E.newGame(opts({ players: P(3), judge: 'owner' }), 15);
  playAll(S);
  const owner = S.chains[0].owner;
  E.next(S, owner); E.next(S, owner);
  assert.equal(E.verdict(S, '2:match'), null);
  assert.match(E.next(S, owner), /first/);
  const other = S.ring.find((k) => k !== owner && k !== 0);
  if (other != null) assert.match(E.judge(S, other, '2:match', true), /owner decides/);
  assert.equal(E.judge(S, owner, '2:match', false), null);
  assert.equal(E.verdict(S, '2:match'), false);
  assert.equal(E.next(S, owner), null);
  assert.equal(S.rev.stage, 'fav');
  E.skip(S);
  assert.equal(S.chains[0].res.match[2], false);
  assert.equal(S.chains[0].res.home, true);
});

t('a game paused on the old “back home?” screen goes on, and its old check is ignored', () => {
  const S = E.newGame(opts({ players: P(3) }), 16);
  playAll(S);
  E.next(S, 0, true); E.next(S, 0, true);
  S.rev.checks['2:home'] = { auto: true, against: 'x', owner: null, flip: null, votes: {} };
  S.rev.stage = 'home';
  assert.equal(E.next(S, 0, true), null);
  assert.equal(S.rev.stage, 'fav');
  E.skip(S);
  assert.deepEqual(S.chains[0].res.match, { 2: true });
});

t('everyone votes: most votes wins, a tie goes by the computer', () => {
  const S = E.newGame(opts({ players: P(5), judge: 'vote' }), 16);
  playAll(S);
  for (let i = 0; i < 2; i++) E.next(S, 0, true);
  assert.equal(E.verdict(S, '2:match'), true);         // no votes: the computer says it matches
  E.judge(S, 1, '2:match', false); E.judge(S, 2, '2:match', false); E.judge(S, 3, '2:match', true);
  assert.equal(E.verdict(S, '2:match'), false);
  E.judge(S, 1, '2:match', false);                     // tap again: vote taken back (1 to 1)
  assert.equal(E.verdict(S, '2:match'), true);
});

t('taking someone out: not waited for, their pages are skipped, back in later', () => {
  const S = E.newGame(opts({ players: P(4) }), 17);
  const k = S.ring[2];
  assert.equal(E.removePlayer(S, k), null);
  assert.ok(!E.waitingFor(S).includes(k));
  for (const j of S.ring) if (j !== k) E.pickWord(S, j, 0);
  assert.equal(E.waitingFor(S).length, 0);
  E.endRound(S);
  assert.equal(S.chains[E.chainFor(S, k, 0)].pages[0].how, 'auto');   // their chain still starts
  for (const j of S.ring) if (j !== k) { S.cur[j] = ink; E.drawDone(S, j); }
  E.endRound(S);
  assert.equal(S.chains[E.chainFor(S, k, 1)].pages[1].skip, true);
  assert.equal(E.bringBack(S, k), null);
  assert.ok(E.waitingFor(S).includes(k));
});

t('late joiners watch this game', () => {
  const S = E.newGame(opts({ players: P(3) }), 18);
  const k = E.addWatcher(S, { name: 'Late' });
  assert.equal(S.players[k].watch, true);
  assert.ok(!S.ring.includes(k));
  assert.ok(!E.waitingFor(S).includes(k));
  assert.match(E.pickWord(S, k, 0), /not playing/);
});

t('16 players, all the way round', () => {
  const S = E.newGame(opts({ players: P(16) }), 19);
  assert.equal(S.nRounds, 16);
  playAll(S);
  showAll(S, (S) => { if (S.rev.stage === 'fav') E.fav(S, S.chains[S.rev.c].pages[1].seat === 0 ? 1 : 0, 1); });
  assert.equal(S.phase, 'over');
  assert.equal(S.chains.length, 16);
  for (const ch of S.chains) assert.equal(ch.pages.length, 17);
});

t('short prompts: no long start words, typed words and guesses 4 words at most', () => {
  const size = (w) => w.split(' ').filter((x) => !['a', 'an', 'the'].includes(x)).length;
  for (const x of WORDS.easy) assert.ok(size(x.w) <= 2 && !/^(a|an|the) /.test(x.w), x.w);
  for (const x of [...WORDS.medium, ...WORDS.hard]) assert.ok(size(x.w) <= 3 && !/^(a|an|the) /.test(x.w), x.w);
  const S = E.newGame(opts({ players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], start: 'both' }));
  assert.equal(E.writeWord(S, S.ring[0], 'a big dog eating a pizza'), 'Keep it short: 4 words at most.');
  assert.equal(E.writeWord(S, S.ring[0], 'a big dog eating'), null);
});

t('words the players saw lately come last', () => {
  const avoid = {};
  for (const x of WORDS.easy.slice(0, 200)) avoid[x.w] = Date.now() - 1000;
  for (let i = 0; i < 50; i++) {
    const S = E.newGame(opts({ level: 'easy', avoid, players: Array.from({ length: 6 }, (_, k) => ({ name: 'P' + k })) }));
    for (const w of Object.values(S.work)) for (const c of w.choices) assert.ok(!avoid[c], c);
  }
});

console.log(`\n${ok} checks passed`);
