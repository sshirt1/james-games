// Draw & Guess rules (no screen code; also runs in Node for the tests).
//
// Three ways to play:
// - ⚡ First to Guess ('classic'): one person draws, everyone else types guesses. The drawer picks 1 of 3 words.
//   The first person to guess it gets +1, the drawer gets +1, and the round ends.
// - ⭐ Speed Points ('points'): like First to Guess, but everyone who guesses it scores. A guess is worth more the
//   sooner it comes: 10 points at the start, going down as time passes and by 1 more for every letter the hint
//   shows (never less than 1). The round ends when everyone has it, or time runs out (no points then). The drawer
//   gets the average of everyone's points (people who didn't get it count as 0), so the more people get it, and
//   the faster, the more the drawer gets.
// - 🏁 Team Race ('teams'): players split into teams. Each round every team has one drawer, all drawing the SAME
//   word, and each team only sees its own drawer's picture. Everyone sees every wrong guess (from all teams).
//   The first team to guess it wins the round (+1 for the team). A drawer can also tap "They got it!" (for a
//   word said out loud on the mic). Drawers take turns inside each team.
//
// Guesses are typed and must be spelled right (capitals, spaces and dashes don't matter). A guess that is one
// letter off is "So close!" and is only shown to the person who typed it.
//
// Hints: after some time (the host's choice) the blanks show how many letters the word has, and later letters
// start to appear one at a time (never more than half of them).
(function (root) {
  'use strict';

  const MAX_GUESS = 30;
  const FEED_MAX = 60;            // guesses kept in the shared list
  const LETTER_EVERY = 15;        // seconds between letters once letters have started
  const MAX_WORTH = 10;           // Speed Points: what a guess is worth right at the start
  const SLOW_SECONDS = 120;       // Speed Points with no time limit: the time part runs out after this long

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
  const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

  // ---------------------------------------------------------------- words and guesses
  const norm = (t) => String(t == null ? '' : t).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const cleanGuess = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, MAX_GUESS);
  // One letter added, missing, changed, or two letters swapped.
  function oneOff(a, b) {
    if (a === b) return false;
    if (Math.abs(a.length - b.length) > 1) return false;
    if (a.length === b.length) {
      const d = [];
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i);
      if (d.length === 1) return true;
      return d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]];
    }
    const [s, l] = a.length < b.length ? [a, b] : [b, a];
    let i = 0;
    while (i < s.length && s[i] === l[i]) i++;
    return s.slice(i) === l.slice(i + 1);
  }
  // 'right' | 'close' | 'wrong'
  function checkGuess(word, guess) {
    const w = norm(word), g = norm(guess);
    if (!g) return 'wrong';
    if (g === w) return 'right';
    return w.length >= 4 && oneOff(w, g) ? 'close' : 'wrong';
  }

  // ---------------------------------------------------------------- setup
  function newPlayer(p) {
    return { ...p, name: String(p.name || 'Player'), score: 0, out: false, team: p.team ?? null,
      stats: { got: 0, drew: 0, drawGot: 0 } };   // words guessed, turns drawn, people/teams who got my drawings
  }

  // Split seats into n teams, as even as possible (in the given order).
  function splitTeams(seats, n) {
    const t = Array.from({ length: n }, () => []);
    seats.forEach((k, i) => t[i % n].push(k));
    return t;
  }

  // opts: { players: [{name, team?}], mode: 'classic'|'points'|'teams', teams: [[seat,...],...] (Team Race),
  //   turns: times each person draws (classic) / around each team (teams),
  //   words: { easy:[], medium:[], hard:[] }, level: 'easy'|'medium'|'hard'|'mix',
  //   timers: { pick, draw, next } (seconds, 0 = no limit), hints: { length, letters } (seconds; -1 = never) }
  function newGame(opts, seed) {
    const players = opts.players || [];
    const mode = ['teams', 'points'].includes(opts.mode) ? opts.mode : 'classic';
    if (players.length < 2) throw new Error('You need at least 2 players.');
    const r = rng(seed ?? randomSeed());
    const S = {
      v: 1, id: newId(), startedAt: Date.now(), mode,
      turns: Math.max(1, Math.min(5, opts.turns || 1)),
      level: ['easy', 'medium', 'hard', 'mix'].includes(opts.level) ? opts.level : 'easy',
      timers: { pick: 20, draw: 90, next: 15, ...(opts.timers || {}) },
      hints: { length: 0, letters: 30, ...(opts.hints || {}) },
      players: players.map(newPlayer),
      teams: [],                  // Team Race: [{ name, emoji, members: [seat], score, next }]
      order: [],                  // First to Guess and Speed Points: drawer of each round, in order
      phase: 'pick',              // 'pick' | 'draw' | 'reveal' | 'over'
      round: -1, nRounds: 0,
      word: '', choices: [],      // the word being drawn (host only), and the 3 the drawer can pick from
      drawers: [],                // seats drawing this round
      got: [],                    // classic: seats who got it, in order. teams: [{team, seat}] (only the winner)
      feed: [],                   // guesses everyone sees: [{seat, text}] (and {seat, got:true})
      close: {},                  // seat -> the last "so close" guess (only that player sees it)
      elapsed: 0,                 // seconds the drawing has been going (the host counts)
      reveal: [],                 // letter positions, in the order they appear
      used: [],                   // words already used this game
      last: null, winners: null, deadline: 0,
      seed: Math.floor(r() * 2 ** 31),
    };
    S.bank = buildBank(opts.words || {}, S.level, r);
    if (mode === 'teams') {
      const t = (opts.teams || splitTeams(shuffle(players.map((_, k) => k), r), Math.max(2, Math.min(4, opts.nTeams || 2))))
        .map((m) => m.filter((k) => k >= 0 && k < players.length));
      if (t.length < 2) throw new Error('You need at least 2 teams.');
      if (t.some((m) => m.length < 2)) throw new Error('Every team needs at least 2 players.');
      S.teams = t.map((m, i) => ({ ...TEAMS[i % TEAMS.length], members: m.slice(), score: 0, next: 0 }));
      S.teams.forEach((T, i) => T.members.forEach((k) => { S.players[k].team = i; }));
      S.nRounds = Math.max(...S.teams.map((T) => T.members.length)) * S.turns;
    } else {
      S.order = [];
      const seats = shuffle(players.map((_, k) => k), r);
      for (let i = 0; i < S.turns; i++) S.order.push(...seats);
      S.nRounds = S.order.length;
    }
    startRound(S, 0);
    return S;
  }

  const TEAMS = [
    { name: 'Red', emoji: '🔴', color: '#e03131' },
    { name: 'Blue', emoji: '🔵', color: '#1c7ed6' },
    { name: 'Green', emoji: '🟢', color: '#2f9e44' },
    { name: 'Yellow', emoji: '🟡', color: '#f59f00' },
  ];

  function buildBank(words, level, r) {
    const pick = level === 'mix' ? ['easy', 'medium', 'hard'] : [level];
    const all = [...new Set(pick.flatMap((l) => words[l] || []))];
    return shuffle(all.length ? all : ['cat', 'dog', 'sun', 'tree', 'house', 'fish', 'car', 'apple'], r);
  }
  function nextWords(S, n) {
    const out = [];
    while (out.length < n) {
      if (!S.bank.length) { S.bank = shuffle(S.used.slice(), rng(S.seed++)); S.used = []; if (!S.bank.length) break; }
      const w = S.bank.pop();
      if (!out.includes(w)) out.push(w);
    }
    return out;
  }
  function useWord(S, w) {
    S.word = w;
    S.used.push(w);
    // Letters appear in a random order (spaces and dashes are always shown).
    const pos = [...w].map((c, i) => (/[a-z0-9]/i.test(c) ? i : -1)).filter((i) => i >= 0);
    S.reveal = shuffle(pos, rng(S.seed++));
  }

  const seats = (S) => S.players.map((_, k) => k);
  const active = (S) => seats(S).filter((k) => !S.players[k].out);
  const teamActive = (S, t) => S.teams[t].members.filter((k) => !S.players[k].out);
  // Teams that can play this round (2 or more people still in).
  const liveTeams = (S) => S.teams.map((_, t) => t).filter((t) => teamActive(S, t).length >= 2);

  function startRound(S, i) {
    S.round = i;
    S.got = []; S.gains = {}; S.feed = []; S.close = {}; S.elapsed = 0; S.word = ''; S.choices = []; S.reveal = [];
    if (S.mode === 'teams') {
      S.drawers = liveTeams(S).map((t) => {
        const m = teamActive(S, t), T = S.teams[t];
        const k = m[T.next % m.length];
        T.next += 1;
        return k;
      });
      if (S.drawers.length < 2) { finish(S); return; }
      useWord(S, nextWords(S, 1)[0]);
      S.drawers.forEach((k) => { S.players[k].stats.drew += 1; });
      S.phase = 'draw';
    } else {
      S.drawers = [S.order[i]];
      S.choices = nextWords(S, 3);
      S.phase = 'pick';
    }
  }

  // First to Guess and Speed Points: the drawer picks one of the 3 words (or time runs out and the game picks).
  function pickWord(S, seat, idx) {
    if (S.phase !== 'pick') return 'Not picking a word right now.';
    if (seat != null && seat !== S.drawers[0]) return 'It’s not your turn to draw.';
    idx = idx == null ? 0 : Number(idx);
    if (!(idx >= 0 && idx < S.choices.length)) return 'Pick one of the words.';
    useWord(S, S.choices[idx]);
    S.choices = [];
    S.players[S.drawers[0]].stats.drew += 1;
    S.phase = 'draw';
    return null;
  }
  // Host tool: a different word (Team Race, or a drawer who's stuck).
  function newWord(S) {
    if (S.phase === 'pick') { S.choices = nextWords(S, 3); return null; }
    if (S.phase !== 'draw') return 'Not drawing right now.';
    if (S.got.length) return 'Someone already got this word.';
    useWord(S, nextWords(S, 1)[0]);
    S.elapsed = 0; S.close = {};
    return null;
  }

  // ---------------------------------------------------------------- who sees what
  const isDrawer = (S, k) => S.drawers.includes(k);
  // The drawer whose picture seat k sees while drawing (null = none: their team sits this round out).
  function canvasFor(S, k) {
    if (S.mode !== 'teams') return S.drawers[0] ?? null;
    const p = S.players[k];
    if (!p || p.out || p.team == null) return null;
    return S.drawers.find((d) => S.players[d].team === p.team) ?? null;
  }
  // Seats who can guess right now.
  function guessers(S) {
    if (S.phase !== 'draw') return [];
    if (S.mode === 'teams') {
      const playing = new Set(S.drawers.map((d) => S.players[d].team));
      return active(S).filter((k) => !isDrawer(S, k) && playing.has(S.players[k].team));
    }
    return active(S).filter((k) => !isDrawer(S, k) && !S.got.includes(k));
  }
  // Seats the round is waiting on, leaving out those in skip (players who are away).
  function waitingFor(S, skip = []) {
    if (S.phase === 'pick') return S.drawers.filter((k) => !skip.includes(k));
    if (S.phase === 'draw') return S.mode === 'teams' ? [] : guessers(S).filter((k) => !skip.includes(k));
    return [];
  }

  // The hint: an array of letters (null = blank, ' ' etc. shown as is), or null when not showing the length yet.
  function hint(S) {
    if (S.phase !== 'draw' || !S.word) return null;
    const h = S.hints, t = S.elapsed;
    const lettersOn = h.letters >= 0 && t >= h.letters;
    if (!lettersOn && !(h.length >= 0 && t >= h.length)) return null;
    const max = Math.floor(S.reveal.length / 2);
    const n = lettersOn ? Math.min(max, 1 + Math.floor((t - h.letters) / LETTER_EVERY)) : 0;
    const shown = new Set(S.reveal.slice(0, n));
    return [...S.word].map((c, i) => (/[a-z0-9]/i.test(c) ? (shown.has(i) ? c : null) : c));
  }
  const hintKey = (S) => { const h = hint(S); return h ? h.map((c) => c ?? '_').join('') : ''; };

  // ---------------------------------------------------------------- guessing
  // Returns { err } or { result: 'right'|'close'|'wrong' }.
  function guess(S, seat, text) {
    if (S.phase !== 'draw') return { err: 'Not guessing right now.' };
    const p = S.players[seat];
    if (!p || p.out) return { err: 'You are not in this game.' };
    if (isDrawer(S, seat)) return { err: 'You’re drawing!' };
    if (!guessers(S).includes(seat)) return { err: S.mode === 'teams' ? 'Your team isn’t playing this round.' : 'You already got it!' };
    text = cleanGuess(text);
    if (!norm(text)) return { err: 'Type a guess.' };
    const res = checkGuess(S.word, text);
    if (res === 'right') { gotIt(S, seat); return { result: 'right' }; }
    if (res === 'close') { S.close[seat] = text; return { result: 'close' }; }
    S.feed.push({ seat, text });
    if (S.feed.length > FEED_MAX) S.feed.splice(0, S.feed.length - FEED_MAX);
    return { result: 'wrong' };
  }

  // Someone got it (typed it, or their drawer said so).
  function gotIt(S, seat) {
    const p = S.players[seat];
    p.stats.got += 1;
    S.feed.push({ seat, got: true });
    if (S.mode === 'teams') {
      const t = p.team;
      S.got = [{ team: t, seat }];
      S.teams[t].score += 1;
      const d = S.drawers.find((k) => S.players[k].team === t);
      if (d != null) S.players[d].stats.drawGot += 1;
      endRound(S);
      return;
    }
    S.got.push(seat);
    const d = S.drawers[0];
    S.players[d].stats.drawGot += 1;
    const n = S.mode === 'points' ? worth(S) : 1;
    p.score += n;
    S.gains[seat] = n;
    S.feed[S.feed.length - 1].n = n;
    if (S.mode === 'classic') {          // first to guess: the drawer gets a point too, and the round is over
      S.players[d].score += 1;
      S.gains[d] = 1;
      endRound(S);
    } else if (!guessers(S).length) endRound(S);
  }

  // Speed Points: what a right guess is worth right now (see the top of this file).
  function worth(S) {
    const total = S.timers.draw > 0 ? S.timers.draw : SLOW_SECONDS;
    const left = Math.max(0, 1 - S.elapsed / total);
    const h = hint(S);
    const letters = h ? h.filter((c) => c != null && /[a-z0-9]/i.test(c)).length : 0;
    return Math.max(1, Math.round(2 + (MAX_WORTH - 2) * left) - letters);
  }

  // A drawer taps "They got it!" (the word was said out loud). Classic: pick who said it. Teams: their team wins
  // (credited to the guesser they pick, or the first teammate).
  function markGot(S, drawer, seat) {
    if (S.phase !== 'draw') return 'Not drawing right now.';
    if (!isDrawer(S, drawer)) return 'Only the drawer can say who got it.';
    if (S.mode === 'teams') {
      const t = S.players[drawer].team;
      const mates = teamActive(S, t).filter((k) => k !== drawer);
      const k = seat != null && mates.includes(Number(seat)) ? Number(seat) : mates[0];
      if (k == null) return 'Nobody on your team is guessing.';
      gotIt(S, k);
      return null;
    }
    seat = Number(seat);
    if (!guessers(S).includes(seat)) return 'They can’t get it now.';
    gotIt(S, seat);
    return null;
  }

  // ---------------------------------------------------------------- end of a round
  function endRound(S) {
    if (S.phase === 'pick') pickWord(S, null, 0);
    if (S.phase !== 'draw') return 'Not drawing right now.';
    if (S.mode === 'points') {
      // The drawer gets the average of everyone's points (people who didn't get it count as 0).
      const d = S.drawers[0];
      const others = active(S).filter((k) => k !== d).length;
      const sum = S.got.reduce((n, k) => n + (S.gains[k] || 0), 0);
      const n = others ? Math.round(sum / others) : 0;
      if (n) { S.players[d].score += n; S.gains[d] = n; }
    }
    S.last = {
      round: S.round, word: S.word, drawers: S.drawers.slice(), got: S.got.slice(), gains: { ...S.gains },
      team: S.mode === 'teams' ? (S.got[0]?.team ?? null) : null,
    };
    S.phase = 'reveal';
    S.deadline = 0;
    if (S.round >= S.nRounds - 1) finish(S);
    return null;
  }

  function nextRound(S) {
    if (S.phase !== 'reveal') return 'The round is not over yet.';
    if (S.round >= S.nRounds - 1) { finish(S); return null; }
    startRound(S, S.round + 1);
    return null;
  }

  // First to Guess and Speed Points: the drawer is away while picking, so their turn is passed (nothing is shown).
  function passTurn(S) {
    if (S.phase !== 'pick') return 'Not picking a word right now.';
    if (S.round >= S.nRounds - 1) { finish(S); return null; }
    startRound(S, S.round + 1);
    return null;
  }

  // The host goes on: pick for the drawer, end the drawing, or go to the next round.
  function skip(S) {
    if (S.phase === 'pick') return pickWord(S, null, 0);
    if (S.phase === 'draw') return endRound(S);
    if (S.phase === 'reveal') return nextRound(S);
    return 'The game is over.';
  }

  function finish(S) {
    S.phase = 'over';
    S.deadline = 0;
    S.word = '';
    if (S.mode === 'teams') {
      const top = Math.max(...S.teams.map((T) => T.score));
      S.winTeams = S.teams.map((_, t) => t).filter((t) => S.teams[t].score === top);
      S.winners = active(S).filter((k) => S.winTeams.includes(S.players[k].team));
    } else {
      const act = active(S);
      const top = Math.max(...act.map((k) => S.players[k].score));
      S.winners = act.filter((k) => S.players[k].score === top);
    }
  }

  // Final score of a player: their own points, or their team's in Team Race.
  const scoreOf = (S, k) => (S.mode === 'teams' ? (S.teams[S.players[k].team]?.score ?? 0) : S.players[k].score);
  function places(S) {
    const sc = active(S).map((k) => scoreOf(S, k));
    return S.players.map((p, k) => (p.out ? null : 1 + sc.filter((x) => x > scoreOf(S, k)).length));
  }

  // ---------------------------------------------------------------- joining late, taking out, letting back
  // A late joiner guesses. In Team Race they go on the smallest team (and take turns drawing there).
  function addPlayer(S, p) {
    S.players.push(newPlayer(p));
    const k = S.players.length - 1;
    if (S.mode === 'teams') {
      const t = S.teams.map((_, i) => i).sort((a, b) => teamActive(S, a).length - teamActive(S, b).length)[0];
      S.teams[t].members.push(k);
      S.players[k].team = t;
    }
    return k;
  }

  function removePlayer(S, seat) {
    const p = S.players[seat];
    if (!p || p.out) return 'They are not in the game.';
    p.out = true;
    delete S.close[seat];
    if (S.mode !== 'teams') {
      // Their turns still to come are dropped.
      const from = S.phase === 'reveal' || S.phase === 'over' ? S.round + 1 : S.round;
      const drawingNow = S.phase === 'draw' && S.drawers[0] === seat;
      const pickingNow = S.phase === 'pick' && S.drawers[0] === seat;
      const keep = S.order.slice(0, from).concat(S.order.slice(from).filter((k) => k !== seat));
      if (drawingNow) keep.splice(from, 0, seat);   // the drawing so far is shown, then the game goes on
      S.order = keep; S.nRounds = keep.length;
      if (drawingNow) endRound(S);
      else if (pickingNow) { if (from >= S.nRounds) finish(S); else startRound(S, from); }
      else if (S.phase === 'draw' && !guessers(S).length) endRound(S);
      else if (S.phase === 'reveal' && S.round >= S.nRounds - 1) finish(S);
    } else if (S.phase === 'draw' && isDrawer(S, seat)) {
      // Their team stops for this round (their drawing is gone). The others keep racing.
      S.drawers = S.drawers.filter((k) => k !== seat);
      if (!S.drawers.length) endRound(S);
    }
    if (S.phase !== 'over' && active(S).length < 2) finish(S);
    if (S.phase !== 'over' && S.mode === 'teams' && liveTeams(S).length < 2 && S.phase === 'reveal') finish(S);
    return null;
  }
  function bringBack(S, seat) {
    const p = S.players[seat];
    if (!p || !p.out) return 'They are already in the game.';
    if (S.phase === 'over') return 'The game is over.';
    p.out = false;
    return null;
  }

  const api = {
    MAX_GUESS, LETTER_EVERY, MAX_WORTH, TEAMS, worth, rng, shuffle, norm, oneOff, checkGuess, splitTeams, newGame, nextWords,
    pickWord, newWord, active, teamActive, liveTeams, isDrawer, canvasFor, guessers, waitingFor, hint, hintKey,
    guess, markGot, endRound, nextRound, passTurn, skip, scoreOf, places, addPlayer, removePlayer, bringBack,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DrawGuessEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
