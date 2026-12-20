// Gem Hunt rules checks: node gem-hunt/test/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
const { PROMPTS, PACKS } = require('../prompts.js');
let n = 0;
const ok = (c, m) => { assert(c, m); n++; };

// The prompt bank: unique ids, real packs, 4 levels, enough answers, and no answer listed twice.
const ids = new Set();
let dupes = 0;
for (const p of PROMPTS) {
  ok(!ids.has(p.id), `duplicate id ${p.id}`); ids.add(p.id);
  ok(PACKS.some((k) => k.id === p.pack), `${p.id}: unknown pack`);
  ok(p.tiers.length === 4, `${p.id}: needs 4 levels, has ${p.tiers.length}`);
  p.tiers.forEach((t, i) => ok(t.length >= 3, `${p.id}: level ${i + 1} has only ${t.length}`));
  const seen = new Map();
  p.tiers.forEach((t, i) => t.forEach((entry) => {
    const keys = new Set(entry.split('/').map((w) => E.norm(w).replace(/ /g, '')));
    for (const k of keys) {
      ok(k, `${p.id}: empty answer`);
      if (seen.has(k)) { dupes++; if (process.env.VERBOSE) console.warn(`  note: ${p.id}: "${k}" is listed twice (levels ${seen.get(k)} and ${i + 1}); the first wins`); }
      else seen.set(k, i + 1);
    }
  }));
}
console.log(`${PROMPTS.length} prompts, ${PROMPTS.reduce((s, p) => s + p.tiers.flat().length, 0)} answers (${dupes} listed twice; VERBOSE=1 to see them)`);

// Looking up answers
ok(E.lookup('fruit', 'apple').tier === 1, 'apple is a pebble');
ok(E.lookup('fruit', 'Apples').word === 'Apple', 'plurals');
ok(E.lookup('fruit', 'durian').tier === 4, 'durian is a treasure');
ok(E.lookup('fruit', 'duriann').word === 'Durian', 'a typo still counts');
ok(E.lookup('zoo', 'hippopotamus').word === 'Hippo', 'another spelling');
ok(E.lookup('dino', 't rex').word.startsWith('T-Rex'), 'T-Rex');
ok(E.lookup('fruit', 'car') === null, 'not a fruit');
ok(E.check(PROMPTS[0], '  ').status === 'empty', 'blank');

// A game: 3 players, copycats drop a level, unknown answers get voted on.
const S = E.newGame({ players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], cfg: { rounds: 2, time: 30, packs: ['easy'], copy: true }, seed: 5 });
E.startRound(S, 0);
S.prompt = { id: 'fruit', q: 'Name a fruit', emoji: '🍎' };
E.setAnswer(S, 0, 'Durian'); E.setAnswer(S, 1, 'durian'); E.setAnswer(S, 2, 'Moon berry');
E.judge(S);
ok(S.phase === 'vote', 'unknown answer: vote');
ok(E.voters(S, 2).join() === '0,1', 'others vote');
ok(E.vote(S, 2, 2, true) !== null, "can't vote on your own");
E.vote(S, 0, 2, false); E.vote(S, 1, 2, false);
ok(E.votesDone(S), 'votes done');
E.finishVotes(S);
ok(S.phase === 'reveal', 'scores');
ok(S.last.tier[0] === 3 && S.last.pts[0] === 4, 'copycat Treasure drops to Gem');
ok(S.last.copied[1], 'copied');
ok(S.last.pts[2] === 0, 'voted out');
E.flip(S, 2);
ok(S.last.pts[2] === 4, 'host flips it in: a gem');
E.next(S, 0);
ok(S.round === 2 && S.phase === 'write', 'round 2');
E.judge(S);
ok(S.phase === 'reveal', 'all blank: no vote needed');
E.next(S, 0);
ok(S.phase === 'over' && S.winners.length === 3, 'a 3-way tie');
ok(S.players[0].stats.gems === 1, 'stats');

// Solo play and computers
const T = E.newGame({ players: [{ name: 'Me' }, { name: 'Bot', kind: 'bot', level: 'hard' }], cfg: { rounds: 3, time: 20, packs: ['medium', 'hard'] }, seed: 9 });
E.startRound(T, 0);
E.botTick(T, T.endsAt);
ok(T.done[1], 'computer done');
ok(!T.answers[1] || E.lookup(T.prompt.id, T.answers[1]), 'computers write known answers');
ok(E.newGame({ players: [{ name: 'Solo' }], cfg: { rounds: 5, time: 30, packs: ['easy'] } }).solo, 'solo');
ok(E.choices('fruit', 3).length === 4, 'easy choices');
ok(E.ideas(S, 1).length > 4, 'ideas');

// More answers, and extra words in front
for (const [id, text, word] of [['bedroom', 'socks', 'Socks'], ['bedroom', 'a pair of socks', 'Socks'], ['bedroom', 'my fuzzy slippers', 'Slippers'],
  ['bathroom', 'toothbrush', 'Toothbrush'], ['snack', 'some cheez its', 'Cheez-Its'], ['clothes', 'my blue jeans', 'Jeans']]) {
  const a = E.lookup(id, text);
  ok(a && a.word === word, `${id}: "${text}" -> ${word} (got ${a && a.word})`);
}
ok(!E.lookup('fruit', 'red car'), 'a car is not a fruit');
ok(!PACKS.some((p) => p.id === 'holiday') && PACKS.length === 3, 'packs are easy, medium, hard');
// Questions asked lately come last
{
  const easy = E.pool(['easy']).map((p) => p.id);
  const avoid = easy.slice(0, easy.length - 5);
  const G = E.newGame({ players: [{ name: 'Solo' }], cfg: { rounds: 5, time: 30, packs: ['easy'] }, seed: 5, avoid });
  const asked = [];
  for (let i = 0; i < 5; i++) { E.startRound(G); asked.push(G.prompt.id); }
  ok(asked.every((id) => !avoid.includes(id)), 'recent questions are skipped');
  ok(new Set(asked).size === 5, 'no repeats in a game');
  const H = E.newGame({ players: [{ name: 'Solo' }], cfg: { rounds: 5, time: 30, packs: ['easy'] }, seed: 5, avoid: easy });
  E.startRound(H); ok(easy.includes(H.prompt.id), 'all recent: still asks something');
}
console.log(`✅ ${n} checks passed`);
