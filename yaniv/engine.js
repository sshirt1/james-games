// Yaniv rules and computer players. No screen code here: game.js draws it.
// Works in the browser (window.YV) and in Node (module.exports) so it can be tested.
(function (root) {
  'use strict';

  // ── Cards: 0–51 are the normal cards (suit = id / 13, rank = id % 13 + 1), 52 and 53 are Jokers.
  const SUITS = ['♠', '♥', '♦', '♣'];
  const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const isJoker = (c) => c >= 52;
  const rank = (c) => (isJoker(c) ? 0 : (c % 13) + 1);
  const suit = (c) => (isJoker(c) ? -1 : Math.floor(c / 13));
  const val = (c) => (isJoker(c) ? 0 : Math.min(10, rank(c)));
  const total = (cards) => cards.reduce((s, c) => s + val(c), 0);
  const red = (c) => suit(c) === 1 || suit(c) === 2;
  const name = (c) => (isJoker(c) ? 'Joker' : RANKS[rank(c)] + SUITS[suit(c)]);

  const DEFAULTS = { limit: 7, assaf: 30, hand: 7, jokers: 2, out: 200, halve: true };
  const CHOICES = {
    limit: [3, 5, 7, 10],
    assaf: [0, 10, 20, 30, 50],
    hand: [5, 6, 7],
    jokers: [0, 2],
    out: [100, 150, 200],
  };

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function fullDeck(jokers) {
    const d = [];
    for (let i = 0; i < 52; i++) d.push(i);
    for (let j = 0; j < jokers; j++) d.push(52 + j);
    return d;
  }
  // Sort a hand for showing: by rank, then suit; Jokers first (they're worth 0).
  function sortHand(h) { return h.slice().sort((a, b) => rank(a) - rank(b) || suit(a) - suit(b) || a - b); }

  // ── What can be thrown together? Returns { kind, order } or null.
  //    single: any one card. set: 2+ of the same rank (or the two Jokers).
  //    run: 3+ in a row of one suit; Jokers fill gaps or add to the ends. Aces are low.
  function classify(cards) {
    const n = cards.length;
    if (!n || new Set(cards).size !== n) return null;
    if (n === 1) return { kind: 'single', order: cards.slice() };
    const jk = cards.filter(isJoker), nat = cards.filter((c) => !isJoker(c));
    if (!nat.length) return { kind: 'set', order: cards.slice() }; // the two Jokers
    if (!jk.length && nat.every((c) => rank(c) === rank(nat[0]))) {
      return { kind: 'set', order: nat.slice().sort((a, b) => suit(a) - suit(b)) };
    }
    if (n < 3 || !nat.every((c) => suit(c) === suit(nat[0]))) return null;
    const rs = nat.map(rank).sort((a, b) => a - b);
    for (let i = 1; i < rs.length; i++) if (rs[i] === rs[i - 1]) return null;
    const lo = rs[0], hi = rs[rs.length - 1];
    const gaps = hi - lo + 1 - nat.length;
    if (gaps > jk.length) return null;
    let extra = jk.length - gaps, start = lo, end = hi;
    while (extra > 0 && end < 13) { end++; extra--; }
    while (extra > 0 && start > 1) { start--; extra--; }
    if (extra > 0) return null;
    const byRank = new Map(nat.map((c) => [rank(c), c]));
    const jokers = jk.slice(), order = [];
    for (let r = start; r <= end; r++) order.push(byRank.has(r) ? byRank.get(r) : jokers.shift());
    return { kind: 'run', order };
  }

  // Every different way to throw from a hand (each as its ordered list).
  function legalThrows(hand) {
    const out = [], seen = new Set(), n = hand.length;
    for (let m = 1; m < 1 << n; m++) {
      const pick = [];
      for (let i = 0; i < n; i++) if (m & (1 << i)) pick.push(hand[i]);
      const c = classify(pick);
      if (!c) continue;
      const key = pick.slice().sort((a, b) => a - b).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c.order);
    }
    return out;
  }
  // The most points you could throw in one go from this hand.
  function bestThrowValue(hand) {
    let best = 0;
    for (const t of legalThrows(hand)) best = Math.max(best, total(t));
    return best;
  }

  // ── Game state
  const alive = (S) => S.players.map((p, k) => k).filter((k) => !S.players[k].out);
  function nextSeat(S, k) {
    const n = S.players.length;
    for (let i = 1; i <= n; i++) { const j = (k + i) % n; if (!S.players[j].out) return j; }
    return k;
  }
  function log(S, t) { S.log.push(t); if (S.log.length > 40) S.log.splice(0, S.log.length - 40); }

  function newGame(players, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const S = {
      v: 1,
      id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10),
      startedAt: Date.now(),
      opts: o,
      players: players.map((p) => ({
        name: p.name, ai: !!p.ai, level: p.level || 'medium', userId: p.userId || null,
        score: 0, out: false, hand: [],
        stats: { rounds: 0, yanivs: 0, assafs: 0, assafed: 0, halved: 0 },
      })),
      round: 0, phase: 'play', cur: 0, turns: 0,
      deck: [], pile: [], last: [], lastMove: null, moves: [], known: [],
      result: null, history: [], log: [], winner: null,
    };
    dealRound(S, Math.floor(Math.random() * players.length));
    return S;
  }

  function dealRound(S, starter) {
    S.round++;
    S.deck = shuffle(fullDeck(S.opts.jokers));
    S.pile = [];
    for (const p of S.players) p.hand = p.out ? [] : sortHand(S.deck.splice(0, S.opts.hand));
    S.last = [S.deck.shift()];
    S.known = S.players.map(() => []);
    S.cur = S.players[starter].out ? nextSeat(S, starter) : starter;
    S.turns = 0; S.lastMove = null; S.moves = []; S.result = null; S.phase = 'play';
    log(S, `Round ${S.round}: ${S.players[S.cur].name} goes first.`);
  }

  // Cards you can take from the throw before yours: its first or last card.
  function takeOptions(S) {
    const L = S.last;
    if (!L.length) return [];
    return L.length === 1 ? [L[0]] : [L[0], L[L.length - 1]];
  }
  // Everyone has to take one turn in a round before anyone can call Yaniv.
  const everyonePlayed = (S) => S.turns >= alive(S).length;
  function canYaniv(S, k) {
    return S.phase === 'play' && S.cur === k && everyonePlayed(S) && total(S.players[k].hand) <= S.opts.limit;
  }

  function drawFromDeck(S) {
    if (!S.deck.length) {
      S.deck = shuffle(S.pile);
      S.pile = [];
      if (S.deck.length) log(S, '🔀 The deck ran out, so the old cards were shuffled into a new deck.');
    }
    return S.deck.length ? S.deck.shift() : null;
  }

  // Apply a move from seat k. Returns an error message, or null when it worked.
  //   { t: 'play', cards: [ids], take: 'deck' | cardId }
  //   { t: 'yaniv' }
  //   { t: 'next' }   start the next round (after a round ends)
  function apply(S, k, a) {
    if (!a || typeof a !== 'object') return 'Bad move.';
    if (a.t === 'next') {
      if (S.phase !== 'roundEnd') return 'The round is still going.';
      dealRound(S, S.result.winner);
      return null;
    }
    if (S.phase !== 'play') return 'The round is over.';
    if (k !== S.cur) return 'It’s not your turn.';
    const P = S.players[k];
    if (a.t === 'yaniv') {
      if (!everyonePlayed(S)) return 'Everyone has to play once before you can call Yaniv.';
      if (total(P.hand) > S.opts.limit) return `You need ${S.opts.limit} points or less to call Yaniv.`;
      endRound(S, k);
      return null;
    }
    if (a.t !== 'play') return 'Bad move.';
    const cards = Array.isArray(a.cards) ? a.cards.map(Number) : [];
    if (!cards.length || !cards.every((c) => P.hand.includes(c))) return 'Pick cards from your hand.';
    const c = classify(cards);
    if (!c) return 'Those cards don’t go together. Throw one card, a set (like 7-7) or a run of 3+ in one suit.';
    const opts = takeOptions(S);
    let took;
    if (a.take === 'deck') {
      took = null;
    } else {
      took = Number(a.take);
      if (!opts.includes(took)) return 'You can only take the first or last card of the last throw.';
    }
    // throw
    P.hand = P.hand.filter((x) => !cards.includes(x));
    S.known[k] = S.known[k].filter((x) => !cards.includes(x));
    // take
    const old = S.last;
    if (took == null) {
      took = drawFromDeck(S);
      if (took == null) { // no cards anywhere: take from the throw instead
        took = opts[0];
        a = Object.assign({}, a, { take: took });
      }
    }
    const fromPile = a.take !== 'deck';
    if (fromPile) S.known[k].push(took);
    S.pile.push(...old.filter((x) => x !== took));
    if (took != null) P.hand = sortHand(P.hand.concat([took]));
    S.last = c.order;
    // from: whose throw the taken card came from (null = the first card of the round)
    const from = S.lastMove ? S.lastMove.seat : null;
    S.lastMove = { seat: k, threw: c.order, kind: c.kind, took: fromPile ? took : 'deck', from: fromPile ? from : null, n: S.turns + 1 };
    if (!S.moves) S.moves = [];
    S.moves.push(S.lastMove);
    log(S, `${P.name} threw ${c.order.map(name).join(' ')}${fromPile ? ` and took ${name(took)}` : ' and took from the deck'}.`);
    S.turns++;
    S.cur = nextSeat(S, k);
    return null;
  }

  // Assaf: someone else has the same or less than the caller. The lowest of them wins; a tie
  // goes to the player closest to the caller's left. totals[j] is null for a player who's out.
  function findAssaf(totals, caller) {
    const n = totals.length;
    let assaf = null;
    for (let i = 1; i < n; i++) {
      const j = (caller + i) % n;
      if (totals[j] == null || totals[j] > totals[caller]) continue;
      if (assaf == null || totals[j] < totals[assaf]) assaf = j;
    }
    return assaf;
  }

  // Someone called Yaniv: reveal, score, and see who's out.
  function endRound(S, caller) {
    const ps = S.players, totals = ps.map((p) => (p.out ? null : total(p.hand)));
    const c = totals[caller];
    const assaf = findAssaf(totals, caller);
    const winner = assaf == null ? caller : assaf;
    const before = ps.map((p) => p.score), add = ps.map(() => 0), halved = [], newlyOut = [];
    ps.forEach((p, k) => {
      if (p.out) return;
      if (k === winner) add[k] = 0;
      else if (k === caller) add[k] = c + S.opts.assaf;
      else add[k] = totals[k];
      p.score += add[k];
      if (S.opts.halve && add[k] > 0 && p.score > 0 && p.score % 50 === 0 && p.score <= S.opts.out) {
        p.score /= 2; halved.push(k); p.stats.halved++;
      }
      if (p.score > S.opts.out) { p.out = true; newlyOut.push(k); }
    });
    ps[caller].stats.yanivs++;
    ps[winner].stats.rounds++;
    if (assaf != null) { ps[assaf].stats.assafs++; ps[caller].stats.assafed++; }
    S.result = {
      caller, assaf, winner, totals, add, before, after: ps.map((p) => p.score), halved, newlyOut,
      hands: ps.map((p) => p.hand.slice()),
    };
    S.history.push({ round: S.round, caller, assaf, winner, add: add.slice(), after: S.result.after.slice() });
    log(S, assaf == null
      ? `🎉 ${ps[caller].name} called Yaniv with ${c} and won the round!`
      : `💥 ${ps[caller].name} called Yaniv with ${c}, but ${ps[assaf].name} had ${totals[assaf]}. Assaf!`);
    for (const k of halved) log(S, `✂️ ${ps[k].name} landed on ${ps[k].score * 2} and got cut in half to ${ps[k].score}!`);
    for (const k of newlyOut) log(S, `👋 ${ps[k].name} went over ${S.opts.out} and is out.`);
    const left = alive(S);
    if (left.length <= 1) {
      // Last one standing wins. If everybody went out together, the lowest score wins.
      S.winner = left.length ? left[0] : ps.reduce((b, p, k) => (p.score < ps[b].score ? k : b), 0);
      S.phase = 'over';
      log(S, `🏆 ${ps[S.winner].name} wins the game!`);
    } else S.phase = 'roundEnd';
  }

  // ── Computer players
  // What's left in the deck, as far as seat k can know (Hard players remember every throw).
  function unseen(S, k) {
    const seen = new Set([...S.players[k].hand, ...S.pile, ...S.last]);
    S.known.forEach((arr, j) => { if (j !== k) arr.forEach((c) => seen.add(c)); });
    return fullDeck(S.opts.jokers).filter((c) => !seen.has(c));
  }
  function deckGuess(S, k, level) {
    if (level !== 'hard') return 6;
    const u = unseen(S, k);
    return u.length ? total(u) / u.length : 6;
  }
  // ── Should a computer call Yaniv now?
  // It imagines a few hundred ways the other hands could look and, for each one, plays it out
  // two ways: calling now, or waiting (making its normal move, then letting everyone else have
  // a turn, and calling next time if it can). Whichever wins more points on average is the
  // choice. Points mean the real change to each score: landing on 50 or 100 halves it, going
  // over the limit knocks a player out. What the others lose counts for half as much as what
  // the computer loses.
  //   Hard: knows which cards each player picked up from the pile, and remembers every card
  //   that was thrown, so it only imagines cards that could still be out there.
  //   Medium: remembers nothing, so it guesses from the whole deck, and is too brave (it calls
  //   when waiting would be a fair bit better), so you can catch it with an Assaf. But it never
  //   calls when every guess says it gets caught.
  let OPP_W = 0.5, MEDIUM_BOLD = 14;
  const OUT_COST = 40;   // going out is worse than the points alone

  // How much a player's score really goes up when `add` points are added.
  function scoreCost(S, j, add) {
    const P = S.players[j], o = S.opts;
    let after = P.score + add;
    if (o.halve && add > 0 && after > 0 && after % 50 === 0 && after <= o.out) after /= 2;
    return after - P.score + (after > o.out ? OUT_COST : 0);
  }
  // How good a finished round is for seat k (higher is better).
  function roundValue(S, k, totals, caller) {
    const assaf = findAssaf(totals, caller), winner = assaf == null ? caller : assaf;
    let mine = 0, theirs = 0, n = 0;
    totals.forEach((t, j) => {
      if (t == null) return;
      const add = j === winner ? 0 : j === caller ? t + S.opts.assaf : t;
      const c = scoreCost(S, j, add);
      if (j === k) mine = c; else { theirs += c; n++; }
    });
    return -mine + (n ? OPP_W * theirs / n : 0);
  }

  // One guess at everyone's hidden cards. Returns the hands (null for seat k and players who
  // are out) and what's left to draw from, shuffled.
  function guessHands(S, k, level, pool, weight) {
    const hands = S.players.map(() => null), used = new Array(pool.length).fill(false);
    let left = weight.reduce((a, w) => a + w, 0);
    S.players.forEach((P, j) => {
      if (j === k || P.out) return;
      const known = level === 'hard' ? S.known[j] : [];
      const h = known.slice();
      while (h.length < P.hand.length) {
        let r = Math.random() * left, x = 0;
        for (; x < pool.length; x++) { if (used[x]) continue; r -= weight[x]; if (r <= 0) break; }
        if (x >= pool.length) x = used.indexOf(false);
        if (x < 0) break;
        used[x] = true; left -= weight[x]; h.push(pool[x]);
      }
      hands[j] = h;
    });
    return { hands, deck: shuffle(pool.filter((_, x) => !used[x])) };
  }

  // A quick, simple turn for a player in the play-out: throw the set (or single card) worth
  // the most, take a low card from the throw before if there is one, otherwise the deck.
  function quickTurn(hand, ends, deck) {
    const by = new Map();
    for (const c of hand) { const r = rank(c); by.set(r, (by.get(r) || []).concat([c])); }
    let threw = null;
    for (const g of by.values()) if (!threw || total(g) > total(threw) || (total(g) === total(threw) && g.length > threw.length)) threw = g;
    const rest = hand.filter((c) => !threw.includes(c));
    const low = ends.slice().sort((a, b) => val(a) - val(b))[0];
    let took = low != null && val(low) <= 3 ? low : deck.length ? deck.pop() : low;
    if (took != null) rest.push(took);
    return { hand: rest, ends: threw.length === 1 ? [threw[0]] : [threw[0], threw[threw.length - 1]] };
  }
  // How likely another player is to call Yaniv with this many points.
  const callChance = (t, limit) => (t > limit ? 0 : Math.max(0.25, Math.min(0.9, 0.9 - 0.08 * t)));

  // Average value of calling now and of waiting, over many guesses.
  function callOdds(S, k, level, samples) {
    const me = S.players[k].hand, t = total(me), limit = S.opts.limit;
    const pool = level === 'hard' ? unseen(S, k) : fullDeck(S.opts.jokers).filter((c) => !me.includes(c));
    // People keep their low cards, so a hidden card is more likely to be low.
    const weight = pool.map((c) => Math.pow(11 - val(c), 1.6));
    const order = [];
    for (let j = nextSeat(S, k); j !== k; j = nextSeat(S, j)) order.push(j);
    const wait = choosePlay(S, k, level);   // what it would do instead of calling
    const keep = me.filter((c) => !wait.cards.includes(c));
    let now = 0, later = 0, caught = 0;
    for (let s = 0; s < samples; s++) {
      const { hands, deck } = guessHands(S, k, level, pool, weight);
      const totals = hands.map((h, j) => (j === k ? t : h ? total(h) : null));
      if (findAssaf(totals, k) != null) caught++;
      now += roundValue(S, k, totals, k);
      // Waiting: make the move, then play the next couple of laps out.
      let mine = wait.take === 'deck' ? keep.concat(deck.length ? [deck.pop()] : []) : keep.concat([wait.take]);
      let ends = wait.cards.length === 1 ? [wait.cards[0]] : [wait.cards[0], wait.cards[wait.cards.length - 1]];
      let v = null;
      for (let lap = 0; lap < 3 && v == null; lap++) {
        for (const j of order) {
          const tj = total(hands[j]);
          if (Math.random() < callChance(tj, limit)) {
            v = roundValue(S, k, hands.map((h, x) => (x === k ? total(mine) : h ? total(h) : null)), j);
            break;
          }
          const q = quickTurn(hands[j], ends, deck);
          hands[j] = q.hand; ends = q.ends;
        }
        if (v != null) break;
        if (total(mine) <= limit) v = roundValue(S, k, hands.map((h, x) => (x === k ? total(mine) : h ? total(h) : null)), k);
        else { const q = quickTurn(mine, ends, deck); mine = q.hand; ends = q.ends; }
      }
      later += v != null ? v : -scoreCost(S, k, Math.round(total(mine) / 2));
    }
    return { now: now / samples, wait: later / samples, caught: caught / samples, move: wait };
  }
  function shouldCall(S, k, level) {
    const o = callOdds(S, k, level, level === 'hard' ? 300 : 120);
    if (o.caught === 0) return true;   // nobody can catch it: call
    if (level === 'hard') return o.now >= o.wait;
    return o.caught < 1 && o.now + MEDIUM_BOLD >= o.wait;
  }
  // Lower is better: the points in the hand, minus a bonus for sets and runs that let you
  // throw more than your best single card next turn.
  function score(hand, extra) {
    const single = hand.reduce((m, c) => Math.max(m, val(c)), 0);
    return total(hand) + (extra || 0) - 0.6 * (bestThrowValue(hand) - single);
  }

  function chooseMove(S, k, level) {
    level = level || S.players[k].level || 'medium';
    if (canYaniv(S, k)) {
      if (level === 'easy') return { t: 'yaniv' };
      if (shouldCall(S, k, level)) return { t: 'yaniv' };
    }
    return choosePlay(S, k, level);
  }

  // The throw and take a computer player would make (when it doesn't call Yaniv).
  function choosePlay(S, k, level) {
    const hand = S.players[k].hand;
    const throws = legalThrows(hand);
    const takes = takeOptions(S);
    if (level === 'easy') {
      // Throw the highest card (sometimes a set or run), take a card only if it's really low.
      let pick;
      if (Math.random() < 0.5) pick = throws.reduce((b, x) => (total(x) > total(b) ? x : b), throws[0]);
      else {
        const singles = throws.filter((x) => x.length === 1);
        pick = singles.reduce((b, x) => (val(x[0]) > val(b[0]) ? x : b), singles[0]);
      }
      const low = takes.filter((c) => val(c) <= 2 && !pick.includes(c));
      return { t: 'play', cards: pick, take: low.length ? low[0] : 'deck' };
    }
    const E = deckGuess(S, k, level);
    let best = null;
    for (const T of throws) {
      const rest = hand.filter((c) => !T.includes(c));
      // Don't hand the next player a low card.
      let give = 0;
      if (level === 'hard') {
        const ends = T.length === 1 ? [T[0]] : [T[0], T[T.length - 1]];
        give = Math.max(...ends.map((c) => Math.max(0, 3 - val(c)))) * 0.4;
      }
      // Swapping a known card is safe, but the deck can bring a combo or a really low card.
      // The longer a round drags on, the more the deck is worth a try.
      const options = [['deck', score(rest, E) + 0.3 - Math.min(4, S.turns / (alive(S).length * 3))]];
      for (const c of takes) options.push([c, score(rest.concat([c]))]);
      for (const [take, s] of options) {
        const v = s + give + Math.random() * 0.01;
        if (!best || v < best.v) best = { v, cards: T, take };
      }
    }
    return { t: 'play', cards: best.cards, take: best.take };
  }

  // A suggestion for a person: what a Hard player would do.
  function hint(S, k) { return chooseMove(S, k, 'hard'); }

  const YV = {
    SUITS, RANKS, DEFAULTS, CHOICES, isJoker, rank, suit, val, total, red, name, sortHand,
    classify, legalThrows, newGame, dealRound, apply, takeOptions, canYaniv, everyonePlayed, alive, nextSeat,
    chooseMove, hint, findAssaf, callOdds,
    // for tuning the computer players in tests
    _tune: (o) => { if (o.oppW != null) OPP_W = o.oppW; if (o.bold != null) MEDIUM_BOLD = o.bold; },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = YV;
  else root.YV = YV;
})(typeof window !== 'undefined' ? window : globalThis);
