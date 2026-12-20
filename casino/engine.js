// Casino card game rules and computer players: pure functions, no screen code (also runs in Node).
// Standard Cassino for 2–4 players, with no sweep points:
//  * Deal 4 cards to each player and 4 face up to the table; then 4 more each (none to the table)
//    until the deck runs out. The player left of the dealer goes first; the deal moves left each hand.
//  * Ace = 1, 2–10 face value. Jacks, queens and kings have no number: one takes one matching card.
//  * Moves: take (capture), build (incl. raising a build and double builds), or drop (trail).
//  * Builds go up to 10, and you must hold a card that takes your build (and keep it).
//    You can't drop a card while you own a build. You can't raise a double build.
//  * After the last card, whoever took cards last gets what's left on the table.
//  * Score: most cards 3, most spades 1, big casino (10♦) 2, little casino (2♠) 1, each ace 1.
//    Ties for most cards or spades score nothing.
//  * With 4 players, partners sit across (seats 0+2 and 1+3) and share one pile and score.
(function (root) {
  'use strict';
  const SUITS = ['S', 'H', 'D', 'C'];
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const SUIT_SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const LEVELS = ['easy', 'medium', 'hard'];

  const isFace = (c) => c.r === 'J' || c.r === 'Q' || c.r === 'K';
  const val = (c) => (c.r === 'A' ? 1 : isFace(c) ? 0 : +c.r);
  const itemVal = (it) => (it.kind === 'build' ? it.value : val(it.card));
  const itemCards = (it) => (it.kind === 'build' ? it.cards : [it.card]);
  const cardName = (c) => c.r + SUIT_SYM[c.s];
  const sideOf = (st, seat) => (st.n === 4 ? seat % 2 : seat);

  function newDeck(rng = Math.random) {
    const d = [];
    for (const s of SUITS) for (const r of RANKS) d.push({ r, s, id: r + s });
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }

  // Can these numbers be split into groups that each add up to T?
  function canPartition(vals, T) {
    if (!vals.length) return true;
    let sum = 0; for (const v of vals) { if (v <= 0 || v > T) return false; sum += v; }
    if (sum % T) return false;
    const a = vals.slice().sort((x, y) => y - x);
    const bins = new Array(sum / T).fill(0);
    const go = (i) => {
      if (i === a.length) return true;
      const seen = new Set();
      for (let b = 0; b < bins.length; b++) {
        if (seen.has(bins[b]) || bins[b] + a[i] > T) continue;
        seen.add(bins[b]); bins[b] += a[i];
        if (go(i + 1)) return true;
        bins[b] -= a[i];
      }
      return false;
    };
    return go(0);
  }

  // ── The shape of a move (the "own build" rules are checked in legal()) ──
  function captureOK(card, items) {
    if (!items.length) return false;
    if (isFace(card)) return items.length === 1 && items[0].kind === 'card' && items[0].card.r === card.r;
    const v = val(card), loose = [];
    for (const it of items) {
      if (it.kind === 'build') { if (it.value !== v) return false; }
      else if (isFace(it.card)) return false;
      else loose.push(val(it.card));
    }
    return canPartition(loose, v);
  }

  // Which build totals does playing `card` onto `items` allow? Returns [{value, multi}].
  // The group with the played card may hold loose cards and at most one single build (raising it).
  // Every other group is a build already worth T, or loose cards that add up to T.
  function buildOptions(card, items, hand) {
    const out = [];
    if (isFace(card) || !items.length) return out;
    const c = val(card);
    const loose = [], builds = [];
    for (const it of items) {
      if (it.kind === 'build') builds.push(it);
      else if (isFace(it.card)) return out;
      else loose.push(val(it.card));
    }
    let total = c; for (const v of loose) total += v; for (const b of builds) total += b.value;
    const others = hand.filter((h) => h.id !== card.id);
    for (let T = Math.max(c, 2); T <= 10; T++) {
      if (total % T) continue;
      if (!others.some((h) => val(h) === T)) continue;
      let ok = false, multi = false;
      for (const B of [null, ...builds]) {
        if (B && (B.multi || B.value + c > T)) continue;
        if (builds.some((b) => b !== B && b.value !== T)) continue;
        const need = T - c - (B ? B.value : 0);
        const n = loose.length;
        for (let m = 0; m < 1 << n && !ok; m++) {
          let s = 0; const rest = [];
          for (let i = 0; i < n; i++) if (m & (1 << i)) s += loose[i]; else rest.push(loose[i]);
          if (s !== need || !canPartition(rest, T)) continue;
          const groups = 1 + (builds.length - (B ? 1 : 0)) + rest.reduce((a, v) => a + v, 0) / T;
          if (groups === 1 && !B && m === 0) continue; // the card by itself is a drop, not a build
          ok = true;
          multi = groups > 1 || builds.some((b) => b.multi);
        }
        if (ok) break;
      }
      if (ok) out.push({ value: T, multi });
    }
    return out;
  }

  // ── Game state ──
  // players: [{ name, ai: null | 'easy' | 'medium' | 'hard' }]
  function newGame({ players, target = 21, rng } = {}) {
    const n = players.length;
    if (n < 2 || n > 4) throw new Error('Casino needs 2 to 4 players.');
    const st = {
      v: 1, id: (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)), startedAt: Date.now(),
      n, sides: n === 4 ? 2 : n, target,
      players: players.map((p, k) => ({ name: p.name, ai: p.ai || null, team: n === 4 ? k % 2 : k,
        stats: { cards: 0, spades: 0, aces: 0, big: 0, little: 0, takes: 0, builds: 0 } })),
      scores: new Array(n === 4 ? 2 : n).fill(0),
      handNo: 0, dealer: Math.floor((rng || Math.random)() * n), winner: null, history: [], log: [],
    };
    startHand(st, rng, true);
    return st;
  }

  function startHand(st, rng, first) {
    st.handNo++;
    if (!first) st.dealer = (st.dealer + 1) % st.n;
    st.deck = newDeck(rng);
    st.hands = st.players.map(() => []);
    st.table = [];
    st.piles = new Array(st.sides).fill(0).map(() => []);
    st.lastCapturer = null;
    st.nextId = 1;
    st.turn = (st.dealer + 1) % st.n;
    st.phase = 'play';
    st.result = null;
    st.last = null;
    st.deals = Math.floor(48 / (4 * st.n));
    st.dealNo = 0;
    deal(st);
    for (let i = 0; i < 4; i++) st.table.push(cardItem(st, st.deck.pop()));
    st.log.push(`Hand ${st.handNo}: ${st.players[st.dealer].name} deals.`);
  }

  function cardItem(st, card) { return { kind: 'card', id: 't' + st.nextId++, card }; }
  function deal(st) {
    st.dealNo++;
    for (let i = 0; i < 4; i++) for (let k = 1; k <= st.n; k++) st.hands[(st.dealer + k) % st.n].push(st.deck.pop());
  }

  function findItems(st, ids) {
    const items = ids.map((id) => st.table.find((t) => t.id === id));
    return items.some((x) => !x) || new Set(ids).size !== ids.length ? null : items;
  }

  // Full legality check. move = { type: 'capture' | 'build' | 'trail', card: id, items: [ids], value? }
  function legal(st, p, mv) {
    if (st.phase !== 'play' || st.turn !== p) return { ok: false, why: 'Not your turn.' };
    if (!mv || typeof mv !== 'object') return { ok: false, why: 'Unknown move.' };
    const hand = st.hands[p];
    const card = hand.find((c) => c.id === mv.card);
    if (!card) return { ok: false, why: 'Pick a card from your hand first.' };
    const items = findItems(st, Array.isArray(mv.items) ? mv.items : []);
    if (!items) return { ok: false, why: 'Those cards are gone.' };
    let after;
    if (mv.type === 'trail') {
      if (st.table.some((t) => t.kind === 'build' && t.owner === p))
        return { ok: false, why: 'You have a build on the table, so you must take or build.' };
      after = [];
    } else if (mv.type === 'capture') {
      if (!captureOK(card, items)) {
        if (!items.length) return { ok: false, why: 'Tap the table cards you want to take.' };
        if (isFace(card)) return { ok: false, why: `A ${card.r} takes just one ${card.r} from the table.` };
        return { ok: false, why: `Those don't add up to ${val(card)}.` };
      }
      after = st.table.filter((t) => t.kind === 'build' && t.owner === p && !items.includes(t));
    } else if (mv.type === 'build') {
      const opt = buildOptions(card, items, hand).find((o) => o.value === mv.value);
      if (!opt) return { ok: false, why: "That's not a build you can make." };
      after = st.table.filter((t) => t.kind === 'build' && t.owner === p && !items.includes(t));
      after.push({ value: mv.value });
    } else return { ok: false, why: 'Unknown move.' };
    const rest = hand.filter((c) => c !== card);
    for (const b of after) if (!rest.some((c) => val(c) === b.value))
      return { ok: false, why: `Keep a ${b.value} in your hand to take your build of ${b.value}.` };
    return { ok: true, card, items };
  }

  function subsetsOf(arr, maxSize, fn) {
    const n = arr.length;
    for (let m = 1; m < 1 << n; m++) {
      let bits = 0; for (let x = m; x; x &= x - 1) bits++;
      if (bits > maxSize) continue;
      const items = []; for (let i = 0; i < n; i++) if (m & (1 << i)) items.push(arr[i]);
      fn(items);
    }
  }

  function legalMoves(st, p, opts = {}) {
    if (st.phase !== 'play' || st.turn !== p) return [];
    const moves = [], seen = new Set();
    const hand = st.hands[p], table = st.table;
    const maxCap = table.length > 13 ? 6 : table.length, maxBuild = opts.maxBuild ?? 4;
    // Builds use only number cards and builds; skipping face cards keeps the search small.
    const numeric = table.filter((t) => t.kind === 'build' || !isFace(t.card));
    for (const card of hand) {
      const add = (m) => { const k = m.type + m.card + m.value + m.items.join(); if (!seen.has(k) && legal(st, p, m).ok) { seen.add(k); moves.push(m); } };
      add({ type: 'trail', card: card.id, items: [] });
      if (isFace(card)) {
        for (const t of table) if (t.kind === 'card' && t.card.r === card.r) add({ type: 'capture', card: card.id, items: [t.id] });
        continue;
      }
      subsetsOf(numeric.length > 14 ? numeric.slice(0, 14) : numeric, maxCap, (items) => {
        const ids = items.map((t) => t.id);
        if (captureOK(card, items)) add({ type: 'capture', card: card.id, items: ids });
        if (items.length <= maxBuild) for (const o of buildOptions(card, items, hand)) add({ type: 'build', card: card.id, items: ids, value: o.value });
      });
    }
    if (!moves.length) for (const c of hand) moves.push({ type: 'trail', card: c.id, items: [], forced: true });
    return moves;
  }

  // Table items a card could take (for the glow), and the biggest capture for that card.
  function captureHelp(st, p, cardId) {
    const glow = new Set(); let best = null, bestN = 0;
    for (const m of legalMoves(st, p, { maxBuild: 0 })) {
      if (m.type !== 'capture' || m.card !== cardId) continue;
      m.items.forEach((id) => glow.add(id));
      const cnt = m.items.reduce((a, id) => a + itemCards(st.table.find((t) => t.id === id)).length, 0);
      if (cnt > bestN) { bestN = cnt; best = m; }
    }
    return { glow, best };
  }

  // Applies a legal move and moves the game on. Returns what happened (also kept in st.last).
  function apply(st, p, mv) {
    const L = mv.forced ? { ok: true, card: st.hands[p].find((c) => c.id === mv.card), items: [] } : legal(st, p, mv);
    if (!L.ok || !L.card) throw new Error(L.why || 'Illegal move');
    const { card, items } = L;
    st.hands[p] = st.hands[p].filter((c) => c !== card);
    st.table = st.table.filter((t) => !items.includes(t));
    const ev = { seat: p, type: mv.type, card, items: items.map((t) => JSON.parse(JSON.stringify(t))), value: mv.value };
    const who = st.players[p].name;
    if (mv.type === 'trail') {
      st.table.push(cardItem(st, card));
      st.log.push(`${who} dropped ${cardName(card)}.`);
    } else if (mv.type === 'capture') {
      const taken = items.flatMap(itemCards);
      st.piles[sideOf(st, p)].push(card, ...taken);
      addStats(st.players[p].stats, [card, ...taken]);
      st.players[p].stats.takes++;
      st.lastCapturer = p;
      ev.taken = taken;
      ev.clear = !st.table.length;
      st.log.push(`${who} took ${taken.map(cardName).join(' ')} with ${cardName(card)}.`);
    } else {
      const opt = buildOptions(card, items, [...st.hands[p], card]).find((o) => o.value === mv.value);
      const raised = items.find((t) => t.kind === 'build' && t.value !== mv.value);
      st.table.push({ kind: 'build', id: 'b' + st.nextId++, cards: [...items.flatMap(itemCards), card], value: mv.value, multi: opt.multi, owner: p });
      st.players[p].stats.builds++;
      ev.raised = !!raised;
      st.log.push(`${who} ${raised ? 'raised a build' : opt.multi ? 'made a double build' : 'built'} to ${mv.value} with ${cardName(card)}.`);
    }
    st.last = ev;
    st.turn = (p + 1) % st.n;
    if (st.hands.every((h) => !h.length)) {
      if (st.deck.length) { deal(st); ev.dealt = true; }
      else endHand(st, ev);
    }
    return ev;
  }

  function addStats(s, cards) {
    for (const c of cards) {
      s.cards++;
      if (c.s === 'S') s.spades++;
      if (c.r === 'A') s.aces++;
      if (c.id === '10D') s.big++;
      if (c.id === '2S') s.little++;
    }
  }

  function endHand(st, ev) {
    const leftover = st.table.flatMap(itemCards);
    if (st.lastCapturer !== null && leftover.length) {
      st.piles[sideOf(st, st.lastCapturer)].push(...leftover);
      addStats(st.players[st.lastCapturer].stats, leftover);
      ev.leftover = { seat: st.lastCapturer, cards: leftover };
      st.log.push(`${st.players[st.lastCapturer].name} took the last ${leftover.length} card${leftover.length > 1 ? 's' : ''} (last to take).`);
    }
    st.table = [];
    st.result = scoreHand(st.piles);
    st.scores = st.scores.map((s, i) => s + st.result.total[i]);
    st.history.push(st.result.total.slice());
    const top = Math.max(...st.scores);
    if (top >= st.target && st.scores.filter((s) => s === top).length === 1) {
      st.winner = st.scores.indexOf(top);
      st.phase = 'over';
      st.endedAt = Date.now();
    } else st.phase = 'handover';
  }

  function scoreHand(piles) {
    const sides = piles.length, rows = [];
    const cnt = piles.map((p) => p.length);
    const sp = piles.map((p) => p.filter((c) => c.s === 'S').length);
    const aces = piles.map((p) => p.filter((c) => c.r === 'A').length);
    const has = (id) => piles.map((p) => p.some((c) => c.id === id));
    const most = (a, pts) => { const m = Math.max(...a); const w = a.filter((x) => x === m).length === 1; return a.map((x) => (w && x === m ? pts : 0)); };
    rows.push({ key: 'cards', label: 'Most cards', icon: '🃏', detail: cnt, pts: most(cnt, 3) });
    rows.push({ key: 'spades', label: 'Most spades', icon: '♠', detail: sp, pts: most(sp, 1) });
    const big = has('10D'), little = has('2S');
    rows.push({ key: 'big', label: 'Big Casino 10♦', icon: '💎', detail: big.map((x) => (x ? '✔' : '')), pts: big.map((x) => (x ? 2 : 0)) });
    rows.push({ key: 'little', label: 'Little Casino 2♠', icon: '✨', detail: little.map((x) => (x ? '✔' : '')), pts: little.map((x) => (x ? 1 : 0)) });
    rows.push({ key: 'aces', label: 'Aces', icon: '🅰️', detail: aces, pts: aces.slice() });
    const total = new Array(sides).fill(0).map((_, i) => rows.reduce((s, r) => s + r.pts[i], 0));
    return { rows, total };
  }

  function nextHand(st, rng) { if (st.phase === 'handover') startHand(st, rng); }

  // ── Computer players ──
  const worth = (c) => 0.11 + (c.s === 'S' ? 0.08 : 0) + (c.r === 'A' ? 1 : 0) + (c.id === '10D' ? 2 : 0) + (c.id === '2S' ? 1 : 0);
  const W = (cards) => cards.reduce((a, c) => a + worth(c), 0);

  // Cards this player can't see: the deck and everyone else's hands.
  function unseenFor(st, p) {
    const seen = new Set([...st.hands[p], ...st.table.flatMap(itemCards), ...st.piles.flat()].filter(Boolean).map((c) => c.id));
    const out = [];
    for (const s of SUITS) for (const r of RANKS) if (!seen.has(r + s)) out.push({ r, s, id: r + s });
    return out;
  }
  // Chance that a hand of h cards drawn from `unseen` holds at least one card of rank r.
  function chanceHolds(unseen, h, pred) {
    const U = unseen.length, k = unseen.filter(pred).length;
    if (!h || !k) return 0;
    if (h >= U) return 1;
    let miss = 1; for (let i = 0; i < h; i++) miss *= (U - k - i) / (U - i);
    return 1 - Math.max(0, miss);
  }
  // The most worth a card of rank r could take from this table (ignoring the given side's own builds).
  function bestTake(table, r, ignoreOwnerSide, st) {
    const face = r === 'J' || r === 'Q' || r === 'K';
    if (face) { const m = table.find((t) => t.kind === 'card' && t.card.r === r); return m ? W([m.card]) : 0; }
    const v = r === 'A' ? 1 : +r;
    let g = 0;
    const loose = [];
    for (const t of table) {
      if (t.kind === 'build') { if (t.value === v && !(ignoreOwnerSide != null && sideOf(st, t.owner) === ignoreOwnerSide)) g += W(t.cards); }
      else if (!isFace(t.card) && val(t.card) <= v) loose.push(t.card);
    }
    let best = 0;
    const n = Math.min(loose.length, 12);
    for (let m = 1; m < 1 << n; m++) {
      const vals = [], cs = [];
      for (let i = 0; i < n; i++) if (m & (1 << i)) { vals.push(val(loose[i])); cs.push(loose[i]); }
      const w = W(cs);
      if (w > best && canPartition(vals, v)) best = w;
    }
    return g + best;
  }

  function evaluate(st, p, mv, level, unseen) {
    const hand = st.hands[p], me = sideOf(st, p);
    const card = hand.find((c) => c.id === mv.card);
    const items = mv.items.map((id) => st.table.find((t) => t.id === id));
    let table = st.table.filter((t) => !items.includes(t));
    let score;
    if (mv.type === 'capture') {
      score = W([card, ...items.flatMap(itemCards)]) + 0.05 * items.length;
      if (!table.length) score += 0.15;
      if (items.some((t) => t.kind === 'build' && sideOf(st, t.owner) !== me)) score += 0.2;
    } else if (mv.type === 'build') {
      const cards = [...items.flatMap(itemCards), card];
      const opp = st.players.map((_, k) => k).filter((k) => sideOf(st, k) !== me);
      const risk = Math.min(1, opp.reduce((a, k) => a + chanceHolds(unseen, st.hands[k].length, (c) => val(c) === mv.value && !isFace(c)), 0));
      const holder = hand.filter((c) => c.id !== card.id && val(c) === mv.value);
      score = (W(cards) + W(holder.slice(0, 1)) + 0.1) * (1 - 0.65 * risk) * 0.9;
      if (items.some((t) => t.kind === 'build' && sideOf(st, t.owner) !== me)) score += 0.25; // stole a build
      table = [...table, { kind: 'build', value: mv.value, cards, owner: p, multi: false }];
    } else {
      score = -0.6 * worth(card) - 0.05;
      if (isFace(card)) score += table.some((t) => t.kind === 'card' && t.card.r === card.r) ? -0.15 : 0.12;
      else score -= 0.01 * (10 - val(card)); // small cards combine easily, so keep them
      table = [...table, { kind: 'card', card }];
    }
    if (level === 'easy') return score;
    // What could the next opponent grab from the table we leave behind?
    let q = (p + 1) % st.n; while (sideOf(st, q) === me) q = (q + 1) % st.n;
    const h = st.hands[q].length;
    let worst = 0, sum = 0;
    for (const r of RANKS) {
      const pr = chanceHolds(unseen, h, (c) => c.r === r);
      if (!pr) continue;
      const g = bestTake(table, r, me, st) * pr;
      worst = Math.max(worst, g); sum += g;
    }
    const k = level === 'hard' ? 0.9 : 0.45;
    return score - k * (worst + 0.15 * sum);
  }

  function chooseMove(st, p, level = 'medium', rng = Math.random) {
    const moves = legalMoves(st, p, { maxBuild: level === 'easy' ? 1 : level === 'medium' ? 2 : 4 });
    if (moves.length === 1) return moves[0];
    const unseen = unseenFor(st, p);
    const scored = moves.map((m) => ({ m, s: evaluate(st, p, m, level, unseen) })).sort((a, b) => b.s - a.s);
    if (level === 'easy') {
      // Easy grabs a capture most of the time, otherwise plays almost anything.
      const caps = scored.filter((x) => x.m.type === 'capture');
      if (caps.length && rng() < 0.7) return caps[Math.floor(rng() * Math.min(2, caps.length))].m;
      return scored[Math.floor(rng() * scored.length)].m;
    }
    if (level === 'medium' && scored.length > 1 && rng() < 0.15) return scored[1].m;
    return scored[0].m;
  }

  const API = { SUITS, RANKS, SUIT_SYM, LEVELS, isFace, val, itemVal, itemCards, cardName, sideOf, newDeck, canPartition,
    captureOK, buildOptions, newGame, startHand, nextHand, legal, legalMoves, captureHelp, apply, scoreHand, chooseMove };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.CasinoEngine = API;
})(typeof self !== 'undefined' ? self : this);
