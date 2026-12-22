// The Family Game rules (no screen code; also runs in Node for the tests).
// Each turn one player (taking turns around the table) picks a question: one of the game's own, one a player
// sent in before the game started, or one they write right then. Everyone writes an answer before the timer
// runs out. Then everyone sees all the answers (without names) and votes for the best one; you can't vote
// for your own. Scoring for the turn:
//  +1 for every vote your answer gets,
//  -1 if you didn't send an answer,
//  -1 if you sent an answer but didn't vote (when there was something to vote for).
// The game lasts 1, 2 or 3 times around the table (everyone picks once each time around). Highest score
// wins; ties share the win. The host can set "no limit" on any timer, add time, and take players out
// (they are then treated like players who aren't connected: not waited for, not picking, no penalties). Every turn is kept in S.history for the end-of-game report.
(function (root) {
  'use strict';
  const BANK = root.FG_QUESTIONS || (typeof require !== 'undefined' ? require('./questions.js').QUESTIONS : []);
  const OFFER = 5;           // the game's own questions offered to the picker at a time
  const MAX_Q = 160;         // longest question
  const MAX_A = 140;         // longest answer

  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const clean = (t, max) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  // A time limit in seconds; 0 means no limit (endsAt 0: the host goes on when ready).
  const until = (now, secs) => (secs > 0 ? now + secs * 1000 : 0);
  const same = (a, b) => clean(a, 999).toLowerCase() === clean(b, 999).toLowerCase();

  // players: [{ name }]; cfg: { pickTime, writeTime, voteTime (seconds), laps };
  // sent: [{ text, by: seat }] the questions players sent in before the game.
  function newGame({ players, cfg, sent = [] }) {
    if (!players || players.length < 2) throw new Error('Need at least 2 players.');
    const c = { pickTime: 45, writeTime: 90, voteTime: 60, laps: 1, ...cfg };
    const n = players.length;
    return {
      id: newId(),
      startedAt: Date.now(),
      cfg: c,
      players: players.map((p) => ({ ...p })),
      scores: Array(n).fill(0),
      total: n * c.laps,      // how many questions in the game
      turn: -1,               // 0-based question number
      phase: 'lobby',
      picker: null,
      sent: sent.map((x) => ({ text: clean(x.text, MAX_Q), by: x.by, used: false })).filter((x) => x.text),
      usedBank: [],           // indexes of the game's own questions already asked
      offer: [],              // indexes offered to the picker now
      q: null,                // { text, by: seat|null, from: 'bank'|'sent'|'own'|'auto' }
      answers: {},            // seat -> text
      shown: [],              // vote phase: seats in the order their answers are shown
      votes: {},              // voter seat -> author seat
      endsAt: 0,
      history: [],
      last: null,
      winners: [],
    };
  }

  function drawOffer(S) {
    let free = BANK.map((_, i) => i).filter((i) => !S.usedBank.includes(i) && !S.offer.includes(i));
    if (free.length < OFFER) free = BANK.map((_, i) => i).filter((i) => !S.usedBank.includes(i));
    if (!free.length) { S.usedBank = []; free = BANK.map((_, i) => i); }
    S.offer = shuffle(free).slice(0, OFFER);
  }

  // Next turn: the next person around the table after the last picker picks (skipping anyone who isn't connected).
  function startTurn(S, now = Date.now(), away = []) {
    S.turn++;
    const n = S.players.length;
    let p = S.picker == null ? 0 : (S.picker + 1) % n;
    for (let i = 0; i < n && away.includes(p); i++) p = (p + 1) % n;
    S.picker = p;
    S.phase = 'pick';
    S.q = null; S.answers = {}; S.shown = []; S.votes = {}; S.last = null;
    drawOffer(S);
    S.endsAt = until(now, S.cfg.pickTime);
  }

  function beginWrite(S, q, now) {
    S.q = q;
    S.phase = 'write';
    S.offer = [];
    S.endsAt = until(now, S.cfg.writeTime);
  }

  // choice: { kind: 'bank', i } (one of S.offer) | { kind: 'sent', i } (index in S.sent) | { kind: 'own', text }
  function pick(S, seat, choice, now = Date.now()) {
    if (S.phase !== 'pick') return 'It isn’t time to pick a question.';
    if (seat !== S.picker) return 'It’s someone else’s turn to pick.';
    if (!choice) return 'Pick a question.';
    if (choice.kind === 'bank') {
      const i = choice.i | 0;
      if (!S.offer.includes(i)) return 'That question isn’t on the list any more.';
      S.usedBank.push(i);
      beginWrite(S, { text: BANK[i], by: null, from: 'bank' }, now);
    } else if (choice.kind === 'sent') {
      const x = S.sent[choice.i | 0];
      if (!x || x.used) return 'That question was already used.';
      x.used = true;
      beginWrite(S, { text: x.text, by: x.by, from: 'sent' }, now);
    } else if (choice.kind === 'own') {
      const t = clean(choice.text, MAX_Q);
      if (t.length < 3) return 'Type a question first.';
      beginWrite(S, { text: t, by: seat, from: 'own' }, now);
    } else return 'Pick a question.';
    return null;
  }

  // The picker ran out of time: a question they didn't send in themselves if there is one, else one of the game's own.
  function autoPick(S, now = Date.now()) {
    if (S.phase !== 'pick') return;
    const sentFree = S.sent.map((x, i) => i).filter((i) => !S.sent[i].used);
    if (sentFree.length && Math.random() < 0.5) {
      const i = sentFree[Math.floor(Math.random() * sentFree.length)];
      S.sent[i].used = true;
      beginWrite(S, { text: S.sent[i].text, by: S.sent[i].by, from: 'auto' }, now);
      return;
    }
    if (!S.offer.length) drawOffer(S);
    const i = S.offer[Math.floor(Math.random() * S.offer.length)];
    S.usedBank.push(i);
    beginWrite(S, { text: BANK[i], by: null, from: 'auto' }, now);
  }

  function moreChoices(S, seat) {
    if (S.phase !== 'pick') return 'It isn’t time to pick a question.';
    if (seat !== S.picker) return 'It’s someone else’s turn to pick.';
    drawOffer(S);
    return null;
  }

  function answer(S, seat, text) {
    if (S.phase !== 'write') return 'Answers are closed.';
    if (!S.players[seat]) return 'Unknown player.';
    if (sitting(S, seat)) return 'You can play from the next question.';
    const t = clean(text, MAX_A);
    if (!t) { delete S.answers[seat]; return null; }
    S.answers[seat] = t;
    return null;
  }
  const answered = (S, seat) => S.answers[seat] != null;
  // Someone who joined after this question was picked sits it out (not waited for, no points either way).
  const sitting = (S, seat) => S.players[seat]?.sitOut != null && S.players[seat].sitOut === S.turn;
  const present = (S, away) => S.players.map((_, k) => k).filter((k) => !away.includes(k) && !sitting(S, k));
  const allAnswered = (S, away = []) => present(S, away).every((k) => answered(S, k));

  // Time's up (or everyone answered): show the answers, shuffled, for voting.
  function startVote(S, now = Date.now()) {
    if (S.phase !== 'write') return;
    S.shown = shuffle(Object.keys(S.answers).map(Number));
    S.votes = {};
    S.phase = 'vote';
    S.endsAt = until(now, S.cfg.voteTime);
    // Nothing anyone can vote for (no answers, or only one person answered and nobody else is here): skip it.
    if (!S.players.some((_, k) => canVote(S, k))) finishVote(S, []);
  }
  // Can this player vote? There must be an answer that isn't theirs.
  const canVote = (S, seat) => !sitting(S, seat) && S.shown.some((a) => a !== seat);

  function vote(S, seat, author) {
    if (S.phase !== 'vote') return 'Voting is closed.';
    if (!S.players[seat]) return 'Unknown player.';
    if (author == null) { delete S.votes[seat]; return null; }
    if (!S.shown.includes(author)) return 'That answer isn’t in this round.';
    if (author === seat) return 'You can’t vote for your own answer!';
    S.votes[seat] = author;
    return null;
  }
  const votesDone = (S, away = []) => present(S, away).every((k) => !canVote(S, k) || S.votes[k] != null);

  // Score the turn and keep it for the report. Players who weren't connected (away) lose no points.
  function finishVote(S, away = []) {
    if (S.phase !== 'vote') return;
    const n = S.players.length;
    const got = Array(n).fill(0), pen = S.players.map(() => []);
    for (const a of Object.values(S.votes)) got[a]++;
    away = [...away, ...S.players.map((_, k) => k).filter((k) => sitting(S, k) && !away.includes(k))];
    for (let k = 0; k < n; k++) {
      if (away.includes(k)) continue;
      if (!answered(S, k)) pen[k].push('noAnswer');
      else if (canVote(S, k) && S.votes[k] == null) pen[k].push('noVote');
    }
    const pts = got.map((g, k) => g - pen[k].length);
    pts.forEach((p, k) => { S.scores[k] += p; });
    S.last = {
      turn: S.turn, picker: S.picker, q: { ...S.q },
      answers: S.shown.map((seat) => ({ seat, text: S.answers[seat], voters: Object.keys(S.votes).map(Number).filter((v) => S.votes[v] === seat) })),
      votes: { ...S.votes }, got, pen, pts, away: away.slice(),
      scores: S.scores.slice(),
    };
    S.history.push(S.last);
    S.phase = 'reveal';
    S.endsAt = 0;
  }

  // The host gives everyone more time (only when there's a clock).
  function addTime(S, ms, now = Date.now()) {
    if (!['pick', 'write', 'vote'].includes(S.phase)) return 'Nothing to wait for now.';
    if (!S.endsAt) return 'There’s no time limit.';
    S.endsAt = Math.max(S.endsAt, now) + ms;
    return null;
  }

  const isLast = (S) => S.turn + 1 >= S.total;
  function next(S, now = Date.now(), away = []) {
    if (S.phase !== 'reveal') return 'Not yet.';
    if (isLast(S)) {
      S.phase = 'over';
      // Players the host took out of the game can't win.
      const can = S.players.map((p, k) => k).filter((k) => !S.players[k].out);
      const top = Math.max(...can.map((k) => S.scores[k]));
      S.winners = can.filter((k) => S.scores[k] === top);
      S.endedAt = Date.now();
      return null;
    }
    startTurn(S, now, away);
    return null;
  }

  // Someone new joins a game that has started: they get a seat at the end of the table with 0 points, play from
  // the next question (or this one, if it hasn't been picked yet), and the game gets longer so they get to pick
  // as many times as everyone still will. Old turns get zeros for them, so the report and stats still add up.
  function addPlayer(S, player) {
    if (S.phase === 'over' || S.phase === 'lobby') return -1;
    const k = S.players.length, nOld = k;
    S.players.push({ ...player, joined: S.turn, sitOut: S.phase === 'pick' ? null : S.turn });
    S.scores.push(0);
    for (const h of S.history) { h.got.push(0); h.pen.push([]); h.pts.push(0); h.scores?.push(0); if (!h.away.includes(k)) h.away.push(k); }
    const left = S.total - (S.turn + 1);   // questions still to come
    S.total += Math.max(1, Math.ceil(left / nOld));
    return k;
  }

  // 1st, 2nd… (ties share a place)
  function places(S) {
    return S.scores.map((s) => 1 + S.scores.filter((x) => x > s).length);
  }

  const api = {
    newGame, addPlayer, sitting, startTurn, pick, autoPick, moreChoices, answer, answered, allAnswered, startVote, canVote, vote,
    votesDone, finishVote, addTime, next, isLast, places, clean, same, BANK, MAX_Q, MAX_A,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FamilyGameEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
