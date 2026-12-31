// Secret Agents rules (no screen code; also runs in Node for the tests).
// 25 word cards hide secret agents. Each team's clue giver can see the secret map and gives a one-word clue and a
// number ("OCEAN 3"); the teammates lock in cards they think it means, up to one more than the number.
// Two ways to play (the host chooses):
//  'teams': 🔴 Red (team 0) against 🔵 Blue (team 1). The team that starts has 9 agents to find, the other 8. There are
//           7 bystanders and 1 🎭 double agent. Find all your agents first to win.
//  'coop':  everyone is on one team (team 0, 🟢 Green), set up like the two-player board game (since Dec 31, 2026): 15
//           agents, 7 bystanders and 3 double agents, and only cfg.turns clues (11, 9 or 7). ⚡ When they run out, the
//           guessers get one last chance with no clue (S.sudden): any card that isn't an agent loses, and they can't stop.
// Your own agent: keep guessing. A bystander or the other team's agent: your turn is over. The double agent: you lose.
// Who has seen the map: players[k].giver. A team can have more than one (the host can add one when the clue giver has
// gone), and nobody who has seen the map ever guesses again in that game.
// After each of their agents, the team is asked "Guess again?" (S.ask). One tap from any guesser answers for the team.
// Clues the game stops: more than one word, and words too close to a word still showing. In teams, before the first card
// is locked in, the other team's clue giver can object: the clue giver changes the clue, or keeps it and everyone
// except clue givers votes. It takes more than half to throw a clue out. A ruling is final for that clue.
// Players who aren't connected or were taken out (`away`: a list of seats) are never waited for.
(function (root) {
  'use strict';
  const WORDS = root.SA_WORDS || (typeof require !== 'undefined' ? require('./words.js') : { EASY: [], REGULAR: [] });
  const SIZE = 25, MAX_PLAYERS = 12, MAX_CLUE = 24, VOTE_SECS = 30;
  const TIMES = [60, 120, 180, 300, 0], TURNS = [11, 9, 7], COOP = { agents: 15, doubles: 3 };
  const DEFAULTS = { mode: 'teams', pack: 'mix', clueTime: 120, guessTime: 120, turns: 9 };
  const minPlayers = (mode) => (mode === 'coop' ? 2 : 4);

  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const until = (now, secs) => (secs > 0 ? now + secs * 1000 : 0);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  function fixCfg(c) {
    c = { ...DEFAULTS, ...(c || {}) };
    return {
      mode: pick(c.mode, ['teams', 'coop'], 'teams'), pack: pick(c.pack, ['easy', 'regular', 'mix'], 'mix'),
      clueTime: pick(+c.clueTime, TIMES, 120), guessTime: pick(+c.guessTime, TIMES, 120), turns: pick(+c.turns, TURNS, 9),
    };
  }
  const bank = (pack) => [...new Set(pack === 'easy' ? WORDS.EASY : pack === 'regular' ? WORDS.REGULAR : [...WORDS.EASY, ...WORDS.REGULAR])];

  /* ───────── words ───────── */
  const clean = (t) => String(t ?? '').normalize('NFC').replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim().toUpperCase();
  const keyOf = (t) => clean(t).normalize('NFD').replace(/[^\p{L}]/gu, '');
  // Simple forms of a word: BOATS, BOATING and BOATED all give BOAT.
  function forms(w) {
    const out = new Set([w]);
    const cut = (end, add = '') => { if (w.endsWith(end) && w.length - end.length >= 3) out.add(w.slice(0, -end.length) + add); };
    if (!w.endsWith('SS')) cut('S');
    cut('ES'); cut('IES', 'Y'); cut('ING'); cut('ING', 'E'); cut('ED'); cut('ED', 'E'); cut('ER'); cut('ER', 'E'); cut('Y');
    for (const f of [...out]) if (/([B-DF-HJ-NP-TV-Z])\1$/.test(f) && f !== w && f.length > 3) out.add(f.slice(0, -1)); // SWIMMING → SWIM
    return out;
  }
  // Too close to use as a clue for (or on the same board as) each other: the same word in another form, or a word made
  // of the other one plus another word (SNOW and SNOWMAN).
  function tooClose(a, b) {
    a = keyOf(a); b = keyOf(b);
    if (!a || !b) return false;
    const fa = forms(a), fb = forms(b);
    for (const x of fa) if (fb.has(x)) return true;
    const [s, l] = a.length < b.length ? [a, b] : [b, a];
    return s.length >= 4 && l.length - s.length >= 3 && (l.startsWith(s) || l.endsWith(s));
  }

  // 25 words that aren't too alike, skipping the ones used lately (`avoid`) while there are enough others.
  function deal(pack, avoid = []) {
    const skip = new Set(avoid), all = shuffle(bank(pack)), out = [];
    for (const w of [...all.filter((x) => !skip.has(x)), ...all.filter((x) => skip.has(x))]) {
      if (out.length === SIZE) break;
      if (!out.some((x) => tooClose(x, w))) out.push(w);
    }
    return out;
  }

  /* ───────── teams (used in the waiting room too) ───────── */
  // Exactly one clue giver on each team that has anyone, keeping the ones already chosen. Changes `list`.
  function fixGivers(list, mode) {
    for (const t of mode === 'coop' ? [0] : [0, 1]) {
      const mine = list.filter((p) => mode === 'coop' || p.team === t);
      const g = mine.find((p) => p.giver) || mine[0];
      for (const p of mine) p.giver = p === g;
    }
    return list;
  }
  const smallerTeam = (list) => (list.filter((p) => p.team === 1).length < list.filter((p) => p.team === 0).length ? 1 : 0);
  // Moves people from the bigger team until they're even (the last to join first, a clue giver only if there's no one else).
  function balance(list) {
    for (;;) {
      const n = [0, 1].map((t) => list.filter((p) => p.team === t).length), big = n[0] > n[1] ? 0 : 1;
      if (Math.abs(n[0] - n[1]) < 2) return fixGivers(list, 'teams');
      const from = list.filter((p) => p.team === big), p = from.filter((x) => !x.giver).pop() || from.pop();
      p.team = 1 - big; p.giver = false;
    }
  }
  function mix(list, mode) {
    const o = shuffle(list.slice());
    o.forEach((p, i) => { p.team = i % 2; p.giver = false; });
    fixGivers(o, mode);
    return list;
  }
  // 🔁 Play again: the clue-giver job goes to the next teammate.
  function passJob(list, mode) {
    for (const t of mode === 'coop' ? [0] : [0, 1]) {
      const mine = list.filter((p) => mode === 'coop' || p.team === t);
      if (!mine.length) continue;
      const i = mine.findIndex((p) => p.giver);
      mine.forEach((p, k) => { p.giver = k === (i + 1) % mine.length; });
    }
    return list;
  }
  function teamsProblem(list, mode) {
    if (list.length < minPlayers(mode)) return `You need at least ${minPlayers(mode)} players${mode === 'coop' ? '' : ' for Red against Blue. With fewer, pick 🤝 Together'}.`;
    if (mode !== 'coop' && [0, 1].some((t) => list.filter((p) => p.team === t).length < 2)) return 'Each team needs at least 2 players.';
    return null;
  }

  /* ───────── the game ───────── */
  // players: [{ name, team, giver }]
  function newGame({ players, cfg, avoid, first }) {
    const c = fixCfg(cfg);
    const ps = players.map((p) => ({ ...p, team: c.mode === 'coop' ? 0 : p.team === 1 ? 1 : 0, giver: !!p.giver }));
    fixGivers(ps, c.mode);
    const bad = teamsProblem(ps, c.mode);
    if (bad) throw new Error(bad);
    const start = c.mode === 'coop' ? 0 : first ?? Math.floor(Math.random() * 2);
    const key = c.mode === 'coop' ? [...Array(COOP.agents).fill(0), ...Array(SIZE - COOP.agents - COOP.doubles).fill('n'), ...Array(COOP.doubles).fill('x')]
      : [...Array(9).fill(start), ...Array(8).fill(1 - start), ...Array(7).fill('n'), 'x'];
    return {
      id: newId(), startedAt: Date.now(), cfg: c, players: ps,
      words: deal(c.pack, avoid), key: shuffle(key),   // key: 0 / 1 = that team's agent, 'n' = bystander, 'x' = double agent
      open: Array(SIZE).fill(null),                    // { by: seat } once turned over
      start, team: start, turn: 0,
      phase: 'lobby',                                  // → 'clue' → 'guess' (→ 'object') → … → 'over'
      clue: null,                                      // { w, n, by, final }
      left: 0, right: 0,                               // guesses left, and their own agents found this turn
      ask: false,                                      // waiting for the team's yes or no to "Guess again?"
      marks: {},                                       // seat -> the cards they're suggesting
      object: null,                                    // { by, stage: 'ask'|'vote', votes: {}, wait }
      last: null,                                      // what just happened, for the message on screen
      endsAt: 0, history: [], winners: [], why: '',
    };
  }
  const teamsIn = (S) => (S.cfg.mode === 'coop' ? [0] : [0, 1]);
  const remaining = (S, t) => S.key.filter((x, i) => x === t && !S.open[i]).length;
  const here = (S, away) => S.players.map((_, k) => k).filter((k) => !S.players[k].out && !(away || []).includes(k));
  const giversOf = (S, t, away) => here(S, away).filter((k) => S.players[k].team === t && S.players[k].giver);
  const guessersOf = (S, t, away) => here(S, away).filter((k) => S.players[k].team === t && !S.players[k].giver);

  function startTurn(S, now = Date.now()) {
    S.phase = 'clue'; S.clue = null; S.left = 0; S.right = 0; S.ask = false; S.marks = {}; S.object = null;
    S.endsAt = until(now, S.cfg.clueTime);
  }
  const cur = (S) => S.history[S.history.length - 1];
  function win(S, team, why) {
    S.phase = 'over'; S.ask = false; S.endsAt = 0; S.marks = {}; S.object = null; S.endedAt = Date.now();
    S.winTeam = team; S.why = why;   // why: 'all' | 'double' | 'turns'; winTeam null = everyone lost (together)
    S.winners = team == null ? [] : S.players.map((_, k) => k).filter((k) => S.players[k].team === team && !S.players[k].out);
  }
  function endTurn(S, how, now = Date.now()) {
    if (S.phase === 'over') return;
    if (cur(S) && cur(S).turn === S.turn) cur(S).end = how;
    else S.history.push({ turn: S.turn, team: S.team, w: null, n: 0, by: null, picks: [], end: how });
    S.turn++;
    if (S.cfg.mode === 'coop') {
      if (S.sudden) { win(S, null, 'turns'); return; }
      if (S.turn >= S.cfg.turns) { lastChance(S, now); return; }
    } else S.team = 1 - S.team;
    startTurn(S, now);
  }
  // ⚡ Together, out of clues: one last round of guessing with no clue. No stopping, and no mistakes.
  function lastChance(S, now = Date.now()) {
    S.sudden = true; S.phase = 'guess'; S.clue = { w: '', n: 0, by: null, final: true, sudden: true };
    S.left = 99; S.right = 0; S.ask = false; S.marks = {}; S.object = null;
    S.history.push({ turn: S.turn, team: S.team, w: null, n: 0, by: null, picks: [], end: '', sudden: true });
    S.endsAt = until(now, S.cfg.guessTime);
  }

  // Why this clue isn't allowed, or null.
  function clueProblem(S, w) {
    w = clean(w);
    if (!keyOf(w)) return 'Type a clue word first! ✏️';
    if (/\s/.test(w)) return 'Just one word! ☝️';
    if (/[^\p{L}\p{M}'-]/u.test(w)) return 'Only letters in a clue, please.';
    if (w.length > MAX_CLUE) return 'That clue is too long.';
    const hit = S.words.find((x, i) => !S.open[i] && tooClose(x, w));
    return hit ? (keyOf(hit) === keyOf(w) ? `${hit} is on the board, so it can’t be a clue.` : `That’s too close to ${hit}, which is on the board.`) : null;
  }
  // stars: the cards the clue giver starred as the ones they mean. No effect on the game; shown when it's over (hide()).
  function giveClue(S, seat, w, n, now = Date.now(), stars = []) {
    const p = S.players[seat];
    if (S.phase !== 'clue') return 'It’s not time for a clue.';
    if (!p || p.out || !p.giver || p.team !== S.team) return 'Only this team’s clue giver can do that.';
    const bad = clueProblem(S, w); if (bad) return bad;
    n = Math.round(+n);
    if (!(n >= 1 && n <= 9)) return 'Pick a number from 1 to 9.';
    S.clue = { w: clean(w), n, by: seat, final: false };
    S.left = n + 1; S.right = 0; S.marks = {}; S.phase = 'guess'; S.last = null;
    S.history.push({ turn: S.turn, team: S.team, w: S.clue.w, n, by: seat, picks: [], end: '',
      stars: [...new Set(Array.isArray(stars) ? stars : [])].filter((i) => S.key[i] === S.team && !S.open[i]) });
    S.endsAt = until(now, S.cfg.guessTime);
    return null;
  }
  const canGuess = (S, k) => S.phase === 'guess' && !!S.players[k] && !S.players[k].out && !S.players[k].giver && S.players[k].team === S.team;
  // Suggest a card (or stop suggesting it): everyone sees who is thinking of what.
  function mark(S, seat, i, on) {
    if (!canGuess(S, seat)) return S.phase === 'guess' ? 'It’s the other players’ turn to guess.' : 'Wait for a clue first.';
    if (!(i >= 0 && i < SIZE) || S.open[i]) return null;
    const m = (S.marks[seat] || []).filter((x) => x !== i);
    S.marks[seat] = on ? [...m, i].slice(-10) : m;
    return null;
  }
  function lockIn(S, seat, i, now = Date.now()) {
    if (!canGuess(S, seat)) return S.phase === 'guess' ? 'It’s the other players’ turn to guess.' : 'Wait for a clue first.';
    if (S.ask) return 'First say if your team wants to guess again.';
    if (!Number.isInteger(i) || i < 0 || i >= SIZE || S.open[i]) return 'Pick a card that’s still face up.';
    const kind = S.key[i], team = S.team;
    S.open[i] = { by: seat };
    cur(S).picks.push({ i, by: seat, kind });
    for (const k of Object.keys(S.marks)) S.marks[k] = S.marks[k].filter((x) => x !== i);
    S.last = { i, by: seat, team, kind, end: '' };
    if (kind === 'x') { cur(S).end = 'double'; S.last.end = 'double'; win(S, S.cfg.mode === 'coop' ? null : 1 - team, 'double'); return null; }
    const done = teamsIn(S).find((t) => remaining(S, t) === 0);
    if (done != null) { cur(S).end = 'all'; win(S, done, 'all'); return null; }
    if (kind !== team && S.sudden) { cur(S).end = 'wrong'; S.last.end = 'sudden'; win(S, null, 'sudden'); return null; }
    if (kind !== team) { S.last.end = 'wrong'; endTurn(S, 'wrong', now); return null; }
    if (S.sudden) { S.right++; return null; }   // ⚡ keep going: no "guess again?"
    S.left--; S.right++;
    if (S.left <= 0) { S.last.end = 'used'; endTurn(S, 'used', now); } else S.ask = true;
    return null;
  }
  // "Guess again?": the first answer counts. `right` is how many they had found when it was asked, so a teammate's
  // late tap can't answer (or undo) anything else.
  function answerAgain(S, seat, yes, right, now = Date.now()) {
    if (!canGuess(S, seat) || !S.ask || right !== S.right) return null;
    if (!yes) return stop(S, seat, now);
    S.ask = false;
    return null;
  }
  function stop(S, seat, now = Date.now()) {
    if (!canGuess(S, seat)) return 'It’s the other players’ turn to guess.';
    if (S.sudden) return 'No stopping on the last chance: find the last agents!';
    if (!cur(S).picks.length) return 'Lock in at least one card first.';
    S.last = { i: null, by: seat, team: S.team, end: 'stop' };
    endTurn(S, 'stop', now);
    return null;
  }
  // The host, or the clock: this turn is over.
  function skip(S, how = 'skip', now = Date.now()) {
    if (S.phase === 'over') return null;
    if (S.object) { settle(S, false, now); return null; }
    S.last = { i: null, by: null, team: S.team, end: how, noClue: !S.clue };
    endTurn(S, how, now);
    return null;
  }

  /* ───────── ✋ is the clue fair? ───────── */
  const canObject = (S, k) => S.cfg.mode === 'teams' && S.phase === 'guess' && !S.clue.final && !cur(S).picks.length
    && !!S.players[k] && !S.players[k].out && S.players[k].giver && S.players[k].team !== S.team;
  function objectTo(S, seat, now = Date.now()) {
    if (!canObject(S, seat)) return 'Only the other clue giver can object, before the first card is locked in.';
    S.object = { by: seat, stage: 'ask', votes: {}, left: S.endsAt ? Math.max(15000, S.endsAt - now) : 0 };
    S.phase = 'object'; S.endsAt = now + VOTE_SECS * 1000;   // no answer in time: it goes to a vote
    return null;
  }
  const voters = (S, away) => here(S, away).filter((k) => !S.players[k].giver);
  // The clue giver changes the clue, or keeps it (then the others vote).
  function answerObject(S, seat, change, away, now = Date.now()) {
    const p = S.players[seat];
    if (S.object?.stage !== 'ask') return null;
    if (!p || !p.giver || p.team !== S.team) return 'Only this team’s clue giver can do that.';
    if (change) settle(S, true, now); else toVote(S, away, now);
    return null;
  }
  function toVote(S, away, now = Date.now()) {
    if (!voters(S, away).length) { settle(S, false, now); return; }
    S.object.stage = 'vote'; S.endsAt = now + VOTE_SECS * 1000;
  }
  function castVote(S, seat, fair) {
    if (S.object?.stage !== 'vote') return null;
    if (!S.players[seat] || S.players[seat].out || S.players[seat].giver) return 'Clue givers don’t vote.';
    S.object.votes[seat] = !!fair;
    return null;
  }
  const allVoted = (S, away) => S.object?.stage === 'vote' && voters(S, away).every((k) => S.object.votes[k] != null);
  function endVote(S, now = Date.now()) {
    if (S.object?.stage !== 'vote') return;
    const v = Object.values(S.object.votes), no = v.filter((x) => !x).length;
    settle(S, no * 2 > v.length, now);   // a tie changes nothing
  }
  function settle(S, out, now) {
    const o = S.object, w = S.clue.w; S.object = null;
    if (out) { S.history.pop(); S.last = { i: null, by: null, team: S.team, end: 'thrown', w }; startTurn(S, now); return; }
    S.phase = 'guess'; S.clue.final = true; S.endsAt = o.left ? now + o.left : 0;
    S.last = { i: null, by: null, team: S.team, end: 'fair', w };
  }

  /* ───────── nobody gets stuck ───────── */
  // The host makes a teammate a clue giver too (they see the map from now on, so they stop guessing).
  function addGiver(S, k) {
    const p = S.players[k]; if (!p || p.giver || S.phase === 'over') return 'They already give clues.';
    p.giver = true; delete S.marks[k];
    if (S.object) delete S.object.votes[k];
    return null;
  }
  // Someone was taken out: if a team has no clue giver left and can spare a guesser, the next one takes the job.
  function patch(S, away) {
    if (S.phase === 'over') return [];
    const made = [];
    for (const t of teamsIn(S)) {
      if (giversOf(S, t).length) continue;
      const g = guessersOf(S, t, away);
      if (g.length >= 2) { addGiver(S, g[0]); made.push(g[0]); }
    }
    return made;
  }
  // The host moves a guesser to the other team (someone who has seen the map can't switch).
  function moveTeam(S, k) {
    const p = S.players[k];
    if (!p || S.cfg.mode === 'coop' || S.phase === 'over') return 'You can’t do that now.';
    if (p.giver) return `${p.name} has seen the secret map, so they can’t switch teams.`;
    p.team = 1 - p.team; delete S.marks[k];
    return null;
  }
  // What a team is missing right now ('giver', 'guesser' or ''), counting only connected players.
  const missing = (S, t, away) => (!giversOf(S, t, away).length ? 'giver' : !guessersOf(S, t, away).length ? 'guesser' : '');
  function addTime(S, ms, now = Date.now()) {
    if (!S.endsAt || S.phase === 'over') return 'There’s no clock to add time to.';
    S.endsAt = Math.max(now, S.endsAt) + ms;
    return null;
  }

  // What a seat may see (-1: a watcher). The secret map goes only to clue givers, and to everyone when the game is over.
  function hide(S, seat) {
    const v = JSON.parse(JSON.stringify(S));
    const sees = S.phase === 'over' || !!(S.players[seat] && S.players[seat].giver && !S.players[seat].out);
    v.sees = sees;
    v.counts = [0, 1].map((t) => remaining(S, t));
    if (S.phase !== 'over') for (const t of v.history) delete t.stars;   // what a clue was meant for stays secret, even from the other clue giver
    if (!sees) v.key = S.key.map((x, i) => (S.open[i] ? x : null));
    return v;
  }

  // How each clue turned out, oldest first: how many of their own agents, the other team's agents and misses the team
  // turned over, and how many of the clue's cards were not found in that turn (open).
  function clueLog(S) {
    return S.history.filter((t) => t.w).map((t) => {
      const n = (f) => t.picks.filter((x) => f(x.kind)).length, own = n((k) => k === t.team);
      return { team: t.team, w: t.w, n: t.n, by: t.by, picks: t.picks, end: t.end, now: t.turn === S.turn && S.phase !== 'over',
        own, other: n((k) => k === 1 - t.team), miss: n((k) => k === 'n'), double: n((k) => k === 'x'), open: Math.max(0, t.n - own) };
    });
  }

  // One player's numbers for the stats.
  function totals(S, k) {
    const p = S.players[k];
    let found = 0, clues = 0, clueAgents = 0;
    for (const t of S.history) {
      const good = t.picks.filter((x) => x.kind === t.team);
      found += good.filter((x) => x.by === k).length;
      if (t.by === k) { clues++; clueAgents += good.length; }
    }
    return { team: p.team, giver: p.giver, won: S.winners.includes(k), found, clues, clueAgents };
  }

  const api = {
    WORDS, SIZE, MAX_PLAYERS, MAX_CLUE, VOTE_SECS, TIMES, TURNS, COOP, DEFAULTS, minPlayers, fixCfg, bank, clean, keyOf, tooClose, deal,
    fixGivers, smallerTeam, balance, mix, passJob, teamsProblem, newGame, teamsIn, remaining, giversOf, guessersOf, startTurn, endTurn, lastChance,
    clueProblem, giveClue, canGuess, mark, lockIn, answerAgain, stop, skip, canObject, objectTo, answerObject, toVote, voters, castVote, allVoted, endVote,
    addGiver, patch, moveTeam, missing, addTime, hide, clueLog, totals,
  };
  root.SecretAgentsEngine = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
