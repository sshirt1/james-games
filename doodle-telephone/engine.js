// Doodle Telephone rules (no screen code; also runs in Node for the tests).
//
// Everyone starts a chain (a little book of pages):
//   page 0  the start word (picked from 3, or written)
//   then    drawing, guess, drawing, guess… each made by a different person.
// In each round everyone works at once, on a different chain, then the chains are passed on. The passing order is mixed
// up (passOrder), so you don't keep getting pages from the same person: in each chain you have a different spot, and
// someone different is before you (3 players can't avoid it; with an odd number one person may come before you twice).
// Every chain visits every player once and ends on a guess:
//   - an even number of players: you draw your own word first (page 1), then pass it on.
//   - an odd number of players: you only pick the word; the next person draws it.
// So a chain has n pages after its word with an even n, or n - 1 with an odd n (n = players).
//
// A drawer sees the newest word or guess before their page; a guesser sees the newest drawing. A page nobody
// did (time ran out on an empty drawing or guess, or the player was taken out) is skipped, and the next person
// works from the newest page that isn't.
//
// At the end the chains are shown one at a time, a page at a time (the chain's owner taps ▶). Each guess is
// checked against the word its drawing was meant to show (by the computer, the chain's owner, or everyone's
// vote: the host's choice). Then, each on its own screen: the last guess is checked against the start word, and
// everyone taps their favorite drawing in the chain (when favorites count, the show waits for every vote). Points (each one on or off, the host's choice):
//   ✅ match: a guess matches its drawing's word: +1 to the guesser and +1 to the artist
//   🏠 home:  the last guess matches the start word: no points, just nice to see (and medals)
//   ❤️ fav:   +1 to an artist for each favorite vote
//   🌈 team:  a perfect chain (every page done, and it ends on its start word; going off track in between is fine):
//             everyone gets +2
(function (root) {
  'use strict';

  const MAX_TEXT = 40;
  const REROLLS = 3;
  const PTS = { match: 1, fav: 1, team: 2 };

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

  // ---------------------------------------------------------------- checking guesses (forgiving)
  const cleanText = (t) => String(t == null ? '' : t).replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
  // Typed start words and guesses stay short, so nobody has to guess a whole sentence from a drawing.
  const MAX_WORDS = 4;
  const words = (t) => String(t || '').split(' ').filter(Boolean).length;
  const firstWords = (t) => String(t || '').split(' ').filter(Boolean).slice(0, MAX_WORDS).join(' ');
  const TOO_LONG = `Keep it short: ${MAX_WORDS} words at most.`;
  const hasLetters = (t) => /[\p{L}\p{N}]/u.test(String(t || ''));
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
  const LITTLE = new Set(['a', 'an', 'the']);
  function stem(w) {
    if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 4 && /(s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
    return w;
  }
  // What's compared: small letters, no accents or punctuation, no a/an/the, no plural s, no spaces.
  function matchKey(t) {
    return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/).filter((w) => w && !LITTLE.has(w)).map(stem).join('');
  }
  // Does a guess match the word? Capitals, a/an/the, plurals, spaces and one wrong letter (in 4+ letters) don't count.
  function same(a, b) {
    const x = matchKey(a), y = matchKey(b);
    if (!x || !y) return false;
    if (x === y) return true;
    return Math.min(x.length, y.length) >= 4 && oneOff(x, y);
  }

  // ---------------------------------------------------------------- setup
  function newPlayer(p) {
    return { ...p, name: String(p.name || 'Player'), score: 0, out: false, watch: !!p.watch,
      stats: { matches: 0, drawGot: 0, favs: 0, homes: 0, perfect: 0 } };
    // matches: my guesses that matched · drawGot: my drawings guessed right · favs: favorite votes for my drawings
    // homes: my chains that came back home · perfect: perfect chains I was in
  }

  const LEVELS = ['easy', 'medium', 'hard', 'mix'];
  const STARTS = ['both', 'pick', 'write'];
  const JUDGES = ['auto', 'owner', 'vote'];

  // opts: { players: [{name, ...}], words: { easy:[{w,kind}], medium, hard }, level, start: 'both'|'pick'|'write',
  //   judge: 'auto'|'owner'|'vote', score: { match, fav, team } (true = on), timers: { draw, guess } (s, 0 = none) }
  function newGame(opts, seed) {
    const players = opts.players || [];
    if (players.length < 3) throw new Error('You need at least 3 players.');
    const r = rng(seed ?? randomSeed());
    const sc = opts.score || {};
    const S = {
      v: 1, id: newId(), startedAt: Date.now(),
      level: LEVELS.includes(opts.level) ? opts.level : 'easy',
      start: STARTS.includes(opts.start) ? opts.start : 'both',
      judge: JUDGES.includes(opts.judge) ? opts.judge : 'auto',
      score: { match: sc.match !== false, fav: sc.fav !== false, team: sc.team !== false },
      timers: { draw: 120, guess: 60, ...(opts.timers || {}) },
      players: players.map(newPlayer),
      ring: [],                  // the seats playing, in a random order; chain c is ring[c]'s
      hops: null,                // how the chains are passed on (passOrder)
      ownerDraws: false,         // even number of players: you draw your own word first
      nRounds: 0,                // rounds after the word round (= pages after the word in every chain)
      phase: 'word',             // 'word' | 'draw' | 'guess' | 'reveal' | 'over'
      round: 0,
      chains: [],                // [{ owner, pages: [{ kind:'word'|'draw'|'guess', seat, text?, how?, skip? }], res }]
      work: {},                  // this round, seat -> { chain, done, text, draft, choices, rerolls, how }
      cur: {},                   // drawing rounds: seat -> strokes so far
      pics: {},                  // finished drawings: '<chain>.<page>' -> strokes
      rev: null,                 // the show at the end (see startReveal)
      winners: null, deadline: 0, used: [],
      seed: Math.floor(r() * 2 ** 31),
    };
    S.ring = shuffle(players.map((_, k) => k), r);
    const n = S.ring.length;
    S.hops = passOrder(n, r);
    S.ownerDraws = n % 2 === 0;
    S.nRounds = S.ownerDraws ? n : n - 1;
    S.chains = S.ring.map((k) => ({ owner: k, pages: [], res: null }));
    S.bank = buildBank(opts.words || {}, S.level, r, opts.avoid);
    startRound(S, 0);
    return S;
  }

  // avoid: { word: when it was last seen } from the players' devices. Words nobody has seen lately come first (words
  // are taken from the end of the bank); the ones they have seen go last, the most recent at the very bottom.
  function buildBank(words, level, r, avoid) {
    const pick = level === 'mix' ? ['easy', 'medium', 'hard'] : [level];
    const all = pick.flatMap((l) => words[l] || []);
    const seen = new Set();
    const uniq = all.filter((x) => x && x.w && !seen.has(x.w) && seen.add(x.w));
    const list = uniq.length ? uniq : ['cat', 'dog', 'sun', 'tree', 'house', 'fish', 'car', 'apple', 'boat', 'cake'].map((w) => ({ w, kind: 'things' }));
    const when = (x) => (avoid && typeof avoid[x.w] === 'number' ? avoid[x.w] : 0);
    const fresh = shuffle(list.filter((x) => !when(x)), r);
    const old = shuffle(list.filter((x) => when(x)), r).sort((a, b) => when(b) - when(a)).map((x) => ({ ...x, old: true }));
    return [...old, ...fresh];
  }
  // n words, of different kinds when possible, not used yet this game (until the list runs out). Words the players
  // haven't seen lately come before different kinds: a seen word (old, see buildBank) only when no other is left.
  function nextWords(S, n) {
    const out = [];
    const take = (newKind, old) => {
      for (let i = S.bank.length - 1; i >= 0 && out.length < n; i--) {
        const x = S.bank[i];
        if (x.old && !old) continue;
        if (newKind && out.some((o) => o.kind === x.kind)) continue;
        out.push(x); S.bank.splice(i, 1);
      }
    };
    take(true, false); take(false, false); take(true, true); take(false, true);
    if (out.length < n) {   // the list ran out: start it again
      S.bank = shuffle(S.used.slice(), rng(S.seed++)); S.used = [];
      take(true, true); take(false, true);
    }
    S.used.push(...out);
    return out.map((x) => x.w);
  }

  // ---------------------------------------------------------------- who works on what
  const n = (S) => S.ring.length;
  const kindOf = (r) => (r === 0 ? 'word' : r % 2 === 1 ? 'draw' : 'guess');
  // The passing order: each chain's j-th person sits hops[j] places on from its owner in S.ring. hops holds 0 to n - 1
  // once each, starting with 0 (so every chain meets everyone once, and everyone has a different chain each round). The
  // steps between them are all different, so nobody comes right after the same person twice. With an odd n that can't be
  // done, so one step is used twice.
  function passOrder(n, r) {
    for (let t = 0; t < 400; t++) {
      const hops = [0], used = new Set(), steps = new Set();
      used.add(0);
      let spare = n % 2, tries = 0;
      const go = () => {
        if (hops.length === n) return true;
        if (++tries > 400) return false;   // stuck: start over with another mix
        const last = hops[hops.length - 1];
        for (const x of shuffle(Array.from({ length: n }, (_, i) => i), r)) {
          const d = (x - last + n) % n, again = steps.has(d);
          if (used.has(x) || (again && !spare)) continue;
          hops.push(x); used.add(x); if (again) spare--; else steps.add(d);
          if (go()) return true;
          hops.pop(); used.delete(x); if (again) spare++; else steps.delete(d);
        }
        return false;
      };
      if (go()) return hops;
    }
    // never seen in testing: 0, 1, n-1, 2, n-2… also mixes well
    return Array.from({ length: n }, (_, j) => (j % 2 ? (j + 1) / 2 : (n - j / 2) % n));
  }
  // The chain (its place in S.ring) that seat k works on in round r.
  function chainFor(S, k, r) {
    const p = S.ring.indexOf(k);
    if (p < 0) return -1;
    const off = r === 0 ? 0 : S.ownerDraws ? r - 1 : r;
    const hop = S.hops ? S.hops[off] : off;   // a game saved before the mixed order goes round in a circle
    return (((p - hop) % n(S)) + n(S)) % n(S);
  }
  const picId = (c, j) => `${c}.${j}`;
  // What a page is made from: the newest word/guess (for a drawing) or the newest drawing (for a guess).
  // Returns { page, text } or { page, pic } or null (no drawing to guess: write anything).
  function promptFor(S, c, r) {
    const pages = S.chains[c].pages;
    const want = kindOf(r) === 'draw' ? ['word', 'guess'] : ['draw'];
    for (let j = r - 1; j >= 0; j--) {
      const pg = pages[j];
      if (!pg || pg.skip || !want.includes(pg.kind)) continue;
      return pg.kind === 'draw' ? { page: j, pic: picId(c, j) } : { page: j, text: pg.text };
    }
    return null;
  }
  const inRing = (S, k) => S.ring.includes(k);
  const working = (S) => ['word', 'draw', 'guess'].includes(S.phase);

  function startRound(S, r) {
    S.round = r;
    S.phase = kindOf(r);
    S.work = {}; S.cur = {};
    for (const k of S.ring) {
      const w = { chain: chainFor(S, k, r), done: false, text: '', draft: '' };
      if (r === 0 && S.start !== 'write') { w.choices = nextWords(S, 3); w.rerolls = 0; }
      if (S.phase === 'draw') S.cur[k] = [];
      S.work[k] = w;
    }
  }

  // Seats the round is still waiting on, leaving out those in skip (players who are away).
  function waitingFor(S, skip = []) {
    if (!working(S)) return [];
    return S.ring.filter((k) => !S.players[k].out && !S.work[k]?.done && !skip.includes(k));
  }

  // ---------------------------------------------------------------- handing in a page
  function myWork(S, k, phase) {
    if (S.phase !== phase) return [null, 'Not now.'];
    const p = S.players[k];
    if (!p || p.out || !inRing(S, k)) return [null, 'You are not playing this game.'];
    return [S.work[k], null];
  }
  // The start word: one of the 3 choices…
  function pickWord(S, k, i) {
    const [w, err] = myWork(S, k, 'word'); if (err) return err;
    if (S.start === 'write') return 'Write your own word.';
    i = Number(i);
    if (!(i >= 0 && i < (w.choices || []).length)) return 'Pick one of the words.';
    Object.assign(w, { text: w.choices[i], how: 'pick', done: true });
    return null;
  }
  // …or written by the player.
  function writeWord(S, k, text) {
    const [w, err] = myWork(S, k, 'word'); if (err) return err;
    if (S.start === 'pick') return 'Pick one of the words.';
    text = cleanText(text);
    if (!hasLetters(text)) return 'Write a word or two.';
    if (words(text) > MAX_WORDS) return TOO_LONG;
    Object.assign(w, { text, how: 'write', done: true });
    return null;
  }
  function reroll(S, k) {
    const [w, err] = myWork(S, k, 'word'); if (err) return err;
    if (S.start === 'write' || w.done) return 'Not now.';
    if (w.rerolls >= REROLLS) return 'No more new words. Pick one!';
    w.rerolls += 1;
    w.choices = nextWords(S, 3);
    return null;
  }
  // A drawing is handed in (strokes: the whole drawing, already checked; or leave it out to keep what the host has).
  function drawDone(S, k, strokes) {
    const [w, err] = myWork(S, k, 'draw'); if (err) return err;
    if (Array.isArray(strokes)) S.cur[k] = strokes;
    w.done = true;
    return null;
  }
  function guessDone(S, k, text) {
    const [w, err] = myWork(S, k, 'guess'); if (err) return err;
    text = cleanText(text);
    if (!hasLetters(text)) return 'Type what you think it is.';
    if (words(text) > MAX_WORDS) return TOO_LONG;
    Object.assign(w, { text, done: true });
    return null;
  }
  // What's typed so far (used if time runs out before they tap ✅).
  function setDraft(S, k, text) {
    if (!working(S) || S.phase === 'draw') return;
    const w = S.work[k];
    if (w && !w.done) w.draft = firstWords(cleanText(text));   // used if time runs out
  }
  // "✏️ Change it": take a page back while the round is still going.
  function undoDone(S, k) {
    if (!working(S)) return 'Too late to change it.';
    const w = S.work[k];
    if (!w || !w.done || S.players[k].out) return 'Not now.';
    w.done = false;
    return null;
  }

  const blank = (strokes) => !strokes || !strokes.length || !!strokes[strokes.length - 1].clear;
  // The round is over (everyone is done, time ran out, or the host went on): every page is written into its
  // chain, using what was typed or drawn so far, and the next round starts (or the show at the end).
  function endRound(S) {
    if (!working(S)) return 'Not now.';
    const r = S.round;
    for (const k of S.ring) {
      const w = S.work[k], c = w.chain, out = S.players[k].out;
      let page;
      if (S.phase === 'word') {
        let text = w.done ? w.text : cleanText(w.draft), how = w.done ? w.how : 'write';
        if (!hasLetters(text) || (S.start === 'pick' && !w.done)) { text = (w.choices && w.choices[0]) || nextWords(S, 1)[0]; how = 'auto'; }
        page = { kind: 'word', seat: k, text, how };
      } else if (S.phase === 'draw') {
        const strokes = S.cur[k];
        if (blank(strokes)) page = { kind: 'draw', seat: k, skip: true };
        else { S.pics[picId(c, r)] = strokes; page = { kind: 'draw', seat: k }; }
      } else {
        const text = w.done ? w.text : out ? '' : cleanText(w.draft);
        page = hasLetters(text) ? { kind: 'guess', seat: k, text } : { kind: 'guess', seat: k, skip: true };
      }
      S.chains[c].pages[r] = page;
    }
    S.cur = {};
    S.deadline = 0;
    if (r >= S.nRounds) startReveal(S);
    else startRound(S, r + 1);
    return null;
  }

  // ---------------------------------------------------------------- the show at the end
  // rev: { c: chain being shown, step: last page shown, stage: 'steps'|'fav'|'sum',
  //   checks: { '<page>:match': { auto, against, owner, flip, votes: {seat: true|false} } },
  //   favs: { seat: page } }
  function startReveal(S) {
    S.phase = 'reveal';
    S.work = {};
    S.rev = { c: 0, step: 0, stage: 'steps', checks: {}, favs: {} };
  }
  // Someone has to decide the checks (not just the computer).
  const needsJudge = (S) => S.judge !== 'auto' && (S.score.match || S.score.team);
  // The checks that come with showing page j.
  function addChecks(S) {
    const R = S.rev, ch = S.chains[R.c], j = R.step, pg = ch.pages[j];
    if (pg && pg.kind === 'guess' && !pg.skip) {
      const pr = promptFor(S, R.c, j);       // the drawing they guessed
      if (pr) {
        const word = promptFor(S, R.c, pr.page);   // what that drawing was meant to be
        if (word) R.checks[`${j}:match`] = { auto: same(pg.text, word.text), against: word.text, owner: null, flip: null, votes: {} };
      }
    }
  }
  // Did the chain come back home? The last guess that was made, against the start word. Just for fun (and the 🏠 medals):
  // the computer looks, and it's worth no points. null when the chain has no guess.
  function cameHome(S, ch) {
    const g = ch.pages.slice(1).reverse().find((pg) => pg.kind === 'guess' && !pg.skip);
    return g ? same(g.text, ch.pages[0].text) : null;
  }
  // The answer for a check right now: true/false, or null when it's waiting for the chain's owner.
  function verdict(S, key) {
    const x = S.rev?.checks[key];
    if (!x) return null;
    if (!needsJudge(S)) return x.flip ?? x.auto;
    if (S.judge === 'owner') return x.owner;
    const v = Object.values(x.votes), t = v.filter(Boolean).length, f = v.length - t;
    return t > f ? true : f > t ? false : x.auto;   // a tie (or no votes) goes by the computer's check
  }
  const finalVerdict = (S, key) => verdict(S, key) ?? S.rev.checks[key]?.auto ?? false;
  const shownChecks = (S) => Object.keys(S.rev.checks).filter((key) => key.endsWith(':match'));   // (older paused games had ':home' ones too)
  // A check on this screen still needs the owner's ✅ or ❌.
  const undecided = (S) => S.judge === 'owner'
    && S.rev.stage === 'steps' && needsJudge(S) && shownChecks(S).some((key) => verdict(S, key) == null);

  // ✅/❌ on a check. Computer checks: the host or the chain's owner can change it. Owner: the owner (or host).
  // Everyone votes: anyone still in the game (tap the same again to take it back).
  function judge(S, k, key, ok, host = false) {
    if (S.phase !== 'reveal' || S.rev.stage !== 'steps') return 'Not now.';
    const x = S.rev.checks[key];
    if (!x) return 'Not now.';
    const owner = S.chains[S.rev.c].owner === k;
    ok = !!ok;
    if (!needsJudge(S)) {
      if (!owner && !host) return 'Only the host or the chain’s owner can change that.';
      x.flip = ok === x.auto ? null : ok;
    } else if (S.judge === 'owner') {
      if (!owner && !host) return 'The chain’s owner decides.';
      x.owner = x.owner === ok ? null : ok;
    } else {
      const p = S.players[k];
      if (!p || p.out) return 'You are not in this game.';
      if (x.votes[k] === ok) delete x.votes[k]; else x.votes[k] = ok;
    }
    return null;
  }
  // ❤️ my favorite drawing in this chain (not my own). Tap it again to take it back.
  function fav(S, k, page) {
    if (S.phase !== 'reveal' || S.rev.stage !== 'fav') return 'Not now.';
    const p = S.players[k];
    if (!p || p.out) return 'You are not in this game.';
    page = Number(page);
    const pg = S.chains[S.rev.c].pages[page];
    if (!pg || pg.kind !== 'draw' || pg.skip) return 'Pick a drawing.';
    if (pg.seat === k) return 'Pick someone else’s drawing!';
    if (S.rev.favs[k] === page) delete S.rev.favs[k]; else S.rev.favs[k] = page;
    return null;
  }
  // Drawings in the show's chain that someone other than k could vote for.
  const favChoices = (S, c, k) => S.chains[c].pages.map((pg, j) => (pg.kind === 'draw' && !pg.skip && pg.seat !== k ? j : -1)).filter((j) => j >= 0);

  // Who still has to pick a favorite. Players who are out or away, or who have nothing to vote for (the only
  // drawings are their own), aren't waited for.
  const favWaiting = (S) => (S.phase === 'reveal' && S.rev.stage === 'fav'
    ? S.ring.filter((k) => !S.players[k].out && !S.players[k].away && S.rev.favs[k] == null && favChoices(S, S.rev.c, k).length) : []);

  // ▶ The chain's owner (or the host) shows the next page, then the favorite vote, then the points,
  // then the next chain. force: the host goes on without waiting for votes.
  function next(S, k, host = false, force = false) {
    if (S.phase !== 'reveal') return 'Not now.';
    const R = S.rev, ch = S.chains[R.c];
    if (!host && ch.owner !== k) return 'The chain’s owner taps ▶.';
    if (R.stage === 'steps' || R.stage === 'home') {   // ('home': a game paused before that screen went away)
      if (!host && undecided(S)) return 'Tap ✅ or ❌ first.';
      if (R.step < S.nRounds) { R.step += 1; addChecks(S); return null; }
      const anyDrawing = ch.pages.some((pg) => pg.kind === 'draw' && !pg.skip);
      if (anyDrawing) { R.stage = 'fav'; return null; }
      scoreChain(S); R.stage = 'sum'; return null;
    }
    if (R.stage === 'fav') {
      if (S.score.fav && !force && favWaiting(S).length) return 'Everyone picks a favorite first.';
      scoreChain(S); R.stage = 'sum'; return null;
    }
    // 'sum': the next chain, or the end.
    if (R.c + 1 >= S.chains.length) { finish(S); return null; }
    S.rev = { c: R.c + 1, step: 0, stage: 'steps', checks: {}, favs: {} };
    return null;
  }

  // The chain's points, worked out once when it has been shown (and the votes are in).
  function scoreChain(S) {
    const R = S.rev, c = R.c, ch = S.chains[c];
    if (ch.res) return;
    const gains = {};
    const add = (k, pts) => { if (!pts || S.players[k]?.out) return; gains[k] = (gains[k] || 0) + pts; };
    const res = { match: {}, home: cameHome(S, ch), perfect: false, favs: {}, gains };
    for (const key of shownChecks(S)) {
      const page = parseInt(key, 10), ok = finalVerdict(S, key);
      res.match[page] = ok;
      if (!ok) continue;
      const g = ch.pages[page], d = ch.pages[promptFor(S, c, page).page];
      S.players[g.seat].stats.matches += 1;
      S.players[d.seat].stats.drawGot += 1;
      if (S.score.match) { add(g.seat, PTS.match); add(d.seat, PTS.match); }
    }
    if (res.home) S.players[ch.owner].stats.homes += 1;
    // A perfect chain: no page skipped, and it finished the way it started, even if it went off track on the way.
    // (Or every guess matched its drawing: whoever judges may accept words the computer wouldn't.)
    const pages = ch.pages.slice(1);
    res.perfect = pages.length > 0 && pages.every((pg) => !pg.skip)
      && (res.home || pages.every((pg, i) => pg.kind !== 'guess' || res.match[i + 1] === true));
    if (res.perfect) {
      for (const k of S.ring) {
        if (S.players[k].out) continue;
        S.players[k].stats.perfect += 1;
        if (S.score.team) add(k, PTS.team);
      }
    }
    for (const [k, page] of Object.entries(R.favs)) {
      if (S.players[k]?.out) continue;
      res.favs[page] = (res.favs[page] || 0) + 1;
    }
    for (const [page, cnt] of Object.entries(res.favs)) {
      const artist = ch.pages[page].seat;
      S.players[artist].stats.favs += cnt;
      if (S.score.fav) add(artist, PTS.fav * cnt);
    }
    for (const [k, pts] of Object.entries(gains)) S.players[k].score += pts;
    ch.res = res;
  }

  const scoring = (S) => S.score.match || S.score.fav || S.score.team;
  function finish(S) {
    S.phase = 'over';
    S.deadline = 0;
    const act = S.ring.filter((k) => !S.players[k].out);
    if (!scoring(S) || !act.length) { S.winners = []; return; }
    const top = Math.max(...act.map((k) => S.players[k].score));
    S.winners = act.filter((k) => S.players[k].score === top);
  }
  // The host goes on without waiting: ends the round, or shows the next thing.
  function skip(S) {
    if (working(S)) return endRound(S);
    if (S.phase === 'reveal') return next(S, 0, true, true);
    return 'The game is over.';
  }
  function places(S) {
    const act = S.ring.filter((k) => !S.players[k].out);
    return S.players.map((p, k) => (p.out || !act.includes(k) ? null : 1 + act.filter((j) => S.players[j].score > p.score).length));
  }

  // ---------------------------------------------------------------- joining late, taking out, letting back
  // Someone new after the start watches (the circle is set), and plays in the next game.
  function addWatcher(S, p) {
    S.players.push(newPlayer({ ...p, watch: true }));
    return S.players.length - 1;
  }
  // Taken out: the game stops waiting for them, and their pages are skipped from now on.
  function removePlayer(S, k) {
    const p = S.players[k];
    if (!p || p.out) return 'They are not in the game.';
    p.out = true;
    if (S.rev) {
      delete S.rev.favs[k];
      for (const x of Object.values(S.rev.checks)) delete x.votes[k];
    }
    return null;
  }
  function bringBack(S, k) {
    const p = S.players[k];
    if (!p || !p.out) return 'They are already in the game.';
    if (S.phase === 'over') return 'The game is over.';
    p.out = false;
    return null;
  }

  const api = {
    MAX_TEXT, MAX_WORDS, REROLLS, PTS, LEVELS, STARTS, JUDGES, rng, shuffle, cleanText, hasLetters, oneOff, matchKey, same,
    newGame, nextWords, kindOf, passOrder, chainFor, picId, promptFor, inRing, working, waitingFor,
    pickWord, writeWord, reroll, drawDone, guessDone, setDraft, undoDone, endRound,
    needsJudge, verdict, undecided, judge, fav, favChoices, favWaiting, next, scoreChain, scoring, finish, skip, places,
    addWatcher, removePlayer, bringBack,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DoodleEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
