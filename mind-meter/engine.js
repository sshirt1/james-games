// Mind Meter rules (no screen code; also runs in Node for the tests).
// Each round one player (taking turns around the table) is the clue giver. They see a card with two
// opposite ends (like Cold ↔ Hot) and a secret 🎯 target somewhere on the meter between them (0 to 100),
// and type a clue that fits right there. Everyone else turns the needle to where they think the target is.
// Points by how close the needle is (BANDS): 4 bullseye, then 3, 2, 1, else 0.
// Two ways to play (the host chooses):
//  'solo': everyone turns their own needle; each guesser gets their own points, and the clue giver gets the
//          average of the guessers' points (rounded), so a good clue pays off. Highest score wins.
//  'team': everyone shares one needle (anyone but the clue giver can move it) and all agree (👍) to lock it
//          in. The points go to the whole team; everyone has the same score.
// The game lasts 1, 2 or 3 times around the table. The host can set "no limit" on the timers, add time and
// take players out (they're then treated like players who aren't connected: not waited for, never the clue giver).
(function (root) {
  'use strict';
  const CARDS = root.MM_CARDS || (typeof require !== 'undefined' ? require('./cards.js').CARDS : []);
  const MAX_CLUE = 60;   // longest clue
  const MAX_END = 30;    // longest end of a home-made card
  // [how far from the target (either side), points]; narrowest first.
  const BANDS = [[4, 4], [10, 3], [17, 2], [25, 1]];

  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const clean = (t, max) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const until = (now, secs) => (secs > 0 ? now + secs * 1000 : 0);
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
  const pointsFor = (needle, target) => {
    const d = Math.abs(needle - target);
    for (const [w, p] of BANDS) if (d <= w) return p;
    return 0;
  };

  // players: [{ name }]; cfg: { mode: 'solo'|'team', clueTime, guessTime (seconds), laps }
  function newGame({ players, cfg }) {
    if (!players || players.length < 2) throw new Error('Need at least 2 players.');
    const c = { mode: 'solo', clueTime: 90, guessTime: 60, laps: 1, ...cfg };
    if (c.mode !== 'team') c.mode = 'solo';
    const n = players.length;
    return {
      id: newId(),
      startedAt: Date.now(),
      cfg: c,
      players: players.map((p) => ({ ...p })),
      scores: Array(n).fill(0),
      total: n * c.laps,      // how many rounds in the game
      turn: -1,
      phase: 'lobby',
      giver: null,
      card: null,             // { left, right, i (bank index) | null, own: bool }
      usedCards: [],
      target: 50,
      clue: '',
      guesses: {},            // solo: seat -> needle (0..100)
      team: { v: 50, ready: {}, by: null }, // team: the shared needle and who agrees
      endsAt: 0,
      history: [],
      last: null,
      winners: [],
    };
  }

  function drawCard(S) {
    let free = CARDS.map((_, i) => i).filter((i) => !S.usedCards.includes(i) && i !== S.card?.i);
    if (!free.length) { S.usedCards = []; free = CARDS.map((_, i) => i).filter((i) => i !== S.card?.i); }
    const i = free[Math.floor(Math.random() * free.length)];
    S.card = { left: CARDS[i][0], right: CARDS[i][1], i, own: false };
  }

  // Next round: the next person around the table gives the clue (skipping anyone who isn't here).
  function startTurn(S, now = Date.now(), away = []) {
    S.turn++;
    const n = S.players.length;
    let p = S.turn % n;
    for (let i = 0; i < n && away.includes(p); i++) p = (p + 1) % n;
    S.giver = p;
    S.phase = 'clue';
    S.card = null; drawCard(S);
    S.target = 5 + Math.floor(Math.random() * 91); // 5..95, so the bullseye is always on the meter
    S.clue = ''; S.guesses = {}; S.team = { v: 50, ready: {}, by: null }; S.last = null;
    S.endsAt = until(now, S.cfg.clueTime);
  }

  function newCard(S, seat) {
    if (S.phase !== 'clue') return 'It isn’t time to choose a card.';
    if (seat !== S.giver) return 'Only the clue giver can change the card.';
    drawCard(S);
    return null;
  }
  function ownCard(S, seat, left, right) {
    if (S.phase !== 'clue') return 'It isn’t time to choose a card.';
    if (seat !== S.giver) return 'Only the clue giver can change the card.';
    const l = clean(left, MAX_END), r = clean(right, MAX_END);
    if (!l || !r) return 'Type both ends of the meter.';
    if (l.toLowerCase() === r.toLowerCase()) return 'The two ends need to be different.';
    S.card = { left: l, right: r, i: null, own: true };
    return null;
  }

  function giveClue(S, seat, text, now = Date.now()) {
    if (S.phase !== 'clue') return 'It isn’t time for a clue.';
    if (seat !== S.giver) return 'Only the clue giver gives the clue.';
    const t = clean(text, MAX_CLUE);
    if (!t) return 'Type a clue first.';
    if (S.card.i != null) S.usedCards.push(S.card.i);
    S.clue = t;
    S.phase = 'guess';
    S.endsAt = until(now, S.cfg.guessTime);
    return null;
  }

  const guessers = (S, away = []) => S.players.map((_, k) => k).filter((k) => k !== S.giver && !away.includes(k));
  const isGuesser = (S, seat) => !!S.players[seat] && seat !== S.giver;

  // Solo: my own needle (null takes my guess back).
  function guess(S, seat, v) {
    if (S.phase !== 'guess') return 'Guessing is closed.';
    if (S.cfg.mode !== 'solo') return 'Your team shares one needle.';
    if (!isGuesser(S, seat)) return 'The clue giver doesn’t guess!';
    if (v == null) { delete S.guesses[seat]; return null; }
    S.guesses[seat] = clamp(v);
    return null;
  }
  // Team: move the shared needle. Moving it means everyone has to agree again.
  function move(S, seat, v) {
    if (S.phase !== 'guess') return 'Guessing is closed.';
    if (S.cfg.mode !== 'team') return 'Everyone has their own needle.';
    if (!isGuesser(S, seat)) return 'The clue giver can’t move the needle!';
    const c = clamp(v);
    if (c !== S.team.v) { S.team.v = c; S.team.ready = {}; }
    S.team.by = seat;
    return null;
  }
  function agree(S, seat, on) {
    if (S.phase !== 'guess') return 'Guessing is closed.';
    if (S.cfg.mode !== 'team') return 'Everyone has their own needle.';
    if (!isGuesser(S, seat)) return 'The clue giver doesn’t vote!';
    if (on) S.team.ready[seat] = true; else delete S.team.ready[seat];
    return null;
  }
  // Everyone who's here is done (solo: has a guess in; team: everyone agrees).
  function allGuessed(S, away = []) {
    if (S.phase !== 'guess') return false;
    const g = guessers(S, away);
    return S.cfg.mode === 'team' ? g.every((k) => S.team.ready[k]) : g.every((k) => S.guesses[k] != null);
  }

  // Show where the target was and score the round. Players who aren't here (away) get nothing either way.
  function reveal(S, away = []) {
    if (S.phase !== 'guess') return;
    const n = S.players.length, pts = Array(n).fill(0);
    let teamPts = null;
    const g = {};
    if (S.cfg.mode === 'team') {
      teamPts = pointsFor(S.team.v, S.target);
      for (let k = 0; k < n; k++) pts[k] = teamPts;
    } else {
      for (const [k, v] of Object.entries(S.guesses)) { g[k] = v; pts[k] = pointsFor(v, S.target); }
      const got = Object.keys(g).map((k) => pts[k]);
      pts[S.giver] = got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : 0;
    }
    pts.forEach((p, k) => { S.scores[k] += p; });
    S.last = {
      turn: S.turn, giver: S.giver, card: { ...S.card }, target: S.target, clue: S.clue,
      guesses: g, teamV: S.cfg.mode === 'team' ? S.team.v : null, teamPts,
      pts, away: away.slice(), scores: S.scores.slice(),
    };
    S.history.push(S.last);
    S.phase = 'reveal';
    S.endsAt = 0;
  }

  // The clue giver ran out of time, left, or the host skipped them: nobody scores this round.
  function skipTurn(S, away = []) {
    if (S.phase !== 'clue') return;
    S.last = {
      turn: S.turn, giver: S.giver, card: { ...S.card }, target: S.target, clue: '', skipped: true,
      guesses: {}, teamV: null, teamPts: null, pts: S.players.map(() => 0), away: away.slice(), scores: S.scores.slice(),
    };
    S.history.push(S.last);
    S.phase = 'reveal';
    S.endsAt = 0;
  }

  function addTime(S, ms, now = Date.now()) {
    if (!['clue', 'guess'].includes(S.phase)) return 'Nothing to wait for now.';
    if (!S.endsAt) return 'There’s no time limit.';
    S.endsAt = Math.max(S.endsAt, now) + ms;
    return null;
  }

  const isLast = (S) => S.turn + 1 >= S.total;
  function next(S, now = Date.now(), away = []) {
    if (S.phase !== 'reveal') return 'Not yet.';
    if (isLast(S)) {
      S.phase = 'over';
      const can = S.players.map((_, k) => k).filter((k) => !S.players[k].out);
      if (S.cfg.mode === 'team') S.winners = can;
      else {
        const top = Math.max(...can.map((k) => S.scores[k]));
        S.winners = can.filter((k) => S.scores[k] === top);
      }
      S.endedAt = Date.now();
      return null;
    }
    startTurn(S, now, away);
    return null;
  }

  const places = (S) => S.scores.map((s) => 1 + S.scores.filter((x) => x > s).length);
  // Team mode: how well the team did, by points per round played (4 is perfect).
  function teamRating(S) {
    const played = S.history.filter((h) => !h.skipped);
    const avg = played.length ? played.reduce((a, h) => a + h.teamPts, 0) / played.length : 0;
    if (avg >= 3) return { avg, ico: '🧠', text: 'Mind readers!' };
    if (avg >= 2) return { avg, ico: '🎯', text: 'Great team!' };
    if (avg >= 1) return { avg, ico: '👍', text: 'Nice teamwork!' };
    return { avg, ico: '🤪', text: 'Wild guesses! Try again?' };
  }

  const api = {
    newGame, startTurn, newCard, ownCard, giveClue, guessers, isGuesser, guess, move, agree, allGuessed,
    reveal, skipTurn, addTime, next, isLast, places, teamRating, pointsFor, clamp, clean,
    CARDS, BANDS, MAX_CLUE, MAX_END,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MindMeterEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
