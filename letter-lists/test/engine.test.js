// Rules checks for Letter Lists: node letter-lists/test/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
const { CATS } = require('../words.js');
let n = 0;
const t = (name, f) => { f(); n++; console.log('✔', name); };

t('every category word is unique-ish and starts with a letter', () => {
  const ids = new Set();
  for (const c of CATS) {
    assert(!ids.has(c.id), 'duplicate id ' + c.id); ids.add(c.id);
    assert(c.words.length >= 20, c.id + ' has few words');
    for (const w of c.words) assert(/^[a-z]/.test(E.norm(w)), `${c.id}: "${w}"`);
  }
});

t('letters with answers in most easy categories', () => {
  for (const c of CATS.filter((x) => x.pack === 'easy')) {
    const covered = E.EASY_LETTERS.filter((l) => E.known(c.id, l).length).length;
    assert(covered >= 12, `${c.id} only covers ${covered} letters`);
  }
});

t('normalising answers', () => {
  assert.strictEqual(E.norm('  The Big  Bear! '), 'big bear');
  assert.strictEqual(E.norm('An apple'), 'apple');
  assert.strictEqual(E.norm('Café'), 'cafe');
  assert.strictEqual(E.norm('A'), 'a');
});

t('lookup: exact, plural, misspelt', () => {
  assert.strictEqual(E.lookup('animals', 'E', 'elephant'), 'Elephant');
  assert.strictEqual(E.lookup('animals', 'E', 'Elephants'), 'Elephant');
  assert.strictEqual(E.lookup('animals', 'E', 'elefant'), 'Elephant');
  assert.strictEqual(E.lookup('animals', 'G', 'girafe'), 'Giraffe');
  assert.strictEqual(E.lookup('animals', 'B', 'the bear'), 'Bear');
  assert.strictEqual(E.lookup('foods', 'P', 'pancakes'), 'Pancake');
  assert.strictEqual(E.lookup('animals', 'C', 'Cat'), 'Cat');
  assert.strictEqual(E.lookup('animals', 'C', 'Cap'), null); // too short to guess
  assert.strictEqual(E.lookup('animals', 'B', 'banana'), null);
});

t('check: blank, wrong letter, known, vote', () => {
  const cat = { id: 'animals', name: 'Animals' };
  assert.strictEqual(E.check(cat, 'B', '').status, 'empty');
  assert.strictEqual(E.check(cat, 'B', 'Cat').status, 'bad');
  assert.strictEqual(E.check(cat, 'B', 'The Bear').status, 'ok');
  assert.strictEqual(E.check(cat, 'B', 'Bandersnatch').status, 'vote');
  assert.strictEqual(E.check({ id: 'c:x', name: 'X', custom: true }, 'B', 'Bear').status, 'vote');
});

t('bonus words', () => {
  assert.strictEqual(E.letterWords('Big Brown Bear', 'B'), 3);
  assert.strictEqual(E.letterWords('Bread and Butter', 'B'), 2);
  assert.strictEqual(E.letterWords('The Bear', 'B'), 1);
});

const cfg = (x = {}) => ({ count: 6, time: 60, allLetters: false, packs: ['easy'], cancel: true, bonus: false, endType: 'rounds', endValue: 2, ...x });
const game = (x, players) => E.newGame({ players: players || [{ name: 'Ann' }, { name: 'Bob' }, { name: 'Cy' }], cfg: cfg(x), seed: 42 });

t('a round: letter, categories, answers hidden by seat', () => {
  const S = game();
  E.startRound(S, 1000);
  assert(E.EASY_LETTERS.includes(S.letter));
  assert.strictEqual(S.cats.length, 6);
  assert.strictEqual(new Set(S.cats.map((c) => c.id)).size, 6);
  assert.strictEqual(S.phase, 'write');
  assert.strictEqual(S.endsAt - S.goAt, 60000);
});

function forceRound(S, letter, catIds) {
  S.letter = letter;
  S.cats = catIds.map((id) => ({ id, name: id }));
  S.answers = S.players.map(() => S.cats.map(() => ''));
  S.done = S.players.map(() => false);
}

