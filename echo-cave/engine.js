// Echo Cave rules (no screen code; also runs in Node for the tests).
// The whole crew plays together. Each round one player (taking turns around the table) is the explorer, lost in the dark:
//  pick:   the explorer picks a tunnel (easy, tricky or deep) without seeing the secret word in it. Deeper is worth more 💎.
//  clue:   everyone else sees the word and secretly shouts one word as a clue. With only 2 of them, they shout 2 each.
//  check:  clues that match are echoes: they cancel out. The game finds the same word (and plurals and so on) by itself;
//          the host can mark or unmark others, then taps 👍 (the next player does it when the host explores).
//  guess:  the explorer sees only the clues with no echo and gets one guess. A 🔦 torch (a few per game) brings one echoed
//          clue back. The round only ends with a guess (or the host skipping it): never by itself.
//  reveal: right = the tunnel's 💎, +1 if nothing echoed. Wrong = drop 1 💎. Skipped by the host = 0.
// Reach the goal (2 💎 a round) by the end and the crew gets out of the cave.
(function (root) {
  'use strict';
  const WORDS = root.EC_WORDS || (typeof require !== 'undefined' ? require('./words.js').WORDS : { easy: [], tricky: [], deep: [] });
  const TUNNELS = { easy: { name: 'Easy', gems: 2 }, tricky: { name: 'Tricky', gems: 3 }, deep: { name: 'Deep', gems: 4 } };
  const MIN_PLAYERS = 3, MAX_CLUE = 24, MAX_GUESS = 30, PICK_TIME = 30, GEMS_A_ROUND = 2;

  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const clean = (t, max) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const until = (now, secs) => (secs > 0 ? now + secs * 1000 : 0);
  // just the letters and numbers, no accents or capitals
  const plain = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  // the same for run / runs / running, berry / berries, bake / baked
  function stem(t) {
    let w = plain(t);
    if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
    else if (w.length > 4 && /(s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
    const cut = w.length > 5 && w.endsWith('ing') ? w.slice(0, -3) : w.length > 4 && w.endsWith('ed') ? w.slice(0, -2) : null;
    if (cut && /[aeiouy]/.test(cut)) w = cut.replace(/([^aeiouls])\1$/, '$1');
    if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
    return w;
  }
  // at most one letter wrong, missing, extra, or two swapped
  function oneOff(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  }
  const isRight = (guess, word) => !!plain(guess) && (stem(guess) === stem(word) || (plain(word).length >= 6 && oneOff(plain(guess), plain(word))));

  // players: [{ name }]; cfg: { clueTime, checkTime, guessTime (seconds, 0 = no limit), laps, torches }
  function newGame({ players, cfg }) {
    if (!players || players.length < MIN_PLAYERS) throw new Error(`Need at least ${MIN_PLAYERS} players.`);
    const c = { clueTime: 60, checkTime: 45, guessTime: 60, laps: 1, torches: 2, ...cfg };
    const total = players.length * c.laps;
    return {
      id: newId(), startedAt: Date.now(), cfg: c, players: players.map((p) => ({ ...p })),
      gems: 0, torches: c.torches, total, goal: total * GEMS_A_ROUND,
      turn: -1, phase: 'lobby', explorer: null, level: null, word: '', used: [], slots: 1,
      clues: {},        // seat -> [text, …] while clues come in
      cards: [],        // from the check on: [{ seat, text, group }]; group 0 = no echo, others share a number
      ready: {}, lit: [], endsAt: 0, history: [], last: null, won: false,
    };
  }

  const crew = (S, away = []) => S.players.map((_, k) => k).filter((k) => k !== S.explorer && !away.includes(k));
  const isCrew = (S, seat) => !!S.players[seat] && seat !== S.explorer;

  function startTurn(S, now = Date.now(), away = []) {
    S.turn++;
    const n = S.players.length;
    // the next person around the table (someone who joined in the middle of the game sits at the end)
    let p = S.explorer == null ? 0 : (S.explorer + 1) % n;
    for (let i = 0; i < n && away.includes(p); i++) p = (p + 1) % n;
    Object.assign(S, { explorer: p, phase: 'pick', level: null, word: '', clues: {}, cards: [], ready: {}, lit: [], last: null, slots: 1 });
    S.endsAt = S.cfg.clueTime ? until(now, PICK_TIME) : 0;
  }

  // Someone joins in the middle of a game: they sit at the end, get a turn in every trip around the table that's left,
  // and the goal grows with the extra rounds. Returns their seat.
  function addPlayer(S, player) {
    const added = Math.ceil(Math.max(0, S.total - S.turn - 1) / S.players.length);
    S.players.push({ ...player });
    S.total += added; S.goal += added * GEMS_A_ROUND;
    if (S.phase === 'check') S.ready[S.players.length - 1] = true;   // the others don't wait for them
    return S.players.length - 1;
  }

  function drawWord(S) {
    let free = WORDS[S.level].filter((w) => !S.used.includes(w));
    if (!free.length) { S.used = S.used.filter((w) => !WORDS[S.level].includes(w)); free = WORDS[S.level].slice(); }
    S.word = free[Math.floor(Math.random() * free.length)];
    S.used.push(S.word);
  }
  function pick(S, seat, level, now = Date.now(), away = []) {
    if (S.phase !== 'pick') return 'The tunnel is already picked.';
    if (seat !== S.explorer) return 'Only the explorer picks the tunnel.';
    if (!Object.prototype.hasOwnProperty.call(TUNNELS, level)) return 'Pick one of the tunnels.';
    S.level = level; drawWord(S);
    S.slots = crew(S, away).length <= 2 ? 2 : 1;
    S.phase = 'clue';
    S.endsAt = until(now, S.cfg.clueTime);
    return null;
  }
  // A word someone in the crew doesn't know: a new one, and everyone starts again.
  function newWord(S, seat, now = Date.now()) {
    if (S.phase !== 'clue') return 'It’s too late to change the word.';
    if (!isCrew(S, seat)) return 'The explorer can’t change the word.';
    if (Object.keys(S.clues).length) return 'Someone already sent a clue for this word.';
    drawWord(S);
    S.endsAt = until(now, S.cfg.clueTime);
    return null;
  }

  // Why a clue isn't allowed, or null. Also used on the player's own screen.
  function badClue(text, word) {
    const t = clean(text, MAX_CLUE);
    if (!plain(t)) return 'Type a clue first.';
    if (/\s/.test(t)) return 'Just one word!';
    const a = plain(t), b = plain(word);
    if (stem(t) === stem(word) || (b.length > 2 && a.includes(b)) || (a.length > 3 && b.includes(a))) return `“${t}” is too close to the secret word.`;
    return null;
  }
  function giveClues(S, seat, list) {
    if (S.phase !== 'clue') return 'It isn’t time for clues.';
    if (!isCrew(S, seat)) return 'The explorer doesn’t give a clue!';
    const mine = (Array.isArray(list) ? list : [list]).map((t) => clean(t, MAX_CLUE)).filter(Boolean).slice(0, S.slots);
    if (!mine.length) return 'Type a clue first.';
    for (const t of mine) { const bad = badClue(t, S.word); if (bad) return bad; }
    if (mine.length === 2 && stem(mine[0]) === stem(mine[1])) return 'Your two clues need to be different.';
    S.clues[seat] = mine;
    return null;
  }
  function takeBack(S, seat) {
    if (S.phase !== 'clue') return 'It’s too late to change it.';
    delete S.clues[seat];
    return null;
  }
  const allClued = (S, away = []) => S.phase === 'clue' && crew(S, away).every((k) => S.clues[k]);

  // Clues are in: find the echoes. With no clues at all there's nothing to guess from, so the round is skipped.
  function toCheck(S, now = Date.now(), away = []) {
    if (S.phase !== 'clue') return;
    S.cards = Object.entries(S.clues).flatMap(([k, l]) => l.map((text) => ({ seat: +k, text, group: 0 })));
    if (!S.cards.length) { skipTurn(S, away); return; }
    let g = 0;
    S.cards.forEach((c, i) => {
      if (c.group) return;
      const same = S.cards.filter((x, j) => j > i && stem(x.text) === stem(c.text));
      if (same.length) { g++; for (const x of [c, ...same]) x.group = g; }
    });
    S.ready = {};
    S.phase = 'check';
    S.endsAt = until(now, S.cfg.checkTime);
  }
  const groupSize = (S, g) => S.cards.filter((c) => c.group === g).length;
  // The crew says these two clues are the same (or, if they already are, that card b isn't an echo after all).
  function link(S, seat, a, b) {
    if (S.phase !== 'check') return 'The check is over.';
    if (!isCrew(S, seat)) return 'No peeking, explorer!';
    const x = S.cards[a], y = S.cards[b];
    if (!x || !y || x === y) return 'Pick two clues.';
    if (x.group && x.group === y.group) return 'Those already echo.';
    const g = x.group || y.group || Math.max(0, ...S.cards.map((c) => c.group)) + 1;
    for (const old of [x.group, y.group]) if (old) S.cards.forEach((c) => { if (c.group === old) c.group = g; });
    x.group = g; y.group = g;
    S.ready = {};
    return null;
  }
  function unlink(S, seat, a) {
    if (S.phase !== 'check') return 'The check is over.';
    if (!isCrew(S, seat)) return 'No peeking, explorer!';
    const x = S.cards[a];
    if (!x?.group) return 'That clue has no echo.';
    const g = x.group; x.group = 0;
    if (groupSize(S, g) < 2) S.cards.forEach((c) => { if (c.group === g) c.group = 0; });
    S.ready = {};
    return null;
  }
  function agree(S, seat, on) {
    if (S.phase !== 'check') return 'The check is over.';
    if (!isCrew(S, seat)) return 'No peeking, explorer!';
    if (on) S.ready[seat] = true; else delete S.ready[seat];
    return null;
  }
  // Who checks for echoes: the host. When the host is the explorer they can't see the word, so the next player who's here.
  function checker(S, host, away = []) {
    if (host !== S.explorer && isCrew(S, host)) return host;
    const n = S.players.length;
    for (let i = 1; i < n; i++) { const k = (S.explorer + i) % n; if (!away.includes(k)) return k; }
    return -1;
  }
  const allReady = (S, who) => S.phase === 'check' && !!S.ready[who];
  function toGuess(S, now = Date.now()) {
    if (S.phase !== 'check') return;
    S.lit = [];
    S.phase = 'guess';
    S.endsAt = until(now, S.cfg.guessTime);
  }

  // What the explorer can see: clues with no echo, and ones a torch brought back.
  const heard = (S) => S.cards.filter((c, i) => !c.group || S.lit.includes(i));
  const darkGroups = (S) => [...new Set(S.cards.filter((c) => c.group).map((c) => c.group))].filter((g) => !S.cards.some((c, i) => c.group === g && S.lit.includes(i)));
  // 🔦 brings back one echoed clue: from the biggest echo first.
  function torch(S, seat) {
    if (S.phase !== 'guess') return 'You can’t light a torch now.';
    if (seat !== S.explorer) return 'Only the explorer can light a torch.';
    if (S.torches < 1) return 'No torches left!';
    const dark = darkGroups(S).sort((a, b) => groupSize(S, b) - groupSize(S, a));
    if (!dark.length) return 'There are no echoes to light up.';
    S.lit.push(S.cards.findIndex((c) => c.group === dark[0]));
    S.torches--;
    return null;
  }

  function finish(S, how, guess, away) {
    const echoes = S.cards.filter((c) => c.group).length;
    const bonus = how === 'right' && !echoes ? 1 : 0;
    const gain = how === 'right' ? TUNNELS[S.level].gems + bonus : how === 'wrong' ? -Math.min(1, S.gems) : 0;
    S.gems += gain;
    S.last = {
      turn: S.turn, explorer: S.explorer, level: S.level, word: S.word, how, guess, bonus, gain, gems: S.gems,
      cards: S.cards.map((c, i) => ({ ...c, lit: S.lit.includes(i) })), torches: S.lit.length, away: away.slice(),
    };
    S.history.push(S.last);
    S.phase = 'reveal';
    S.endsAt = 0;
  }
  function guess(S, seat, text, away = []) {
    if (S.phase !== 'guess') return 'It isn’t time to guess.';
    if (seat !== S.explorer) return 'Only the explorer guesses!';
    const t = clean(text, MAX_GUESS);
    if (!plain(t)) return 'Type your guess first.';
    finish(S, isRight(t, S.word) ? 'right' : 'wrong', t, away);
    return null;
  }
  // The host's call on a guess (only the host: checked in game.js): count a wrong one as right, or the other way around.
  function judgeGuess(S, seat, right) {
    const L = S.last;
    if (S.phase !== 'reveal' || !['right', 'wrong'].includes(L?.how) || right === (L.how === 'right')) return 'There’s nothing to change.';
    S.gems -= L.gain;
    L.how = right ? 'right' : 'wrong';
    L.bonus = right && !L.cards.some((c) => c.group) ? 1 : 0;
    L.gain = right ? TUNNELS[L.level].gems + L.bonus : -Math.min(1, S.gems);
    L.judged = seat;
    S.gems += L.gain; L.gems = S.gems;
    return null;
  }
  function skipTurn(S, away = []) {
    if (!['pick', 'clue', 'check', 'guess'].includes(S.phase)) return;
    finish(S, S.phase === 'guess' ? 'pass' : 'skipped', '', away);
  }

  function addTime(S, ms, now = Date.now()) {
    if (!['pick', 'clue', 'check', 'guess'].includes(S.phase)) return 'Nothing to wait for now.';
    if (!S.endsAt) return 'There’s no time limit.';
    S.endsAt = Math.max(S.endsAt, now) + ms;
    return null;
  }
  const isLast = (S) => S.turn + 1 >= S.total;
  function next(S, now = Date.now(), away = []) {
    if (S.phase !== 'reveal') return 'Not yet.';
    if (isLast(S)) { S.phase = 'over'; S.won = S.gems >= S.goal; S.endedAt = Date.now(); return null; }
    startTurn(S, now, away);
    return null;
  }

  function rating(S) {
    const part = S.goal ? S.gems / S.goal : 0;
    if (part >= 1.5) return { ico: '👑', text: 'Legends of the cave!' };
    if (part >= 1) return { ico: '🌞', text: 'You made it out!' };
    if (part >= 0.6) return { ico: '🕯️', text: 'So close! You could see daylight.' };
    return { ico: '🦇', text: 'The bats win this time. Try again?' };
  }
  // One player's numbers for the stats and the report.
  function totals(S, k) {
    const t = { explored: 0, found: 0, clues: 0, heard: 0, helped: 0 };
    for (const h of S.history) {
      if (h.how === 'skipped') continue;
      if (h.explorer === k) { t.explored++; if (h.how === 'right') t.found++; continue; }
      const mine = h.cards.filter((c) => c.seat === k);
      const got = mine.filter((c) => !c.group || c.lit).length;
      t.clues += mine.length; t.heard += got;
      if (h.how === 'right' && got) t.helped++;
    }
    return t;
  }

  const api = {
    newGame, addPlayer, startTurn, pick, newWord, badClue, giveClues, takeBack, allClued, toCheck, link, unlink, agree, allReady, toGuess, heard, darkGroups,
    torch, guess, judgeGuess, checker, skipTurn, addTime, next, isLast, rating, totals, crew, isCrew, isRight, stem, plain, clean,
    WORDS, TUNNELS, MIN_PLAYERS, MAX_CLUE, MAX_GUESS, PICK_TIME,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EchoCaveEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
