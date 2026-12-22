// Fill the Blank: rules (no screen code; also runs in Node for the tests).
// Everyone sees the same cue ("SNOW ____") and secretly writes ONE word to finish it, hoping to match others.
// Scoring (the host picks): 'classic' = match exactly one other player: 3 each; match two or more: 1 each.
//                           'crowd'   = 1 point for each other player who wrote the same word.
// Which words match: capitals, accents, hyphens and simple plurals match by themselves. Words that look nearly the
// same (a misspelling) are pointed out, and the host says whether they're the same or asks the players to vote.
// To keep it fair, nobody decides about their own word: if the host wrote one of the words it must go to a vote, and
// only players who didn't write any of the words may vote. A change needs more than half of the votes; a tie, or
// nobody to vote, changes nothing. A vote is final.
// Points can change until the host goes on to the next round.
(function (root) {
  'use strict';
  const CUES = root.FTB_CUES || (typeof require !== 'undefined' ? require('./cues.js') : { EASY: [], REGULAR: [] });
  const MAX_WORD = 20, VOTE_SECS = 30, MIN_PLAYERS = 3, MAX_PLAYERS = 12;
  const PACKS = ['easy', 'regular', 'mix'];
  const TARGETS = [15, 25, 35], ROUNDS = [5, 8, 12, 15];
  const DEFAULTS = { pack: 'mix', scoring: 'classic', end: 'points', target: 25, rounds: 8, writeTime: 60, slow: true };

  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const until = (now, secs) => (secs > 0 ? now + secs * 1000 : 0);

  // ───────── words
  // One word: letters, numbers, hyphens and apostrophes. (Spaces are taken out: the screen stops them as you type.)
  const clean = (t) => String(t ?? '').normalize('NFC').replace(/[‘’`]/g, "'").replace(/[‐-―]/g, '-')
    .replace(/[^\p{L}\p{M}\p{N}'-]/gu, '').replace(/^[-']+|[-']+$/g, '').slice(0, MAX_WORD).toUpperCase();
  const keyOf = (w) => w.normalize('NFD').replace(/[\p{M}'-]/gu, '').toLowerCase();
  function isPlural(a, b) { // b is a simple plural of a
    if (a.length < 3) return false;
    return (!a.endsWith('s') && b === a + 's') || (/(s|x|z|ch|sh|o)$/.test(a) && b === a + 'es') || (/[^aeiou]y$/.test(a) && b === a.slice(0, -1) + 'ies');
  }
  const samePlural = (a, b) => isPlural(a, b) || isPlural(b, a);
  // How many typing slips apart (a missing, extra, wrong or swapped letter).
  function slips(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 0; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  // Could be the same word misspelled. Short words with one different letter (BALL, BELL) are just different words.
  function looksAlike(a, b) {
    if (a === b || a[0] !== b[0]) return false;
    const lo = Math.min(a.length, b.length), hi = Math.max(a.length, b.length), n = slips(a, b);
    const swap = [...a].sort().join('') === [...b].sort().join('');
    if (n === 1) return hi >= 4 && (a.length !== b.length || swap || lo >= 6);
    return n === 2 && lo >= 7;
  }

  // ───────── the game
  function fixCfg(cfg) {
    const c = { ...DEFAULTS, ...cfg };
    if (!PACKS.includes(c.pack)) c.pack = DEFAULTS.pack;
    if (!['classic', 'crowd'].includes(c.scoring)) c.scoring = DEFAULTS.scoring;
    if (!['points', 'rounds'].includes(c.end)) c.end = DEFAULTS.end;
    if (!TARGETS.includes(+c.target)) c.target = DEFAULTS.target;
    if (!ROUNDS.includes(+c.rounds)) c.rounds = DEFAULTS.rounds;
    if (!(+c.writeTime >= 0)) c.writeTime = DEFAULTS.writeTime;
    c.slow = c.slow !== false;
    return c;
  }
  const EASY_SET = new Set(CUES.EASY);
  const ALL = [...CUES.EASY, ...CUES.REGULAR.filter((x) => !EASY_SET.has(x))];
  const bank = (pack) => (pack === 'easy' ? CUES.EASY : pack === 'regular' ? CUES.REGULAR : ALL);

  // players: [{ name }]
  function newGame({ players, cfg }) {
    if (!players || players.length < MIN_PLAYERS) throw new Error(`Need at least ${MIN_PLAYERS} players.`);
    return {
      id: newId(), startedAt: Date.now(), cfg: fixCfg(cfg),
      players: players.map((p) => ({ ...p })),
      scores: Array(players.length).fill(0),   // while the words show, these include this round's points so far
      turn: -1, phase: 'lobby',                // 'write' | 'reveal' | 'over'
      cue: '', used: [],
      answers: {},                             // seat -> word
      base: [], pts: [],                       // scores before this round, and this round's points
      words: [],                               // [{ w, key, seats }] the different words written
      groups: [],                              // [[word numbers]] the words that count as the same
      settled: {},                             // 'a|b' (word numbers) -> { same, by: 'host'|'vote' }
      shown: 0,                                // how many groups are turned over
      vote: null,                              // { kind: 'join'|'split', a: [words], b: [words], votes: { seat: yes } }
      voteLog: [], endsAt: 0, history: [], winners: [],
    };
  }

  function drawCue(S, rnd) {
    const all = bank(S.cfg.pack);
    let free = all.filter((c) => !S.used.includes(c));
    if (!free.length) { S.used = []; free = all.filter((c) => c !== S.cue); }
    S.cue = free[Math.floor(rnd() * free.length)];
    S.used.push(S.cue);
  }
  function startTurn(S, now = Date.now(), rnd = Math.random) {
    S.turn++;
    drawCue(S, rnd);
    Object.assign(S, { phase: 'write', answers: {}, words: [], groups: [], settled: {}, shown: 0, vote: null, voteLog: [], pts: [], base: S.scores.slice(), endsAt: until(now, S.cfg.writeTime) });
  }
  function newCue(S, now = Date.now(), rnd = Math.random) {
    if (S.phase !== 'write') return 'It isn’t time to write.';
    drawCue(S, rnd);
    S.answers = {};
    if (S.endsAt) S.endsAt = until(now, S.cfg.writeTime);
    return null;
  }

  const active = (S, away = []) => S.players.map((_, k) => k).filter((k) => !away.includes(k) && !S.players[k].out);
  // My word (null takes it back, to change it).
  function answer(S, seat, text) {
    if (S.phase !== 'write') return 'Writing is closed.';
    if (!S.players[seat] || S.players[seat].out) return 'You aren’t in this game.';
    if (text == null) { delete S.answers[seat]; return null; }
    if (/\S\s+\S/.test(String(text))) return 'Just one word!';
    const w = clean(text);
    if (!keyOf(w)) return 'Type a word first.';
    S.answers[seat] = w;
    return null;
  }
  const allAnswered = (S, away = []) => S.phase === 'write' && active(S, away).length > 0 && active(S, away).every((k) => S.answers[k] != null);

  // ───────── turning the words over
  const seatsOf = (S, ws) => ws.flatMap((i) => S.words[i].seats).sort((a, b) => a - b);
  const groupPts = (S, size) => (size < 2 ? 0 : S.cfg.scoring === 'crowd' ? size - 1 : size === 2 ? 3 : 1);
  function score(S) {
    S.pts = Array(S.players.length).fill(0);
    for (const g of S.groups) { const seats = seatsOf(S, g), p = groupPts(S, seats.length); for (const k of seats) S.pts[k] = p; }
    S.scores = S.base.map((b, k) => b + S.pts[k]);
  }
  function reveal(S) {
    if (S.phase !== 'write') return;
    const by = new Map();
    for (const [k, w] of Object.entries(S.answers)) {
      const key = keyOf(w);
      if (!by.has(key)) by.set(key, { w, key, seats: [] });
      by.get(key).seats.push(+k);
    }
    S.words = [...by.values()];
    S.groups = [];
    S.words.forEach((x, i) => {
      const hit = S.groups.filter((g) => g.some((j) => samePlural(S.words[j].key, x.key)));
      S.groups = S.groups.filter((g) => !hit.includes(g));
      S.groups.push([...hit.flat(), i]);
    });
    // the words nobody else wrote first, the biggest match last
    S.groups.sort((a, b) => seatsOf(S, a).length - seatsOf(S, b).length);
    S.phase = 'reveal'; S.endsAt = 0;
    S.shown = S.cfg.slow ? 0 : S.groups.length;
    score(S);
  }
  const allShown = (S) => S.phase === 'reveal' && S.shown >= S.groups.length;
  function showNext(S, all) { if (S.phase === 'reveal') S.shown = all ? S.groups.length : Math.min(S.groups.length, S.shown + 1); }

  // ───────── is it the same word?
  const pair = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const groupOf = (S, w) => S.groups.find((g) => g.includes(w));
  const cross = (a, b) => a.flatMap((x) => b.map((y) => pair(x, y)));
  // The two sides of a question: 'join' = group of word a + group of word b; 'split' = word a out of its group.
  function sides(S, kind, a, b) {
    const ga = groupOf(S, a);
    if (!ga) return null;
    if (kind === 'split') return ga.length > 1 ? [[a], ga.filter((x) => x !== a)] : null;
    const gb = groupOf(S, b);
    return gb && gb !== ga ? [ga.slice(), gb.slice()] : null;
  }
  const involved = (S, two) => seatsOf(S, two.flat());
  // Who may vote: playing now, and none of the words is theirs (so the answer can't change their points).
  const voters = (S, two, away = []) => { const mine = involved(S, two); return active(S, away).filter((k) => !mine.includes(k)); };
  const votedOn = (S, two) => cross(...two).some((p) => S.settled[p]?.by === 'vote');

  function apply(S, kind, two, yes, by) {
    const same = kind === 'join' ? yes : !yes;
    for (const p of cross(...two)) S.settled[p] = { same, by };
    if (yes) {
      if (kind === 'join') S.groups = [...S.groups.filter((g) => !two.some((t) => t[0] === g[0] || g.includes(t[0]))), two.flat()];
      else S.groups = S.groups.flatMap((g) => (g.includes(two[0][0]) ? two : [g]));
      S.shown = S.groups.length;
    }
    score(S);
  }
  function check(S, kind, a, b) {
    if (!allShown(S)) return { err: 'Wait for all the words.' };
    if (S.vote) return { err: 'A vote is going on.' };
    const two = sides(S, kind, a, b);
    if (!two) return { err: 'Pick two different words.' };
    if (votedOn(S, two)) return { err: 'The players already voted on that.' };
    return { two };
  }
  // The host decides (only when none of the words is theirs). yes: do it; no: leave it as it is.
  function decide(S, seat, kind, a, b, yes) {
    const { err, two } = check(S, kind, a, b);
    if (err) return err;
    if (involved(S, two).includes(seat)) return 'One of these is your word, so the players have to vote.';
    apply(S, kind, two, !!yes, 'host');
    return null;
  }
  function askVote(S, kind, a, b, away = [], now = Date.now()) {
    const { err, two } = check(S, kind, a, b);
    if (err) return err;
    if (!voters(S, two, away).length) return 'Nobody can vote: it’s about everyone’s own word. So it stays as it is.';
    S.vote = { kind, a: two[0], b: two[1], votes: {} };
    S.endsAt = until(now, VOTE_SECS);
    return null;
  }
  const canVote = (S, seat, away = []) => !!S.vote && voters(S, [S.vote.a, S.vote.b], away).includes(seat);
  // yes = "they're the same word"
  function castVote(S, seat, same) {
    if (!S.vote) return 'The vote is over.';
    if (!canVote(S, seat)) return 'It’s about your own word, so you can’t vote on this one.';
    S.vote.votes[seat] = !!same;
    return null;
  }
  const allVoted = (S, away = []) => !!S.vote && voters(S, [S.vote.a, S.vote.b], away).every((k) => S.vote.votes[k] != null);
  function endVote(S) {
    const v = S.vote; if (!v) return;
    const all = Object.values(v.votes), same = all.filter(Boolean).length, different = all.length - same;
    const yes = v.kind === 'join' ? same > different : different > same;
    S.vote = null; S.endsAt = 0;
    S.voteLog.push({ a: v.a.map((i) => S.words[i].w), b: v.b.map((i) => S.words[i].w), same, different, result: v.kind === 'join' ? yes : !yes });
    apply(S, v.kind, [v.a, v.b], yes, 'vote');
  }
  // Words that look nearly the same and nobody has decided about yet: [{ a, b, voters }].
  // If the host wrote one of them and nobody else can vote, it isn't asked (it isn't a match).
  function nearMatches(S, host, away = []) {
    if (!allShown(S)) return [];
    const out = [];
    S.groups.forEach((ga, x) => S.groups.slice(x + 1).forEach((gb) => {
      if (cross(ga, gb).some((p) => S.settled[p])) return;
      for (const a of ga) for (const b of gb) {
        if (!looksAlike(S.words[a].key, S.words[b].key)) continue;
        const can = voters(S, [ga, gb], away), own = involved(S, [ga, gb]).includes(host);
        if (own && !can.length) return;
        out.push({ a, b, own, voters: can.length });
        return;
      }
    }));
    return out;
  }

  function addTime(S, ms, now = Date.now()) {
    if (S.phase !== 'write' && !S.vote) return 'Nothing to wait for now.';
    if (!S.endsAt) return 'There’s no time limit.';
    S.endsAt = Math.max(S.endsAt, now) + ms;
    return null;
  }

  // ───────── the next round, or the end
  const inGame = (S) => S.players.map((_, k) => k).filter((k) => !S.players[k].out);
  const topScore = (S) => Math.max(0, ...inGame(S).map((k) => S.scores[k]));
  const isLast = (S) => (S.cfg.end === 'rounds' ? S.turn + 1 >= S.cfg.rounds : topScore(S) >= S.cfg.target);
  function next(S, host = 0, away = [], now = Date.now(), rnd = Math.random) {
    if (S.phase !== 'reveal') return 'Not yet.';
    if (!allShown(S)) return 'Wait for all the words.';
    if (S.vote) return 'Wait for the vote to finish.';
    if (nearMatches(S, host, away).length) return 'First decide about the words that look nearly the same.';
    S.history.push({
      turn: S.turn, cue: S.cue, pts: S.pts.slice(), answers: { ...S.answers }, votes: S.voteLog.slice(),
      groups: S.groups.map((g) => ({ words: g.map((i) => S.words[i].w), seats: seatsOf(S, g), pts: groupPts(S, seatsOf(S, g).length) })),
    });
    if (isLast(S)) {
      S.phase = 'over';
      const top = topScore(S);
      S.winners = inGame(S).filter((k) => S.scores[k] === top);
      S.endedAt = Date.now();
      return null;
    }
    startTurn(S, now, rnd);
    return null;
  }
  const places = (S) => S.scores.map((s) => 1 + S.scores.filter((x) => x > s).length);

  // A player's numbers for the report and stats. twins: matched exactly one other player; crowd: matched two or more.
  function totals(S, k) {
    const t = { answers: 0, twins: 0, crowd: 0 };
    for (const h of S.history) {
      const g = h.groups.find((x) => x.seats.includes(k));
      if (!g) continue;
      t.answers++;
      if (g.seats.length === 2) t.twins++; else if (g.seats.length > 2) t.crowd++;
    }
    return t;
  }

  // What one device may see: no one else's word while writing, only the words turned over so far, no one else's vote.
  function hide(S, seat) {
    const v = JSON.parse(JSON.stringify(S));
    delete v.used;
    if (v.phase === 'write') {
      v.done = Object.keys(S.answers).map(Number);
      v.answers = S.answers[seat] != null ? { [seat]: S.answers[seat] } : {};
    } else if (v.phase === 'reveal') {
      const open = S.groups.slice(0, S.shown).flat();
      if (!allShown(S)) {
        v.words = S.words.map((w, i) => (open.includes(i) ? w : null));
        v.groups = S.groups.map((g, i) => (i < S.shown ? g : null));   // null = still face down
        v.answers = S.answers[seat] != null ? { [seat]: S.answers[seat] } : {};
        v.pts = S.pts.map((p, k) => (open.some((i) => S.words[i].seats.includes(k)) ? p : null));
        v.scores = S.base.slice();
      }
      if (v.vote) { v.vote.done = Object.keys(S.vote.votes).map(Number); v.vote.votes = S.vote.votes[seat] != null ? { [seat]: S.vote.votes[seat] } : {}; }
    }
    return v;
  }

  const api = {
    newGame, startTurn, newCue, answer, allAnswered, reveal, allShown, showNext, decide, askVote, canVote, castVote, allVoted, endVote,
    voters, sides, involved, votedOn, nearMatches, addTime, next, isLast, places, totals, hide, seatsOf, groupPts, clean, keyOf, looksAlike, samePlural, fixCfg, bank,
    CUES, DEFAULTS, TARGETS, ROUNDS, PACKS, MAX_WORD, VOTE_SECS, MIN_PLAYERS, MAX_PLAYERS,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FillBlankEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
