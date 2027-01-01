// Surprise Slides: rules and the deck maker (no screen code; also runs in Node for the tests).
// Each turn one player gives a talk with a slide show they've never seen. Everyone sees the same slide at the same time.
// Slides move on by themselves every `pace` seconds (the host picks it; 0 = only when the presenter taps), and the
// presenter can go back, go on, pause and change the pace during their talk.
// Scoring (the host picks): 'stars' (everyone else gives 1 to 5 stars after each talk; the best total wins),
// 'fun' (no scores, just 👏 reactions), or 'awards' (at the end everyone votes for Funniest, Best save and more).
// Two styles of slides (the host picks): 'topic' (makeTalk: every slide is about the talk's title, in the order of a real
// presentation, from the hand-written packs in talks-kids.js and talks-grown.js) or 'wild' (makeDeck: anything goes).
// Wild decks: made by the game from a big library (decks-kids.js, decks-grown.js), or 'friends': first everyone secretly
// writes a talk title (and up to 2 slide lines) for someone else, and the game makes the rest of the slides.
(function (root) {
  'use strict';
  const KIDS = root.SS_KIDS || (typeof require !== 'undefined' ? require('./decks-kids.js') : null);
  const GROWN = root.SS_GROWN || (typeof require !== 'undefined' ? require('./decks-grown.js') : null);
  const TALKS = { kids: root.SS_TALKS_KIDS || (typeof require !== 'undefined' ? require('./talks-kids.js') : ''), grown: root.SS_TALKS_GROWN || (typeof require !== 'undefined' ? require('./talks-grown.js') : '') };

  const SLIDES = [5, 8, 12], PACES = [10, 15, 20, 30, 0], RATE_SECS = 30, WRITE_SECS = 120, AWARD_SECS = 60;
  const MAX_TITLE = 60, MAX_LINE = 60, MAX_LINES = 2;
  const AWARDS = [
    ['funny', '😂', 'Funniest talk'], ['sure', '🧐', 'Most convincing'], ['save', '🛟', 'Best save'],
    ['wild', '🤯', 'Wildest idea'], ['story', '📖', 'Best storyteller'], ['drama', '🎭', 'Most dramatic'],
    ['ending', '🎤', 'Best ending'], ['cool', '😎', 'Coolest under pressure'],
  ];
  const VS_HEADS = ['Who wins?', 'The big debate', 'Which is better?', 'Pick a side', 'The showdown', 'Head to head', 'The final battle'];
  const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const clean = (t, max) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const until = (now, secs) => (secs > 0 ? now + secs * 1000 : 0);
  const shuffle = (a, rnd = Math.random) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* ───────── a basic word filter for what friends type (the lists are ROT13, as in Firework Night) ───────── */
  const r13 = (w) => w.replace(/[A-Z]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 52) % 26 + 65));
  const BAD_IN = ['SHPX', 'FUVG', 'PHAG', 'OVGPU', 'AVTTRE', 'AVTTN', 'SNTTBG', 'JUBER', 'FYHG', 'CBEA', 'NFFUBYR', 'CHFFL', 'ERGNEQ', 'ZBGURESH', 'WREXBSS', 'QVPXURNQ', 'OYBJWBO', 'GJNG', 'JNAXRE'].map(r13);
  const BAD_WORD = ['NFF', 'NFFRF', 'QVPX', 'QVPXF', 'PBPX', 'PBPXF', 'SNT', 'SNTF', 'ENCR', 'FRK', 'FRKL', 'CVFF', 'GVGF', 'OBBOF', 'CRAVF', 'IVNTEN', 'IVTANA', 'XVYY', 'XVYYF', 'XXX'].map(r13);
  function textOk(t) {
    const w = String(t || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/0/g, 'O').replace(/1/g, 'I').replace(/3/g, 'E').replace(/4/g, 'A').replace(/5/g, 'S').replace(/7/g, 'T').replace(/@/g, 'A').replace(/\$/g, 'S')
      .replace(/[^A-Z ]+/g, ' ').replace(/ +/g, ' ').trim();
    const joined = w.replace(/ /g, '');
    if (BAD_IN.some((b) => joined.includes(b))) return false;
    const words = w.split(' ');
    for (let i = 0; i < words.length; i++) { if (BAD_WORD.includes(words[i])) return false; if (i && BAD_WORD.includes(words[i - 1] + words[i])) return false; }
    return true;
  }

  /* ───────── the deck maker ───────── */
  // A line like "Why {T} are…" only reads right with a plural topic, and "{T} is…" only with a "stuff" one (coffee).
  const PLURAL = /\{[TX]\}\s+(are|can|can't|never|rule|drool|make|dream|feel|need|eat|live|love|don't|grow|sneeze|want|like|cost|weigh|come|could|should|will|were|have|saved|ate|keep|matter|work|deserve|explain|and)\b/;
  const MASS = /\{[TX]\}\s+is\b/;
  const fits = (line, mass) => (mass ? !PLURAL.test(line) : !MASS.test(line));
  const parseTopic = (t) => (t.endsWith('*') ? { t: t.slice(0, -1), mass: true } : { t, mass: false });

  // rnd: random numbers; used: { '<set>:<pool>': [indexes] } shared by a whole game (so a game never repeats a line
  // while there are others left). seen: lines this device showed in earlier games, to put off for a while.
  function maker(set, rnd = Math.random, used = {}, seen = null) {
    const D = set === 'grown' ? GROWN : KIDS;
    // Grown-up decks borrow from the kids' lists now and then (everything there is fine for grown-ups too).
    const from = (key) => (set === 'grown' && KIDS[key] && rnd() < 0.2 ? ['kids', KIDS] : [set === 'grown' ? 'grown' : 'kids', D]);
    function pick(key, ok = () => true) {
      const [name, src] = from(key), list = src[key], tag = `${name}:${key}`;
      const u = used[tag] || (used[tag] = []);
      const old = seen?.[tag] || [];
      let free = list.map((_, i) => i).filter((i) => !u.includes(i) && ok(list[i]));
      const fresh = free.filter((i) => !old.includes(i));
      if (fresh.length) free = fresh;
      if (!free.length) { used[tag] = []; free = list.map((_, i) => i).filter((i) => ok(list[i])); }
      if (!free.length) return null;
      const i = free[Math.floor(rnd() * free.length)];
      used[tag].push(i);
      return { v: list[i], i, tag };
    }
    return { pick, D };
  }

  function makeDeck({ set = 'kids', slides = 5, rnd = Math.random, used = {}, seen = null, friend = null } = {}) {
    const { pick } = maker(set, rnd, used, seen);
    const shown = [];   // [tag, index] of the topic and title, for "seen" next time
    const tp = pick('topics'); shown.push([tp.tag, tp.i]);
    const T = parseTopic(tp.v);
    let X = parseTopic(pick('topics', (x) => parseTopic(x).t !== T.t).v);
    const num = (after) => {
      if (/^ out of 10/.test(after)) return String(3 + Math.floor(rnd() * 7));
      const n = [3, 7, 12, 42, 99, 100, 365, 1000, 5000, 1000000][Math.floor(rnd() * 10)];
      return n.toLocaleString('en-US');
    };
    const pct = () => String([3, 12, 27, 50, 64, 87, 99, 100, 110, 200][Math.floor(rnd() * 10)]);
    const fill = (s) => cap(s.replace(/\{T\}/g, T.t).replace(/\{X\}/g, X.t).replace(/\{P\}/g, pct)
      .replace(/\{W\}/g, () => WEEKDAYS[Math.floor(rnd() * 7)]).replace(/\{N\}(.*)$/, (m, rest) => num(rest) + rest));
    const ok = (line) => fits(line, T.mass) && (!/\{X\}/.test(line) || fits(line.replace(/\{T\}/g, '').replace(/\{X\}/g, '{T}'), X.mass));
    const get = (key) => { const p = pick(key, ok); return p ? fill(p.v) : ''; };

    let title;
    if (friend?.title) title = friend.title;
    else { const p = pick('titles', ok); shown.push([p.tag, p.i]); title = fill(p.v); }

    const labels = (n) => { const out = []; for (let i = 0; i < n * 3 && out.length < n; i++) { const l = get('labels'); if (l && !out.includes(l)) out.push(l); } return out; };
    const kinds = {
      list: () => ({ k: 'list', h: get('heads'), items: [get('bullets'), get('bullets'), get('bullets')] }),
      steps: () => ({ k: 'steps', h: get('stepHeads'), items: [get('steps'), get('steps'), get('steps')] }),
      big: () => ({ k: 'big', t: get('claims') }),
      quote: () => ({ k: 'quote', q: get('quotes'), who: get('speakers') }),
      pic: () => { const [e, c = ''] = get('pictures').split('~').map((x) => x.trim()); return { k: 'pic', e, c: c ? cap(c) : '' }; },
      bar: () => { const l = labels(3 + Math.floor(rnd() * 3)); const v = l.map(() => 1 + Math.floor(rnd() * 9)); v[Math.floor(rnd() * v.length)] = 10 + Math.floor(rnd() * 3); return { k: 'bar', h: get('charts'), labels: l, values: v }; },
      line: () => {
        const D = set === 'grown' ? GROWN : KIDS, times = D.times[Math.floor(rnd() * D.times.length)];
        let y = 3 + Math.floor(rnd() * 4); const v = times.map(() => { y = Math.max(0, Math.min(10, y + Math.floor(rnd() * 5) - 2)); return y; });
        v[v.length - 1] = rnd() < 0.5 ? 12 : 0;   // the dramatic ending
        return { k: 'line', h: get('charts'), labels: times.slice(), values: v };
      },
      pie: () => {
        const l = labels(3 + Math.floor(rnd() * 2)); let left = 100; const v = l.map((_, i) => { if (i === l.length - 1) return left; const x = Math.max(5, Math.min(left - 5 * (l.length - 1 - i), Math.round(left * (0.25 + rnd() * 0.5)))); left -= x; return x; });
        return { k: 'pie', h: get('charts'), labels: l, values: v };
      },
      vs: () => {
        const a = pick('sides', ok).v, b = pick('sides', (s) => s !== a).v;
        const split = (s) => { const m = /^(\S+)\s+(.*)$/.exec(s); return m ? [m[1], m[2]] : ['', s]; };
        return { k: 'vs', h: VS_HEADS[Math.floor(rnd() * VS_HEADS.length)], a: split(a), b: split(b) };
      },
      venn: () => { const l = labels(3); return { k: 'venn', h: get('heads'), a: l[0] || '', b: l[1] || '', mid: l[2] || '' }; },
    };
    // How often each kind comes up, and how many of the "middle" slides there are.
    const WEIGHT = { list: 4, big: 4, pic: 5, quote: 3, bar: 2, line: 2, pie: 2, vs: 2, venn: 1.5, steps: 0 };
    const mid = Math.max(1, slides - 2);
    const plan = [];
    const charts = ['bar', 'line', 'pie'];
    for (let i = 0; i < mid; i++) {
      if (i === mid - 1 && mid >= 3 && rnd() < 0.6) { plan.push('steps'); continue; }   // "next steps" just before the end
      let total = 0; const opts = Object.entries(WEIGHT).filter(([k]) => {
        if (k === plan[plan.length - 1]) return false;                                      // never the same kind twice in a row
        if (charts.includes(k) && plan.filter((x) => charts.includes(x)).length >= Math.ceil(mid / 3)) return false;
        if (charts.includes(k) && charts.includes(plan[plan.length - 1])) return false;
        return true;
      });
      for (const [, w] of opts) total += w;
      let r = rnd() * total, k = opts[0][0];
      for (const [kk, w] of opts) { r -= w; if (r <= 0) { k = kk; break; } }
      plan.push(k);
    }
    const middle = plan.map((k) => kinds[k]());
    addLines(middle, friend);
    const deck = [{ k: 'title', t: title }, ...middle, { k: 'end', t: get('ends') }];
    return { title, topic: T.t, slides: deck, friend: friend ? friend.by : null, shown };
  }

  // A friend's own slide lines go in the middle, in big letters.
  function addLines(middle, friend) {
    const lines = (friend?.lines || []).filter(Boolean).slice(0, MAX_LINES);
    lines.forEach((t, j) => { const at = Math.min(middle.length - 1, Math.floor(((j + 1) * middle.length) / (lines.length + 1))); middle[at] = { k: 'big', t, friend: true }; });
  }

  /* ───────── 🎯 stay on topic: one pack of slides for each topic ───────── */
  const MARKS = { T: 'titles', '+': 'facts', '-': 'woes', '>': 'steps', '!': 'claims', '"': 'quotes', '@': 'pics', '=': 'vs', '%': 'charts', '^': 'up', v: 'down', '&': 'venn', '.': 'ends' };
  const packs = {};
  // Reads talks-*.js: packs[0] is the "*" one, whose lines fit any title.
  function talkPacks(set) {
    if (packs[set]) return packs[set];
    const out = [];
    for (const raw of TALKS[set].split('\n')) {
      const l = raw.trim(); if (!l) continue;
      if (l.startsWith('# ')) { out.push(Object.assign({ topic: parseTopic(l.slice(2)).t || '*' }, Object.fromEntries(Object.values(MARKS).map((k) => [k, []])))); continue; }
      const k = MARKS[l[0]];
      if (!k || l[1] !== ' ') throw new Error('Unknown line in talks-' + set + '.js: ' + l);
      out[out.length - 1][k].push(l.slice(2).trim());
    }
    return (packs[set] = out);
  }
  const TALK_HEADS = {
    facts: ['What we know so far', 'The basics', 'Some background', 'Just the facts', 'Let me explain', 'What my research shows', 'Before we go on', 'A few things to know'],
    woes: ['The problem', 'What went wrong', 'Serious concerns', 'And then this happened', 'The hard truth', 'Why I had to speak up'],
    steps: ['My plan', 'What to do about it', 'How it works', 'The solution', 'Step by step', 'What you can do at home'],
  };
  const TALK_TOPIC_HEADS = { facts: ['{T}: the facts', 'The truth about {T}', 'All about {T}'], woes: ['{T}: the dark side', 'The trouble with {T}'], steps: ['{T}: a how-to guide'] };
  // The order of a real presentation: open, explain, show the problem, prove it, call a witness, argue, and end with a plan.
  // Each place lists the kinds of slide that can go there.
  const TALK_PLAN = {
    5: [['facts', 'woes', 'pic'], ['chart', 'line', 'quote', 'vs', 'venn'], ['steps', 'steps', 'big']],
    8: [['big', 'pic'], ['facts'], ['chart', 'line'], ['quote', 'pic', 'vs'], ['woes'], ['steps']],
    12: [['big', 'pic'], ['facts'], ['chart', 'venn'], ['woes'], ['quote', 'pic'], ['line', 'chart'], ['vs', 'big'], ['facts', 'woes'], ['quote', 'big', 'pic'], ['steps']],
  };
  // A friend's title about something we have a pack for ("Why my cat is the boss") gets that pack.
  function packFor(set, title) {
    const words = ' ' + String(title).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
    const key = (t) => t.toLowerCase().replace(/^the /, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/s$/, '');
    return talkPacks(set).findIndex((p, i) => i > 0 && ['', 's', 'es'].some((e) => words.includes(` ${key(p.topic)}${e} `)));
  }

  function makeTalk({ set = 'kids', slides = 5, rnd = Math.random, used = {}, seen = null, friend = null } = {}) {
    if (set !== 'grown') set = 'kids';
    const all = talkPacks(set), shown = [];
    // One of a list's places that this game hasn't used (and this device hasn't seen lately), while there are some.
    function choose(tag, n, from = 0) {
      const u = used[tag] || (used[tag] = []), old = seen?.[tag] || [];
      const every = Array.from({ length: n - from }, (_, i) => i + from);
      let free = every.filter((i) => !u.includes(i));
      if (!free.length) { u.length = 0; free = every; }
      const fresh = free.filter((i) => !old.includes(i));
      if (fresh.length) free = fresh;
      const i = free[Math.floor(rnd() * free.length)];
      u.push(i); return i;
    }
    let at = friend?.title ? packFor(set, friend.title) : -1;
    if (at < 0) at = friend?.title ? 0 : choose(`${set}:talks`, all.length, 1);
    if (at > 0) shown.push([`${set}:talks`, at]);
    const P = all[at], here = {};   // here: what this talk has used, so nothing comes twice in one talk
    const take = (k) => {
      const left = P[k].map((_, i) => i).filter((i) => !(here[k] || []).includes(i));
      if (!left.length) return null;
      const u = at ? [] : used[`${set}:any:${k}`] || (used[`${set}:any:${k}`] = []);   // the "*" pack is shared by many talks
      let free = left.filter((i) => !u.includes(i)); if (!free.length) { u.length = 0; free = left; }
      const i = free[Math.floor(rnd() * free.length)];
      (here[k] || (here[k] = [])).push(i); u.push(i);
      return P[k][i];
    };
    const title = friend?.title || cap(take('titles'));
    const headsUsed = [];
    const head = (k) => {
      const list = [...TALK_HEADS[k], ...(k === 'woes' && headsUsed.length ? ['It gets worse', 'And that’s not all'] : []), ...(at ? TALK_TOPIC_HEADS[k] : [])].filter((h) => !headsUsed.includes(h));
      const h = list[Math.floor(rnd() * list.length)]; headsUsed.push(h);
      return cap(h.replace('{T}', P.topic));
    };
    const split = (s, by) => s.split(by).map((x) => x.trim());
    const side = (s) => { const m = /^(\S+)\s+(.*)$/.exec(s); return [m[1], m[2]]; };
    // Three lines: a topic's come in the order they were written (1 to 3, or 4 to 6), so a joke stays with its setup.
    const some = (k) => {
      if (!at) { const out = [take(k), take(k), take(k)]; return out.every(Boolean) ? out : null; }
      const left = [0, 3].filter((i) => !(here[k] || []).includes(i)); if (!left.length) return null;
      const i = here[k] || slides === 12 ? left[0] : left[Math.floor(rnd() * left.length)];
      (here[k] || (here[k] = [])).push(i);
      return P[k].slice(i, i + 3);
    };
    const R = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    const make = {
      facts: () => { const items = some('facts'); return items && { k: 'list', h: head('facts'), items }; },
      woes: () => { const items = some('woes'); return items && { k: 'list', h: head('woes'), items }; },
      steps: () => {   // all 4 of a topic's; 3 of the "*" pack's, always with the last one (the joke)
        const st = P.steps, skip = at ? [] : shuffle(st.map((_, i) => i).slice(0, -1), rnd).slice(0, st.length - 3);
        return { k: 'steps', h: head('steps'), items: st.filter((_, i) => !skip.includes(i)) };
      },
      big: () => { const t = take('claims'); return t && { k: 'big', t }; },
      quote: () => { const l = take('quotes'); if (!l) return null; const [q, who] = split(l, '~'); return { k: 'quote', q, who }; },
      pic: () => { const l = take('pics'); if (!l) return null; const [e, c] = split(l, '~'); return { k: 'pic', e, c }; },
      vs: () => { const l = take('vs'); if (!l) return null; const [h, ab] = split(l, '~'), [a, b] = split(ab, '|'); return { k: 'vs', h, a: side(a), b: side(b) }; },
      venn: () => { const l = take('venn'); if (!l) return null; const [h, a, b, mid] = split(l, '|'); return { k: 'venn', h, a, b, mid }; },
      chart: () => {
        const l = take('charts'); if (!l) return null;
        const [h, ...labels] = split(l, '|');
        if (rnd() < 0.5 && labels.every((x) => x.length <= 20)) return { k: 'bar', h, labels, values: labels.map((_, i) => (i === labels.length - 1 ? R(10, 12) : R(1, 7))) };
        const v = labels.slice(0, -1).map(() => R(5, 18)); return { k: 'pie', h, labels, values: [...v, 100 - v.reduce((a, b) => a + b, 0)] };
      },
      line: () => {
        const down = P.up.length ? 0 : 1, l = take(down ? 'down' : 'up'); if (!l) return null;
        const [h, ...labels] = split(l, '|'), n = labels.length;
        const v = labels.map((_, i) => Math.round((i / (n - 1)) ** 1.6 * 10) + R(0, 1)); v[n - 1] = 12;
        return { k: 'line', h, labels, values: down ? v.map((x) => 12 - x) : v };
      },
    };
    const middle = [];
    for (const kinds of TALK_PLAN[slides] || TALK_PLAN[5]) {
      let s = null;
      for (const k of shuffle(kinds.slice(), rnd)) {
        if ((middle[middle.length - 1]?.k) === (['facts', 'woes'].includes(k) ? 'list' : k)) continue;   // never the same kind twice in a row
        if ((s = make[k]())) break;
      }
      middle.push(s || { k: 'big', t: take('claims') });
    }
    addLines(middle, friend);
    return { title, topic: P.topic, style: 'topic', slides: [{ k: 'title', t: title }, ...middle, { k: 'end', t: take('ends') }], friend: friend ? friend.by : null, shown };
  }

  /* ───────── the game ───────── */
  // players: [{ name }]; cfg: { slides, pace, score, deck, style, source, laps }
  function newGame({ players, cfg, rnd = Math.random }) {
    if (!players || players.length < 2) throw new Error('Need at least 2 players.');
    const c = { slides: 5, pace: 20, score: 'stars', deck: 'kids', style: 'topic', source: 'game', laps: 1, ...cfg };
    if (!SLIDES.includes(+c.slides)) c.slides = 5; else c.slides = +c.slides;
    if (!PACES.includes(+c.pace)) c.pace = 20; else c.pace = +c.pace;
    if (!['stars', 'fun', 'awards'].includes(c.score)) c.score = 'stars';
    if (c.deck !== 'grown') c.deck = 'kids';
    if (c.style !== 'wild') c.style = 'topic';
    if (c.source !== 'friends') c.source = 'game';
    c.laps = [1, 2].includes(+c.laps) ? +c.laps : 1;
    const n = players.length;
    const awards = shuffle(AWARDS.map((a) => a[0]), rnd).slice(0, n <= 2 ? 3 : 4);
    return {
      id: newId(), startedAt: Date.now(), cfg: c,
      players: players.map((p) => ({ ...p })),
      order: [], queue: [],                  // the presenters' order, and every talk in the game (order × laps)
      total: 0, turn: -1, phase: 'lobby',
      presenter: null, deck: null, slide: 0, at: 0, paused: false, left: 0, pace: c.pace,
      ratings: {}, claps: 0, endsAt: 0,
      assign: {}, written: {},
      talks: [], scores: Array(n).fill(0), awards, avotes: {}, aresults: null,
      used: {}, winners: [], friendUsed: [],
    };
  }
  // Sets the order once the players are known (and again after the host changes who's in).
  function setOrder(S, rnd = Math.random) {
    S.order = shuffle(S.players.map((_, k) => k), rnd);
    S.queue = []; for (let l = 0; l < S.cfg.laps; l++) S.queue.push(...S.order);
    S.total = S.queue.length;
  }
  // 🙋 Someone joined in the middle: their talks go at the end.
  function addPlayer(S, p) {
    S.players.push({ ...p }); const k = S.players.length - 1;
    S.scores.push(0); S.order.push(k);
    for (let l = 0; l < S.cfg.laps; l++) S.queue.push(k);
    S.total = S.queue.length;
    return k;
  }

  const active = (S, away = []) => S.players.map((_, k) => k).filter((k) => !away.includes(k) && !S.players[k].out);

  // Start: with friends' titles, everyone writes first (for the next person in the mixed-up order).
  function start(S, now = Date.now(), rnd = Math.random, seen = null) {
    if (!S.queue.length) setOrder(S, rnd);
    if (S.cfg.source === 'friends') {
      const o = S.order;
      S.assign = {}; o.forEach((k, i) => { S.assign[k] = o[(i + 1) % o.length]; });
      S.written = {}; S.phase = 'write'; S.endsAt = until(now, WRITE_SECS);
      return;
    }
    nextTurn(S, now, rnd, seen);
  }
  // A friend's title and lines for the person they were given. Returns an error message, or null.
  function write(S, seat, { title, lines } = {}) {
    if (S.phase !== 'write') return 'Writing is over.';
    if (S.assign[seat] == null) return 'You aren’t in this game.';
    const t = clean(title, MAX_TITLE), ls = (Array.isArray(lines) ? lines : []).map((x) => clean(x, MAX_LINE)).filter(Boolean).slice(0, MAX_LINES);
    if (!t) return 'Write a title first.';
    if (![t, ...ls].every(textOk)) return 'Please pick other words.';
    S.written[S.assign[seat]] = { by: seat, title: t, lines: ls };
    return null;
  }
  const allWritten = (S, away = []) => S.phase === 'write' && active(S, away).filter((k) => S.assign[k] != null).every((k) => S.written[S.assign[k]] || S.players[S.assign[k]]?.out);

  // The next talk: the next person in the mixed-up order (players who were taken out are skipped).
  function nextTurn(S, now = Date.now(), rnd = Math.random, seen = null) {
    for (;;) {
      S.turn++;
      const k = S.queue[S.turn];
      if (S.players[k]?.out && S.turn + 1 < S.total) { S.talks.push({ seat: k, name: S.players[k].name, skipped: true }); continue; }
      S.presenter = k; break;
    }
    // a friend's title is for the presenter's first talk
    const friend = !S.friendUsed.includes(S.presenter) ? S.written[S.presenter] || null : null;
    if (friend) S.friendUsed.push(S.presenter);
    S.deck = (S.cfg.style === 'wild' ? makeDeck : makeTalk)({ set: S.cfg.deck, slides: S.cfg.slides, rnd, used: S.used, seen, friend });
    S.phase = 'ready'; S.slide = 0; S.at = 0; S.paused = false; S.left = 0; S.pace = S.cfg.pace;
    S.ratings = {}; S.claps = 0; S.endsAt = 0;
  }

  // The presenter (or host) starts the talk: the first slide shows for everyone.
  function startTalk(S, now = Date.now()) {
    if (S.phase !== 'ready') return 'Not now.';
    S.phase = 'talk'; S.slide = 0; S.at = now; S.paused = false; S.left = 0;
    return null;
  }
  const slideMs = (S) => S.pace * 1000;
  // How long the slide on screen has left, in ms (null when slides only move on a tap or the presenter paused).
  function slideLeft(S, now = Date.now()) {
    if (S.phase !== 'talk' || !S.pace) return null;
    if (S.paused) return S.left;
    return Math.max(0, S.at + slideMs(S) - now);
  }
  const lastSlide = (S) => S.slide >= S.deck.slides.length - 1;
  // ◀️ / ▶️: d = -1 or +1. Going on from the last slide ends the talk.
  function nav(S, d, now = Date.now()) {
    if (S.phase !== 'talk') return 'Not now.';
    if (d > 0 && lastSlide(S)) { endTalk(S, now); return null; }
    S.slide = Math.max(0, Math.min(S.deck.slides.length - 1, S.slide + (d > 0 ? 1 : -1)));
    S.at = now; if (S.paused) S.left = slideMs(S);
    return null;
  }
  // The presenter changes how long each slide stays (0 = only when they tap ▶️). The slide on screen starts over.
  function setPace(S, secs, now = Date.now()) {
    if (S.phase !== 'talk' && S.phase !== 'ready') return 'Not now.';
    const p = Math.floor(+secs);
    if (!PACES.includes(p)) return 'Pick one of the speeds.';
    S.pace = p; S.at = now; S.paused = false; S.left = 0;
    return null;
  }
  // ⏸️ / ▶️ the slides moving on by themselves.
  function setPaused(S, on, now = Date.now()) {
    if (S.phase !== 'talk' || !S.pace) return 'Not now.';
    if (on && !S.paused) { S.left = Math.max(1000, S.at + slideMs(S) - now); S.paused = true; }
    else if (!on && S.paused) { S.at = now - (slideMs(S) - S.left); S.paused = false; S.left = 0; }
    return null;
  }
  // The host's clock: slides move on by themselves. Returns true if something changed.
  function tick(S, now = Date.now()) {
    if (S.phase !== 'talk' || !S.pace || S.paused) return false;
    if (now < S.at + slideMs(S)) return false;
    if (lastSlide(S)) endTalk(S, now); else { S.slide++; S.at = now; }
    return true;
  }

  function endTalk(S, now = Date.now()) {
    if (S.phase !== 'talk' && S.phase !== 'ready') return;
    if (S.cfg.score === 'stars' && active(S).some((k) => k !== S.presenter)) { S.phase = 'rate'; S.ratings = {}; S.endsAt = until(now, RATE_SECS); return; }
    record(S);
  }
  const raters = (S, away = []) => active(S, away).filter((k) => k !== S.presenter);
  function rate(S, seat, stars) {
    if (S.phase !== 'rate') return 'Rating is closed.';
    if (seat === S.presenter) return 'You can’t rate your own talk.';
    if (!S.players[seat] || S.players[seat].out) return 'You aren’t in this game.';
    if (stars == null) { delete S.ratings[seat]; return null; }
    const s = Math.floor(+stars);
    if (!(s >= 1 && s <= 5)) return 'Pick 1 to 5 stars.';
    S.ratings[seat] = s;
    return null;
  }
  const allRated = (S, away = []) => S.phase === 'rate' && raters(S, away).every((k) => S.ratings[k] != null);
  function closeRating(S) { if (S.phase === 'rate') record(S); }
  // The talk is over: keep it for the end, and add the presenter's stars.
  function record(S, skipped = false) {
    const r = Object.values(S.ratings), counts = [0, 0, 0, 0, 0];
    r.forEach((s) => { counts[s - 1]++; });
    const avg = r.length ? Math.round((10 * r.reduce((a, b) => a + b, 0)) / r.length) / 10 : null;
    const k = S.presenter;
    if (S.cfg.score === 'stars' && avg != null) S.scores[k] = Math.round(10 * (S.scores[k] + avg)) / 10;
    S.talks.push({ seat: k, name: S.players[k].name, title: S.deck.title, by: S.deck.friend, avg, n: r.length, counts, claps: S.claps, skipped: skipped || undefined });
    S.phase = 'after'; S.endsAt = 0;
  }
  // The host skips a turn (the presenter left or is stuck).
  function skipTurn(S) {
    if (!['ready', 'talk', 'rate'].includes(S.phase)) return 'Not now.';
    if (S.phase === 'rate') { record(S); return null; }
    S.ratings = {}; record(S, S.phase === 'ready');
    return null;
  }
  function addTime(S, ms, now = Date.now()) {
    if (!['rate', 'write', 'awards'].includes(S.phase)) return 'Nothing to wait for now.';
    if (!S.endsAt) return 'There’s no time limit.';
    S.endsAt = Math.max(S.endsAt, now) + ms;
    return null;
  }

  const isLast = (S) => S.turn + 1 >= S.total;
  // From 'after': the next talk, the awards, or the end. From 'write': start the first talk.
  function next(S, now = Date.now(), rnd = Math.random, seen = null) {
    if (S.phase === 'write') { nextTurn(S, now, rnd, seen); return null; }
    if (S.phase === 'awards') { closeAwards(S); return null; }
    if (S.phase !== 'after') return 'Not yet.';
    if (!isLast(S)) { nextTurn(S, now, rnd, seen); return null; }
    if (S.cfg.score === 'awards' && S.talks.some((t) => !t.skipped)) { S.phase = 'awards'; S.avotes = {}; S.endsAt = until(now, AWARD_SECS); return null; }
    finish(S);
    return null;
  }
  // Who can get an award: players who gave a talk.
  const nominees = (S) => [...new Set(S.talks.filter((t) => !t.skipped).map((t) => t.seat))];
  function voteAward(S, seat, award, target) {
    if (S.phase !== 'awards') return 'Voting is over.';
    if (!S.players[seat] || S.players[seat].out) return 'You aren’t in this game.';
    if (!S.awards.includes(award)) return 'Pick one of the awards.';
    const n = nominees(S);
    if (target == null) { if (S.avotes[seat]) delete S.avotes[seat][award]; return null; }
    const t = Math.floor(+target);
    if (!n.includes(t)) return 'Pick someone who gave a talk.';
    if (t === seat && n.length > 1) return 'Vote for someone else.';
    (S.avotes[seat] || (S.avotes[seat] = {}))[award] = t;
    return null;
  }
  const allAwarded = (S, away = []) => S.phase === 'awards' && active(S, away).every((k) => S.awards.every((a) => S.avotes[k]?.[a] != null || (nominees(S).length === 1 && nominees(S)[0] === k)));
  function closeAwards(S) {
    if (S.phase !== 'awards') return;
    const res = {};
    for (const a of S.awards) {
      const c = {};
      for (const v of Object.values(S.avotes)) if (v[a] != null) c[v[a]] = (c[v[a]] || 0) + 1;
      const top = Math.max(0, ...Object.values(c));
      res[a] = { counts: c, winners: top ? Object.keys(c).filter((k) => c[k] === top).map(Number) : [] };
    }
    S.aresults = res;
    S.scores = S.players.map((_, k) => S.awards.filter((a) => res[a].winners.includes(k)).length);
    finish(S);
  }
  function finish(S) {
    S.phase = 'over'; S.endsAt = 0; S.endedAt = Date.now();
    const can = active(S);
    if (S.cfg.score === 'fun') { S.winners = []; return; }
    const top = Math.max(...can.map((k) => S.scores[k]));
    S.winners = top > 0 ? can.filter((k) => S.scores[k] === top) : [];
  }

  const places = (S) => S.scores.map((s) => 1 + S.scores.filter((x) => x > s).length);
  const award = (key) => AWARDS.find((a) => a[0] === key) || [key, '🏅', key];

  // How many different decks the library can make (for the tests and the README).
  function librarySize() {
    const out = {};
    for (const [name, D] of [['kids', KIDS], ['grown', GROWN]]) {
      const lines = Object.entries(D).filter(([k]) => k !== 'times').reduce((n, [, v]) => n + v.length, 0);
      const titles = D.titles.reduce((n, t) => n + (/\{T\}/.test(t) ? D.topics.filter((x) => fits(t, parseTopic(x).mass)).length : 1), 0);
      out[name] = { lines, titles };
    }
    return out;
  }

  const api = {
    makeDeck, makeTalk, talkPacks, newGame, setOrder, addPlayer, start, write, allWritten, nextTurn, startTalk, slideLeft, nav, setPace, setPaused, tick, endTalk,
    rate, allRated, raters, closeRating, skipTurn, addTime, next, isLast, voteAward, allAwarded, closeAwards, nominees,
    places, award, active, textOk, librarySize, clean,
    SLIDES, PACES, AWARDS, RATE_SECS, WRITE_SECS, AWARD_SECS, MAX_TITLE, MAX_LINE, MAX_LINES,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SlidesEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