t('scoring: same answers cancel; bonus words', () => {
  const S = game({ bonus: true });
  E.startRound(S, 0);
  forceRound(S, 'B', ['animals', 'foods']);
  E.setAnswers(S, 0, ['Bear', 'Banana']);
  E.setAnswers(S, 1, ['bears', 'Big Bagel']);
  E.setAnswers(S, 2, ['Baboon', 'Cake']);
  E.judge(S);
  // "Big Bagel" isn't a known food, so it needs a vote
  assert.strictEqual(S.phase, 'vote');
  assert.deepStrictEqual(E.voteItems(S), [{ p: 1, c: 1 }]);
  assert.deepStrictEqual(E.voters(S, 1), [0, 2]);
  assert(E.vote(S, 1, 1, 1, true)); // can't vote on your own
  assert.strictEqual(E.vote(S, 0, 1, 1, true), null);
  assert(!E.votesDone(S));
  assert.strictEqual(E.vote(S, 2, 1, 1, false), null);
  assert(E.votesDone(S));
  E.finishVotes(S); // 1 yes 1 no: tie counts
  assert.strictEqual(S.phase, 'reveal');
  // Bear & bears cancel; Banana 1; Big Bagel 2 (bonus); Baboon 1; Cake wrong letter
  assert.deepStrictEqual(S.last.roundPts, [1, 2, 1]);
  assert.deepStrictEqual(S.scores, [1, 2, 1]);
  assert(S.last.dup[0][0] && S.last.dup[1][0]);
  // the host flips Cake to good
  assert.strictEqual(E.flip(S, 2, 1), null);
  assert.deepStrictEqual(S.scores, [1, 2, 2]);
});

t('same answers that cancel are 0 right away, with nothing to vote on', () => {
  const setup = (x) => {
    const S = game(x); E.startRound(S, 0);
    S.letter = 'B';
    S.answers[0][0] = 'Bzorgle'; S.answers[1][0] = 'bzorgle'; S.answers[2][0] = 'Bqwert';
    E.judge(S);
    return S;
  };
  const S = setup({});
  assert(E.canceled(S, 0, 0) && E.canceled(S, 1, 0) && !E.canceled(S, 2, 0));
  assert.deepStrictEqual(E.voteItems(S), [{ p: 2, c: 0 }]);
  E.vote(S, 2, 0, 0, 0);   // a 👎 on one of them doesn't give the other its point back
  E.finishVotes(S);
  assert.deepStrictEqual(S.last.pts.map((r) => r[0]), [0, 0, 1]);
  E.setSame(S, 0, 0, 0, 1, false);   // "not the same after all"
  assert(!E.canceled(S, 1, 0));
  assert.strictEqual(S.last.pts[1][0], 1);
  for (const x of [{ cancel: false }, { mode: 'match' }]) {
    const M = setup(x);
    assert(!E.canceled(M, 0, 0));
    assert.strictEqual(E.voteItems(M).length, 3);
    E.finishVotes(M);
    assert.strictEqual(M.last.pts[0][0], 1);
  }
  // the host says one of them doesn't count: the other scores
  const F = setup({});
  E.flip(F, 0, 0); E.finishVotes(F);
  assert.deepStrictEqual(F.last.pts.map((r) => r[0]), [0, 1, 1]);
  // two answers with the wrong letter are just wrong
  const W = game({}); E.startRound(W, 0); W.letter = 'B'; W.answers[0][0] = 'Cat'; W.answers[1][0] = 'Cat'; E.judge(W);
  assert(!E.canceled(W, 0, 0));
});

t('no cancelling when the host turns it off', () => {
  const S = game({ cancel: false });
  E.startRound(S, 0);
  forceRound(S, 'B', ['animals']);
  E.setAnswers(S, 0, ['Bear']); E.setAnswers(S, 1, ['Bear']);
  E.judge(S);
  assert.strictEqual(S.phase, 'vote'); // always a chance to check
  E.finishVotes(S);
  assert.deepStrictEqual(S.scores, [1, 1, 0]);
});

t('single person decides on their own answers (vs computers)', () => {
  const S = game({}, [{ name: 'Me' }, { name: 'Robo', kind: 'bot', level: 'hard' }]);
  E.startRound(S, 0);
  forceRound(S, 'B', ['animals']);
  E.setAnswers(S, 0, ['Bandicoot']);
  E.judge(S);
  assert.deepStrictEqual(E.voters(S, 0), [0]);
  assert.strictEqual(E.vote(S, 0, 0, 0, false), null);
  E.finishVotes(S);
  assert.strictEqual(S.scores[0], 0);
});

