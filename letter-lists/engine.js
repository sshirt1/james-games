// Letter Lists rules (no screen code; also runs in Node for the tests).
// Each round rolls a letter and shows a list of categories. Before the timer runs out, everyone writes one
// answer per category that starts with the letter. Then:
//  - answers the game knows (words.js) are accepted by themselves (close misspellings count too),
//  - answers that start with the wrong letter (or are blank) don't count,
//  - the players vote 👍/👎 on answers the game doesn't know (ties count as 👍), and can vote on any other
//    answer too if they think the game got it wrong; the host can flip any answer,
//  - the game groups answers that are the same, and anyone can change which answers count as the same.
// Two ways to score (the host picks):
//  - Regular: 1 point per good answer. Host choices: same answers cancel (nobody scores them), and a bonus
//    point for each extra word that starts with the letter ("Big Brown Bear" = 3).
//  - Match: think like everyone else! A good answer scores 1 point if at least one other person has the same answer
//    (everyone with it gets 1 point, however many people matched).
//    With 2 players that makes them a team (they always have the same score), trying to beat their best.
// The game ends after a set number of rounds or when someone reaches a target score.
(function (root) {
  'use strict';
  const BANK = root.LL_CATS || (typeof require !== 'undefined' ? require('./words.js').CATS : []);
  const BY_ID = new Map(BANK.map((c) => [c.id, c]));

  const ALL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const HARD_LETTERS = 'QUVXYZ'.split('');
  const EASY_LETTERS = ALL_LETTERS.filter((l) => !HARD_LETTERS.includes(l));
  const SKIP_WORDS = new Set(['a', 'an', 'the', 'and', 'of', 'in', 'on', 'with', 'to', 'for', 'n', 'de', 'la', 'le', 'el', 'at', 'or']);
  const GO_DELAY = 3500; // the letter rolls for this long before the timer starts

  // ---------------------------------------------------------------- random numbers
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function shuffle(a, r = Math.random) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const pickOne = (a, r = Math.random) => a[Math.floor(r() * a.length)];
  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

  // ---------------------------------------------------------------- words
  // "The Big  Bear!" -> "big bear": lower case, no accents or punctuation, no leading a/an/the.
  function norm(text) {
    let s = String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    s = s.replace(/^(the|an|a)\s+(?=\S)/, '');
    return s;
  }
  // Ways a word might be written: as is, and without a plural ending. All without spaces.
  function forms(n) {
    const k = n.replace(/ /g, '');
    const out = new Set([k]);
    if (k.length > 3 && k.endsWith('s') && !k.endsWith('ss')) out.add(k.slice(0, -1));
    if (k.length > 4 && k.endsWith('es')) out.add(k.slice(0, -2));
    if (k.length > 4 && k.endsWith('ies')) out.add(k.slice(0, -3) + 'y');
    return [...out];
  }
  const baseKey = (n) => forms(n).sort((a, b) => a.length - b.length)[0];

  // Per category: words by first letter, and every spelling form -> the word.
  const INDEX = new Map();
  function indexOf(catId) {
    let ix = INDEX.get(catId);
    if (ix) return ix;
    const c = BY_ID.get(catId);
    ix = { byLetter: {}, forms: new Map() };
    if (c) {
      for (const w of c.words) {
        const n = norm(w);
        if (!n) continue;
        const L = n[0].toUpperCase();
        (ix.byLetter[L] = ix.byLetter[L] || []).push(w);
        for (const f of forms(n)) if (!ix.forms.has(f)) ix.forms.set(f, w);
      }
    }
    INDEX.set(catId, ix);
    return ix;
  }
  const known = (catId, letter) => (indexOf(catId).byLetter[letter] || []);

  // Damerau-Levenshtein distance (swapped letters count as one mistake), stopping early past `max`.
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      let rowMin = Infinity;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        rowMin = Math.min(rowMin, d[i][j]);
      }
      if (rowMin > max) return max + 1;
    }
    return d[a.length][b.length];
  }
  // How many spelling mistakes a word of this length may have and still count.
  const slack = (len) => (len <= 3 ? 0 : len <= 6 ? 1 : 2);

  // Is `text` a known answer for this category? Returns the word as it should be spelled, or null.
  function lookup(catId, letter, text) {
    const n = norm(text);
    if (!n) return null;
    const ix = indexOf(catId);
    for (const f of forms(n)) if (ix.forms.has(f)) return ix.forms.get(f);
    const k = n.replace(/ /g, ''), max = slack(k.length);
    if (!max) return null;
    let best = null, bestD = max + 1;
    for (const w of ix.byLetter[n[0].toUpperCase()] || []) {
      for (const f of forms(norm(w))) {
        const d = dist(k, f, Math.min(max, slack(f.length)));
        if (d < bestD && d <= slack(f.length)) { bestD = d; best = w; }
      }
    }
    return best;
  }

  // Look at one answer: { text, status: 'empty'|'bad'|'ok'|'vote', word (known spelling), why }
  function check(cat, letter, text) {
    const t = String(text || '').trim().slice(0, 40);
    const n = norm(t);
    if (!n) return { text: t, status: 'empty' };
    if (n[0].toUpperCase() !== letter) return { text: t, status: 'bad', init: 'bad', why: 'letter' };
    const w = cat.custom ? null : lookup(cat.id, letter, t);
    if (w) return { text: t, status: 'ok', init: 'ok', word: w, auto: true };
    return { text: t, status: 'vote', init: 'vote' };
  }

  // Bonus: how many words start with the letter ("Big Brown Bear" -> 3). Little words like "and" don't count.
  function letterWords(text, letter) {
    const l = letter.toLowerCase();
    return norm(text).split(' ').filter((w) => w && !SKIP_WORDS.has(w) && w[0] === l).length;
  }

  // ---------------------------------------------------------------- setup
  // opts: { players: [{ name, kind: 'human'|'bot', level: 'easy'|'medium'|'hard' }],
  //   cfg: { count: 6|9|12, time: seconds, allLetters, packs: ['easy','hard','custom'] (an old 'holiday' counts as 'easy'), cancel, bonus,
  //          endType: 'rounds'|'points', endValue }, custom: [category names], seed }
  function checkSetup(opts) {
    const n = opts.players.length;
    if (n < 2) return 'You need at least 2 players.';
    if (n > 8) return 'At most 8 players.';
    const c = opts.cfg;
    if (![6, 9, 12].includes(c.count)) return 'Pick 6, 9 or 12 categories.';
    if (!(c.time >= 30 && c.time <= 600)) return 'Pick a time.';
    if (!pool(c.packs, opts.custom).length) return 'Pick at least one kind of category.';
    return null;
  }
  // Packs as a game can use them: the Holidays pack is gone (Jan 1, 2027, with its categories), so a saved game
  // or setting that still has it gets Easy in its place when it has nothing else.
  function cleanPacks(packs) {
    const p = (Array.isArray(packs) ? packs : []).filter((x) => x !== 'holiday');
    return p.length || !(packs || []).includes('holiday') ? p : ['easy'];
  }
  // 📦 How hard? (Jan 1, 2027, the owner's choice): one pick, the same in the regular game and team challenges. 🧒 Easy is the
  // Easy pack, 🧠 Hard the Harder pack, 🙂 Medium both. ✏️ Our own categories are turned on beside it. Saved settings keep packs.
  const CAT_LEVELS = [['easy', '🧒 Easy', ['easy']], ['medium', '🙂 Medium', ['easy', 'hard']], ['hard', '🧠 Hard', ['hard']]];
  function levelOf(packs) { const p = cleanPacks(packs); return p.includes('hard') ? (p.includes('easy') ? 'medium' : 'hard') : 'easy'; }
  function levelPacks(level, custom) { const l = CAT_LEVELS.find((x) => x[0] === level) || CAT_LEVELS[0]; return custom ? [...l[2], 'custom'] : l[2].slice(); }
  // Every category the game may use.
  function pool(packs, custom) {
    packs = cleanPacks(packs);
    const out = BANK.filter((c) => packs.includes(c.pack)).map((c) => ({ id: c.id, name: c.name, emoji: c.emoji }));
    if (packs.includes('custom')) {
      for (const name of custom || []) {
        const nm = String(name).trim().slice(0, 40);
        if (nm) out.push({ id: 'c:' + nm.toLowerCase(), name: nm, emoji: '✏️', custom: true });
      }
    }
    const seen = new Set();
    return out.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
  }

  function newGame(opts) {
    const err = checkSetup(opts);
    if (err) throw new Error(err);
    const c = opts.cfg;
    const S = {
      id: newId(), startedAt: Date.now(), seed: (opts.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0,
      players: opts.players.map((p) => ({
        name: String(p.name || 'Player').slice(0, 16), kind: p.kind === 'bot' ? 'bot' : 'human', level: p.level || 'medium',
        stats: { good: 0, unique: 0, bonus: 0, best: 0, matches: 0 },
      })),
      cfg: {
        mode: c.mode === 'match' ? 'match' : 'classic',
        count: c.count, time: c.time, allLetters: !!c.allLetters, packs: c.packs.slice(), cancel: c.cancel !== false,
        bonus: !!c.bonus, endType: c.endType === 'points' ? 'points' : 'rounds', endValue: Math.max(1, c.endValue | 0),
      },
      custom: (opts.custom || []).slice(0, 200),
      // 2 players in Match mode always score the same: they play as a team, against their best score.
      team: c.mode === 'match' && opts.players.length === 2,
      round: 0, phase: 'write', letter: '', cats: [],
      usedLetters: [], usedCats: [],
      scores: opts.players.map(() => 0), base: opts.players.map(() => 0),
      answers: [], done: [], plan: [], checks: null, votes: {}, last: null, winners: [],
      goAt: 0, endsAt: 0,
    };
    return S;
  }

  // ---------------------------------------------------------------- a round
  function startRound(S, now = Date.now()) {
    const r = rng(S.seed + S.round * 7919 + 1);
    S.round++;
    S.phase = 'write';
    // The letter: one not used yet this game (start over when they run out).
    const letters = S.cfg.allLetters ? ALL_LETTERS : EASY_LETTERS;
    let free = letters.filter((l) => !S.usedLetters.includes(l));
    if (!free.length) { S.usedLetters = []; free = letters.slice(); }
    const all = pool(S.cfg.packs, S.custom);
    // Prefer letters that the categories know plenty of answers for.
    const score = (l) => all.reduce((s, c) => s + (c.custom ? 1 : Math.min(3, known(c.id, l).length)), 0);
    const ranked = shuffle(free.slice(), r).sort((a, b) => score(b) - score(a));
    S.letter = pickOne(ranked.slice(0, Math.max(3, Math.ceil(ranked.length / 2))), r);
    S.usedLetters.push(S.letter);
    // The categories: not used yet this game, and ones with known answers for this letter first.
    let fresh = all.filter((c) => !S.usedCats.includes(c.id));
    if (fresh.length < S.cfg.count) { S.usedCats = []; fresh = all; }
    const good = (c) => c.custom || known(c.id, S.letter).length >= 2;
    shuffle(fresh, r);
    const pick = [...fresh.filter(good), ...fresh.filter((c) => !good(c))].slice(0, S.cfg.count);
    S.cats = shuffle(pick, r);
    S.usedCats.push(...S.cats.map((c) => c.id));
    const n = S.players.length;
    S.answers = Array.from({ length: n }, () => S.cats.map(() => ''));
    S.done = Array(n).fill(false);
    S.checks = null; S.votes = {}; S.last = null;
    S.base = S.scores.slice();
    S.goAt = now + GO_DELAY;
    S.endsAt = S.goAt + S.cfg.time * 1000;
    S.plan = S.players.map((p, k) => (p.kind === 'bot' ? botPlan(S, k, r) : []));
    return null;
  }

  // ---------------------------------------------------------------- computer players
  const LEVEL = { easy: { fill: 0.45, speed: 0.95 }, medium: { fill: 0.7, speed: 0.85 }, hard: { fill: 0.92, speed: 0.7 } };
  // What a computer will write, and when (ms after the timer starts).
  function botPlan(S, seat, r) {
    const lv = LEVEL[S.players[seat].level] || LEVEL.medium;
    const ms = S.cfg.time * 1000;
    const out = [];
    S.cats.forEach((c, i) => {
      if (c.custom || r() > lv.fill) return;
      let words = known(c.id, S.letter).slice();
      if (!words.length) return;
      const lvl = S.players[seat].level;
      // Match mode: go for the answers everyone thinks of first (short, common words). Hard ones more so.
      if (S.cfg.mode === 'match') words = words.sort((a, b) => a.length - b.length).slice(0, lvl === 'hard' ? 2 : lvl === 'medium' ? 3 : Math.max(3, Math.ceil(words.length / 2)));
      else if (lvl === 'easy') words = words.sort((a, b) => a.length - b.length).slice(0, Math.max(2, Math.ceil(words.length / 2)));
      else if (lvl === 'hard') {
        const two = S.cfg.bonus ? words.filter((w) => letterWords(w, S.letter) > 1) : [];
        if (two.length && r() < 0.6) words = two;
        else words = words.sort((a, b) => b.length - a.length).slice(0, Math.max(2, Math.ceil(words.length * 0.6)));
      }
      out.push({ i, text: pickOne(words, r), at: Math.round(ms * (0.12 + r() * (lv.speed - 0.12))) });
    });
    return out.sort((a, b) => a.at - b.at);
  }
  // Writes the computers' answers whose time has come. Returns true if anything changed.
  function botTick(S, now = Date.now()) {
    if (S.phase !== 'write') return false;
    const t = now - S.goAt;
    let changed = false;
    S.plan.forEach((list, k) => {
      for (const x of list) {
        if (x.at <= t && S.answers[k][x.i] !== x.text) { S.answers[k][x.i] = x.text; changed = true; }
      }
      if (list.length && S.players[k].kind === 'bot' && !S.done[k] && list.every((x) => x.at <= t)) { S.done[k] = true; changed = true; }
    });
    return changed;
  }

  // ---------------------------------------------------------------- writing
  function setAnswers(S, seat, arr) {
    if (S.phase !== 'write') return 'Time’s up!';
    if (!S.players[seat] || S.players[seat].kind !== 'human') return 'Not your list.';
    if (!Array.isArray(arr)) return 'Bad answers.';
    S.answers[seat] = S.cats.map((_, i) => String(arr[i] ?? '').slice(0, 40));
    return null;
  }
  function setDone(S, seat, done = true) {
    if (S.phase !== 'write') return null;
    S.done[seat] = !!done;
    return null;
  }
  // All the people still here are done.
  const allDone = (S, away = []) => S.players.every((p, k) => p.kind === 'bot' || away.includes(k) || S.done[k]);
  const filled = (S, k) => (S.answers[k] || []).filter((a) => norm(a)).length;

  // ---------------------------------------------------------------- checking and voting
  // Time's up: check every answer, and group the answers that are the same. Then everyone checks them
  // (phase 'vote'): vote on any answer, and fix which answers count as the same.
  function judge(S, away = []) {
    if (S.phase !== 'write') return 'Not now.';
    S.checks = S.answers.map((row) => S.cats.map((c, i) => check(c, S.letter, row[i])));
    S.votes = {};
    S.checked = S.players.map(() => false);
    autoGroups(S);
    S.phase = 'vote';
    return null;
  }
  // When same answers cancel out, an answer someone else also wrote is 0 for everyone who has it, whatever the
  // votes say, so nobody has to vote on it. (An answer that's wrong anyway, like the wrong letter, cancels nothing.)
  function canceled(S, p, c) {
    if (S.cfg.mode === 'match' || !S.cfg.cancel || !S.checks) return false;
    const real = (k) => {
      const x = S.checks[k][c];
      if (x.status === 'empty') return false;
      return x.flipped ? x.status !== 'bad' : (x.init || x.status) !== 'bad' || verdict(S, k, c) === 'ok';
    };
    return real(p) && sameAs(S, c, p).some(real);
  }
  // Answers the game doesn't know, which need a vote: [{ p, c }]
  function voteItems(S) {
    const out = [];
    if (!S.checks) return out;
    S.checks.forEach((row, p) => row.forEach((x, c) => { if ((x.init === 'vote' || (!x.init && x.status === 'vote')) && !canceled(S, p, c)) out.push({ p, c }); }));
    return out;
  }
  // Who votes on player p's answer: every other person still here; if there's nobody else, p decides.
  function voters(S, p, away = []) {
    const people = S.players.map((x, k) => k).filter((k) => S.players[k].kind === 'human' && !away.includes(k));
    const others = people.filter((k) => k !== p);
    if (others.length) return others;
    return people.length ? people : [];
  }
  const vkey = (p, c) => `${p}.${c}`;
  // Any answer can be voted on (not your own, unless you're the only person playing).
  function vote(S, seat, p, c, yes) {
    if (S.phase !== 'vote') return 'Voting is over.';
    const x = S.checks?.[p]?.[c];
    if (!x || x.status === 'empty') return 'There’s no answer there.';
    if (!voters(S, p).includes(seat)) return 'You can’t vote on your own answer.';
    const v = S.votes[vkey(p, c)] = S.votes[vkey(p, c)] || {};
    if (yes == null) delete v[seat]; else v[seat] = yes ? 1 : 0;
    return null;
  }
  function tally(S, p, c) {
    const v = S.votes[vkey(p, c)] || {};
    let yes = 0, no = 0;
    for (const k in v) { if (v[k]) yes++; else no++; }
    return { yes, no };
  }
  // Does an answer count right now? The host's flip wins; then the votes; a tie (or no votes) keeps what
  // the game said, and an answer it didn't know counts.
  function verdict(S, p, c) {
    const x = S.checks[p][c];
    if (x.status === 'empty') return 'empty';
    if (S.phase !== 'vote' || x.flipped) return x.status === 'vote' ? 'ok' : x.status;
    const t = tally(S, p, c), init = x.init || x.status;
    if (t.yes > t.no) return 'ok';
    if (t.no > t.yes) return 'bad';
    return init === 'vote' ? 'ok' : init;
  }
  // Everyone who can vote has voted on every answer the game didn't know.
  function votesDone(S, away = []) {
    return voteItems(S).every(({ p, c }) => {
      const v = S.votes[vkey(p, c)] || {};
      return voters(S, p, away).every((k) => k in v);
    });
  }
  // A person says they've finished checking (or not).
  function setChecked(S, seat, on = true) {
    if (S.phase !== 'vote' || !S.players[seat]) return null;
    S.checked = S.checked || S.players.map(() => false);
    S.checked[seat] = !!on;
    return null;
  }
  // Every person still here has finished checking.
  const checkDone = (S, away = []) => S.players.every((p, k) => p.kind !== 'human' || away.includes(k) || S.checked?.[k]);
  // Checking's over: the votes decide, and the round is scored.
  function finishVotes(S) {
    if (S.phase !== 'vote') return 'Not now.';
    S.checks.forEach((row, p) => row.forEach((x, c) => {
      if (x.status === 'empty') return;
      const t = tally(S, p, c);
      x.status = verdict(S, p, c);
      if (t.yes || t.no) x.voted = t;
    }));
    S.phase = 'reveal';
    score(S);
    return null;
  }
  // The host changes the computer's (or the vote's) mind about one answer.
  function flip(S, p, c) {
    if (S.phase !== 'vote' && S.phase !== 'reveal') return 'Not now.';
    const x = S.checks?.[p]?.[c];
    if (!x || x.status === 'empty') return 'There’s no answer there.';
    const now = S.phase === 'vote' ? verdict(S, p, c) : x.status;
    x.status = now === 'ok' ? 'bad' : 'ok';
    x.flipped = !x.flipped;
    if (S.phase === 'reveal') score(S);
    return null;
  }

  // ---------------------------------------------------------------- which answers are the same
  // The key two answers share when they're "the same": the known word, or the answer without its plural.
  const sameKey = (x) => (x.word ? 'w:' + baseKey(norm(x.word)) : 't:' + baseKey(norm(x.text)));
  // S.same[c][p] = group number of player p's answer in category c (null when blank). Same number = same answer.
  function autoGroups(S) {
    S.same = S.cats.map((_, c) => {
      const first = new Map();
      return S.checks.map((row, p) => {
        const x = row[c];
        if (x.status === 'empty') return null;
        const k = sameKey(x);
        if (!first.has(k)) first.set(k, p);
        return first.get(k);
      });
    });
    S.nextGroup = S.players.length;
  }
  // Say that q's answer is (on) or isn't (off) the same as p's, in category c.
  function setSame(S, seat, c, p, q, on) {
    if (S.phase !== 'vote' && S.phase !== 'reveal') return 'Not now.';
    if (!S.players[seat] || S.players[seat].kind !== 'human') return 'Only players can do that.';
    if (!S.same) autoGroups(S);
    const g = S.same[c];
    if (!g || g[p] == null || g[q] == null || p === q) return 'There’s no answer there.';
    if (on) { const from = g[q]; for (let k = 0; k < g.length; k++) if (g[k] === from) g[k] = g[p]; }
    else if (g[q] === g[p]) g[q] = S.nextGroup++;
    if (S.phase === 'reveal') score(S);
    return null;
  }
  // The other players whose answer counts as the same as p's in category c.
  const sameAs = (S, c, p) => (S.same?.[c]?.[p] == null ? [] : S.same[c].map((g, k) => (k !== p && g === S.same[c][p] ? k : -1)).filter((k) => k >= 0));

  // ---------------------------------------------------------------- scoring
  function score(S) {
    if (!S.same) autoGroups(S);
    const n = S.players.length, match = S.cfg.mode === 'match';
    const pts = S.checks.map((row) => row.map(() => 0));
    const dup = S.checks.map((row) => row.map(() => false));
    S.cats.forEach((_, c) => {
      const count = new Map();
      for (let p = 0; p < n; p++) if (S.checks[p][c].status === 'ok') count.set(S.same[c][p], (count.get(S.same[c][p]) || 0) + 1);
      for (let p = 0; p < n; p++) {
        const x = S.checks[p][c];
        if (x.status !== 'ok') continue;
        const others = count.get(S.same[c][p]) - 1;
        if (others > 0) dup[p][c] = true;
        if (match) { pts[p][c] = others > 0 ? 1 : 0; continue; }
        if (canceled(S, p, c)) { dup[p][c] = true; continue; }
        pts[p][c] = S.cfg.bonus ? Math.max(1, letterWords(x.word && !x.flipped ? x.word : x.text, S.letter)) : 1;
      }
    });
    const roundPts = pts.map((row) => row.reduce((a, b) => a + b, 0));
    S.scores = S.base.map((b, k) => b + roundPts[k]);
    S.last = { pts, dup, roundPts };
  }
  // Called once a round's scores are final (when the next round starts or the game ends).
  function keepStats(S) {
    if (!S.last || S.last.counted) return;
    S.last.counted = true;
    S.players.forEach((p, k) => {
      const st = p.stats;
      S.checks[k].forEach((x, c) => {
        if (x.status !== 'ok') return;
        st.good++;
        if (S.last.pts[k][c] > 0) { st.unique++; if (S.cfg.mode !== 'match') st.bonus += S.last.pts[k][c] - 1; }
        if (S.last.dup[k][c]) st.matches = (st.matches || 0) + 1;
      });
      st.best = Math.max(st.best, S.last.roundPts[k]);
    });
  }

  const isLastRound = (S) => (S.cfg.endType === 'rounds' ? S.round >= S.cfg.endValue : Math.max(...S.scores) >= S.cfg.endValue);
  // After the scores: start the next round, or end the game.
  function next(S, now = Date.now()) {
    if (S.phase !== 'reveal') return 'Not now.';
    keepStats(S);
    if (isLastRound(S)) {
      S.phase = 'over';
      const top = Math.max(...S.scores);
      S.winners = S.players.map((_, k) => k).filter((k) => S.scores[k] === top);
      S.endedAt = now;
      return null;
    }
    return startRound(S, now);
  }
  // Places with ties sharing a place: [1, 2, 2, 4]
  function places(S) {
    return S.scores.map((s) => 1 + S.scores.filter((o) => o > s).length);
  }

  // ---------------------------------------------------------------- Easy mode: answers to tap
  // A few choices for one category: some right, some not (wrong letter, or the wrong category). Shuffled.
  function choices(cat, letter, seed, n = 4) {
    if (cat.custom) return [];
    const r = rng(seed);
    const right = shuffle(known(cat.id, letter).slice(), r);
    if (!right.length) return [];
    const out = right.slice(0, right.length > 6 && r() < 0.5 ? 2 : 1).map((w) => ({ w, ok: true }));
    // the wrong letter, same category
    const c = BY_ID.get(cat.id);
    const other = shuffle(c.words.filter((w) => norm(w)[0] && norm(w)[0].toUpperCase() !== letter), r);
    // the right letter, a different category (but not a right answer here)
    const elsewhere = shuffle(BANK.filter((b) => b.id !== cat.id).flatMap((b) => known(b.id, letter)), r)
      .filter((w) => !lookup(cat.id, letter, w));
    const wrong = [];
    for (let i = 0; wrong.length < n - out.length && i < 20; i++) {
      const w = (i % 2 ? other : elsewhere)[Math.floor(i / 2)] || (i % 2 ? elsewhere : other)[Math.floor(i / 2) + 5];
      if (w && !wrong.includes(w) && !out.some((x) => x.w === w)) wrong.push(w);
    }
    return shuffle([...out, ...wrong.map((w) => ({ w, ok: false }))], r);
  }

  const api = {
    ALL_LETTERS, EASY_LETTERS, HARD_LETTERS, GO_DELAY, BANK,
    rng, shuffle, norm, forms, lookup, check, letterWords, dist, known, pool, cleanPacks, CAT_LEVELS, levelOf, levelPacks,
    checkSetup, newGame, startRound, botTick, setAnswers, setDone, allDone, filled,
    judge, voteItems, voters, vote, tally, verdict, votesDone, setChecked, checkDone, finishVotes, flip,
    autoGroups, setSame, sameAs, canceled, score, next, isLastRound, places, keepStats, choices,
  };
  root.LetterListsEngine = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
