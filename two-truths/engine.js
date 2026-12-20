// Two Truths and a Lie rules (no screen code; also runs in Node for the tests).
//
// 1. Writing: every player secretly writes 3 sentences about themselves (2 true, 1 lie) and marks the lie.
//    The host can pick more rounds ("times around"): then everyone writes that many sets of 3 at the start,
//    and the game goes around once per set, so it lasts longer without stopping to write again.
// 2. Rounds: three sentences are shown and everyone who didn't write them taps the one they think is the lie.
//    - Classic: each round is one player's 3 sentences. That player sits out.
//    - Mixed Up: each round is one player's lie and two OTHER players' truths, with who wrote each one shown.
//      Every sentence is still used exactly once. The 3 writers of a round sit it out.
// 3. Points: +1 for finding the lie. +1 to the liar for each person they fooled. In Mixed Up, a truth
//    that someone picks as the lie fooled them too, so its writer also gets +1.
// The game ends when every round has been played; the most points wins (ties share the win).
(function (root) {
  'use strict';

  const MAX_LEN = 90;   // characters in one sentence

  // ---------------------------------------------------------------- random numbers (seeded, so tests repeat)
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function shuffle(a, r) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const clean = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
  const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

  // ---------------------------------------------------------------- setup
  const MAX_SETS = 4;
  const okSets = (n) => Math.max(1, Math.min(MAX_SETS, Math.floor(Number(n)) || 1));
  // sets: one slot per round around the table; each is null until written, then { items: [3 sentences], lie }.
  function newPlayer(p, n = 1) {
    return { ...p, name: String(p.name || 'Player'), score: 0, sets: Array(n).fill(null), out: false, stats: { right: 0, guessed: 0, fooled: 0 } };
  }
  // A game saved by an older version (one set each) keeps working.
  function upgrade(S) {
    if (!S.sets) S.sets = 1;
    for (const p of S.players) if (!Array.isArray(p.sets)) { p.sets = [p.set || null]; delete p.set; }
    return S;
  }
  const filled = (p) => p.sets.filter(Boolean);
  const allWritten = (p) => p.sets.every(Boolean);

  // opts: { players: [{name, ...}], mode: 'classic'|'mixed', sets: 1-4 (times around),
  //         timers: {write, guess, next} (seconds, 0 = no limit) }
  function newGame(opts) {
    if (!opts.players || opts.players.length < 2) throw new Error('You need at least 2 players.');
    const mode = opts.mode === 'mixed' ? 'mixed' : 'classic';
    const n = okSets(opts.sets);
    return {
      v: 1, id: newId(), startedAt: Date.now(), sets: n,
      mode, chose: mode,                // mode is what is being played; chose is what the host picked
      timers: { write: 0, guess: 0, next: 0, ...(opts.timers || {}) },
      players: opts.players.map((p) => newPlayer(p, n)),
      phase: 'write',                   // 'write' | 'guess' | 'reveal' | 'over'
      rounds: [],                       // [{owner (a classic round) or null (mixed), lap, items: [{text, author, lie}] x3}]
      round: -1,                        // index into rounds
      guesses: {},                      // seat -> item index (this round)
      last: null,                       // the last round's answer and points
      fellBack: false,                  // Mixed Up was picked, but there weren't enough sentences
      winners: null,
      deadline: 0,                      // the host's clock (ms) when the current step's time runs out; 0 = none
    };
  }

  const seats = (S) => S.players.map((_, k) => k);
  const active = (S) => seats(S).filter((k) => !S.players[k].out);
  const writers = (S) => active(S).filter((k) => filled(S.players[k]).length);

  // Someone joins after the start. They can write if it's still writing time; otherwise they just guess.
  function addPlayer(S, p) {
    S.players.push(newPlayer(p, S.sets || 1));
    return S.players.length - 1;
  }

  // ---------------------------------------------------------------- writing
  function checkSet(items, lie) {
    if (!Array.isArray(items) || items.length !== 3) return 'Write 3 sentences.';
    const t = items.map(clean);
    if (t.some((x) => x.length < 3)) return 'Write all 3 sentences.';
    if (new Set(t.map((x) => x.toLowerCase())).size < 3) return 'Make the 3 sentences different.';
    if (![0, 1, 2].includes(lie)) return 'Tap 🤥 next to the one that is the lie.';
    return null;
  }
  // idx: which set (0 = the first). Without it, the first one not written yet.
  function submitSet(S, seat, items, lie, idx) {
    if (S.phase !== 'write') return 'Writing time is over.';
    const p = S.players[seat];
    if (!p || p.out) return 'You are not in this game.';
    const i = idx == null ? p.sets.findIndex((x) => !x) : Number(idx);
    if (!(i >= 0 && i < p.sets.length)) return 'You have written all your sets.';
    lie = Number(lie);
    const err = checkSet(items, lie);
    if (err) return err;
    const t = items.map(clean).map((x) => x.toLowerCase());
    if (p.sets.some((x, j) => x && j !== i && x.items.some((y) => t.includes(y.toLowerCase())))) return 'You already used one of these in another set.';
    p.sets[i] = { items: items.map(clean), lie };
    return null;
  }
  // "Change": take a set back to edit it.
  function unsubmit(S, seat, idx = 0) {
    if (S.phase !== 'write') return 'Writing time is over.';
    const p = S.players[seat];
    if (!p || !(idx >= 0 && idx < p.sets.length)) return 'You are not in this game.';
    p.sets[idx] = null;
    return null;
  }

  // How the game can be played with the sentences that are in: Mixed Up needs 3 writers and someone left to
  // guess each round (4 players); Classic needs 1 writer and someone to guess. null = can't start yet.
  function playMode(S) {
    const w = writers(S).length, n = active(S).length;
    if (S.chose === 'mixed' && w >= 3 && n >= 4) return 'mixed';
    if (w >= 1 && n >= 2) return 'classic';
    return null;
  }

  // setOf: seat -> that player's set for this lap.
  function classicRounds(ks, setOf, r) {
    return shuffle(ks.slice(), r).map((k) => {
      const set = setOf(k);
      return { owner: k, items: shuffle([0, 1, 2], r).map((i) => ({ text: set.items[i], author: k, lie: i === set.lie })) };
    });
  }

  // Each round gets one writer's lie and a truth from two other writers. With the writers in a random order
  // a[0..n-1] and two different random steps d1, d2: round j gets a[j]'s lie and truths from a[j+d1] and
  // a[j+d2] (wrapping around). So every writer gives their lie to one round and a truth to two others:
  // every sentence is used exactly once, and the 3 sentences in a round always come from 3 different people.
  function mixedRounds(ks, setOf, r) {
    const a = shuffle(ks.slice(), r), n = a.length;
    const steps = shuffle(Array.from({ length: n - 1 }, (_, i) => i + 1), r);
    const [d1, d2] = steps;
    const truths = new Map(a.map((k) => {
      const set = setOf(k);
      return [k, shuffle([0, 1, 2].filter((i) => i !== set.lie).map((i) => set.items[i]), r)];
    }));
    const rounds = a.map((k, j) => {
      const set = setOf(k);
      const t1 = a[(j + d1) % n], t2 = a[(j + d2) % n];
      const items = [
        { text: set.items[set.lie], author: k, lie: true },
        { text: truths.get(t1)[0], author: t1, lie: false },
        { text: truths.get(t2)[1], author: t2, lie: false },
      ];
      return { owner: null, items: shuffle(items, r) };
    });
    return shuffle(rounds, r);
  }

  // Writing is over: build the rounds from the sentences that are in. Players who didn't write still guess.
  function startPlay(S, seed) {
    if (S.phase !== 'write') return 'Writing time is already over.';
    const m = playMode(S);
    if (!m) return active(S).length < 2 ? 'You need at least 2 players.' : 'Nobody has finished writing yet.';
    S.fellBack = S.chose === 'mixed' && m === 'classic';
    S.mode = m;
    const r = rng(seed ?? randomSeed());
    // One lap per set: lap L uses each writer's L-th finished set (someone who finished fewer sets sits out the
    // later laps as a writer). A Mixed Up lap with fewer than 3 writers is played Classic.
    S.rounds = [];
    const laps = Math.max(...writers(S).map((k) => filled(S.players[k]).length));
    for (let L = 0; L < laps; L++) {
      const ks = writers(S).filter((k) => filled(S.players[k]).length > L);
      const setOf = (k) => filled(S.players[k])[L];
      const lap = (m === 'mixed' && ks.length >= 3 ? mixedRounds(ks, setOf, r) : classicRounds(ks, setOf, r)).map((R) => ({ ...R, lap: L }));
      // Nobody goes twice in a row where one lap ends and the next begins.
      const prev = S.rounds[S.rounds.length - 1];
      if (prev && lap.length > 1 && prev.owner != null && lap[0].owner === prev.owner) [lap[0], lap[1]] = [lap[1], lap[0]];
      S.rounds.push(...lap);
    }
    S.laps = laps;
    S.round = 0;
    S.phase = 'guess';
    S.guesses = {};
    S.last = null;
    return null;
  }

  // ---------------------------------------------------------------- guessing
  const current = (S) => S.rounds[S.round] || null;
  // The people who wrote this round's sentences sit it out.
  function sittingOut(S, R = current(S)) {
    if (!R) return [];
    return [...new Set(R.items.map((x) => x.author))];
  }
  function guessers(S) {
    const out = sittingOut(S);
    return active(S).filter((k) => !out.includes(k));
  }
  function guess(S, seat, idx) {
    if (S.phase !== 'guess') return 'Not guessing right now.';
    if (!S.players[seat] || S.players[seat].out) return 'You are not in this game.';
    if (!guessers(S).includes(seat)) return 'You wrote one of these, so you sit this one out.';
    idx = Number(idx);
    if (![0, 1, 2].includes(idx)) return 'Pick one of the 3.';
    S.guesses[seat] = idx;
    return null;
  }

  // Seats that the game is waiting on, leaving out those in skip (players who are away).
  function waitingFor(S, skip = []) {
    if (S.phase === 'write') return active(S).filter((k) => !allWritten(S.players[k]) && !skip.includes(k));
    if (S.phase === 'guess') return guessers(S).filter((k) => !(k in S.guesses) && !skip.includes(k));
    return [];
  }

  // ---------------------------------------------------------------- scoring
  // Shows the lie and scores the round. Anyone who didn't guess scores nothing and fools nobody.
  function reveal(S) {
    if (S.phase !== 'guess') return 'Not guessing right now.';
    const R = current(S);
    const lie = R.items.findIndex((x) => x.lie);
    const liar = R.items[lie].author;
    const gains = {};
    const add = (k, n) => { gains[k] = (gains[k] || 0) + n; };
    const picks = {};
    for (const k of guessers(S)) {
      if (!(k in S.guesses)) continue;
      const g = S.guesses[k], p = S.players[k];
      picks[k] = g;
      p.stats.guessed += 1;
      if (g === lie) { add(k, 1); p.stats.right += 1; continue; }
      add(liar, 1); S.players[liar].stats.fooled += 1;
      if (R.owner == null) {   // a Mixed Up round: the truth's writer fooled them too
        const ta = R.items[g].author;
        add(ta, 1); S.players[ta].stats.fooled += 1;
      }
    }
    for (const [k, n] of Object.entries(gains)) S.players[k].score += n;
    S.last = { round: S.round, owner: R.owner, lap: R.lap || 0, items: R.items.map((x) => ({ ...x })), lie, picks, gains };
    S.guesses = {};
    S.phase = 'reveal';
    if (S.round >= S.rounds.length - 1) finish(S);
    return null;
  }

  function finish(S) {
    S.phase = 'over';
    S.deadline = 0;
    const act = active(S);
    const top = Math.max(...act.map((k) => S.players[k].score));
    S.winners = act.filter((k) => S.players[k].score === top);
  }

  function nextRound(S) {
    if (S.phase !== 'reveal') return 'The round is not over yet.';
    if (S.round >= S.rounds.length - 1) { finish(S); return null; }
    S.round += 1;
    S.phase = 'guess';
    S.guesses = {};
    return null;
  }

  // ---------------------------------------------------------------- the host takes someone out (or lets them back)
  // In Classic, their rounds that haven't been played are dropped. In Mixed Up their sentences are mixed into
  // other rounds, so those stay. Their points stay with them in case they come back.
  function removePlayer(S, seat) {
    const p = S.players[seat];
    if (!p || p.out) return 'They are not in the game.';
    p.out = true;
    delete S.guesses[seat];
    if (S.phase === 'write') p.sets = p.sets.map(() => null);
    else if (S.mode === 'classic' && (S.phase === 'guess' || S.phase === 'reveal')) {
      const from = S.phase === 'guess' ? S.round : S.round + 1;
      const wasCurrent = S.phase === 'guess' && S.rounds[S.round]?.owner === seat;
      S.rounds = S.rounds.filter((R, i) => i < from || R.owner !== seat);
      if (wasCurrent) {
        S.guesses = {};
        if (S.round >= S.rounds.length) { S.round = S.rounds.length - 1; finish(S); }
      } else if (S.phase === 'reveal' && S.round >= S.rounds.length - 1) finish(S);
    }
    if (S.phase !== 'over' && active(S).length < 2) finish(S);
    return null;
  }
  function bringBack(S, seat) {
    const p = S.players[seat];
    if (!p || !p.out) return 'They are already in the game.';
    if (S.phase === 'over') return 'The game is over.';
    p.out = false;
    return null;
  }

  // Place of each player still in the game (1 = best; ties share a place). Players taken out get null.
  function places(S) {
    const sc = active(S).map((k) => S.players[k].score);
    return S.players.map((p) => (p.out ? null : 1 + sc.filter((x) => x > p.score).length));
  }

  const api = {
    MAX_LEN, MAX_SETS, okSets, upgrade, filled, allWritten, rng, shuffle, clean, newGame, addPlayer, active, writers, checkSet, submitSet, unsubmit, playMode,
    startPlay, current, sittingOut, guessers, guess, waitingFor, reveal, nextRound, removePlayer, bringBack, places,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TwoTruthsEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
