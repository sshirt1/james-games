// Sudogku Race rules: who scores what, and when a puzzle ends. No DOM and no network, so
// `node dogdoku-race/test/rules.test.js` can test it. The puzzles themselves come from ../dogdoku/engine.js.
//
// How a race goes:
//  - Everyone gets the same random puzzle (the host picks the size, or 🎲 Mixed) at the same moment, after a 3-2-1 count.
//  - Each device checks its own taps (so dogs pop up at once) and sends what it found to the host.
//  - The host stamps the finishing time when the last dog arrives. First to find every dog gets 3 🦴 bones,
//    second 2, everyone else who finishes 1. Not finishing (time ran out, or out of ❤️) scores 0.
//  - Finishing first doesn't end the puzzle: everyone keeps racing until they've all finished or are out, the time
//    runs out, or the host ends it. A racer whose phone dropped out of the room (💤: screen locked, another app) is
//    waited for up to AWAY_WAIT_MS to come back and finish; their dogs found so far are kept.
//  - After the last puzzle, the most 🦴 wins (then most 🥇 firsts; still tied = a shared win).
(function (root) {
  'use strict';

  const DIFFS = ['easy', 'medium', 'hard'];
  const CHOICES = {
    diff: ['easy', 'medium', 'hard', 'ultra', 'giant', 'mix'],   // 🎲 mix never picks ultra or giant
    rounds: [1, 3, 5],
    sniffs: [0, 1, 2],
    wrong: ['out', 'hearts', 'any'],
    time: [120, 300, 600, 0],
  };
  const DEFAULT_CFG = { diff: 'easy', rounds: 3, sniffs: 1, wrong: 'hearts', time: 300 };
  const HEARTS = 3;          // wrong: 'hearts'
  const FREEZE_MS = 5000;    // wrong: 'any', each wrong tap freezes that player's board this long
  const COUNTDOWN_MS = 4000; // 3, 2, 1, Go!
  const BONES = [3, 2];      // 1st and 2nd to finish; anyone else who finishes gets 1
  const MAX_PLAYERS = 8;
  const AWAY_WAIT_MS = 60000; // everyone here is done, but someone who dropped out hasn't finished: wait this long for them

  function cleanCfg(c) {
    const out = { ...DEFAULT_CFG };
    for (const k of Object.keys(CHOICES)) if (c && CHOICES[k].includes(c[k])) out[k] = c[k];
    return out;
  }

  // players: [{ name, userId, ... }] (extra fields are kept)
  function newGame({ players, cfg, id, now = Date.now() }) {
    if (!players || players.length < 1 || players.length > MAX_PLAYERS) throw new Error(`Sudogku Race is for 2 to ${MAX_PLAYERS} players.`);
    return {
      id: id || now.toString(36) + Math.random().toString(36).slice(2, 10),
      cfg: cleanCfg(cfg),
      players: players.map((p) => ({ ...p, bones: 0, firsts: 0, solved: 0, dogs: 0, best: null })),
      round: 0, phase: 'lobby', puz: null, goAt: 0, endsAt: 0, prog: [], last: null, winners: [],
      startedAt: now, endedAt: null,
    };
  }

  function startRound(S, now = Date.now(), R = Math.random) {
    S.round++;
    const diff = S.cfg.diff === 'mix' ? DIFFS[Math.floor(R() * DIFFS.length) % DIFFS.length] : S.cfg.diff;
    S.puz = { diff, seed: Math.floor(R() * 4294967296) >>> 0 };
    S.prog = S.players.map(() => ({ found: [], bad: [], hints: 0, doneMs: null, outMs: null }));
    S.goAt = now + COUNTDOWN_MS;
    S.endsAt = S.cfg.time ? S.goAt + S.cfg.time * 1000 : 0;
    S.phase = 'play';
    S.last = null; S.waitAway = 0;
    return S;
  }

  // Hearts left: Infinity when wrong taps are allowed.
  function livesLeft(cfg, bad) {
    if (cfg.wrong === 'out') return Math.max(0, 1 - bad);
    if (cfg.wrong === 'hearts') return Math.max(0, HEARTS - bad);
    return Infinity;
  }
  const finished = (pr) => !!pr && (pr.doneMs != null || pr.outMs != null);

  // A player's progress (msg: { found: [cells], bad: [cells], hints, marks }) checked against the puzzle (puz: { n, dogs }).
  // Only adds: a lost or late message never takes a dog away. Marks (their ✖ spots) are just copied, so players who
  // have finished can follow along on someone else's board. Returns true if anything changed.
  function progress(S, seat, msg, now, puz) {
    if (S.phase !== 'play' || now < S.goAt || !S.prog[seat]) return false;
    const pr = S.prog[seat];
    if (finished(pr)) return false;
    const dogs = new Set(puz.dogs), N = puz.n * puz.n;
    const ints = (a) => (Array.isArray(a) ? a.slice(0, N) : []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < N);
    let changed = false;
    for (const i of ints(msg.found)) if (dogs.has(i) && !pr.found.includes(i)) { pr.found.push(i); changed = true; }
    for (const i of ints(msg.bad)) if (!dogs.has(i) && !pr.bad.includes(i)) { pr.bad.push(i); changed = true; }
    if (Array.isArray(msg.marks)) {
      const m = [...new Set(ints(msg.marks))].filter((i) => !pr.found.includes(i));
      if (m.join() !== (pr.marks || []).join()) { pr.marks = m; changed = true; }
    }
    const h = Math.min(S.cfg.sniffs, Math.max(pr.hints, msg.hints | 0));
    if (h !== pr.hints) { pr.hints = h; changed = true; }
    if (livesLeft(S.cfg, pr.bad.length) <= 0) { pr.outMs = now - S.goAt; changed = true; }
    else if (pr.found.length >= puz.n) { pr.doneMs = now - S.goAt; changed = true; }
    return changed;
  }

  // Racers who dropped out of the room (💤 away, not taken out) and haven't finished this puzzle.
  const awayRacing = (S) => S.players.map((_, k) => k).filter((k) => S.players[k].away && !S.players[k].out && !finished(S.prog[k]));

  // Should the puzzle end now? playing: the seats still in the game (not away, not taken out).
  // When everyone here is done but a 💤 racer isn't, it sets S.waitAway (when to stop waiting) and says no until then;
  // it clears it again when that racer is back and racing. The host sends S.waitAway out so everyone sees the wait.
  function shouldEnd(S, now, playing) {
    if (S.phase !== 'play' || now < S.goAt) return false;
    if (S.endsAt && now >= S.endsAt) return true;
    if (!(playing.length > 0 && playing.every((k) => finished(S.prog[k])))) { S.waitAway = 0; return false; }
    if (!awayRacing(S).length) return true;
    if (!S.waitAway) S.waitAway = now + AWAY_WAIT_MS;
    return now >= S.waitAway;
  }

  // The order a puzzle finished in: finishers by time, then everyone else by dogs found (fewer wrong taps first).
  function roundOrder(S) {
    return S.players.map((_, k) => k).sort((a, b) => {
      const A = S.prog[a], B = S.prog[b];
      const fa = A.doneMs != null, fb = B.doneMs != null;
      if (fa !== fb) return fa ? -1 : 1;
      if (fa) return A.doneMs - B.doneMs || a - b;
      return B.found.length - A.found.length || A.bad.length - B.bad.length || a - b;
    });
  }

  // End the puzzle: hand out 🦴 bones and add up everyone's totals. n: the puzzle's size (dogs per puzzle).
  // why: 'done' (everyone finished or is out), 'time' (the clock ran out) or 'host' (⏹️ End puzzle).
  function endRound(S, now = Date.now(), n = 0, why = 'done') {
    if (S.phase !== 'play') return S;
    const order = roundOrder(S);
    let fi = 0;
    const results = order.map((k) => {
      const pr = S.prog[k], p = S.players[k], done = pr.doneMs != null;
      const bones = done ? (fi < BONES.length ? BONES[fi] : 1) : 0;
      const first = done && fi === 0;
      if (done) fi++;
      p.bones += bones; p.dogs += pr.found.length;
      if (first) p.firsts++;
      if (done) { p.solved++; p.best = p.best == null ? pr.doneMs : Math.min(p.best, pr.doneMs); }
      return { seat: k, ms: done ? pr.doneMs : null, found: pr.found.length, bad: pr.bad.length, hints: pr.hints, out: pr.outMs != null, away: !done && !!p.away, bones, first };
    });
    S.last = { round: S.round, diff: S.puz.diff, n, results, why }; S.waitAway = 0;
    if (S.round >= S.cfg.rounds) {
      S.phase = 'over'; S.endedAt = now;
      const st = standings(S);
      S.winners = st.filter((x) => x.place === 1).map((x) => x.seat);
    } else S.phase = 'results';
    return S;
  }

  // Everyone in order of 🦴, then 🥇 firsts. Tied players share a place.
  function standings(S) {
    const list = S.players.map((p, k) => ({ seat: k, bones: p.bones, firsts: p.firsts }));
    list.sort((a, b) => b.bones - a.bones || b.firsts - a.firsts || a.seat - b.seat);
    let place = 0;
    list.forEach((x, i) => {
      if (i === 0 || x.bones !== list[i - 1].bones || x.firsts !== list[i - 1].firsts) place = i + 1;
      x.place = place;
    });
    return list;
  }

  // The host started late (paused, or waiting for everyone after ⏸️ Finish later): move the clocks on by d ms.
  function shiftClocks(S, d) {
    if (!(d > 0)) return;
    if (S.goAt) S.goAt += d;
    if (S.endsAt) S.endsAt += d;
    if (S.waitAway) S.waitAway += d;
  }

  const api = { DIFFS, CHOICES, DEFAULT_CFG, HEARTS, FREEZE_MS, COUNTDOWN_MS, BONES, MAX_PLAYERS, AWAY_WAIT_MS,
    cleanCfg, newGame, startRound, livesLeft, finished, progress, shouldEnd, awayRacing, roundOrder, endRound, standings, shiftClocks };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DogRace = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
