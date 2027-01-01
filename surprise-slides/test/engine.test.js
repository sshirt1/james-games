// Rules checks for Surprise Slides: node surprise-slides/test/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
const KIDS = require('../decks-kids.js'), GROWN = require('../decks-grown.js');
let n = 0;
const t = (name, f) => { f(); n++; console.log('✔', name); };
const game = (k = 3, cfg = {}) => { const S = E.newGame({ players: Array.from({ length: k }, (_, i) => ({ name: 'P' + i })), cfg }); E.start(S, 1000); return S; };
const words = (s) => JSON.stringify(s);

t('a big library, with thousands of different talk titles', () => {
  const L = E.librarySize();
  console.log('   library:', JSON.stringify(L));
  assert(L.kids.lines > 1200 && L.grown.lines > 1100);
  assert(L.kids.titles > 8000 && L.grown.titles > 8000);
  for (const D of [KIDS, GROWN]) for (const [k, v] of Object.entries(D)) {
    if (k === 'times') continue;
    assert.strictEqual(new Set(v).size, v.length, `no line twice in ${k}: ${v.filter((x, i) => v.indexOf(x) !== i)}`);
  }
});

t('every deck has a title, the asked number of slides and an ending, with nothing left to fill in', () => {
  for (const set of ['kids', 'grown']) for (const slides of E.SLIDES) for (let i = 0; i < 200; i++) {
    const d = E.makeDeck({ set, slides });
    assert.strictEqual(d.slides.length, slides);
    assert.strictEqual(d.slides[0].k, 'title'); assert.strictEqual(d.slides[slides - 1].k, 'end');
    assert(!/\{[A-Z]\}/.test(words(d)), words(d));
    assert(!/undefined|null|NaN/.test(words(d.slides)), words(d));
    for (let j = 2; j < slides - 1; j++) assert.notStrictEqual(d.slides[j].k, d.slides[j - 1].k, 'no kind twice in a row');
    for (const s of d.slides) {
      if (['bar', 'line', 'pie'].includes(s.k)) { assert.strictEqual(s.labels.length, s.values.length); assert(s.labels.length >= 3); assert(s.values.every((v) => Number.isFinite(v) && v >= 0)); }
      if (s.k === 'pie') assert.strictEqual(s.values.reduce((a, b) => a + b, 0), 100);
      if (s.k === 'list' || s.k === 'steps') assert(s.items.length === 3 && s.items.every(Boolean));
      if (s.k === 'pic') assert(s.e);
    }
  }
});

t('🎯 stay on topic: every pack is complete, and short enough for a slide', () => {
  const need = { titles: 2, facts: 6, woes: 6, steps: 4, claims: 4, quotes: 3, pics: 3, vs: 2, charts: 3, venn: 1, ends: 1 };
  for (const set of ['kids', 'grown']) {
    const packs = E.talkPacks(set), all = new Set();
    console.log(`   ${set}: ${packs.length - 1} topics, ${packs.reduce((n, p) => n + Object.values(p).flat().length, 0)} lines`);
    assert(packs.length > 30); assert.strictEqual(packs[0].topic, '*'); assert.strictEqual(new Set(packs.map((p) => p.topic)).size, packs.length);
    packs.forEach((p, i) => {
      for (const [k, n] of Object.entries(need)) if (i || k !== 'titles') assert(i && ['facts', 'woes', 'steps'].includes(k) ? p[k].length === n : p[k].length >= n, `${p.topic}: ${k}`);
      assert(p.up.length + p.down.length >= 1, p.topic);
      const short = (x, n) => assert(x && x.length <= n, `${p.topic} (${n}): ${x}`);
      p.titles.forEach((x) => { short(x, 64); assert(!all.has(x)); all.add(x); });
      [...p.facts, ...p.woes].forEach((x) => short(x, 72)); p.steps.forEach((x) => short(x, 48)); p.claims.forEach((x) => short(x, 72)); p.ends.forEach((x) => short(x, 84));
      for (const q of p.quotes) { const a = q.split(' ~ '); assert.strictEqual(a.length, 2, q); short(a[0], 72); short(a[1], 56); }
      for (const q of p.pics) { const a = q.split(' ~ '); assert.strictEqual(a.length, 2, q); short(a[1], 48); }
      for (const q of p.vs) { const a = q.split(' ~ '); assert.strictEqual(a.length, 2, q); const b = a[1].split(' | '); assert.strictEqual(b.length, 2, q); b.forEach((x) => { assert(/[^\x00-\x7f]/.test(x.split(' ')[0]), q); short(x, 36); }); }
      for (const q of [...p.charts, ...p.up, ...p.down]) { const a = q.split(' | '); assert.strictEqual(a.length, 5, q); short(a[0], 48); a.slice(1).forEach((x) => short(x, 26)); }
      for (const q of p.venn) { const a = q.split(' | '); assert.strictEqual(a.length, 4, q); short(a[1], 22); short(a[2], 22); short(a[3], 14); }
    });
  }
});

