// Gem Hunt rules (no screen code; also runs in Node for the tests).
// Each round shows one prompt ("Name a fruit"). Before the timer runs out, everyone types ONE answer.
// The RARER the answer, the more it's worth. The game knows lots of answers for each prompt (prompts.js),
// sorted into 4 levels by how many people would think of them:
//   🪨 Pebble 1 · 🔹 Crystal 2 · 💎 Gem 4 · 👑 Treasure 8
// Answers the game doesn't know go to a vote (👍/👎, a tie counts); if they count, they're a 💎 Gem.
// Copycats (the host's choice, on to start): if someone else in the room says the same thing, it isn't so
// rare after all, so it drops one level.
// The game ends after a set number of rounds. 1 player plays for a best score.
(function (root) {
  'use strict';
  const BANK = root.GH_PROMPTS || (typeof require !== 'undefined' ? require('./prompts.js').PROMPTS : []);
  const BY_ID = new Map(BANK.map((c) => [c.id, c]));

  const TIERS = [
    null,
    { n: 1, emoji: '🪨', name: 'Pebble', pts: 1, color: '#868e96' },
    { n: 2, emoji: '🔹', name: 'Crystal', pts: 2, color: '#4dabf7' },
    { n: 3, emoji: '💎', name: 'Gem', pts: 4, color: '#cc5de8' },
    { n: 4, emoji: '👑', name: 'Treasure', pts: 8, color: '#fcc419' },
  ];
  const UNKNOWN_TIER = 3; // an answer the game didn't know, voted in
  const GO_DELAY = 3000;  // the prompt shows for this long before the timer starts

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
      .replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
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

  // Per prompt: every answer { word (how it shows), tier }, and every spelling form -> that answer.
  // "Hippo/Hippopotamus" is one answer that can be written two ways. If an answer is listed twice, the
  // first (most common) level wins.
  const INDEX = new Map();
  function indexOf(id) {
    let ix = INDEX.get(id);
    if (ix) return ix;
    const c = BY_ID.get(id);
    ix = { all: [], forms: new Map(), byTier: [[], [], [], [], []] };
    if (c) {
      c.tiers.forEach((list, t) => {
        for (const entry of list) {
          const names = entry.split('/').map((x) => x.trim()).filter(Boolean);
          if (!names.length) continue;
          const keys = names.flatMap((nm) => forms(norm(nm))).filter(Boolean);
          if (keys.some((k) => ix.forms.has(k))) {
            // already listed: just add the other spellings
            const a = ix.forms.get(keys.find((k) => ix.forms.has(k)));
            for (const k of keys) if (!ix.forms.has(k)) ix.forms.set(k, a);
            continue;
          }
          const a = { word: names[0], tier: Math.min(4, t + 1), keys };
          ix.all.push(a); ix.byTier[a.tier].push(a);
          for (const k of keys) ix.forms.set(k, a);
        }
      });
    }
    INDEX.set(id, ix);
    return ix;
  }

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

  // Is `text` a known answer for this prompt? Returns { word, tier } or null. Close misspellings count.
  // Little words in front that don't change the answer: "a pair of socks", "my teddy", "lots of toys".
  const FILLER = /^((some|my|your|his|her|their|our|lots of|a lot of|a bunch of|bunch of|a pair of|pair of|pairs of|a piece of|piece of|a kind of|kind of|type of|a type of|an|a|the)\s+)+(?=\S)/;
  function lookup(id, text) {
    const n = norm(text).replace(FILLER, '');
    if (!n) return null;
    const hit = lookupOne(id, n);
    if (hit) return hit;
    // "fuzzy slippers", "big red fire truck": try the end of the answer, dropping words from the front.
    const words = n.split(' ');
    for (let i = 1; i < words.length; i++) {
      const rest = words.slice(i).join(' ');
      if (rest.replace(/ /g, '').length < 4) break;
      const a = lookupOne(id, rest);
      if (a) return a;
    }
    return null;
  }
  function lookupOne(id, n) {
    const ix = indexOf(id);
    for (const f of forms(n)) if (ix.forms.has(f)) return ix.forms.get(f);
    const k = n.replace(/ /g, ''), max = slack(k.length);
    if (!max) return null;
    let best = null, bestD = max + 1;
    for (const [f, a] of ix.forms) {
      if (f[0] !== k[0] && k.length < 8) continue; // typos rarely change the first letter
      const d = dist(k, f, Math.min(max, slack(f.length)));
      if (d < bestD && d <= slack(f.length)) { bestD = d; best = a; }
    }
    return best;
  }

  // Look at one answer: { text, status: 'empty'|'ok'|'vote', word, tier, init }
  function check(prompt, text) {
    const t = String(text || '').trim().slice(0, 40);
    if (!norm(t)) return { text: t, status: 'empty' };
    const a = lookup(prompt.id, t);
    if (a) return { text: t, status: 'ok', init: 'ok', word: a.word, tier: a.tier };
    return { text: t, status: 'vote', init: 'vote', tier: UNKNOWN_TIER };
  }

  // ---------------------------------------------------------------- setup
  // opts: { players: [{ name, kind: 'human'|'bot', level }], cfg: { rounds, time, packs, copy }, seed, avoid: [question ids] }
  function checkSetup(opts) {
    const n = opts.players.length;
    if (n < 1) return 'You need at least 1 player.';
    if (n > 8) return 'At most 8 players.';
    const c = opts.cfg;
    if (!(c.rounds >= 1 && c.rounds <= 30)) return 'Pick how many rounds.';
    if (!(c.time >= 10 && c.time <= 300)) return 'Pick a time.';
    if (!pool(c.packs).length) return 'Pick at least one kind of question.';
    return null;
  }
  const pool = (packs) => BANK.filter((c) => (packs || []).includes(c.pack));

  function newGame(opts) {
    const err = checkSetup(opts);
    if (err) throw new Error(err);
    const c = opts.cfg;
    return {
      id: newId(), startedAt: Date.now(), seed: (opts.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0,
      players: opts.players.map((p) => ({
        name: String(p.name || 'Player').slice(0, 16), kind: p.kind === 'bot' ? 'bot' : 'human', level: p.level || 'medium',
        stats: { answers: 0, gems: 0, treasures: 0, best: 0 },
      })),
      cfg: { rounds: c.rounds | 0, time: c.time | 0, packs: c.packs.slice(), copy: c.copy !== false },
      solo: opts.players.length === 1,
      round: 0, phase: 'write', prompt: null, used: [],
      // questions this device asked in recent games: picked last, so each game feels new
      avoid: Array.isArray(opts.avoid) ? opts.avoid.slice(-200).map(String) : [],
      scores: opts.players.map(() => 0), base: opts.players.map(() => 0),
      answers: [], done: [], plan: [], checks: null, votes: {}, last: null, winners: [],
      goAt: 0, endsAt: 0,
    };
  }

  // ---------------------------------------------------------------- a round
  function startRound(S, now = Date.now()) {
    const r = rng(S.seed + S.round * 7919 + 1);
    S.round++;
    S.phase = 'write';
    const all = pool(S.cfg.packs);
    let fresh = all.filter((c) => !S.used.includes(c.id));
    if (!fresh.length) { S.used = []; fresh = all; }
    const newer = fresh.filter((c) => !(S.avoid || []).includes(c.id));
    if (newer.length) fresh = newer;
    const p = pickOne(fresh, r);
    S.prompt = { id: p.id, q: p.q, emoji: p.emoji };
    S.used.push(p.id);
    const n = S.players.length;
    S.answers = Array(n).fill('');
    S.done = Array(n).fill(false);
    S.checks = null; S.votes = {}; S.last = null; S.checked = null;
    S.base = S.scores.slice();
    S.goAt = now + GO_DELAY;
    S.endsAt = S.goAt + S.cfg.time * 1000;
    S.plan = [];
    S.players.forEach((pl, k) => { S.plan[k] = pl.kind === 'bot' ? botPlan(S, k, r) : null; });
    return null;
  }

  // ---------------------------------------------------------------- computer players
  // How often each level leaves it blank, and how likely each answer level is.
  const LEVEL = {
    easy: { blank: 0.2, w: [0, 0.62, 0.3, 0.08, 0], speed: 0.9 },
    medium: { blank: 0.08, w: [0, 0.3, 0.38, 0.24, 0.08], speed: 0.75 },
    hard: { blank: 0.03, w: [0, 0.1, 0.3, 0.38, 0.22], speed: 0.6 },
  };
  // What a computer will write, and when (ms after the timer starts). Different computers try to avoid
  // giving the same answer, like people would.
  function botPlan(S, seat, r) {
    const lv = LEVEL[S.players[seat].level] || LEVEL.medium;
    if (r() < lv.blank) return null;
    const ix = indexOf(S.prompt.id);
    let x = r(), t = 1;
    for (; t < 4; t++) { x -= lv.w[t]; if (x < 0) break; }
    while (t > 1 && !ix.byTier[t].length) t--;
    const taken = new Set(S.plan.filter(Boolean).map((p) => p.text));
    const list = ix.byTier[t].filter((a) => !taken.has(a.word));
    const a = pickOne(list.length ? list : ix.byTier[t], r);
    if (!a) return null;
    return { text: a.word, at: Math.round(S.cfg.time * 1000 * (0.15 + r() * (lv.speed - 0.15))) };
  }
  // Writes the computers' answers whose time has come. Returns true if anything changed.
  function botTick(S, now = Date.now()) {
    if (S.phase !== 'write') return false;
    const t = now - S.goAt;
    let changed = false;
    S.plan.forEach((x, k) => {
      if (S.players[k].kind !== 'bot' || S.done[k]) return;
      if (!x) { if (t > 0) { S.done[k] = true; changed = true; } return; }
      if (x.at <= t) { S.answers[k] = x.text; S.done[k] = true; changed = true; }
    });
    return changed;
  }

  // ---------------------------------------------------------------- writing
  function setAnswer(S, seat, text) {
    if (S.phase !== 'write') return 'Time’s up!';
    if (!S.players[seat] || S.players[seat].kind !== 'human') return 'Not your answer.';
    S.answers[seat] = String(text ?? '').slice(0, 40);
    return null;
  }
  function setDone(S, seat, done = true) {
    if (S.phase !== 'write') return null;
    S.done[seat] = !!done;
    return null;
  }
  const allDone = (S, away = []) => S.players.every((p, k) => p.kind === 'bot' || away.includes(k) || S.done[k]);

  // ---------------------------------------------------------------- checking and voting
  // Time's up: check every answer. If any need a vote, everyone checks them (phase 'vote');
  // otherwise straight to the scores.
  function judge(S) {
    if (S.phase !== 'write') return 'Not now.';
    S.checks = S.answers.map((a) => check(S.prompt, a));
    S.votes = {};
    S.checked = S.players.map(() => false);
    S.phase = 'vote';
    if (!voteItems(S).length) finishVotes(S);
    return null;
  }
  // Answers the game doesn't know: [p]
  const voteItems = (S) => (S.checks || []).map((x, p) => (x.init === 'vote' ? p : -1)).filter((p) => p >= 0);
  // Who votes on player p's answer: every other person still here; if there's nobody else, p decides.
  function voters(S, p, away = []) {
    const people = S.players.map((x, k) => k).filter((k) => S.players[k].kind === 'human' && !away.includes(k));
    const others = people.filter((k) => k !== p);
    return others.length ? others : people;
  }
  function vote(S, seat, p, yes) {
    if (S.phase !== 'vote') return 'Voting is over.';
    const x = S.checks?.[p];
    if (!x || x.status === 'empty') return 'There’s no answer there.';
    if (!voters(S, p).includes(seat)) return 'You can’t vote on your own answer.';
    const v = S.votes[p] = S.votes[p] || {};
    if (yes == null) delete v[seat]; else v[seat] = yes ? 1 : 0;
    return null;
  }
  function tally(S, p) {
    const v = S.votes[p] || {};
    let yes = 0, no = 0;
    for (const k in v) { if (v[k]) yes++; else no++; }
    return { yes, no };
  }
  // Does an answer count right now? The host's flip wins; then the votes; a tie (or no votes) counts.
  function verdict(S, p) {
    const x = S.checks[p];
    if (x.status === 'empty') return 'empty';
    if (S.phase !== 'vote' || x.flipped) return x.status === 'vote' ? 'ok' : x.status;
    const t = tally(S, p);
    if (t.no > t.yes) return 'bad';
    if (t.yes > t.no) return 'ok';
    return 'ok';
  }
  const votesDone = (S, away = []) => voteItems(S).every((p) => voters(S, p, away).every((k) => k in (S.votes[p] || {})));
  function setChecked(S, seat, on = true) {
    if (S.phase !== 'vote' || !S.players[seat]) return null;
    S.checked = S.checked || S.players.map(() => false);
    S.checked[seat] = !!on;
    return null;
  }
  const checkDone = (S, away = []) => S.players.every((p, k) => p.kind !== 'human' || away.includes(k) || S.checked?.[k]);
  function finishVotes(S) {
    if (S.phase !== 'vote') return 'Not now.';
    S.checks.forEach((x, p) => {
      if (x.status === 'empty') return;
      const t = tally(S, p);
      x.status = verdict(S, p);
      if (t.yes || t.no) x.voted = t;
    });
    S.phase = 'reveal';
    score(S);
    return null;
  }
  // The host changes the game's (or the vote's) mind about one answer.
  function flip(S, p) {
    if (S.phase !== 'vote' && S.phase !== 'reveal') return 'Not now.';
    const x = S.checks?.[p];
    if (!x || x.status === 'empty') return 'There’s no answer there.';
    const now = S.phase === 'vote' ? verdict(S, p) : x.status;
    x.status = now === 'ok' ? 'bad' : 'ok';
    x.flipped = !x.flipped;
    if (S.phase === 'reveal') score(S);
    return null;
  }

  // ---------------------------------------------------------------- scoring
  // Two answers are the same if they're the same known answer, or written the same (without plurals).
  const sameKey = (x) => (x.word ? 'w:' + norm(x.word) : 't:' + forms(norm(x.text)).sort((a, b) => a.length - b.length)[0]);
  function score(S) {
    const n = S.players.length;
    const count = new Map();
    for (let p = 0; p < n; p++) if (S.checks[p].status === 'ok') { const k = sameKey(S.checks[p]); count.set(k, (count.get(k) || 0) + 1); }
    const tier = [], pts = [], copied = [];
    for (let p = 0; p < n; p++) {
      const x = S.checks[p];
      if (x.status !== 'ok') { tier.push(0); pts.push(0); copied.push(false); continue; }
      let t = x.tier || UNKNOWN_TIER;
      const dup = count.get(sameKey(x)) > 1;
      if (dup && S.cfg.copy) t = Math.max(1, t - 1);
      tier.push(t); pts.push(TIERS[t].pts); copied.push(dup);
    }
    S.scores = S.base.map((b, k) => b + pts[k]);
    S.last = { tier, pts, copied };
  }
  function keepStats(S) {
    if (!S.last || S.last.counted) return;
    S.last.counted = true;
    S.players.forEach((p, k) => {
      const st = p.stats, t = S.last.tier[k];
      if (!t) return;
      st.answers++;
      if (t >= 3) st.gems++;
      if (t === 4) st.treasures++;
      st.best = Math.max(st.best, S.last.pts[k]);
    });
  }

  const isLastRound = (S) => S.round >= S.cfg.rounds;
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
  const places = (S) => S.scores.map((s) => 1 + S.scores.filter((o) => o > s).length);

  // Some answers nobody said, to show after the round: [{ word, tier }] (a few from each level, rarest first)
  function ideas(S, seed, per = 3) {
    const ix = indexOf(S.prompt.id), r = rng(seed);
    const said = new Set((S.checks || []).filter((x) => x.word).map((x) => x.word));
    const out = [];
    for (let t = 4; t >= 1; t--) out.push(...shuffle(ix.byTier[t].filter((a) => !said.has(a.word)), r).slice(0, t === 1 ? 2 : per).map((a) => ({ word: a.word, tier: t })));
    return out;
  }

  // Easy mode: 4 answers to tap, one from each level (shuffled, so you don't know which is rarest!).
  function choices(promptId, seed) {
    const ix = indexOf(promptId), r = rng(seed);
    const out = [];
    for (let t = 1; t <= 4; t++) { const a = pickOne(ix.byTier[t], r); if (a) out.push(a.word); }
    return shuffle(out, r);
  }

  const api = {
    TIERS, UNKNOWN_TIER, GO_DELAY, BANK,
    rng, shuffle, norm, forms, dist, lookup, check, indexOf, pool,
    checkSetup, newGame, startRound, botTick, setAnswer, setDone, allDone,
    judge, voteItems, voters, vote, tally, verdict, votesDone, setChecked, checkDone, finishVotes, flip,
    score, keepStats, next, isLastRound, places, ideas, choices,
  };
  root.GemHuntEngine = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
