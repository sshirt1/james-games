// Rules checks for Fill the Blank: node fill-the-blank/test/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
let n = 0;
const t = (name, f) => { f(); n++; console.log('✔', name); };
const round = (words, cfg = {}) => {
  const S = E.newGame({ players: words.map((_, i) => ({ name: 'P' + i })), cfg: { slow: false, ...cfg } });
  E.startTurn(S, 0);
  words.forEach((w, k) => { if (w) assert.strictEqual(E.answer(S, k, w), null); });
  E.reveal(S);
  return S;
};
const wi = (S, w) => S.words.findIndex((x) => x.w === w);

t('cues: plenty, one blank each, no repeats in a pack', () => {
  for (const [k, min] of [['EASY', 240], ['REGULAR', 500]]) {
    assert(E.CUES[k].length >= min, `${k} ${E.CUES[k].length}`);
    assert.strictEqual(new Set(E.CUES[k]).size, E.CUES[k].length, k);
    for (const c of E.CUES[k]) assert.strictEqual(c.split('_').length, 2, c);
  }
  assert.strictEqual(new Set(E.bank('mix')).size, E.bank('mix').length);
});
t('needs 3 players; bad settings fall back', () => {
  assert.throws(() => E.newGame({ players: [{}, {}], cfg: {} }));
  assert.strictEqual(E.fixCfg({ target: 999, pack: 'x' }).target, 25);
});
t('one word only', () => {
  const S = E.newGame({ players: [{}, {}, {}], cfg: {} }); E.startTurn(S, 0);
  assert(E.answer(S, 0, 'ice cream')); assert(E.answer(S, 0, ' -- '));
  assert.strictEqual(E.answer(S, 0, ' t-shirt '), null); assert.strictEqual(S.answers[0], 'T-SHIRT');
  E.answer(S, 0, null); assert.strictEqual(S.answers[0], undefined);
});
t('classic: exactly two = 3 each, three or more = 1 each, alone or no word = 0', () => {
  assert.deepStrictEqual(round(['man', 'MAN', 'ball', 'flake', 'Flake', 'flake', null]).pts, [3, 3, 0, 1, 1, 1, 0]);
});
t('crowd: a point for each other player who matches', () => {
  assert.deepStrictEqual(round(['a1', 'a1', 'b', 'c', 'c', 'c'], { scoring: 'crowd' }).pts, [1, 1, 0, 2, 2, 2]);
});
t('capitals, accents, hyphens and simple plurals match', () => {
  assert.deepStrictEqual(round(['Café', 'cafe', 'x']).pts, [3, 3, 0]);
  assert.deepStrictEqual(round(['balls', 'ball', 't-shirt', 'tshirt']).pts, [3, 3, 3, 3]);
  for (const [a, b] of [['box', 'boxes'], ['berry', 'berries'], ['movie', 'movies']]) assert(E.samePlural(a, b), a);
  assert(!E.samePlural('glass', 'glas')); 
});
t('misspellings are pointed out, different words are not', () => {
  for (const [a, b] of [['ball', 'bal'], ['cube', 'cueb'], ['snowman', 'snowmen'], ['chocolate', 'choclat']]) assert(E.looksAlike(a, b), a);
  for (const [a, b] of [['ball', 'bell'], ['cat', 'car'], ['light', 'night'], ['house', 'horse']]) assert(!E.looksAlike(a, b), a);
});
t('the host decides when it isn’t their word, and can undo it', () => {
  const S = round(['dog', 'ball', 'bal']);
  assert.strictEqual(E.nearMatches(S, 0).length, 1);
  assert(E.next(S, 0));                                   // must be decided first
  assert.strictEqual(E.decide(S, 0, 'join', wi(S, 'BALL'), wi(S, 'BAL'), true), null);
  assert.deepStrictEqual(S.scores, [0, 3, 3]);
  assert.strictEqual(E.decide(S, 0, 'split', wi(S, 'BALL'), null, true), null);
  assert.deepStrictEqual(S.scores, [0, 0, 0]);
  assert.strictEqual(E.nearMatches(S, 0).length, 0);
  assert.strictEqual(E.next(S, 0), null);
});
t('the host can’t decide about their own word; only uninvolved players vote', () => {
  const S = round(['ball', 'bal', 'dog', 'cat']), a = wi(S, 'BALL'), b = wi(S, 'BAL');
  assert(E.decide(S, 0, 'join', a, b, true)); assert(E.decide(S, 0, 'join', a, b, false));
  assert(E.next(S, 0));
  assert.strictEqual(E.askVote(S, 'join', a, b, [], 0), null);
  assert.strictEqual(S.endsAt, 30000);
  assert(E.castVote(S, 0, true)); assert(E.castVote(S, 1, true));
  assert(E.next(S, 0));
  E.castVote(S, 2, true); assert(!E.allVoted(S)); E.castVote(S, 3, true); assert(E.allVoted(S));
  E.endVote(S);
  assert.deepStrictEqual(S.pts, [3, 3, 0, 0]);
  assert(E.askVote(S, 'split', a, null));                 // a vote is final
});
t('a tied vote, and a vote nobody answered, are not a match', () => {
  for (const cast of [[[2, true], [3, false]], []]) {
    const S = round(['ball', 'bal', 'dog', 'cat']);
    E.askVote(S, 'join', wi(S, 'BALL'), wi(S, 'BAL'));
    for (const [k, v] of cast) E.castVote(S, k, v);
    E.endVote(S);
    assert.deepStrictEqual(S.pts, [0, 0, 0, 0]);
    assert.strictEqual(E.next(S, 0), null);
  }
});
t('nobody left to vote: not a match, and the game isn’t stuck', () => {
  const S = round(['ball', 'bal', 'ball']);
  assert(E.askVote(S, 'join', 0, 1));
  assert.strictEqual(E.nearMatches(S, 0).length, 0);
  assert.strictEqual(E.next(S, 0), null);
  const T = round(['ball', 'bal', 'dog']);                // the only voter is away
  assert.strictEqual(E.nearMatches(T, 0, [2]).length, 0);
});
t('splitting an automatic match: needs more than half to say they’re different', () => {
  const S = round(['new', 'news', 'dog', 'cat']);
  assert.deepStrictEqual(S.pts, [3, 3, 0, 0]);
  E.askVote(S, 'split', wi(S, 'NEWS')); E.castVote(S, 2, false); E.castVote(S, 3, false); E.endVote(S);
  assert.deepStrictEqual(S.pts, [0, 0, 0, 0]);
});
t('joining words can turn 3 points into 1', () => {
  const S = round(['dog', 'ball', 'ball', 'bal']);
  assert.deepStrictEqual(S.pts, [0, 3, 3, 0]);
  E.decide(S, 0, 'join', wi(S, 'BAL'), wi(S, 'BALL'), true);
  assert.deepStrictEqual(S.pts, [0, 1, 1, 1]);
});
t('ends at the target or after the rounds; ties share the win', () => {
  const S = round(['a', 'a', 'b'], { target: 15 });
  S.scores[0] = 15; S.scores[1] = 15;
  assert.strictEqual(E.next(S, 0), null);
  assert.strictEqual(S.phase, 'over'); assert.deepStrictEqual(S.winners, [0, 1]);
  assert.deepStrictEqual(E.totals(S, 0), { answers: 1, twins: 1, crowd: 0 });
  const R = round(['a', 'b', 'c'], { end: 'rounds', rounds: 5 });
  for (let i = 0; i < 4; i++) { E.next(R, 0); assert.strictEqual(R.phase, 'write'); E.reveal(R); }
  E.next(R, 0); assert.strictEqual(R.phase, 'over');
});
t('nobody’s device gets a secret early', () => {
  const S = E.newGame({ players: [{}, {}, {}], cfg: { slow: true } }); E.startTurn(S, 0);
  E.answer(S, 0, 'zebra'); E.answer(S, 1, 'walrus'); E.answer(S, 2, 'walrus');
  assert(!JSON.stringify(E.hide(S, 0)).includes('WALRUS')); assert(!/ZEBRA|WALRUS/.test(JSON.stringify(E.hide(S, -1))));
  E.reveal(S); E.showNext(S);
  const v = E.hide(S, -1);
  assert(JSON.stringify(v).includes('ZEBRA') && !JSON.stringify(v).includes('WALRUS'));
  assert.deepStrictEqual(v.scores, [0, 0, 0]);
  E.showNext(S); assert.deepStrictEqual(E.hide(S, -1).scores, [0, 3, 3]);
});
console.log(`${n} checks passed.`);