t('computers write known answers with the right letter, over time', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    const S = game({ count: 12 }, [{ name: 'Me' }, { name: 'Bot', kind: 'bot', level }]);
    E.startRound(S, 0);
    assert(E.setAnswers(S, 1, ['x'])); // can't write for a computer
    E.botTick(S, S.goAt + 1000);
    const early = E.filled(S, 1);
    E.botTick(S, S.endsAt);
    const late = E.filled(S, 1);
    assert(late >= early && late > 0, level);
    for (const a of S.answers[1]) if (a) assert.strictEqual(E.norm(a)[0].toUpperCase(), S.letter);
    E.judge(S);
    for (const x of S.checks[1]) assert(x.status === 'ok' || x.status === 'empty');
  }
});

t('a whole game by rounds, and by points', () => {
  const S = game({ endValue: 3 }, [{ name: 'Me' }, { name: 'A', kind: 'bot', level: 'hard' }, { name: 'B', kind: 'bot', level: 'easy' }]);
  E.startRound(S, 0);
  const letters = [];
  while (S.phase !== 'over') {
    letters.push(S.letter);
    E.botTick(S, S.endsAt);
    E.judge(S);
    E.finishVotes(S);
    E.next(S, 0);
  }
  assert.strictEqual(S.round, 3);
  assert.strictEqual(new Set(letters).size, 3);
  assert(S.winners.length >= 1);
  assert(S.players[1].stats.good > 0);
  const P = game({ endType: 'points', endValue: 5 }, [{ name: 'A', kind: 'bot', level: 'hard' }, { name: 'B', kind: 'bot', level: 'hard' }]);
  E.startRound(P, 0);
  let guard = 0;
  while (P.phase !== 'over' && guard++ < 50) { E.botTick(P, P.endsAt); E.judge(P); E.finishVotes(P); E.next(P, 0); }
  assert(Math.max(...P.scores) >= 5);
  assert.deepStrictEqual(E.places({ scores: [5, 3, 5, 1] }), [1, 3, 1, 4]);
});

t('custom categories and packs', () => {
  const S = E.newGame({ players: [{ name: 'A' }, { name: 'B' }], cfg: cfg({ packs: ['custom'], count: 6 }), custom: ['Things Grandma says', 'Things that smell'] });
  E.startRound(S, 0);
  assert.strictEqual(S.cats.length, 2);
  assert(S.cats.every((c) => c.custom));
  assert(E.checkSetup({ players: [{}, {}], cfg: cfg({ packs: ['custom'] }), custom: [] }));
});

t('easy-mode choices: at least one right, the rest wrong', () => {
  for (const c of CATS.filter((x) => x.pack === 'easy')) {
    for (const L of 'ABCPST') {
      const ch = E.choices({ id: c.id }, L, 7);
      if (!E.known(c.id, L).length) { assert.strictEqual(ch.length, 0); continue; }
      assert(ch.some((x) => x.ok), c.id + L);
      for (const x of ch) {
        const right = !!E.lookup(c.id, L, x.w) && E.norm(x.w)[0].toUpperCase() === L;
        assert.strictEqual(right, x.ok, `${c.id} ${L} ${x.w}`);
      }
    }
  }
});

t('anyone can vote on any answer, and the votes decide', () => {
  const S = game();
  E.startRound(S, 0);
  forceRound(S, 'B', ['animals']);
  E.setAnswers(S, 0, ['Bear']); E.setAnswers(S, 1, ['Cow']); E.setAnswers(S, 2, ['Bison']);
  E.judge(S);
  assert.strictEqual(E.verdict(S, 0, 0), 'ok');
  // two people say Bear doesn't count
  assert.strictEqual(E.vote(S, 1, 0, 0, false), null);
  assert.strictEqual(E.verdict(S, 0, 0), 'bad');
  assert.strictEqual(E.vote(S, 2, 0, 0, true), null);
  assert.strictEqual(E.verdict(S, 0, 0), 'ok'); // tie: the game's call stands
  E.vote(S, 2, 0, 0, false);
  // and they vote the wrong-letter Cow in
  E.vote(S, 0, 1, 0, true); E.vote(S, 2, 1, 0, true);
  assert.strictEqual(E.verdict(S, 1, 0), 'ok');
  // the host's flip beats the votes
  E.flip(S, 1, 0);
  assert.strictEqual(E.verdict(S, 1, 0), 'bad');
  E.finishVotes(S);
  assert.deepStrictEqual(S.scores, [0, 0, 1]);
});

