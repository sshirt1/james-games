// If You Were…: rules (no screen code; also runs in Node for the tests).
// Each round is about one person: "If Leo were a dessert, which would they be?" with 6 choices.
// Everyone (Leo too, if Leo is playing) secretly picks the choice that fits Leo best.
// Points: +1 if your pick is the most popular one (a tie: every tied pick counts), and
//         +1 more (🔮 mind reader) if you picked what the person picked for themselves.
// Who the rounds are about (the host chooses): 'players' only (the default), or 'more': the players and
// extra names the host adds in the lobby (a pet, a grandparent, a teacher…). The game goes around everyone
// 1, 2 or 3 times, in a mixed-up order. The host can set "no limit" on the timer, add time, swap the question
// and take players out (they're then treated like players who aren't connected: not waited for, and the
// rounds about them are skipped).
(function (root) {
  'use strict';
  const QUESTIONS = root.IYW_QUESTIONS || (typeof require !== 'undefined' ? require('./questions.js').QUESTIONS : []);
  const CHOICES = 6;
  const MAX_EXTRAS = 10;
  const MAX_NAME = 16;

  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const clean = (t, max) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const until = (now, secs) => (secs > 0 ? now + secs * 1000 : 0);
  const shuffle = (a, rnd = Math.random) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // The extra names the host typed: cleaned, no blanks, no repeats (and none that match a player's name).
  function cleanExtras(list, players = []) {
    const seen = new Set(players.map((p) => clean(p.name, MAX_NAME).toLowerCase()));
    const out = [];
    for (const x of Array.isArray(list) ? list : []) {
      const n = clean(x, MAX_NAME);
      if (!n || seen.has(n.toLowerCase())) continue;
      seen.add(n.toLowerCase()); out.push(n);
      if (out.length >= MAX_EXTRAS) break;
    }
    return out;
  }

  // players: [{ name }]; cfg: { voteTime (seconds, 0 = no limit), laps, who: 'players'|'more', extras: [names] }
  function newGame({ players, cfg, rnd = Math.random }) {
    if (!players || players.length < 2) throw new Error('Need at least 2 players.');
    const c = { voteTime: 45, laps: 1, who: 'players', extras: [], ...cfg };
    if (c.who !== 'more') c.who = 'players';
    c.laps = [1, 2, 3].includes(+c.laps) ? +c.laps : 1;
    c.extras = c.who === 'more' ? cleanExtras(c.extras, players) : [];
    const subjects = [...players.map((_, k) => ({ seat: k })), ...c.extras.map((name) => ({ name }))];
    const n = players.length;
    return {
      id: newId(),
      startedAt: Date.now(),
      cfg: c,
      players: players.map((p) => ({ ...p })),
      subjects,                              // { seat } for a player, { name } for an extra name
      order: shuffle(subjects.map((_, i) => i), rnd), // the subjects, in a mixed-up order
      scores: Array(n).fill(0),
      total: subjects.length * c.laps,       // how many rounds in the game
      turn: -1,
      phase: 'lobby',
      subject: null,                         // index into subjects
      q: null,                               // { i, what, opts }
      used: [],
      votes: {},                             // seat -> choice (0..5)
      endsAt: 0,
      history: [],
      last: null,
      winners: [],
    };
  }

  const subjectSeat = (S, s = S.subject) => (s == null ? null : S.subjects[s].seat ?? null);
  const subjectName = (S, s = S.subject) => { const x = S.subjects[s]; return x.seat != null ? S.players[x.seat].name : x.name; };

  function drawQuestion(S, rnd = Math.random) {
    let free = QUESTIONS.map((_, i) => i).filter((i) => !S.used.includes(i) && i !== S.q?.i);
    if (!free.length) { S.used = []; free = QUESTIONS.map((_, i) => i).filter((i) => i !== S.q?.i); }
    const i = free[Math.floor(rnd() * free.length)];
    S.q = { i, what: QUESTIONS[i][0], opts: QUESTIONS[i][1].slice(0, CHOICES) };
  }

  // Next round: the next person in the mixed-up order (skipping players who were taken out).
  function startTurn(S, now = Date.now(), rnd = Math.random) {
    const len = S.order.length;
    for (let tries = 0; tries < len; tries++) {
      S.turn++;
      const s = S.order[S.turn % len], seat = S.subjects[s].seat;
      if (seat != null && S.players[seat]?.out) {
        // a skipped round still counts toward the game's length, so it ends on time
        if (S.turn + 1 >= S.total) break;
        continue;
      }
      S.subject = s;
      break;
    }
    S.phase = 'vote';
    drawQuestion(S, rnd);
    S.votes = {}; S.last = null;
    S.endsAt = until(now, S.cfg.voteTime);
  }

  // The host swaps the question (everyone picks again).
  function newQuestion(S, now = Date.now(), rnd = Math.random) {
    if (S.phase !== 'vote') return 'It isn’t time to pick.';
    drawQuestion(S, rnd);
    S.votes = {};
    if (S.endsAt) S.endsAt = until(now, S.cfg.voteTime);
    return null;
  }

  const voters = (S, away = []) => S.players.map((_, k) => k).filter((k) => !away.includes(k) && !S.players[k].out);

  // My pick (null takes it back). You can change it until everyone has picked or time is up.
  function vote(S, seat, choice) {
    if (S.phase !== 'vote') return 'Picking is closed.';
    if (!S.players[seat] || S.players[seat].out) return 'You aren’t in this game.';
    if (choice == null) { delete S.votes[seat]; return null; }
    const c = Math.floor(Number(choice));
    if (!(c >= 0 && c < S.q.opts.length)) return 'Pick one of the choices.';
    S.votes[seat] = c;
    return null;
  }
  const allVoted = (S, away = []) => S.phase === 'vote' && voters(S, away).every((k) => S.votes[k] != null);

  // Show the picks and score the round.
  function reveal(S, away = []) {
    if (S.phase !== 'vote') return;
    const n = S.players.length, counts = Array(S.q.opts.length).fill(0);
    const votes = { ...S.votes };
    for (const c of Object.values(votes)) counts[c]++;
    const top = Math.max(0, ...counts);
    const popular = top > 0 ? counts.map((c, i) => (c === top ? i : -1)).filter((i) => i >= 0) : [];
    const me = subjectSeat(S);
    const self = me != null && votes[me] != null ? votes[me] : null;   // what they picked for themselves
    const pts = Array(n).fill(0), match = Array(n).fill(false), read = Array(n).fill(false);
    for (const [k, c] of Object.entries(votes)) {
      if (popular.includes(c)) { pts[k]++; match[k] = true; }
      if (self != null && +k !== me && c === self) { pts[k]++; read[k] = true; }
    }
    pts.forEach((p, k) => { S.scores[k] += p; });
    S.last = {
      turn: S.turn, subject: S.subject, seat: me, name: subjectName(S), q: { ...S.q, opts: S.q.opts.slice() },
      votes, counts, popular, self, pts, match, read, away: away.slice(), scores: S.scores.slice(),
    };
    S.history.push(S.last);
    S.phase = 'reveal';
    S.endsAt = 0;
  }

  function addTime(S, ms, now = Date.now()) {
    if (S.phase !== 'vote') return 'Nothing to wait for now.';
    if (!S.endsAt) return 'There’s no time limit.';
    S.endsAt = Math.max(S.endsAt, now) + ms;
    return null;
  }

  const isLast = (S) => S.turn + 1 >= S.total;
  function next(S, now = Date.now(), rnd = Math.random) {
    if (S.phase !== 'reveal') return 'Not yet.';
    if (isLast(S)) {
      S.phase = 'over';
      const can = S.players.map((_, k) => k).filter((k) => !S.players[k].out);
      const top = Math.max(...can.map((k) => S.scores[k]));
      S.winners = can.filter((k) => S.scores[k] === top);
      S.endedAt = Date.now();
      return null;
    }
    startTurn(S, now, rnd);
    return null;
  }

  const places = (S) => S.scores.map((s) => 1 + S.scores.filter((x) => x > s).length);

  // The question as a sentence. youSeat: the seat of the person reading it (so it says "you").
  function questionText(S, q, subject, youSeat) {
    const seat = subjectSeat(S, subject);
    if (seat != null && seat === youSeat) return `If you were ${q.what}, which would you be?`;
    return `If ${subjectName(S, subject)} were ${q.what}, which would they be?`;
  }

  // A player's numbers for the report and stats.
  function totals(S, k) {
    let picks = 0, matches = 0, reads = 0, about = 0, knewSelf = 0;
    for (const h of S.history) {
      if (h.seat === k) { about++; if (h.self != null && h.popular.includes(h.self)) knewSelf++; }
      if (h.votes[k] == null) continue;
      picks++;
      if (h.match[k]) matches++;
      if (h.read[k]) reads++;
    }
    return { picks, matches, reads, about, knewSelf };
  }

  const api = {
    newGame, startTurn, newQuestion, vote, allVoted, voters, reveal, addTime, next, isLast, places,
    questionText, subjectSeat, subjectName, totals, cleanExtras, clean,
    QUESTIONS, CHOICES, MAX_EXTRAS, MAX_NAME,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IfYouWereEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
