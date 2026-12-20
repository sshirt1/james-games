// Chinese Patience rules and computer players (rules from pagat.com/patience/chinese.html).
// No screen code here: game.js draws it. Works in the browser (window.CP) and in Node (module.exports).
//
// A competitive patience for 2–4 players with one deck. Four "Ace piles" (foundations) and four
// tableau rows are shared. Each player has a face-down deck (stock) and their own pile (waste).
// First to get rid of every card in their deck and pile wins.
(function (root) {
  'use strict';

  // Cards 0–51: suit = id / 13 (♠ ♥ ♦ ♣), rank = id % 13 + 1 (Ace = 1 … King = 13).
  const SUITS = ['♠', '♥', '♦', '♣'];
  const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const RANK_WORDS = ['', 'Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King'];
  const rank = (c) => (c % 13) + 1;
  const suit = (c) => Math.floor(c / 13);
  const red = (c) => suit(c) === 1 || suit(c) === 2;
  const name = (c) => RANKS[rank(c)] + SUITS[suit(c)];
  const top = (a) => (a.length ? a[a.length - 1] : null);

  // Rule choices (the variations on Pagat):
  //  equal:  a card of the same number (other suit) may also go on someone's pile
  //  must:   'stock' = a turned deck card must go on its Ace pile if it can (the usual rule),
  //          'all' = any single card that fits an Ace pile must go there, 'never' = no such rule
  //  peek:   your next deck card is always turned over, and you can play it whenever you like
  //  ownFit: a deck card that fits on your own pile goes there and your turn carries on
  const DEFAULTS = { equal: false, must: 'stock', peek: false, ownFit: false };
  const MAX_TURNS = 400; // a safety net: then whoever has the fewest cards wins

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function gameId() {
    const A = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let s = Date.now().toString(36) + '-';
    for (let i = 0; i < 10; i++) s += A[Math.floor(Math.random() * A.length)];
    return s;
  }

  // cfg: [{ name, ai, level, userId }]. The player left of the dealer starts.
  function newGame(cfg, opts, dealer) {
    const n = cfg.length;
    const deck = shuffle([...Array(52).keys()]);
    const S = {
      v: 1, id: gameId(), startedAt: Date.now(), opts: { ...DEFAULTS, ...(opts || {}) },
      players: cfg.map((p) => ({
        name: p.name, ai: !!p.ai, level: p.ai ? p.level || 'medium' : null, userId: p.userId || null,
        stock: [], waste: [], stats: { found: 0, loaded: 0, got: 0, turns: 0 },
      })),
      found: [0, 0, 0, 0],       // top rank on each suit's Ace pile (0 = empty)
      tab: [[], [], [], []],     // tableau rows: [0] is the top (highest) card, the last one is free
      up: null,                  // the current player's turned-over deck card
      dealer: dealer == null ? Math.floor(Math.random() * n) : dealer % n,
      cur: 0, phase: 'play', winner: null, result: null, turns: 0, moves: 0, last: null,
    };
    // The four table cards first (face up), then the rest one at a time, starting left of the dealer.
    for (let i = 0; i < 4; i++) S.tab[i].push(deck.pop());
    let k = (S.dealer + 1) % n;
    while (deck.length) { S.players[k].stock.push(deck.pop()); k = (k + 1) % n; }
    S.cur = (S.dealer + 1) % n;
    startTurn(S);
    return S;
  }

  // ── What fits where
  const fitsFound = (S, c) => S.found[suit(c)] === rank(c) - 1;
  // Can card c go on top of pile card t? Same suit one up or down (or, with the rule, the same number).
  function fitsPileCard(S, c, t) {
    if (t == null || t < 0) return false;
    if (suit(t) === suit(c) && Math.abs(rank(t) - rank(c)) === 1) return true;
    return !!S.opts.equal && rank(t) === rank(c) && suit(t) !== suit(c);
  }
  const fitsPile = (S, p, c) => fitsPileCard(S, c, top(S.players[p].waste));
  const fitsUnder = (c, b) => red(c) !== red(b) && rank(c) === rank(b) - 1; // c goes below b in a row
  const fitsTab = (S, c, i) => !S.tab[i].length || fitsUnder(c, top(S.tab[i]));
  const cardsLeft = (S, k) => S.players[k].stock.length + S.players[k].waste.length + (S.up != null && S.cur === k && S.phase === 'play' ? 1 : 0);

  function cardOf(S, k, f) {
    if (!f) return null;
    if (f.z === 'up') return S.up;
    if (f.z === 'waste') return top(S.players[k].waste);
    if (f.z === 'tab') return S.tab[f.i] ? top(S.tab[f.i]) : null;
    return null;
  }
  const mustMsg = (c) => `The ${name(c)} has to go on its Ace pile first!`;
  function foundMsg(S, c) {
    const have = S.found[suit(c)];
    if (!have) return rank(c) === 1 ? 'Bad move.' : `Ace piles start with an Ace. The ${SUITS[suit(c)]} pile needs the A${SUITS[suit(c)]} first.`;
    if (have === 13) return `The ${SUITS[suit(c)]} pile is finished!`;
    return `The ${SUITS[suit(c)]} pile needs the ${RANKS[have + 1]}${SUITS[suit(c)]} next.`;
  }
  function tabMsg(c, i, S) {
    const b = top(S.tab[i]);
    if (rank(b) === 1) return 'Nothing goes under an Ace. Put Aces on the Ace piles!';
    return `Under the ${name(b)} goes a ${red(b) ? 'black' : 'red'} ${RANKS[rank(b) - 1]}.`;
  }

  // Why a move isn't allowed (a short message for a kid), or null if it's fine.
  // Moves: { t:'draw' } turns over the top deck card.
  //        { t:'move', from, to } with from {z:'up'} | {z:'waste'} | {z:'tab', i} | {z:'col', i} (a whole row)
  //        and to {z:'found'} | {z:'opp', p} | {z:'tab', i} | {z:'own'} (your own pile, deck card only).
  function check(S, k, a) {
    if (!S || S.phase !== 'play') return 'The game is over.';
    if (k !== S.cur) return 'It’s not your turn.';
    const P = S.players[k], o = S.opts;
    if (!a || typeof a !== 'object') return 'Bad move.';
    if (a.t === 'draw') {
      if (o.peek) return 'Your deck card is already turned over.';
      if (S.up != null) return 'First put your deck card somewhere.';
      if (!P.stock.length && !P.waste.length) return 'You have no cards left!';
      return null;
    }
    if (a.t !== 'move' || !a.from || !a.to) return 'Bad move.';
    const f = a.from, t = a.to;
    if (!o.peek && S.up != null && f.z !== 'up') return 'First put your deck card somewhere.';
    if (f.z === 'col') {
      const A = S.tab[f.i], B = S.tab[t.i];
      if (t.z !== 'tab' || !A || !B || f.i === t.i) return 'Bad move.';
      if (!A.length) return 'That row is empty.';
      if (!B.length) return 'A whole row can only join on to another row.';
      if (!fitsUnder(A[0], top(B))) return `The row starting with ${name(A[0])} doesn’t fit. ${tabMsg(A[0], t.i, S)}`;
      if (o.must === 'all' && A.length === 1 && fitsFound(S, A[0])) return mustMsg(A[0]);
      return null;
    }
    if (!['up', 'waste', 'tab'].includes(f.z)) return 'Bad move.';
    const c = cardOf(S, k, f);
    if (c == null || c < 0) return 'There’s no card there.';
    const must = fitsFound(S, c) && (o.must === 'all' || (o.must === 'stock' && f.z === 'up'));
    switch (t.z) {
      case 'found':
        return fitsFound(S, c) ? null : foundMsg(S, c);
      case 'opp': {
        const Q = S.players[t.p];
        if (!Q || t.p === k) return 'Bad move.';
        if (!Q.waste.length) return `${Q.name} has no pile right now.`;
        if (!fitsPile(S, t.p, c)) return `The ${name(c)} doesn’t fit on ${Q.name}’s pile. It needs the same suit, one up or one down${o.equal ? ', or the same number' : ''}.`;
        return must ? mustMsg(c) : null;
      }
      case 'tab':
        if (!S.tab[t.i]) return 'Bad move.';
        if (f.z === 'tab') return 'Cards in the rows only move as a whole row.';
        if (!fitsTab(S, c, t.i)) return tabMsg(c, t.i, S);
        return must ? mustMsg(c) : null;
      case 'own':
        if (f.z !== 'up') return 'Only your turned deck card can go on your own pile.';
        return must ? mustMsg(c) : null;
    }
    return 'Bad move.';
  }

  // Turn over the top deck card. An empty deck is refilled by turning your pile over.
  function draw(S, k) {
    const P = S.players[k];
    if (!P.stock.length) { P.stock = P.waste.reverse(); P.waste = []; S.flipped = (S.flipped || 0) + 1; }
    S.up = P.stock.pop();
  }
  function startTurn(S) {
    if (S.opts.peek && S.phase === 'play' && S.up == null) {
      const P = S.players[S.cur];
      if (P.stock.length || P.waste.length) draw(S, S.cur);
    }
  }
  function nextTurn(S) {
    S.players[S.cur].stats.turns++;
    S.turns++;
    if (S.turns >= MAX_TURNS) {
      // Way too long: fewest cards wins.
      let best = 0;
      S.players.forEach((p, k) => { if (cardsLeft(S, k) < cardsLeft(S, best)) best = k; });
      finish(S, best, true);
      return;
    }
    S.cur = (S.cur + 1) % S.players.length;
    startTurn(S);
  }
  function places(S) {
    const left = S.players.map((p, k) => cardsLeft(S, k));
    return S.players.map((p, k) => (k === S.winner ? 1 : 1 + left.filter((x, j) => j === S.winner || x < left[k]).length));
  }
  function finish(S, k, timeUp) {
    if (S.up != null) S.players[S.cur].waste.push(S.up); // a turned card still counts as the player's
    S.up = null;
    S.phase = 'over';
    S.winner = k;
    S.result = { winner: k, timeUp: !!timeUp, left: S.players.map((p, j) => cardsLeft(S, j)), places: places(S) };
  }

  function apply(S, k, a) {
    const err = check(S, k, a);
    if (err) return err;
    const P = S.players[k];
    S.moves++;
    if (a.t === 'draw') {
      const flip = !P.stock.length;
      draw(S, k);
      S.last = { seat: k, n: S.moves, t: 'draw', flip };
      return null;
    }
    const f = a.from, t = a.to;
    if (f.z === 'col') {
      const A = S.tab[f.i];
      S.tab[t.i].push(...A);
      S.tab[f.i] = [];
      S.last = { seat: k, n: S.moves, t: 'join', card: A[0], from: f, to: t };
      return null;
    }
    let c;
    if (f.z === 'up') { c = S.up; S.up = null; } else if (f.z === 'waste') c = P.waste.pop(); else c = S.tab[f.i].pop();
    let endTurn = false;
    if (t.z === 'found') { S.found[suit(c)] = rank(c); P.stats.found++; }
    else if (t.z === 'opp') { S.players[t.p].waste.push(c); P.stats.loaded++; S.players[t.p].stats.got++; }
    else if (t.z === 'tab') S.tab[t.i].push(c);
    else if (t.z === 'own') { endTurn = !(S.opts.ownFit && fitsPile(S, k, c)); P.waste.push(c); }
    S.last = { seat: k, n: S.moves, t: 'move', card: c, from: f, to: t, end: endTurn };
    if (!P.stock.length && !P.waste.length && S.up == null) { finish(S, k); return null; }
    if (endTurn) nextTurn(S);
    else if (S.opts.peek && S.up == null) draw(S, k);
    return null;
  }

  // Every move the player could make now.
  function legalMoves(S, k) {
    const out = [];
    if (!S || S.phase !== 'play' || S.cur !== k) return out;
    const n = S.players.length;
    const dsts = [{ z: 'found' }, { z: 'own' }];
    for (let p = 0; p < n; p++) if (p !== k) dsts.push({ z: 'opp', p });
    for (let i = 0; i < 4; i++) dsts.push({ z: 'tab', i });
    const srcs = [{ z: 'up' }, { z: 'waste' }];
    for (let i = 0; i < 4; i++) srcs.push({ z: 'tab', i });
    const tryAdd = (m) => { if (!check(S, k, m)) out.push(m); };
    tryAdd({ t: 'draw' });
    for (const from of srcs) for (const to of dsts) tryAdd({ t: 'move', from, to });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) tryAdd({ t: 'move', from: { z: 'col', i }, to: { z: 'tab', i: j } });
    return out;
  }

  // ── Computer players
  // Each step picks one move; a turn is a series of steps that ends when a deck card goes on its own pile.
  function scoreMove(S, k, m, level) {
    if (m.t === 'draw') return 0;
    const f = m.from.z, t = m.to.z;
    if (f === 'col') return level === 'easy' ? 10 : 25; // makes an empty space for the next deck card
    if (t === 'found') return 100 + (f === 'waste' ? 5 : f === 'up' ? 3 : 0);
    if (t === 'opp') {
      let s = f === 'waste' ? 80 : f === 'up' ? 70 : level === 'hard' ? 60 : -1;
      if (level === 'hard') s += Math.max(0, 30 - cardsLeft(S, m.to.p)) * 0.3; // load up whoever is winning
      if (level === 'hard' && f === 'tab') {
        // Don't give away a card that could soon go on an Ace pile from the rows.
        const c = top(S.tab[m.from.i]);
        if (S.found[suit(c)] >= rank(c) - 2) s -= 40;
      }
      return s;
    }
    if (t === 'tab') {
      const empty = !S.tab[m.to.i].length;
      if (f === 'waste') return empty ? 45 : 50;
      if (f === 'up') return empty ? 40 : 52;
    }
    if (t === 'own') return S.opts.ownFit && fitsPile(S, k, S.up) ? 20 : 1;
    return -1;
  }
  // Hard looks one move ahead: how good is the table after this move?
  function after(S, k, m) {
    const T = JSON.parse(JSON.stringify(S));
    apply(T, k, m);
    if (T.phase === 'over') return T.winner === k ? 1000 : -1000;
    let v = 0;
    for (let i = 0; i < 4; i++) if (!T.tab[i].length) v += 6; // room for deck cards
    // cards that could go on an Ace pile from the rows soon
    for (const col of T.tab) if (col.length && fitsFound(T, top(col))) v += 3;
    // don't leave a card on top of your pile that someone could build on
    const w = top(T.players[k].waste);
    if (w != null) for (const col of T.tab) if (col.length && suit(top(col)) === suit(w) && Math.abs(rank(top(col)) - rank(w)) === 1) v -= 3;
    return v;
  }
  function chooseMove(S, k, level) {
    level = level || S.players[k].level || 'medium';
    const moves = legalMoves(S, k);
    if (!moves.length) return null;
    if (level === 'hard') return hardMove(S, k, moves);
    const scored = moves.map((m) => ({ m, s: scoreMove(S, k, m, level) + Math.random() * (level === 'easy' ? 30 : 0.5) }))
      .filter((x) => x.s > 0 || x.m.t === 'draw' || (x.m.t === 'move' && x.m.to.z === 'own'));
    scored.sort((a, b) => b.s - a.s);
    if (level === 'easy' && Math.random() < 0.3) {
      // Easy misses things: sometimes it just turns a card instead.
      const d = scored.find((x) => x.m.t === 'draw');
      if (d) return d.m;
    }
    return scored[0].m;
  }
  function hardMove(S, k, moves) {
    const scored = moves.map((m) => ({ m, s: scoreMove(S, k, m, 'hard') }))
      .filter((x) => x.s > 0 || x.m.t === 'draw' || x.m.to.z === 'own');
    for (const x of scored) if (x.m.t !== 'draw') x.s += after(S, k, x.m);
    scored.sort((a, b) => b.s - a.s);
    return scored[0].m;
  }
  // A suggestion for a person: what a Hard player would do.
  function hint(S, k) {
    const moves = legalMoves(S, k);
    return moves.length ? hardMove(S, k, moves) : null;
  }

  const CP = {
    SUITS, RANKS, RANK_WORDS, DEFAULTS, MAX_TURNS, rank, suit, red, name, top,
    newGame, check, apply, legalMoves, chooseMove, hint, places,
    fitsFound, fitsPile, fitsPileCard, fitsTab, fitsUnder, cardsLeft,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CP;
  else root.CP = CP;
})(typeof window !== 'undefined' ? window : globalThis);