t('checking ends when every person is done', () => {
  const S = game({}, [{ name: 'A' }, { name: 'B' }, { name: 'Bot', kind: 'bot' }]);
  E.startRound(S, 0);
  E.judge(S);
  assert(!E.checkDone(S));
  E.setChecked(S, 0);
  assert(!E.checkDone(S));
  assert(E.checkDone(S, [1])); // B left
  E.setChecked(S, 1);
  assert(E.checkDone(S));
});

t('players decide which answers are the same', () => {
  const S = game({ cancel: true });
  E.startRound(S, 0);
  forceRound(S, 'B', ['animals']);
  E.setAnswers(S, 0, ['Big bear']); E.setAnswers(S, 1, ['bears']); E.setAnswers(S, 2, ['Bear']);
  E.judge(S);
  assert.deepStrictEqual(E.sameAs(S, 0, 1), [2]);   // bears = Bear by themselves
  assert.deepStrictEqual(E.sameAs(S, 0, 0), []);
  assert.strictEqual(E.setSame(S, 0, 0, 0, 1, true), null); // "Big bear" is the same as "bears"
  assert.deepStrictEqual(E.sameAs(S, 0, 0), [1, 2]);
  E.finishVotes(S);
  assert.deepStrictEqual(S.scores, [0, 0, 0]);
  // in the scores, someone splits Bear off again
  assert.strictEqual(E.setSame(S, 1, 0, 0, 2, false), null);
  assert.deepStrictEqual(E.sameAs(S, 0, 2), []);
  assert.deepStrictEqual(S.scores, [0, 0, 1]);
  const bot = game({}, [{ name: 'A' }, { name: 'Bot', kind: 'bot' }]);
  E.startRound(bot, 0); forceRound(bot, 'B', ['animals']); E.setAnswers(bot, 0, ['Bear']); bot.answers[1] = ['Bat']; E.judge(bot);
  assert(E.setSame(bot, 1, 0, 0, 1, true)); // computers don't get a say
});

t('match mode: 1 point for an answer someone else also has, however many match', () => {
  const S = game({ mode: 'match', bonus: true }, [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }]);
  assert.strictEqual(S.cfg.mode, 'match');
  E.startRound(S, 0);
  forceRound(S, 'B', ['animals', 'foods']);
  E.setAnswers(S, 0, ['Bear', 'Banana']);
  E.setAnswers(S, 1, ['bears', 'Big Banana Bread']);
  E.setAnswers(S, 2, ['Bear', 'Bagel']);
  E.setAnswers(S, 3, ['Baboon', 'Bagel']);
  E.judge(S); E.finishVotes(S);
  // Bear x3: 1 each. Baboon alone: 0. Banana alone: 0. Bagel x2: 1 each. No bonus words in match mode.
  assert.deepStrictEqual(S.last.roundPts, [1, 1, 2, 1]);
  // someone says Big Banana Bread is the same as Banana
  E.setSame(S, 2, 1, 0, 1, true);
  assert.deepStrictEqual(S.last.roundPts, [2, 2, 2, 1]);
  E.next(S, 0);
  assert.strictEqual(S.players[0].stats.matches, 2);
});

t('match mode computers pick common answers', () => {
  const S = game({ mode: 'match', count: 12 }, [{ name: 'Me' }, { name: 'A', kind: 'bot', level: 'hard' }, { name: 'B', kind: 'bot', level: 'hard' }]);
  let shared = 0;
  for (let r = 0; r < 5; r++) {
    if (r) { E.judge(S); E.finishVotes(S); E.next(S, 0); } else E.startRound(S, 0);
    E.botTick(S, S.endsAt);
    S.answers[1].forEach((a, i) => { if (a && a === S.answers[2][i]) shared++; });
  }
  assert(shared >= 5, 'hard computers should often match: ' + shared);
});

t('2-player match is a team game', () => {
  const two = [{ name: 'Ann' }, { name: 'Bob' }];
  assert(E.newGame({ players: two, cfg: cfg({ mode: 'match' }), seed: 1 }).team === true, 'two in match = team');
  assert(!E.newGame({ players: two, cfg: cfg({ mode: 'classic' }), seed: 1 }).team, 'regular is never a team');
  assert(!game({ mode: 'match' }).team, 'three players are not a team');
});

console.log(`\n${n} checks passed`);