t('🎯 stay on topic: every slide comes from the talk’s own pack, in a sensible order, with nothing twice', () => {
  for (const set of ['kids', 'grown']) for (const slides of E.SLIDES) for (let i = 0; i < 600; i++) {
    const friend = i % 4 ? null : { by: 1, title: i % 8 ? 'My very own thing' : 'x', lines: i % 3 ? ['hello'] : [] };
    const d = E.makeTalk({ set, slides, friend }), p = E.talkPacks(set).find((x) => x.topic === d.topic), lib = Object.values(p).flat().join('\n');
    assert.strictEqual(d.slides.length, slides); assert.strictEqual(d.slides[0].k, 'title'); assert.strictEqual(d.slides[slides - 1].k, 'end');
    assert(!/undefined|null|NaN|\{T\}/.test(words(d.slides)), words(d)); assert.strictEqual(d.topic === '*', !!friend);
    const texts = [];
    for (const [j, s] of d.slides.entries()) {
      if (j) assert(s.friend || d.slides[j - 1].friend || s.k !== d.slides[j - 1].k, words(d.slides));
      if (s.friend || s.k === 'title') continue;
      const mine = [...(s.items || []), ...(s.labels || []), s.t, s.q, s.c, s.a && (Array.isArray(s.a) ? s.a[1] : s.a)].filter(Boolean);
      mine.forEach((x) => assert(lib.includes(x), `${d.topic}: ${x}`));
      texts.push(...(s.k === 'steps' ? [] : s.items || []), s.t, s.q, s.c, s.labels && s.h);
      if (s.values) { assert.strictEqual(s.values.length, s.labels.length); assert(s.values.every((v) => v >= 0)); }
      if (s.k === 'pie') assert.strictEqual(s.values.reduce((a, b) => a + b, 0), 100);
      if (s.items) assert.strictEqual(s.items.length, s.k === 'steps' && !friend ? 4 : 3);
      if (s.k === 'list' && !friend) { const at = [...p.facts, ...p.woes].indexOf(s.items[0]); assert.deepStrictEqual(s.items, [...p.facts, ...p.woes].slice(at, at + 3), 'jokes stay with their setup'); assert.strictEqual(at % 3, 0); }
    }
    const said = texts.filter(Boolean); assert.strictEqual(new Set(said).size, said.length, words(d.slides));
  }
});

t('🎯 topics don’t come twice in a game, seen ones are put off, and a friend’s title finds its pack', () => {
  const used = {}, topics = new Set();
  for (let i = 0; i < 30; i++) topics.add(E.makeTalk({ set: 'kids', used }).topic);
  assert.strictEqual(topics.size, 30);
  const n = E.talkPacks('kids').length, seen = { 'kids:talks': Array.from({ length: n }, (_, i) => i).filter((i) => i !== 3) };
  assert.strictEqual(E.makeTalk({ set: 'kids', seen }).topic, E.talkPacks('kids')[3].topic);
  const topicOf = (title, set = 'kids') => E.makeTalk({ set, friend: { by: 0, title, lines: [] } }).topic;
  assert.strictEqual(topicOf('Why my cat is the boss'), 'cats'); assert.strictEqual(topicOf('Catch the moon'), '*'); assert.strictEqual(topicOf('My worst meeting ever', 'grown'), 'meetings');
});

t('the host picks the style: on topic (the usual one) or anything goes', () => {
  assert.strictEqual(game(2).deck.style, 'topic'); assert.strictEqual(game(2, { style: 'huh' }).deck.style, 'topic');
  assert.strictEqual(game(2, { style: 'wild' }).deck.style, undefined);
});

