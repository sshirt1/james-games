// Capture the Flag: rules and computer players. No screen code here: game.js draws it.
// Works in the browser (window.CTF) and in Node (module.exports), so engine.test.js can play whole games.
//
// A hidden-army capture-the-flag game on a grid with two lakes. Each side hides its army (a flag, bombs and
// animals numbered 1–10) in its back rows. On your turn you move one animal one square (the 🐇 rabbit can
// run any distance in a straight line). Move onto an enemy piece to attack: both are shown, the bigger
// number wins, same number knocks both out. The 🐭 mouse beats the 🐉 dragon if the mouse attacks.
// 💣 bombs never move and knock out any attacker except the 🦡 badger. Take the enemy 🚩 flag to win.
//
// Team Battle (4 players, two boards, like bughouse chess): partners play on different boards. Every
// enemy piece you knock out goes to your partner, who may drop it onto an empty square of their own home
// rows instead of moving. A captured flag goes to the partner too and must be dropped right away, where
// the other team can win it back. A team wins when it holds all four flags.
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ pieces and boards
  const PIECES = {
    10: { e: '🐉', n: 'Dragon' }, 9: { e: '🐘', n: 'Elephant' }, 8: { e: '🦁', n: 'Lion' }, 7: { e: '🐻', n: 'Bear' },
    6: { e: '🐺', n: 'Wolf' }, 5: { e: '🦊', n: 'Fox' }, 4: { e: '🐗', n: 'Boar' }, 3: { e: '🦡', n: 'Badger' },
    2: { e: '🐇', n: 'Rabbit' }, 1: { e: '🐭', n: 'Mouse' }, B: { e: '💣', n: 'Bomb' }, F: { e: '🚩', n: 'Flag' },
  };
  const ORDER = ['F', 'B', 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  const SIZES = {
    classic: {
      w: 10, h: 10, rows: 4,
      lakes: [[4, 2], [4, 3], [5, 2], [5, 3], [4, 6], [4, 7], [5, 6], [5, 7]],
      army: { F: 1, B: 6, 10: 1, 9: 1, 8: 2, 7: 3, 6: 4, 5: 4, 4: 4, 3: 5, 2: 8, 1: 1 }, // 40
    },
    quick: {
      w: 8, h: 8, rows: 3,
      lakes: [[3, 2], [4, 2], [3, 5], [4, 5]],
      army: { F: 1, B: 4, 10: 1, 9: 1, 8: 1, 7: 2, 6: 2, 5: 2, 4: 2, 3: 3, 2: 4, 1: 1 }, // 24
    },
  };
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  function armyList(size) {
    const out = [];
    for (const r of ORDER) for (let i = 0; i < (SIZES[size].army[r] || 0); i++) out.push(r);
    return out;
  }
  const isLake = (size, i) => { const S = SIZES[size]; const r = Math.floor(i / S.w), c = i % S.w; return S.lakes.some(([a, b]) => a === r && b === c); };
  const lakeSet = {};
  for (const k in SIZES) { lakeSet[k] = new Set(); for (let i = 0; i < SIZES[k].w * SIZES[k].h; i++) if (isLake(k, i)) lakeSet[k].add(i); }

  // Home rows. k = rows from your back edge (0 = back row), c = columns from your left.
  function cellFor(size, side, k, c) {
    const S = SIZES[size];
    return side === 0 ? (S.h - 1 - k) * S.w + c : k * S.w + (S.w - 1 - c);
  }
  function inZone(size, side, i) {
    const S = SIZES[size]; const r = Math.floor(i / S.w);
    return side === 0 ? r >= S.h - S.rows : r < S.rows;
  }
  function inHalf(size, side, i) {
    const S = SIZES[size]; const r = Math.floor(i / S.w);
    return side === 0 ? r >= S.h / 2 : r < S.h / 2;
  }
  // How far forward a square is for a side (0 = own back row).
  function fwd(size, side, i) { const S = SIZES[size]; const r = Math.floor(i / S.w); return side === 0 ? S.h - 1 - r : r; }

  // ------------------------------------------------------------------ seats and teams
  // Duel: seat 0 (Red, bottom) vs seat 1 (Blue, top) on board 0.
  // Team: board 0 has seat 0 (Red team) vs seat 1 (Blue team); board 1 has seat 2 (Blue team) vs seat 3 (Red team).
  // Partners are 0+3 (Red team) and 1+2 (Blue team). "side" 0 sits at the bottom of the board and moves first.
  const boardOf = (st, seat) => (st.mode === 'team' ? seat >> 1 : 0);
  const sideOf = (seat) => seat & 1;
  const seatAt = (b, side) => b * 2 + side;
  const teamOf = (st, seat) => (st.mode === 'team' ? (seat === 0 || seat === 3 ? 0 : 1) : seat);
  const partnerOf = (seat) => 3 - seat;
  const nSeats = (st) => (st.mode === 'team' ? 4 : 2);

  function newMatch({ mode = 'duel', size = 'classic', seats, memory = false }) {
    if (!SIZES[size]) size = 'classic';
    const S = SIZES[size];
    const n = mode === 'team' ? 4 : 2;
    const st = {
      v: 1, mode, size, memory: !!memory, phase: 'setup', winner: null, why: '', nextId: 1, events: [], evN: 0,
      seats: Array.from({ length: n }, (_, i) => Object.assign({ name: 'Player ' + (i + 1), kind: 'human', level: 'smart', ready: false }, seats && seats[i])),
      boards: Array.from({ length: mode === 'team' ? 2 : 1 }, () => ({
        cells: Array(S.w * S.h).fill(null), turn: 0, ply: 0, last: null, battle: null, rep: [null, null], stuck: false, hist: [],
      })),
      reserves: Array.from({ length: n }, () => []),
      flagWait: Array(n).fill(0), // turns taken while a captured flag must still be put down
      // For the stats page: knock-outs, pieces lost, flags captured and pieces dropped by each seat.
      stats: Array.from({ length: n }, () => ({ ko: 0, lost: 0, flags: 0, drops: 0 })),
      id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10),
      startedAt: Date.now(),
    };
    st.seats.forEach((s) => { s.ready = false; });
    return st;
  }

  // ------------------------------------------------------------------ setup
  function validLayout(size, layout) {
    if (!Array.isArray(layout)) return false;
    const want = armyList(size).map(String).sort().join();
    return layout.length === SIZES[size].rows * SIZES[size].w && layout.map(String).sort().join() === want;
  }
  function norm(r) { return r === 'F' || r === 'B' ? r : Number(r); }

  // Places a seat's army. layout[k * w + c] = rank (k = rows from the back, c = columns from the left).
  function placeArmy(st, seat, layout) {
    if (st.phase !== 'setup') return 'The game has already started.';
    if (st.seats[seat].ready) return 'Already set up.';
    if (!validLayout(st.size, layout)) return 'That army is not right.';
    const S = SIZES[st.size], B = st.boards[boardOf(st, seat)], side = sideOf(seat);
    for (let k = 0; k < S.rows; k++) for (let c = 0; c < S.w; c++) {
      B.cells[cellFor(st.size, side, k, c)] = { id: st.nextId++, r: norm(layout[k * S.w + c]), o: seat, seen: false, mv: false };
    }
    st.seats[seat].ready = true;
    if (st.seats.every((s) => s.ready)) st.phase = 'play';
    return null;
  }

  // ------------------------------------------------------------------ battles
  // 'win' = attacker wins, 'lose' = defender wins, 'tie' = both out.
  function fight(a, d) {
    if (d === 'F') return 'win';
    if (d === 'B') return a === 3 ? 'win' : 'lose';
    if (a === 1 && d === 10) return 'win';
    if (a === d) return 'tie';
    return a > d ? 'win' : 'lose';
  }

  // ------------------------------------------------------------------ moves
  // These only need to know your own pieces, so they also work on a player's view (enemy ranks hidden).
  function pieceMoves(st, b, from) {
    const B = st.boards[b], p = B.cells[from];
    if (!p || p.r === 'B' || p.r === 'F' || p.r == null) return [];
    const S = SIZES[st.size], lakes = lakeSet[st.size], side = sideOf(p.o);
    const out = [];
    const r0 = Math.floor(from / S.w), c0 = from % S.w;
    const rep = B.rep[side];
    for (const [dr, dc] of DIRS) {
      let r = r0 + dr, c = c0 + dc, dist = 1;
      while (r >= 0 && r < S.h && c >= 0 && c < S.w) {
        const to = r * S.w + c;
        if (lakes.has(to)) break;
        const q = B.cells[to];
        if (q) {
          if (teamOf(st, q.o) !== teamOf(st, p.o)) out.push({ type: 'move', from, to, atk: true });
          break;
        }
        const back = rep && rep.id === p.id && rep.n >= 3 && ((rep.a === from && rep.b === to) || (rep.a === to && rep.b === from));
        if (!back) out.push({ type: 'move', from, to });
        if (p.r !== 2) break;
        r += dr; c += dc; dist++;
      }
    }
    return out;
  }

  function dropSquares(st, seat, flag) {
    const B = st.boards[boardOf(st, seat)], side = sideOf(seat), lakes = lakeSet[st.size];
    const free = [];
    B.cells.forEach((p, i) => { if (!p && !lakes.has(i)) free.push(i); });
    const z = free.filter((i) => inZone(st.size, side, i));
    if (z.length || !flag) return z;
    // A flag must always find a home.
    const h = free.filter((i) => inHalf(st.size, side, i));
    return h.length ? h : free;
  }

  function legalActions(st, seat) {
    if (st.phase !== 'play') return [];
    const b = boardOf(st, seat), B = st.boards[b];
    const out = [];
    const res = st.reserves[seat] || [];
    if (res.length) {
      const flag = res.find((p) => p.r === 'F');
      const must = flagTurnsLeft(st, seat) === 1;
      const list = must ? [flag] : uniqueByRank(res);
      for (const p of list) for (const to of dropSquares(st, seat, p.r === 'F')) out.push({ type: 'drop', pid: p.id, to });
      if (must && out.length) return out; // out of time: the flag goes down now
    }
    B.cells.forEach((p, i) => { if (p && p.o === seat) out.push(...pieceMoves(st, b, i)); });
    return out;
  }
  // A captured flag only has to be put down when you have no flag of your own on your board.
  // Then you get 3 turns: you may wait on the first two, but on the third it must go down.
  function mustPlaceFlag(st, seat) {
    if (!(st.reserves[seat] || []).some((p) => p.r === 'F')) return false;
    return !st.boards[boardOf(st, seat)].cells.some((p) => p && p.o === seat && p.r === 'F');
  }
  // null = no flag to place; otherwise how many turns are left, counting this one (3, 2 or 1).
  function flagTurnsLeft(st, seat) {
    if (!mustPlaceFlag(st, seat)) return null;
    return Math.max(1, 3 - ((st.flagWait && st.flagWait[seat]) || 0));
  }
  function uniqueByRank(res) { const seen = new Set(); return res.filter((p) => (seen.has(p.r) ? false : seen.add(p.r))); }

  function hasAction(st, seat) {
    const b = boardOf(st, seat), B = st.boards[b];
    const res = st.reserves[seat] || [];
    if (res.length && dropSquares(st, seat, res.some((p) => p.r === 'F')).length) return true;
    for (let i = 0; i < B.cells.length; i++) { const p = B.cells[i]; if (p && p.o === seat && pieceMoves(st, b, i).length) return true; }
    return false;
  }

  // ------------------------------------------------------------------ applying an action
  function addEvent(st, ev) { ev.n = ++st.evN; st.events.push(ev); if (st.events.length > 30) st.events.shift(); }

  function giveAway(st, piece, toSeat) {
    // A knocked-out piece. In Team Battle it goes to the partner of whoever knocked it out.
    if (st.mode !== 'team') return;
    const to = partnerOf(toSeat);
    st.reserves[to].push({ id: piece.id, r: piece.r });
    return to;
  }

  function act(st, seat, a) {
    if (st.phase !== 'play') return 'The game is not being played right now.';
    if (!a || typeof a !== 'object') return 'Bad move.';
    const b = boardOf(st, seat), B = st.boards[b], side = sideOf(seat);
    if (B.turn !== side) return "It's not your turn.";
    const legal = legalActions(st, seat);
    let ok;
    if (a.type === 'drop') {
      const p = st.reserves[seat].find((x) => x.id === a.pid);
      ok = p && legal.some((m) => m.type === 'drop' && m.to === a.to && st.reserves[seat].find((x) => x.id === m.pid).r === p.r);
    } else ok = legal.some((m) => m.type === 'move' && m.from === a.from && m.to === a.to);
    if (!ok) return "You can't do that.";
    B.battle = null;
    const owed = mustPlaceFlag(st, seat);
    let flagDown = false;
    if (a.type === 'drop') {
      const res = st.reserves[seat];
      const k = res.findIndex((p) => p.id === a.pid);
      const [p] = res.splice(k, 1);
      B.cells[a.to] = { id: p.id, r: p.r, o: seat, seen: false, mv: false, dp: true }; // a surprise, like the pieces you set up
      if (st.stats) st.stats[seat].drops++;
      flagDown = p.r === 'F';
      B.last = { drop: true, to: a.to, seat };
      B.rep[side] = null;
      addEvent(st, { k: 'drop', seat, b, r: p.r, to: a.to });
    } else {
      const p = B.cells[a.from], q = B.cells[a.to];
      const S = SIZES[st.size];
      const dist = Math.abs(Math.floor(a.from / S.w) - Math.floor(a.to / S.w)) + Math.abs((a.from % S.w) - (a.to % S.w));
      p.mv = true;
      if (dist > 1) p.seen = true; // only rabbits run, so everyone knows what it is
      B.last = { from: a.from, to: a.to, seat };
      B.hist = (B.hist || []).concat([[p.id, a.from]]).slice(-16); // recent squares, so computers don't go round in circles
      if (!q) {
        B.cells[a.to] = p; B.cells[a.from] = null;
        const rep = B.rep[side];
        if (rep && rep.id === p.id && ((rep.a === a.to && rep.b === a.from) || (rep.a === a.from && rep.b === a.to))) rep.n++;
        else B.rep[side] = { id: p.id, a: a.from, b: a.to, n: 1 };
      } else {
        B.rep[side] = null;
        const res = fight(p.r, q.r);
        p.seen = true; q.seen = true;
        const bt = { a: { r: p.r, o: p.o }, d: { r: q.r, o: q.o }, res, at: a.to, n: st.evN + 1 };
        B.cells[a.from] = null;
        if (res === 'win') { B.cells[a.to] = p; bt.give = [giveAway(st, q, p.o)]; }
        else if (res === 'lose') { bt.give = [giveAway(st, p, q.o)]; }
        else { B.cells[a.to] = null; bt.give = [giveAway(st, q, p.o), giveAway(st, p, q.o)]; }
        B.battle = bt;
        if (st.stats) {
          const T = st.stats, ao = p.o, dO = q.o;
          if (res !== 'lose') { T[ao].ko++; T[dO].lost++; if (q.r === 'F') T[ao].flags++; }
          if (res !== 'win') { T[dO].ko++; T[ao].lost++; }
        }
        addEvent(st, { k: 'battle', b, seat, a: bt.a, d: bt.d, res, give: bt.give });
        if (q.r === 'F' && st.mode === 'duel') {
          finish(st, teamOf(st, seat), 'flag');
          B.ply++;
          return null;
        }
      }
    }
    if (!st.flagWait) st.flagWait = st.seats.map(() => 0);
    st.flagWait[seat] = owed && !flagDown && mustPlaceFlag(st, seat) ? st.flagWait[seat] + 1 : 0;
    B.ply++;
    B.turn = 1 - side;
    settle(st);
    return null;
  }

  function flagCounts(st) {
    const n = [0, 0];
    st.boards.forEach((B) => B.cells.forEach((p) => { if (p && p.r === 'F') n[teamOf(st, p.o)]++; }));
    st.reserves.forEach((res, seat) => res.forEach((p) => { if (p.r === 'F') n[teamOf(st, seat)]++; }));
    return n;
  }

  function finish(st, team, why) {
    st.phase = 'over'; st.winner = team; st.why = why;
  }

  // After every action: skip players who can't do anything, and check for a winner.
  function settle(st) {
    if (st.phase !== 'play') return;
    if (st.mode === 'team') {
      const f = flagCounts(st);
      if (f[0] === 0) return finish(st, 1, 'flags');
      if (f[1] === 0) return finish(st, 0, 'flags');
    }
    st.boards.forEach((B, b) => {
      const cur = seatAt(b, B.turn), other = seatAt(b, 1 - B.turn);
      if (hasAction(st, cur)) { B.stuck = false; return; }
      if (st.mode === 'duel') return finish(st, teamOf(st, other), 'stuck');
      if (hasAction(st, other)) { B.turn = 1 - B.turn; B.stuck = false; addEvent(st, { k: 'pass', seat: cur, b }); } else B.stuck = true;
    });
    if (st.phase === 'play' && st.mode === 'team' && st.boards.every((B) => B.stuck)) {
      const f = flagCounts(st);
      finish(st, f[0] === f[1] ? -1 : f[0] > f[1] ? 0 : 1, 'stuck');
    }
  }

  function resign(st, seat) {
    if (st.phase === 'over') return;
    finish(st, 1 - teamOf(st, seat), 'resign');
  }

  // ------------------------------------------------------------------ what each player may see
  // memory: true is the harder option, where a piece goes back to secret once its battle is over
  // (people have to remember it). Computer players pass bot = true: they always remember.
  function viewFor(st, viewer, bot) {
    const v = JSON.parse(JSON.stringify(st));
    const myTeam = viewer == null || viewer < 0 ? -9 : teamOf(st, viewer);
    const showAll = st.phase === 'over';
    const ours = (o) => showAll || teamOf(st, o) === myTeam;
    const known = (o, p) => ours(o) || !p || (p.seen && (!st.memory || bot));
    v.flags = flagCounts(st);
    // Pieces each seat has left on its board, as far as this viewer can know: pieces dropped in secret
    // are only counted as "surprises" until they're shown.
    v.counts = st.seats.map(() => ({}));
    v.surprise = st.seats.map(() => 0);
    st.boards.forEach((B) => B.cells.forEach((p) => {
      if (!p) return;
      if (p.dp && !known(p.o, p)) v.surprise[p.o]++;
      else v.counts[p.o][p.r] = (v.counts[p.o][p.r] || 0) + 1;
    }));
    v.boards.forEach((B) => {
      B.cells = B.cells.map((p) => {
        if (!p || known(p.o, p)) return p;
        return { id: p.id, o: p.o, r: null, seen: false, mv: p.mv, dp: p.dp };
      });
    });
    // The other team can't see what's waiting in your hand, or what you dropped.
    v.reserves = v.reserves.map((res, s) => (ours(s) ? res : res.map((p) => ({ id: p.id, r: null }))));
    v.events.forEach((e) => { if (e.k === 'drop' && !ours(e.seat)) e.r = null; });
    v.viewer = viewer;
    return v;
  }

  // ------------------------------------------------------------------ computer players
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  const rand = Math.random;
  function shuffle(a, r = rand) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function randomLayout(size, r = rand) { return shuffle(armyList(size), r); }

  // A sensible hidden army: the flag on the back row guarded by bombs, rabbits and strong animals up front.
  function smartLayout(size, r = rand) {
    const S = SIZES[size], W = S.w, R = S.rows;
    const lay = Array(W * R).fill(null);
    const left = armyList(size);
    const take = (x) => { const i = left.indexOf(x); if (i >= 0) left.splice(i, 1); return i >= 0; };
    const at = (k, c) => k * W + c;
    const put = (k, c, x) => { if (k >= 0 && k < R && c >= 0 && c < W && lay[at(k, c)] == null && take(x)) { lay[at(k, c)] = x; return true; } return false; };
    // Flag: back row, usually near a corner or edge, sometimes in the middle.
    const fc = r() < 0.6 ? (r() < 0.5 ? Math.floor(r() * 2) : W - 1 - Math.floor(r() * 2)) : 2 + Math.floor(r() * (W - 4));
    put(0, fc, 'F');
    // Bombs around it.
    put(0, fc - 1, 'B'); put(0, fc + 1, 'B'); put(1, fc, 'B');
    if (r() < 0.5) put(1, fc + (r() < 0.5 ? -1 : 1), 'B');
    // A decoy bomb group elsewhere and other bombs in the back two rows.
    let tries = 0;
    while (left.includes('B') && tries++ < 200) put(Math.floor(r() * Math.min(R, 3)), Math.floor(r() * W), 'B');
    // Strong animals and the mouse in the middle rows; rabbits and some fighters in the front row.
    const front = R - 1;
    tries = 0;
    for (const x of [10, 9]) { tries = 0; while (left.includes(x) && tries++ < 100) put(front - 1 - Math.floor(r() * Math.max(1, R - 2)), Math.floor(r() * W), x); }
    tries = 0;
    while (left.includes(1) && tries++ < 100) put(Math.max(1, front - 1 - Math.floor(r() * 2)), Math.floor(r() * W), 1);
    let nScout = Math.ceil((S.army[2] || 0) / 2);
    tries = 0;
    while (nScout > 0 && tries++ < 200) if (put(front, Math.floor(r() * W), 2)) nScout--;
    // A few badgers stay back to clear bombs later.
    let nMiner = Math.ceil((S.army[3] || 0) / 2);
    tries = 0;
    while (nMiner > 0 && tries++ < 200) if (put(Math.floor(r() * 2), Math.floor(r() * W), 3)) nMiner--;
    shuffle(left, r);
    for (let i = 0; i < lay.length; i++) if (lay[i] == null) lay[i] = left.pop();
    return lay;
  }

  const VAL = { F: 1000, B: 8, 10: 100, 9: 70, 8: 45, 7: 32, 6: 22, 5: 16, 4: 11, 3: 18, 2: 6, 1: 30 };
  function val(st, r, enemyCounts) {
    if (r === 1 && enemyCounts && !enemyCounts[10]) return 4; // the mouse only matters while the dragon is around
    if (r === 3 && enemyCounts && !enemyCounts.B) return 9;
    return VAL[r] || 0;
  }

  // What an unknown enemy piece might be, from the pieces that enemy still has but haven't been shown.
  function unknownPool(st, enemy, board) {
    const pool = Object.assign({}, st.counts ? st.counts[enemy] : {});
    st.boards[board].cells.forEach((p) => { if (p && p.o === enemy && p.r != null) pool[p.r] = (pool[p.r] || 0) - 1; });
    return pool;
  }
  function distFor(pool, moved) {
    const out = []; let tot = 0;
    for (const k in pool) {
      const r = norm(k); const n = pool[k];
      if (n <= 0) continue;
      if (moved && (r === 'B' || r === 'F')) continue;
      out.push([r, n]); tot += n;
    }
    if (!tot) return [[5, 1]];
    return out.map(([r, n]) => [r, n / tot]);
  }

  function neighbors(size, i) {
    const S = SIZES[size], r = Math.floor(i / S.w), c = i % S.w, out = [];
    for (const [dr, dc] of DIRS) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < S.h && cc >= 0 && cc < S.w) out.push(rr * S.w + cc); }
    return out;
  }

  // Picks a move for a computer seat. `v` is that seat's own view (enemy pieces hidden unless shown).
  function chooseAction(v, seat, level = 'smart', r = rand) {
    const acts = legalActions(v, seat);
    if (!acts.length) return null;
    const easy = level === 'easy';
    if (easy && r() < 0.3) {
      const atk = acts.filter((a) => a.atk);
      if (atk.length && r() < 0.5) return atk[Math.floor(r() * atk.length)];
      return acts[Math.floor(r() * acts.length)];
    }
    const b = boardOf(v, seat), B = v.boards[b], side = sideOf(seat);
    const enemy = seatAt(b, 1 - side);
    const pool = unknownPool(v, enemy, b);
    const ec = v.counts ? v.counts[enemy] : null;
    const S = SIZES[v.size];
    const myFlag = B.cells.findIndex((p) => p && p.o === seat && p.r === 'F');
    const dist = (x, y) => Math.abs(Math.floor(x / S.w) - Math.floor(y / S.w)) + Math.abs((x % S.w) - (y % S.w));
    // Where the enemy flag probably is: a known flag, or else unmoved hidden pieces deep in the enemy's back rows.
    let targets = [], pull = 0;
    B.cells.forEach((e, i) => { if (e && e.o === enemy && e.r === 'F') targets.push(i); });
    if (targets.length) pull = 5;
    else {
      const cand = [];
      B.cells.forEach((e, i) => { if (e && e.o === enemy && e.r == null && !e.mv) cand.push([fwd(v.size, 1 - side, i) + (e.dp ? 3 : 0), i]); }); // fresh drops are rarely the flag
      cand.sort((x, y) => x[0] - y[0]);
      targets = cand.slice(0, 4).map((x) => x[1]);
      pull = v.mode === 'team' ? 2.2 : 1.2; // in Team Battle pieces keep coming back, so push harder
    }
    // Walking distance to the nearest target, around lakes and known bombs (badgers may walk through bombs).
    function walk(throughBombs) {
      const d = Array(S.w * S.h).fill(99), q = targets.slice();
      for (const t of q) d[t] = 0;
      for (let h = 0; h < q.length; h++) {
        const i = q[h];
        for (const n of neighbors(v.size, i)) {
          if (d[n] <= d[i] + 1 || lakeSet[v.size].has(n)) continue;
          const e = B.cells[n];
          if (e && e.o === enemy && e.r === 'B' && !throughBombs) continue;
          d[n] = d[i] + 1; q.push(n);
        }
      }
      return d;
    }
    const W0 = walk(false), W3 = walk(true);
    const near = (i, r0) => (r0 === 3 ? W3[i] : W0[i]);
    const recent = new Set((B.hist || []).slice(-10).map(([id, sq]) => id + ':' + sq));

    // How bad it is for piece p to stand on square i next turn.
    function danger(p, i, cells) {
      let d = 0;
      for (const n of neighbors(v.size, i)) {
        const q = cells[n];
        if (!q || q.o !== enemy) continue;
        if (q.r != null) {
          if (q.r === 'B' || q.r === 'F') continue;
          const res = fight(q.r, p.r);
          if (res === 'win') d = Math.max(d, val(v, p.r, ec));
          else if (res === 'tie') d = Math.max(d, val(v, p.r, ec) - val(v, q.r, ec) * 0.8);
        } else {
          let pw = 0;
          for (const [er, pr] of distFor(pool, true)) if (fight(er, p.r) === 'win') pw += pr;
          d = Math.max(d, val(v, p.r, ec) * pw * (q.mv ? 0.6 : 0.25));
        }
      }
      return d;
    }
    function attackEV(p, q) {
      const vp = val(v, p.r, ec);
      const odds = q.r != null ? [[q.r, 1]] : distFor(pool, q.mv);
      let ev = 0;
      for (const [er, pr] of odds) {
        const res = fight(p.r, er);
        const ve = er === 'F' ? 5000 : val(v, er, ec);
        if (res === 'win') ev += pr * (ve + (v.mode === 'team' ? 3 : 0));
        else if (res === 'lose') ev -= pr * vp;
        else ev += pr * (ve - vp);
      }
      if (q.r == null) ev += (v.mode === 'team' ? 9 : 4) - (p.seen ? 0 : vp * 0.08); // finding out what it is helps; showing a strong piece costs a little
      return ev;
    }

    let best = null, bestS = -Infinity;
    for (const a of acts) {
      let s = 0;
      if (a.type === 'drop') {
        const p = v.reserves[seat].find((x) => x.id === a.pid);
        const k = fwd(v.size, side, a.to);
        if (p.r === 'F') {
          // Keep a spare flag safe in hand unless it has to go down; then hide it deep, next to friends.
          s = mustPlaceFlag(v, seat) ? 100 - k * 6 : -100;
          for (const n of neighbors(v.size, a.to)) { const q = B.cells[n]; if (q && q.o === seat) s += q.r === 'B' ? 8 : 3; if (q && q.o === enemy) s -= 20; }
        } else if (p.r === 'B') {
          s = -2;
          if (myFlag >= 0 && dist(a.to, myFlag) === 1) s += 14;
          s -= k * 2;
        } else {
          s = -1 + val(v, p.r, ec) * 0.2;
          // Drop a fighter right next to an enemy it can beat, but not next to one that beats it.
          for (const n of neighbors(v.size, a.to)) {
            const q = B.cells[n];
            if (q && q.o === enemy && q.r != null && q.r !== 'B' && q.r !== 'F') {
              const f = fight(p.r, q.r); if (f === 'win') s += val(v, q.r, ec) * 0.5;
            }
          }
          s -= danger({ r: p.r }, a.to, B.cells) * 0.8;
          if (myFlag >= 0) s += Math.max(0, 4 - dist(a.to, myFlag)) * 1.5;
        }
      } else {
        const p = B.cells[a.from], q = B.cells[a.to];
        const vp = val(v, p.r, ec);
        if (q) {
          s = attackEV(p, q);
          if (myFlag >= 0 && dist(a.to, myFlag) <= 3) s += 6; // defend the flag
          s += 2;
        } else {
          const cells = B.cells.slice(); cells[a.to] = p; cells[a.from] = null;
          s += danger(p, a.from, B.cells) - danger(p, a.to, cells); // escaping is good
          const k0 = fwd(v.size, side, a.from), k1 = fwd(v.size, side, a.to);
          const push = p.r === 2 ? 1.2 : p.r === 3 ? 0.4 : p.r >= 9 ? 0.3 : p.r === 1 ? 0 : 0.8;
          s += (k1 - k0) * push;
          // Chase enemies we know we can beat.
          for (const n of neighbors(v.size, a.to)) {
            const e = cells[n];
            if (e && e.o === enemy) {
              if (e.r != null && e.r !== 'B' && e.r !== 'F' && fight(p.r, e.r) === 'win') s += val(v, e.r, ec) * 0.35;
              if (e.r === 'F') s += 200;
            }
          }
          // Head for the flag. Small animals scout; big ones follow when the flag is known.
          if (targets.length && p.r !== 1) s += Math.max(-3, Math.min(3, near(a.from, p.r) - near(a.to, p.r))) * pull * (pull > 1.5 || vp <= 22 ? 1 : 0.3);
          if (recent.has(p.id + ':' + a.to)) s -= 4;
          // Don't wander back and forth.
          if (B.last && B.last.seat === seat && B.last.to === a.from && B.last.from === a.to) s -= 3;
          if (p.r === 2 && Math.abs(k1 - k0) + Math.abs((a.to % S.w) - (a.from % S.w)) > 1) {
            // Running rabbits: good for scouting the far side.
            s += 0.5;
          }
          if (myFlag >= 0) {
            // Guard the flag when enemies are near it.
            let threat = 0;
            B.cells.forEach((e, i) => { if (e && e.o === enemy && e.mv && dist(i, myFlag) <= 3) threat++; });
            if (threat) s += (dist(a.from, myFlag) - dist(a.to, myFlag)) * 2 * threat * (vp > 15 ? 1 : 0.4);
          }
        }
      }
      s += (r() - 0.5) * (easy ? 14 : 2.5);
      if (s > bestS) { bestS = s; best = a; }
    }
    return best;
  }

  const api = {
    PIECES, ORDER, SIZES, armyList, mustPlaceFlag, flagTurnsLeft, cellFor, inZone, fwd, isLake: (size, i) => lakeSet[size].has(i),
    boardOf, sideOf, seatAt, teamOf, partnerOf, nSeats,
    newMatch, placeArmy, validLayout, fight, pieceMoves, legalActions, dropSquares, hasAction, act, resign, flagCounts,
    viewFor, randomLayout, smartLayout, chooseAction, rng, shuffle,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CTF = api;
})(typeof self !== 'undefined' ? self : this);
