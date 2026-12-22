// ♠️♥️ Rules and computer players for the trick-taking games: Spades and Hearts.
// No screen code, so it also runs in Node for the tests (tricks/test/engine.test.js).
// Four seats, 13 cards each, clockwise from seat 0. In Spades, seats 0+2 play against 1+3.
(function (root) {
  'use strict';

  const SUITS = ['♣', '♦', '♠', '♥'];
  const CLUBS = 0, DIAMONDS = 1, SPADES = 2, HEARTS = 3;
  const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const suit = (c) => Math.floor(c / 13);
  const rank = (c) => c % 13; // 0 = two … 12 = ace
  const card = (r, s) => s * 13 + RANKS.indexOf(String(r));
  const red = (c) => suit(c) === DIAMONDS || suit(c) === HEARTS;
  const name = (c) => RANKS[rank(c)] + SUITS[suit(c)];
  const TWO_CLUBS = card(2, CLUBS), QUEEN = card('Q', SPADES), JACK_D = card('J', DIAMONDS);

  const DEFAULTS = {
    spades: { end: 500, nil: true, bags: true, whiz: false },
    hearts: { end: 100, pass: true, jack: false },
  };
  const CHOICES = { spades: { end: [200, 300, 500] }, hearts: { end: [50, 75, 100] } };
  function cleanOpts(game, o) {
    const d = DEFAULTS[game];
    const out = { end: CHOICES[game].end.includes(+o?.end) ? +o.end : d.end };
    for (const k of Object.keys(d)) if (k !== 'end') out[k] = o && k in o ? !!o[k] : d[k];
    if (out.whiz) out.nil = true; // Whiz: every bid is your number of spades, or Nil
    return out;
  }
  // In Whiz, the number a seat must bid if it doesn't go Nil.
  const whizBid = (S, seat) => S.players[seat].hand.filter((c) => suit(c) === SPADES).length;
  const PASS_DIRS = ['left', 'right', 'across', 'none'];
  const passDir = (S) => (S.game !== 'hearts' || !S.opts.pass ? 'none' : PASS_DIRS[(S.round - 1) % 4]);
  const passTo = (seat, dir) => (seat + { left: 1, right: 3, across: 2, none: 0 }[dir]) % 4;

  const next = (k) => (k + 1) % 4;
  const team = (k) => k % 2;
  const partner = (k) => (k + 2) % 4;
  const sortHand = (h) => h.sort((a, b) => a - b);

  function shuffle(rand) {
    const d = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }

  function newGame(game, players, opts, { rand = Math.random, dealer, hands } = {}) {
    if (!DEFAULTS[game]) throw new Error('Unknown game.');
    if (players.length !== 4) throw new Error('4 players.');
    const S = {
      v: 1, game, id: Math.floor(rand() * 2 ** 40).toString(36) + '-' + Date.now().toString(36),
      opts: cleanOpts(game, opts), startedAt: Date.now(), round: 0,
      dealer: dealer ?? Math.floor(rand() * 4), phase: 'deal', cur: 0, trick: [], history: [], log: [],
      players: players.map((p) => ({
        name: String(p.name || 'Player').slice(0, 16), ai: !!p.ai, level: p.ai ? p.level || 'medium' : null,
        userId: p.userId || null, hand: [], score: 0, bid: null, taken: 0, points: 0,
        stats: { tricks: 0, made: 0, nils: 0, nilTries: 0, moons: 0, queens: 0, clean: 0, rounds: 0 },
      })),
      teams: [{ score: 0, bags: 0 }, { score: 0, bags: 0 }],
    };
    startRound(S, rand, hands);
    return S;
  }

  function startRound(S, rand = Math.random, hands) {
    S.round++;
    if (S.round > 1) S.dealer = next(S.dealer);
    const d = shuffle(rand);
    S.players.forEach((p, k) => {
      p.hand = sortHand(hands ? hands[k].slice() : d.slice(k * 13, k * 13 + 13));
      p.bid = null; p.taken = 0; p.points = 0; p.pass = null; p.got = null;
    });
    S.trick = []; S.lastTrick = null; S.trickNo = 0; S.broken = false; S.played = []; S.result = null; S.jackTo = null;
    S.voids = [{}, {}, {}, {}]; // suits each seat has shown they're out of
    if (S.game === 'spades') { S.phase = 'bid'; S.cur = next(S.dealer); }
    else if (passDir(S) === 'none') startPlay(S);
    else { S.phase = 'pass'; S.cur = -1; }
  }
  function startPlay(S) {
    S.phase = 'play';
    S.cur = S.game === 'spades' ? next(S.dealer) : S.players.findIndex((p) => p.hand.includes(TWO_CLUBS));
  }

  // The cards this seat may play right now.
  function legal(S, seat) {
    if (S.phase !== 'play' || S.cur !== seat) return [];
    const h = S.players[seat].hand, hearts = S.game === 'hearts';
    const first = S.trickNo === 0;
    const isPoint = (c) => suit(c) === HEARTS || c === QUEEN;
    if (!S.trick.length) {
      if (hearts && first) return h.includes(TWO_CLUBS) ? [TWO_CLUBS] : h.slice();
      const trumpLike = hearts ? HEARTS : SPADES;
      if (!S.broken) {
        const other = h.filter((c) => suit(c) !== trumpLike);
        if (other.length) return other;
      }
      return h.slice();
    }
    const led = suit(S.trick[0].card);
    const follow = h.filter((c) => suit(c) === led);
    if (follow.length) return follow;
    if (hearts && first) {
      const safe = h.filter((c) => !isPoint(c));
      if (safe.length) return safe;
    }
    return h.slice();
  }

  // Which play in a trick is winning (index).
  function winnerIndex(game, trick) {
    let best = 0;
    for (let i = 1; i < trick.length; i++) {
      const a = trick[i].card, b = trick[best].card;
      if (suit(a) === suit(b)) { if (rank(a) > rank(b)) best = i; }
      else if (game === 'spades' && suit(a) === SPADES) best = i;
    }
    return best;
  }
  const trickPoints = (S, cards) => cards.reduce((s, c) => s + (suit(c) === HEARTS ? 1 : c === QUEEN ? 13 : 0) - (S.opts.jack && c === JACK_D ? 10 : 0), 0);

  // One move. Returns an error message, or null when it worked.
  function apply(S, seat, a, rand = Math.random) {
    if (!S || !a) return 'No game.';
    if (a.t === 'next') {
      if (S.phase !== 'roundEnd') return 'The round isn’t over.';
      startRound(S, rand); return null;
    }
    const p = S.players[seat];
    if (!p) return 'No such seat.';
    if (a.t === 'pass') {
      if (S.phase !== 'pass') return 'It isn’t time to pass.';
      if (p.pass) return 'You already passed.';
      const cards = [...new Set(a.cards || [])];
      if (cards.length !== 3 || !cards.every((c) => p.hand.includes(c))) return 'Pick 3 cards to pass.';
      p.pass = cards;
      if (S.players.every((q) => q.pass)) {
        const dir = passDir(S);
        S.players.forEach((q) => { q.hand = q.hand.filter((c) => !q.pass.includes(c)); });
        S.players.forEach((q, k) => { const t = S.players[passTo(k, dir)]; t.hand.push(...q.pass); t.got = q.pass.slice(); });
        S.players.forEach((q) => sortHand(q.hand));
        startPlay(S);
      }
      return null;
    }
    if (a.t === 'bid') {
      if (S.phase !== 'bid') return 'It isn’t time to bid.';
      if (S.cur !== seat) return 'It isn’t your turn.';
      const n = a.n;
      if (!Number.isInteger(n) || n < 0 || n > 13 || (n === 0 && !S.opts.nil)) return 'Bid a number from 1 to 13.';
      if (S.opts.whiz && n !== 0 && n !== whizBid(S, seat)) return whizBid(S, seat) ? `Whiz: bid ${whizBid(S, seat)} (your spades) or Nil.` : 'Whiz: you have no spades, so bid Nil.';
      p.bid = n; S.cur = next(seat);
      if (S.players.every((q) => q.bid != null)) startPlay(S);
      return null;
    }
    if (a.t === 'play') {
      if (S.phase !== 'play') return 'It isn’t time to play.';
      if (S.cur !== seat) return 'It isn’t your turn.';
      const c = a.card;
      if (!p.hand.includes(c)) return 'You don’t have that card.';
      if (!legal(S, seat).includes(c)) return whyNot(S, seat);
      if (S.trick.length && suit(c) !== suit(S.trick[0].card)) S.voids[seat][suit(S.trick[0].card)] = true;
      p.hand.splice(p.hand.indexOf(c), 1);
      S.trick.push({ seat, card: c }); S.played.push(c);
      if (suit(c) === (S.game === 'hearts' ? HEARTS : SPADES)) S.broken = true;
      if (S.trick.length < 4) { S.cur = next(seat); return null; }
      const w = S.trick[winnerIndex(S.game, S.trick)].seat;
      const cards = S.trick.map((x) => x.card);
      S.players[w].taken++; S.players[w].stats.tricks++;
      if (S.game === 'hearts') {
        S.players[w].points += trickPoints(S, cards);
        if (cards.includes(QUEEN)) S.players[w].stats.queens++;
        if (cards.includes(JACK_D)) S.jackTo = w;
      }
      S.trickNo++;
      S.lastTrick = { plays: S.trick.slice(), winner: w, n: S.round * 100 + S.trickNo };
      S.trick = []; S.cur = w;
      if (S.trickNo === 13) endRound(S);
      return null;
    }
    return 'Unknown move.';
  }
  function whyNot(S, seat) {
    const h = S.players[seat].hand;
    if (S.trick.length) {
      const led = suit(S.trick[0].card);
      if (h.some((c) => suit(c) === led)) return `You have to follow suit: play a ${SUITS[led]}.`;
      return 'No hearts or Q♠ on the very first trick.';
    }
    if (S.game === 'hearts' && S.trickNo === 0) return 'The 2♣ goes first.';
    return S.game === 'hearts' ? 'You can’t lead a heart until one has been played on another trick.' : 'You can’t lead a spade until one has been used on another suit.';
  }

  function endRound(S) {
    const ps = S.players;
    const before = S.game === 'spades' ? S.teams.map((t) => t.score) : ps.map((p) => p.score);
    ps.forEach((p) => { p.stats.rounds++; });
    let r;
    if (S.game === 'spades') r = scoreSpades(S);
    else r = scoreHearts(S);
    r.round = S.round; r.before = before;
    S.result = r;
    S.history.push(r);
    S.phase = 'roundEnd';
    checkOver(S);
  }
  function scoreSpades(S) {
    const r = { teams: [], bids: S.players.map((p) => p.bid), taken: S.players.map((p) => p.taken) };
    for (const t of [0, 1]) {
      const seats = [t, t + 2];
      let bid = 0, got = 0, nilTricks = 0, nil = 0;
      const nils = [];
      for (const k of seats) {
        const p = S.players[k];
        if (p.bid === 0) {
          p.stats.nilTries++;
          const ok = p.taken === 0;
          if (ok) p.stats.nils++;
          nil += ok ? 100 : -100; nilTricks += p.taken;
          nils.push({ seat: k, ok });
        } else { bid += p.bid; got += p.taken; }
      }
      const made = bid > 0 && got >= bid;
      const bags = (made ? got - bid : 0) + nilTricks;
      const contract = bid === 0 ? 0 : made ? bid * 10 : -bid * 10;
      if (made) seats.forEach((k) => { if (S.players[k].bid !== 0) S.players[k].stats.made++; });
      const T = S.teams[t];
      let bagPenalty = 0;
      let add = contract + nil + bags;
      T.bags += bags;
      if (S.opts.bags) while (T.bags >= 10) { T.bags -= 10; bagPenalty -= 100; }
      add += bagPenalty;
      T.score += add;
      seats.forEach((k) => { S.players[k].score = T.score; });
      r.teams.push({ bid, got, made, contract, nil, nils, bags, bagPenalty, add, after: T.score, bagsNow: T.bags });
    }
    return r;
  }
  function scoreHearts(S) {
    const ps = S.players;
    // Shooting the moon: one player took every heart and the Q♠.
    const moonAt = S.opts.jack
      ? (() => { // the J♦ (−10) doesn't count against the moon
        const pts = ps.map((p, k) => p.points + (S.jackTo === k ? 10 : 0));
        return pts.findIndex((x) => x === 26);
      })()
      : ps.findIndex((p) => p.points === 26);
    const add = ps.map((p, k) => {
      if (moonAt < 0) return p.points;
      const jack = S.opts.jack && S.jackTo === k ? -10 : 0;
      return (k === moonAt ? 0 : 26) + jack;
    });
    ps.forEach((p, k) => {
      if (moonAt === k) p.stats.moons++;
      if (add[k] <= 0 && moonAt !== k) p.stats.clean++;
      p.score += add[k];
    });
    return { moon: moonAt < 0 ? null : moonAt, add, points: ps.map((p) => p.points), after: ps.map((p) => p.score) };
  }
  function checkOver(S) {
    let winners = null;
    if (S.game === 'spades') {
      const [a, b] = S.teams.map((t) => t.score);
      if ((a >= S.opts.end || b >= S.opts.end || a <= -200 || b <= -200) && a !== b) winners = a > b ? [0, 2] : [1, 3];
    } else if (S.players.some((p) => p.score >= S.opts.end)) {
      const low = Math.min(...S.players.map((p) => p.score));
      const who = S.players.map((p, k) => k).filter((k) => S.players[k].score === low);
      if (who.length === 1) winners = who;
    }
    if (winners) { S.phase = 'over'; S.winners = winners; S.endedAt = Date.now(); }
  }
  // 1 = first. Spades: a team shares its place. Hearts: fewest points wins, ties share.
  function places(S) {
    if (S.game === 'spades') return S.players.map((p, k) => (S.winners?.includes(k) ? 1 : 2));
    return S.players.map((p) => 1 + S.players.filter((q) => q.score < p.score).length);
  }

  /* ───────── computer players ───────── */
  const lowest = (cards) => cards.reduce((a, b) => (rank(b) < rank(a) ? b : a));
  const highest = (cards) => cards.reduce((a, b) => (rank(b) > rank(a) ? b : a));
  const bySuit = (h, s) => h.filter((c) => suit(c) === s);

  function choosePass(hand, level, rand) {
    if (level === 'easy') return shuffle(rand).filter((c) => hand.includes(c)).slice(0, 3);
    const spades = bySuit(hand, SPADES).length;
    const danger = (c) => {
      const s = suit(c), r = rank(c), len = bySuit(hand, s).length;
      if (s === SPADES) return r >= rank(QUEEN) && spades < 5 ? 100 + r : -20 + r; // low spades protect you
      let d = r * 3;
      if (s === HEARTS) d += r >= 8 ? 12 : 0;
      if (s !== HEARTS && len <= 3 && level === 'hard') d += 14 - len * 2; // empty a short suit
      if (c === TWO_CLUBS) d -= 2;
      return d;
    };
    return hand.slice().sort((a, b) => danger(b) - danger(a)).slice(0, 3);
  }

  function chooseBid(S, seat, level, rand) {
    const h = S.players[seat].hand, sp = bySuit(h, SPADES);
    let t = 0;
    for (const s of [CLUBS, DIAMONDS, HEARTS]) {
      const x = bySuit(h, s);
      if (x.some((c) => rank(c) === 12)) t += 1;
      if (x.some((c) => rank(c) === 11) && x.length >= 2 && x.length <= 5) t += 0.7;
      if (x.length <= 1 && sp.length >= 3) t += x.length ? 0.5 : 1; // ruffing
    }
    for (const c of sp) if (rank(c) >= 10 && sp.length > 12 - rank(c)) t += 0.9;
    t += Math.max(0, sp.length - 3) * 0.8;
    const mate = S.players[partner(seat)];
    const nilOk = S.opts.nil && level !== 'easy' && mate.bid !== 0 && sp.length <= 3 && !sp.some((c) => rank(c) >= 9)
      && !h.some((c) => rank(c) === 12) && h.filter((c) => rank(c) >= 10).length <= 1;
    if (S.opts.whiz) {
      // only two choices: Nil, or the number of spades
      if (!sp.length) return 0;
      const weak = level !== 'easy' && mate.bid !== 0 && sp.length <= 3 && !sp.some((c) => rank(c) >= 10) && t <= 1.3;
      return weak ? 0 : sp.length;
    }
    if (nilOk) return 0;
    if (level === 'easy') t += (rand() - 0.5) * 2;
    return Math.max(1, Math.min(13, Math.round(t)));
  }

  // Would `c` be winning if added to the current trick?
  const wouldWin = (S, c) => winnerIndex(S.game, [...S.trick, { card: c }]) === S.trick.length;
  // No card of this suit that beats c is still out (unplayed and not in my hand).
  function isBoss(S, seat, c) {
    for (let x = c + 1; x < (suit(c) + 1) * 13; x++) if (!S.played.includes(x) && !S.players[seat].hand.includes(x)) return false;
    return true;
  }

  function playSpades(S, seat, can, level) {
    const me = S.players[seat], mate = S.players[partner(seat)], last = S.trick.length === 3;
    const nil = me.bid === 0 && me.taken === 0;
    const mateNil = mate.bid === 0 && mate.taken === 0;
    const need = (me.bid || 0) + (mate.bid || 0) - (me.bid ? me.taken : 0) - (mate.bid ? mate.taken : 0);
    const want = !nil && (need > 0 || !S.opts.bags);
    const nonSpade = can.filter((c) => suit(c) !== SPADES);
    if (!S.trick.length) {
      if (nil) return lowest(nonSpade.length ? nonSpade : can);
      const boss = nonSpade.filter((c) => (level === 'hard' ? isBoss(S, seat, c) : rank(c) === 12));
      if (want && boss.length) return boss[0];
      if (mateNil) return highest(nonSpade.length ? nonSpade : can);
      if (want && bySuit(can, SPADES).length >= 4) return highest(bySuit(can, SPADES));
      return lowest(nonSpade.length ? nonSpade : can);
    }
    const wi = winnerIndex(S.game, S.trick), winSeat = S.trick[wi].seat;
    const winning = can.filter((c) => wouldWin(S, c)), losing = can.filter((c) => !wouldWin(S, c));
    // highest card that still loses (spades only when there's nothing else)
    const duck = () => {
      if (losing.length) { const x = losing.filter((c) => suit(c) !== SPADES); return highest(x.length ? x : losing); }
      return last ? highest(winning) : lowest(winning);
    };
    if (nil) return duck();
    const throwAway = () => { const x = (losing.length ? losing : can).filter((c) => suit(c) !== SPADES); return lowest(x.length ? x : losing.length ? losing : can); };
    // cover a partner who bid nil
    if (mateNil) {
      const mateIn = S.trick.some((x) => x.seat === partner(seat));
      if ((winSeat === partner(seat) || !mateIn) && winning.length) return winSeat === partner(seat) ? lowest(winning) : highest(winning);
    }
    // the opponent winning bid nil: let them keep it
    if (level !== 'easy' && team(winSeat) !== team(seat) && S.players[winSeat].bid === 0 && losing.length) return duck();
    if (winSeat === partner(seat) && !mateNil) {
      const safe = level === 'hard' ? isBoss(S, seat, S.trick[wi].card) || last : last || rank(S.trick[wi].card) >= 10;
      if (safe || !winning.length) return throwAway();
    }
    if (want && winning.length) {
      const spade = winning.filter((c) => suit(c) === SPADES), side = winning.filter((c) => suit(c) !== SPADES);
      if (side.length) return last ? lowest(side) : highest(side);
      return lowest(spade);
    }
    return want ? throwAway() : duck();
  }

  function playHearts(S, seat, can, level) {
    const me = S.players[seat];
    const queenOut = !S.played.includes(QUEEN) && !me.hand.includes(QUEEN);
    if (!S.trick.length) {
      // lead low; go after the Q♠ with low spades
      const flush = can.filter((c) => suit(c) === SPADES && rank(c) < rank(QUEEN));
      if (level !== 'easy' && queenOut && flush.length) return highest(flush);
      const safe = can.filter((c) => !(suit(c) === SPADES && rank(c) >= rank(QUEEN) && queenOut) && c !== QUEEN);
      const pool = safe.length ? safe : can;
      if (level === 'hard') {
        // prefer a suit where others can still beat my card
        const weight = (c) => rank(c) + (isBoss(S, seat, c) ? 20 : 0) + (suit(c) === HEARTS ? 3 : 0);
        return pool.slice().sort((a, b) => weight(a) - weight(b))[0];
      }
      return lowest(pool);
    }
    const led = suit(S.trick[0].card), following = suit(can[0]) === led && can.every((c) => suit(c) === led);
    const pointsIn = trickPoints(S, S.trick.map((x) => x.card));
    if (following) {
      const losing = can.filter((c) => !wouldWin(S, c)), winning = can.filter((c) => wouldWin(S, c));
      if (led === SPADES && can.includes(QUEEN) && losing.includes(QUEEN)) return QUEEN;
      // someone might be shooting the moon: take a few points to stop them
      const shooter = S.players.findIndex((p, k) => k !== seat && p.points >= 16 && S.players.every((q, j) => j === k || q.points === 0));
      if (level === 'hard' && shooter >= 0 && pointsIn > 0 && winning.length && S.trick[winnerIndex(S.game, S.trick)].seat === shooter) return highest(winning);
      if (S.opts.jack && led === DIAMONDS && can.includes(JACK_D) && wouldWin(S, JACK_D) && S.trick.length === 3) return JACK_D;
      if (losing.length) return highest(losing);
      if (S.trick.length === 3 && pointsIn <= 0) { const x = winning.filter((c) => c !== QUEEN); return highest(x.length ? x : winning); }
      if (S.trickNo === 0) return highest(winning);
      const x = winning.filter((c) => c !== QUEEN);
      return lowest(x.length ? x : winning);
    }
    // out of the suit: throw away the worst card
    if (can.includes(QUEEN)) return QUEEN;
    const bigSpade = can.filter((c) => suit(c) === SPADES && rank(c) > rank(QUEEN));
    if (queenOut && bigSpade.length) return highest(bigSpade);
    const h = can.filter((c) => suit(c) === HEARTS);
    if (h.length) return highest(h);
    const rest = can.filter((c) => !(S.opts.jack && c === JACK_D));
    return highest(rest.length ? rest : can);
  }

  // What the computer in `seat` would do now (also used for 💡 hints and timed-out turns).
  function choose(S, seat, level = 'medium', rand = Math.random) {
    const p = S.players[seat];
    if (S.phase === 'pass') return p.pass ? null : { t: 'pass', cards: choosePass(p.hand, level, rand) };
    if (S.cur !== seat) return null;
    if (S.phase === 'bid') return { t: 'bid', n: chooseBid(S, seat, level, rand) };
    if (S.phase !== 'play') return null;
    const can = legal(S, seat);
    if (can.length === 1) return { t: 'play', card: can[0] };
    if (level === 'easy' && rand() < 0.45) return { t: 'play', card: can[Math.floor(rand() * can.length)] };
    return { t: 'play', card: S.game === 'spades' ? playSpades(S, seat, can, level) : playHearts(S, seat, can, level) };
  }

  const api = {
    SUITS, RANKS, CLUBS, DIAMONDS, SPADES, HEARTS, TWO_CLUBS, QUEEN, JACK_D, DEFAULTS, CHOICES,
    suit, rank, card, red, name, next, team, partner, cleanOpts, whizBid, passDir, passTo, shuffle,
    newGame, startRound, legal, winnerIndex, trickPoints, apply, places, choose, isBoss,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TK = api;
})(typeof window !== 'undefined' ? window : globalThis);