t('a "stuff" topic never gets a line that needs a plural (and the other way round)', () => {
  const PLURAL = /\{[TX]\}\s+(are|can|can't|never|rule|make|dream|need|eat|live|love|grow|want|like|were|have)\b/;
  for (let i = 0; i < 3000; i++) {
    const d = E.makeDeck({ set: i % 2 ? 'grown' : 'kids', slides: 12 });
    const mass = /\*$/.test([...KIDS.topics, ...GROWN.topics].find((x) => x.replace(/\*$/, '') === d.topic) || '');
    if (mass) for (const re of [' are ', ' were ', ' never sleep', ' can\'t be']) assert(!new RegExp(`\\b${d.topic}${re}`, 'i').test(words(d)), `${d.topic}: ${words(d)}`);
  }
  assert(PLURAL.test('Why {T} are fun'));
});

t('a game never repeats a title or topic while there are others left', () => {
  const used = {}, titles = new Set(), topics = new Set();
  for (let i = 0; i < 60; i++) { const d = E.makeDeck({ set: 'kids', used }); assert(!titles.has(d.title)); titles.add(d.title); assert(!topics.has(d.topic)); topics.add(d.topic); }
});

t('lines this device saw lately are put off for later games', () => {
  const seen = { 'kids:topics': KIDS.topics.map((_, i) => i).slice(1) };
  for (let i = 0; i < 20; i++) assert.strictEqual(E.makeDeck({ set: 'kids', seen, used: {} }).topic, KIDS.topics[0].replace(/\*$/, ''));
});

t('a game goes around everyone, each presenting once (or twice)', () => {
  const S = game(4, { laps: 2, score: 'fun' });
  assert.strictEqual(S.total, 8);
  const who = [];
  while (S.phase !== 'over') {
    assert.strictEqual(S.phase, 'ready'); who.push(S.presenter);
    E.startTalk(S, 0); for (let i = 0; i < 20 && S.phase === 'talk'; i++) E.nav(S, 1, 0);
    assert.strictEqual(S.phase, 'after');
    E.next(S, 0);
  }
  assert.deepStrictEqual([...who].sort(), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepStrictEqual(S.winners, [], 'just for fun: no winners');
});

t('slides move on by themselves, and the presenter can go back, pause and change the speed', () => {
  const S = game(2, { pace: 20, slides: 5 });
  E.startTalk(S, 1000);
  assert(!E.tick(S, 20000)); assert(E.tick(S, 21000)); assert.strictEqual(S.slide, 1);
  E.nav(S, -1, 22000); assert.strictEqual(S.slide, 0); assert.strictEqual(S.at, 22000);
  E.nav(S, -1, 23000); assert.strictEqual(S.slide, 0, 'not before the first slide');
  E.setPaused(S, true, 30000); assert.strictEqual(S.left, 13000);
  assert(!E.tick(S, 99000)); assert.strictEqual(S.slide, 0, 'paused');
  E.setPaused(S, false, 100000); assert.strictEqual(E.slideLeft(S, 100000), 13000);
  assert(!E.tick(S, 112000)); assert(E.tick(S, 113000)); assert.strictEqual(S.slide, 1);
  E.setPace(S, 0, 114000); assert(!E.tick(S, 999999), 'only when the presenter taps');
  assert.strictEqual(E.setPace(S, 7, 0), 'Pick one of the speeds.');
  E.setPace(S, 10, 200000); assert(E.tick(S, 210000)); assert.strictEqual(S.slide, 2);
  E.nav(S, 1, 0); E.nav(S, 1, 0); assert.strictEqual(S.slide, 4);
  E.nav(S, 1, 0); assert.strictEqual(S.phase, 'rate', 'next on the last slide ends the talk');
});

t('the last slide ends the talk by itself too', () => {
  const S = game(2, { pace: 10, slides: 5, score: 'fun' });
  E.startTalk(S, 0);
  for (let i = 1; i <= 5; i++) E.tick(S, i * 10000);
  assert.strictEqual(S.phase, 'after');
});

t('stars: everyone else rates, the presenter can’t, and the averages add up', () => {
  const S = game(3, { score: 'stars' });
  const p = S.presenter, others = [0, 1, 2].filter((k) => k !== p);
  E.startTalk(S, 0); E.endTalk(S, 0);
  assert.strictEqual(S.phase, 'rate');
  assert.strictEqual(E.rate(S, p, 5), 'You can’t rate your own talk.');
  assert.strictEqual(E.rate(S, others[0], 9), 'Pick 1 to 5 stars.');
  E.rate(S, others[0], 5); assert(!E.allRated(S)); E.rate(S, others[1], 4); assert(E.allRated(S));
  E.closeRating(S);
  const t1 = S.talks[0];
  assert.strictEqual(t1.avg, 4.5); assert.deepStrictEqual(t1.counts, [0, 0, 0, 1, 1]); assert.strictEqual(S.scores[p], 4.5);
  while (S.phase !== 'over') { if (S.phase === 'after') E.next(S, 0); else if (S.phase === 'ready') { E.startTalk(S, 0); E.endTalk(S, 0); } else { E.raters(S).forEach((k) => E.rate(S, k, 2)); E.closeRating(S); } }
  assert.deepStrictEqual(S.winners, [p]);
});

t('nobody away is waited for when rating', () => {
  const S = game(3);
  E.startTalk(S, 0); E.endTalk(S, 0);
  const [a, b] = E.raters(S);
  E.rate(S, a, 3);
  assert(!E.allRated(S)); assert(E.allRated(S, [b]));
});

t('awards: everyone votes at the end, not for themselves, and the most awards wins', () => {
  const S = game(3, { score: 'awards' });
  while (S.phase !== 'awards') { if (S.phase === 'ready') { E.startTalk(S, 0); E.endTalk(S, 0); } else E.next(S, 0); }
  assert.strictEqual(S.awards.length, 4);
  const [a1, a2, a3, a4] = S.awards;
  assert.strictEqual(E.voteAward(S, 0, a1, 0), 'Vote for someone else.');
  assert.strictEqual(E.voteAward(S, 0, 'nope', 1), 'Pick one of the awards.');
  for (const a of S.awards) { E.voteAward(S, 0, a, 1); E.voteAward(S, 2, a, 1); E.voteAward(S, 1, a, a === a4 ? 2 : 0); }
  assert(E.allAwarded(S));
  E.next(S, 0);
  assert.strictEqual(S.phase, 'over');
  assert.deepStrictEqual(S.aresults[a1].winners, [1]);
  assert.strictEqual(S.scores[1], 4); assert.deepStrictEqual(S.winners, [1]);
  assert(a2 && a3);
});

t('friends write a title for the next person, and it becomes their talk', () => {
  const S = game(3, { source: 'friends', slides: 8 });
  assert.strictEqual(S.phase, 'write');
  const targets = Object.values(S.assign).sort();
  assert.deepStrictEqual(targets, [0, 1, 2], 'everyone gets one');
  assert(Object.entries(S.assign).every(([w, k]) => +w !== k), 'nobody writes their own');
  assert.strictEqual(E.write(S, 0, { title: '' }), 'Write a title first.');
  assert.strictEqual(E.write(S, 0, { title: 'Why my sh1t list' }), 'Please pick other words.');
  for (const w of [0, 1, 2]) assert.strictEqual(E.write(S, w, { title: `Talk by ${w}`, lines: ['Big news from ' + w, '', 'too many', 'lines'] }), null);
  assert(E.allWritten(S));
  E.next(S, 0);
  const p = S.presenter, by = +Object.keys(S.assign).find((w) => S.assign[w] === p);
  assert.strictEqual(S.deck.title, `Talk by ${by}`); assert.strictEqual(S.deck.friend, by);
  const friend = S.deck.slides.filter((s) => s.friend);
  assert.strictEqual(friend.length, 2, 'at most 2 lines'); assert.strictEqual(friend[0].t, `Big news from ${by}`); assert.strictEqual(friend[1].t, 'too many');
  assert.strictEqual(S.deck.slides.length, 8);
});

t('a missing friend title is made by the game', () => {
  const S = game(2, { source: 'friends' });
  E.write(S, 0, { title: 'Only one' });
  E.next(S, 0);
  const titles = [S.deck.title];
  E.startTalk(S, 0); E.endTalk(S, 0); E.closeRating(S); E.next(S, 0);
  titles.push(S.deck.title);
  assert(titles.includes('Only one')); assert(titles.some((x) => x !== 'Only one'));
});

t('the host can skip a talk, and a player taken out loses their turn', () => {
  const S = game(3, { score: 'fun' });
  E.skipTurn(S); assert.strictEqual(S.phase, 'after'); assert(S.talks[0].skipped);
  const next = S.queue[S.turn + 1];
  S.players[next].out = true;
  E.next(S, 0);
  assert.notStrictEqual(S.presenter, next);
  assert(S.talks.some((t) => t.seat === next && t.skipped));
});

t('someone joining in the middle gets a talk at the end', () => {
  const S = game(2, { laps: 1, score: 'fun' });
  const k = E.addPlayer(S, { name: 'Late' });
  assert.strictEqual(k, 2); assert.strictEqual(S.total, 3);
  const who = [];
  while (S.phase !== 'over') { if (S.phase === 'ready') { who.push(S.presenter); E.startTalk(S, 0); E.endTalk(S, 0); } else E.next(S, 0); }
  assert.strictEqual(who[2], 2);
});

t('the word filter catches rude words but not everyday ones', () => {
  assert(E.textOk('Why my cat is the boss')); assert(E.textOk('Class assignments')); assert(E.textOk('A grassy hill'));
  assert(!E.textOk('Sh1t happens')); assert(!E.textOk('you ass'));
});

t('settings are kept in range', () => {
  const S = E.newGame({ players: [{ name: 'a' }, { name: 'b' }], cfg: { slides: 99, pace: 3, score: 'x', deck: 'x', laps: 9 } });
  assert.deepStrictEqual([S.cfg.slides, S.cfg.pace, S.cfg.score, S.cfg.deck, S.cfg.laps], [5, 20, 'stars', 'kids', 1]);
});

console.log(`\n${n} checks passed`);
