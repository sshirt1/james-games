// Germ Patrol rules: a cooperative game. Everyone is on the same team, trying to find 4 cures before the
// germs spread too far. No screen code here, so it runs in the browser (game.js) and in Node (test/).
//
// A turn: 4 actions, then draw 2 cards (a 💥 Germ Burst card makes things worse), then germs spread.
// The team wins the moment all 4 cures are found. The team loses if there are 8 Germ Pops, a color of
// germs runs out, or the card deck runs out.
import { LANDS, PLACES, ROADS, HQ } from './map.js';

export { LANDS, PLACES, ROADS, HQ };
export const N = PLACES.length;          // 48 places
export const COLORS = 4;
export const GERMS_EACH = 24;            // germs of each color in the box
export const MAX_POPS = 8;
export const MAX_LABS = 6;
export const HAND_LIMIT = 7;
export const ACTIONS = 4;
export const RATES = [2, 2, 2, 3, 3, 4, 4]; // germ cards drawn each turn, going up with every Germ Burst
export const LEVELS = { easy: 4, medium: 5, hard: 6 }; // Germ Burst cards in the deck
export const DEAL = { 2: 4, 3: 3, 4: 2 };  // cards each at the start

export const NEXT = Array.from({ length: N }, () => []);
for (const [a, b] of ROADS) { NEXT[a].push(b); NEXT[b].push(a); }

// Cards: 0–47 are places, 60+ are special cards, 90+ are Germ Burst cards.
export const EVENT0 = 60, BURST0 = 90;
export const EVENTS = [
  { id: 60, ico: '🚁', name: 'Helicopter', what: 'Fly anyone to any place.' },
  { id: 61, ico: '😴', name: 'Sleepy Germs', what: 'Germs don’t spread at the end of this turn.' },
  { id: 62, ico: '🏗️', name: 'Free Lab', what: 'Build a lab anywhere, for free.' },
  { id: 63, ico: '🗑️', name: 'Germ Trash', what: 'Throw one used germ card away for good.' },
];
export const isPlace = (c) => c >= 0 && c < N;
export const isEvent = (c) => c >= EVENT0 && c < EVENT0 + EVENTS.length;
export const isBurst = (c) => c >= BURST0;
export const eventOf = (c) => EVENTS[c - EVENT0];
export const landOf = (c) => PLACES[c][1];
export const placeName = (c) => PLACES[c][0];
export function cardName(c) {
  if (isPlace(c)) return placeName(c);
  if (isEvent(c)) return eventOf(c).name;
  return 'Germ Burst';
}

export const ROLES = {
  scrubber: { ico: '🧽', name: 'Scrubber', color: '#f783ac', what: 'Cleans ALL germs of one color in one action. Once a cure is found, those germs vanish wherever the Scrubber goes (and can’t come back there).' },
  brainiac: { ico: '🧠', name: 'Brainiac', color: '#ffffff', what: 'Needs only 4 cards of a color to find a cure (everyone else needs 5).' },
  messenger: { ico: '📬', name: 'Messenger', color: '#a9e34b', what: 'Can give ANY place card to a teammate in the same place, not only the card of that place.' },
  builder: { ico: '🔨', name: 'Builder', color: '#ffd43b', what: 'Builds labs without a card. Once a turn, at a lab, can throw away any place card to go anywhere.' },
  driver: { ico: '🚌', name: 'Driver', color: '#74c0fc', what: 'Can move teammates’ pawns with their own actions, and can move any pawn to a place where another pawn is.' },
  guard: { ico: '🛡️', name: 'Guard', color: '#ced4da', what: 'No new germs can land where the Guard is, or in the places next door.' },
};
export const ROLE_IDS = Object.keys(ROLES);

// ───────── random numbers (seeded, so a game can be replayed in tests)
function rng(S) {
  // mulberry32 on S.seed
  let t = (S.seed = (S.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(S, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng(S) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

// ───────── a new game
// people: [{ name, userId }], 2 to 4. opts: { level: 'easy' | 'medium' | 'hard', roles?: [...] }
export function newGame(people, opts = {}) {
  const level = LEVELS[opts.level] ? opts.level : 'easy';
  const S = {
    v: 1, id: uid(), startedAt: Date.now(), seed: opts.seed ?? Math.floor(Math.random() * 2 ** 31),
    level, bursts: LEVELS[level],
    players: [], cur: 0, actionsLeft: ACTIONS, turn: 1,
    phase: 'act',        // 'act' | 'discard' (someone has more than 7 cards) | 'won' | 'lost'
    discardSeat: null, resume: null,  // who must throw cards away, and what happens after ('act' | 'spread')
    germs: Array.from({ length: N }, () => [0, 0, 0, 0]),
    supply: Array(COLORS).fill(GERMS_EACH),
    cured: Array(COLORS).fill(0),    // 0 = not yet, 1 = cured, 2 = cured and every germ gone (wiped out)
    labs: [HQ], pops: 0, rateIdx: 0, sleepy: false, builderJumped: false,
    deck: [], discard: [], germDeck: [], germDiscard: [],
    news: [],            // what happened at the end of the last turn: [{ kind, ... }] for the screen
    newsId: 0, hot: [],  // places that just got germs (they glow on the map)
    log: [], result: null,
  };
  const roles = opts.roles && opts.roles.length >= people.length ? opts.roles.slice() : shuffle(S, ROLE_IDS.slice());
  S.players = people.map((p, k) => ({
    name: String(p.name || 'Player').slice(0, 16), userId: p.userId || null, role: roles[k], at: HQ, hand: [],
    stats: { cleaned: 0, cures: 0, labs: 0, gave: 0 },
  }));
  // germs to start: 3 places get 3 germs, 3 get 2, 3 get 1
  S.germDeck = shuffle(S, Array.from({ length: N }, (_, i) => i));
  for (const n of [3, 3, 3, 2, 2, 2, 1, 1, 1]) {
    const c = S.germDeck.pop();
    S.germDiscard.push(c);
    addGerms(S, c, landOf(c), n, null, true);
  }
  S.hot = S.germDiscard.slice();
  // the player deck: deal, then shuffle a Germ Burst into each of S.bursts piles
  const cards = shuffle(S, [...Array.from({ length: N }, (_, i) => i), ...EVENTS.map((e) => e.id)]);
  const each = DEAL[people.length] || 2;
  for (const p of S.players) p.hand = cards.splice(0, each);
  const piles = Array.from({ length: S.bursts }, () => []);
  cards.forEach((c, i) => piles[i % S.bursts].push(c));
  // the deck is drawn from the END of the array, so the first piles are the bottom ones
  piles.reverse();
  S.deck = piles.flatMap((pile, i) => shuffle(S, [...pile, BURST0 + i]));
  S.cur = 0;
  log(S, `🦠 The germs are out! Find all 4 cures to win.`);
  return S;
}

export const rate = (S) => RATES[Math.min(S.rateIdx, RATES.length - 1)];
export const role = (S, k) => S.players[k].role;
const guardAt = (S) => S.players.findIndex((p) => p.role === 'guard');
const scrubberAt = (S) => S.players.findIndex((p) => p.role === 'scrubber');
function log(S, t) { S.log.push(t); if (S.log.length > 200) S.log.splice(0, S.log.length - 200); }

// Is this place protected from new germs of color col?
function blocked(S, place, col) {
  const g = guardAt(S);
  if (g >= 0) { const at = S.players[g].at; if (at === place || NEXT[at].includes(place)) return 'guard'; }
  const s = scrubberAt(S);
  if (s >= 0 && S.cured[col] && S.players[s].at === place) return 'scrubber';
  return '';
}

// Put n germs of color col on a place. A 4th germ makes the place POP: it spreads one germ of that color
// to every place next door instead (each place pops only once per chain). Returns false if the game is lost.
function addGerms(S, place, col, n, popped, setup) {
  if (S.phase === 'lost') return false;
  if (S.cured[col] === 2) return true;                 // wiped out: no more of this color
  if (!setup && blocked(S, place, col)) return true;
  popped = popped || new Set();
  const room = 3 - S.germs[place][col];
  const put = Math.min(n, room);
  for (let i = 0; i < put; i++) {
    if (S.supply[col] <= 0) { lose(S, 'germs', col); return false; }
    S.supply[col]--; S.germs[place][col]++;
  }
  if (!S.hot.includes(place)) S.hot.push(place);
  if (n > room && !popped.has(place)) {
    popped.add(place);
    S.pops++;
    S.news.push({ kind: 'pop', place, col });
    log(S, `💥 POP! ${placeName(place)} had too many germs. They spread next door.`);
    if (S.pops >= MAX_POPS) { lose(S, 'pops'); return false; }
    for (const nb of NEXT[place]) if (!popped.has(nb)) { if (!addGerms(S, nb, col, 1, popped)) return false; }
  }
  return true;
}
function lose(S, why, col) {
  if (S.phase === 'lost' || S.phase === 'won') return;
  S.phase = 'lost';
  S.result = { won: false, why, col: col ?? null, turn: S.turn };
  log(S, { pops: '😱 8 Germ Pops! The germs won this time.', germs: `😱 We ran out of ${LANDS[col]?.germ}! The germs won this time.`, deck: '😱 The deck ran out of cards! The germs won this time.' }[why]);
}
function checkWin(S) {
  if (S.cured.every((c) => c > 0) && S.phase !== 'lost') {
    S.phase = 'won';
    S.result = { won: true, turn: S.turn };
    log(S, '🎉 All 4 cures found! The Germ Patrol saved the world!');
  }
}
// A cured color with no germs left on the map is wiped out for good.
function checkWiped(S) {
  for (let c = 0; c < COLORS; c++) {
    if (S.cured[c] === 1 && S.supply[c] === GERMS_EACH) { S.cured[c] = 2; log(S, `✨ The ${LANDS[c].germ} are wiped out! No more of them can appear.`); }
  }
}
function removeGerms(S, place, col, n) {
  const k = Math.min(n, S.germs[place][col]);
  S.germs[place][col] -= k; S.supply[col] += k;
  return k;
}
// The Scrubber cleans cured colors just by being there.
function scrubberSweep(S) {
  const s = scrubberAt(S);
  if (s < 0) return;
  const at = S.players[s].at;
  for (let c = 0; c < COLORS; c++) if (S.cured[c] && S.germs[at][c]) { S.players[s].stats.cleaned += removeGerms(S, at, c, 3); }
  checkWiped(S);
}

// ───────── distances, for "walk there in 2 steps"
export function path(from, to) {
  if (from === to) return [from];
  const prev = new Array(N).fill(-1); prev[from] = from;
  const q = [from];
  while (q.length) {
    const x = q.shift();
    for (const y of NEXT[x]) if (prev[y] < 0) { prev[y] = x; if (y === to) { const p = [to]; let z = to; while (z !== from) { z = prev[z]; p.unshift(z); } return p; } q.push(y); }
  }
  return null;
}

// ───────── what the current player can do
// Ways to move pawn `pawn` (moved by the current player `me`) to place `to`. Each: { how, cost, card }
export function moveOptions(S, me, pawn, to) {
  const out = [];
  if (S.phase !== 'act' || S.cur !== me) return out;
  const P = S.players[me], from = S.players[pawn].at;
  if (from === to) return out;
  if (pawn !== me && P.role !== 'driver') return out;
  const left = S.actionsLeft;
  const pth = path(from, to);
  if (pth && pth.length - 1 <= left) out.push({ how: 'walk', cost: pth.length - 1 });
  if (S.labs.includes(from) && S.labs.includes(to)) out.push({ how: 'hop', cost: 1 });
  if (P.hand.includes(to)) out.push({ how: 'fly', cost: 1, card: to });
  if (P.hand.includes(from)) out.push({ how: 'jump', cost: 1, card: from });
  if (P.role === 'driver' && S.players.some((q, j) => j !== pawn && q.at === to)) out.push({ how: 'meet', cost: 1 });
  if (P.role === 'builder' && pawn === me && S.labs.includes(from) && !S.builderJumped && P.hand.some(isPlace)) out.push({ how: 'builderJump', cost: 1 });
  return out.filter((o) => o.cost <= left);
}
export const canBuild = (S, me) => {
  const P = S.players[me];
  return S.phase === 'act' && S.cur === me && !S.labs.includes(P.at) && (P.role === 'builder' || P.hand.includes(P.at));
};
export const cleanColors = (S, me) => (S.phase === 'act' && S.cur === me ? [0, 1, 2, 3].filter((c) => S.germs[S.players[me].at][c] > 0) : []);
export const cureNeed = (S, k) => (S.players[k].role === 'brainiac' ? 4 : 5);
export function cureColors(S, me) {
  const P = S.players[me];
  if (S.phase !== 'act' || S.cur !== me || !S.labs.includes(P.at)) return [];
  return [0, 1, 2, 3].filter((c) => !S.cured[c] && P.hand.filter((x) => isPlace(x) && landOf(x) === c).length >= cureNeed(S, me));
}
// Card swaps the current player can do: [{ from, to, card }]
export function shareOptions(S, me) {
  const out = [];
  if (S.phase !== 'act' || S.cur !== me) return out;
  const at = S.players[me].at;
  S.players.forEach((q, j) => {
    if (j === me || q.at !== at) return;
    // give: my card of this place, or any place card if I'm the Messenger
    for (const c of S.players[me].hand) if (isPlace(c) && (c === at || S.players[me].role === 'messenger')) out.push({ from: me, to: j, card: c });
    // take: their card of this place, or any place card if they're the Messenger
    for (const c of q.hand) if (isPlace(c) && (c === at || q.role === 'messenger')) out.push({ from: j, to: me, card: c });
  });
  return out;
}

// ───────── doing things
// seat: who is asking. a: { t, ... }. Returns an error message, or null when it worked.
export function apply(S, seat, a) {
  if (!a || typeof a !== 'object') return 'Bad move.';
  if (S.phase === 'won' || S.phase === 'lost') return 'The game is over.';
  if (a.t === 'discard') return discardCards(S, seat, a.cards);
  if (a.t === 'event') return playEvent(S, seat, a);
  if (S.phase !== 'act') return S.phase === 'discard' ? `${S.players[S.discardSeat].name} has to throw away cards first.` : 'Not now.';
  if (seat !== S.cur) return `It’s ${S.players[S.cur].name}’s turn.`;
  const P = S.players[seat];
  let err = null;
  switch (a.t) {
    case 'move': err = doMove(S, seat, a); break;
    case 'build': err = doBuild(S, seat, a); break;
    case 'clean': err = doClean(S, seat, a); break;
    case 'share': err = doShare(S, seat, a); break;
    case 'cure': err = doCure(S, seat, a); break;
    case 'end': S.actionsLeft = 0; log(S, `⏭️ ${P.name} ended the turn.`); break;
    default: return 'Unknown move.';
  }
  if (err) return err;
  afterAction(S);
  return null;
}

function doMove(S, me, a) {
  const pawn = Number.isInteger(a.pawn) ? a.pawn : me, to = a.to;
  if (!S.players[pawn] || !(to >= 0 && to < N)) return 'Bad move.';
  const opt = moveOptions(S, me, pawn, to).find((o) => o.how === a.how);
  if (!opt) return 'You can’t get there that way.';
  const P = S.players[me], Q = S.players[pawn], from = Q.at;
  const who = pawn === me ? P.name : `${P.name} sent ${Q.name}`;
  if (opt.how === 'walk') {
    const pth = path(from, to);
    for (const step of pth.slice(1)) { Q.at = step; scrubberSweep(S); }
    S.actionsLeft -= opt.cost;
    log(S, `🚶 ${who} walked to ${placeName(to)}.`);
    return null;
  }
  if (opt.how === 'fly' || opt.how === 'jump') toss(S, me, opt.card);
  if (opt.how === 'builderJump') {
    if (!isPlace(a.card) || !P.hand.includes(a.card)) return 'Pick a place card to throw away.';
    toss(S, me, a.card); S.builderJumped = true;
  }
  Q.at = to; scrubberSweep(S);
  S.actionsLeft -= 1;
  const [ico, verb] = { hop: ['🏥', 'hopped between labs to'], fly: ['✈️', 'flew to'], jump: ['🚀', 'jumped to'], meet: ['🚌', 'drove to'], builderJump: ['🔨', 'zoomed to'] }[opt.how];
  log(S, `${ico} ${who} ${verb} ${placeName(to)}.`);
  return null;
}
function toss(S, k, card) {
  const h = S.players[k].hand, i = h.indexOf(card);
  if (i >= 0) { h.splice(i, 1); S.discard.push(card); }
}
function doBuild(S, me, a) {
  if (!canBuild(S, me)) return 'You can’t build a lab here.';
  const P = S.players[me];
  if (S.labs.length >= MAX_LABS) {
    if (!S.labs.includes(a.remove)) return 'There are already 6 labs. Pick one to move.';
    S.labs = S.labs.filter((x) => x !== a.remove);
  }
  if (P.role !== 'builder') toss(S, me, P.at);
  S.labs.push(P.at); P.stats.labs++;
  S.actionsLeft--;
  log(S, `🏥 ${P.name} built a lab in ${placeName(P.at)}.`);
  return null;
}
function doClean(S, me, a) {
  const P = S.players[me], col = a.col;
  if (!cleanColors(S, me).includes(col)) return 'No germs of that color here.';
  const n = removeGerms(S, P.at, col, P.role === 'scrubber' || S.cured[col] ? 3 : 1);
  P.stats.cleaned += n;
  S.actionsLeft--;
  log(S, `🧽 ${P.name} cleaned ${n} ${LANDS[col].germ.split(' ')[0].toLowerCase()} germ${n > 1 ? 's' : ''} in ${placeName(P.at)}.`);
  checkWiped(S);
  return null;
}
function doShare(S, me, a) {
  const ok = shareOptions(S, me).some((o) => o.from === a.from && o.to === a.to && o.card === a.card);
  if (!ok) return 'You can’t swap that card.';
  const A = S.players[a.from], B = S.players[a.to];
  A.hand.splice(A.hand.indexOf(a.card), 1); B.hand.push(a.card);
  A.stats.gave++;
  S.actionsLeft--;
  log(S, `🤝 ${A.name} gave ${B.name} the ${placeName(a.card)} card.`);
  return null;
}
function doCure(S, me, a) {
  const P = S.players[me], col = a.col;
  if (!cureColors(S, me).includes(col)) return 'You can’t find that cure here.';
  const need = cureNeed(S, me);
  let cards = Array.isArray(a.cards) ? [...new Set(a.cards)] : null;
  const mine = P.hand.filter((x) => isPlace(x) && landOf(x) === col);
  if (!cards) cards = mine.slice(0, need);
  if (cards.length !== need || !cards.every((c) => mine.includes(c))) return `Pick ${need} ${LANDS[col].name} cards.`;
  for (const c of cards) toss(S, me, c);
  S.cured[col] = 1; P.stats.cures++;
  S.actionsLeft--;
  S.news.push({ kind: 'cure', col, seat: me });
  log(S, `💊 ${P.name} found the cure for the ${LANDS[col].germ}!`);
  scrubberSweep(S);
  checkWiped(S);
  checkWin(S);
  return null;
}

// Special cards. Only the player whose turn it is plays them, from their own hand (they cost no action).
// The player who has to throw away cards may play one instead of throwing it away.
function playEvent(S, seat, a) {
  const P = S.players[seat];
  if (!P || !isEvent(a.card) || !P.hand.includes(a.card)) return 'You don’t have that card.';
  const mayPlay = (S.phase === 'act' && seat === S.cur) || (S.phase === 'discard' && seat === S.discardSeat);
  if (!mayPlay) return 'You can play special cards on your turn.';
  switch (a.card) {
    case 60: { // Helicopter
      const Q = S.players[a.pawn];
      if (!Q || !(a.to >= 0 && a.to < N) || Q.at === a.to) return 'Pick who flies, then where.';
      Q.at = a.to; scrubberSweep(S);
      log(S, `🚁 ${P.name} flew ${a.pawn === seat ? 'to' : Q.name + ' to'} ${placeName(a.to)} by helicopter.`);
      break;
    }
    case 61: S.sleepy = true; log(S, `😴 ${P.name} played Sleepy Germs. The germs won’t spread at the end of this turn.`); break;
    case 62: {
      if (!(a.to >= 0 && a.to < N) || S.labs.includes(a.to)) return 'Pick a place with no lab.';
      if (S.labs.length >= MAX_LABS) { if (!S.labs.includes(a.remove)) return 'There are already 6 labs. Pick one to move.'; S.labs = S.labs.filter((x) => x !== a.remove); }
      S.labs.push(a.to); P.stats.labs++;
      log(S, `🏗️ ${P.name} built a free lab in ${placeName(a.to)}.`);
      break;
    }
    case 63: {
      const i = S.germDiscard.indexOf(a.target);
      if (i < 0) return 'Pick a used germ card.';
      S.germDiscard.splice(i, 1);
      log(S, `🗑️ ${P.name} threw the ${placeName(a.target)} germ card away for good.`);
      break;
    }
  }
  toss(S, seat, a.card);
  if (S.phase === 'discard' && S.players[S.discardSeat].hand.length <= HAND_LIMIT) finishDiscard(S);
  return null;
}

// Too many cards: the owner throws some away (or plays special cards).
function overLimit(S) { return S.players.findIndex((p) => p.hand.length > HAND_LIMIT); }
function discardCards(S, seat, cards) {
  if (S.phase !== 'discard' || seat !== S.discardSeat) return 'You don’t need to throw cards away now.';
  const P = S.players[seat], extra = P.hand.length - HAND_LIMIT;
  if (!Array.isArray(cards) || new Set(cards).size !== extra || !cards.every((c) => P.hand.includes(c))) return `Pick ${extra} card${extra > 1 ? 's' : ''} to throw away.`;
  for (const c of cards) toss(S, seat, c);
  log(S, `🗑️ ${P.name} threw away ${cards.map(cardName).join(', ')}.`);
  finishDiscard(S);
  return null;
}
function finishDiscard(S) {
  const k = overLimit(S);
  if (k >= 0) { S.discardSeat = k; return; }
  S.discardSeat = null;
  const r = S.resume; S.resume = null;
  if (r === 'spread') { S.phase = 'act'; spreadAndNext(S); } else { S.phase = 'act'; afterAction(S); }
}
// Which cards the computer throws away for someone who timed out or left: special cards are kept,
// and the cards of the land you have fewest of go first.
export function autoDiscard(S, seat) {
  const P = S.players[seat], extra = P.hand.length - HAND_LIMIT;
  if (extra <= 0) return [];
  const count = [0, 0, 0, 0];
  for (const c of P.hand) if (isPlace(c)) count[landOf(c)]++;
  const order = P.hand.filter(isPlace).sort((x, y) => count[landOf(x)] - count[landOf(y)]);
  return [...order, ...P.hand.filter((c) => !isPlace(c))].slice(0, extra);
}

function afterAction(S) {
  if (S.phase !== 'act') return;
  const k = overLimit(S);
  if (k >= 0) { S.phase = 'discard'; S.discardSeat = k; S.resume = 'act'; return; }
  if (S.actionsLeft <= 0) endTurn(S);
}

// The end of a turn: draw 2 cards, then germs spread, then the next player.
function endTurn(S) {
  const P = S.players[S.cur];
  S.news = []; S.hot = []; S.newsId++;
  S.news.push({ kind: 'draw', seat: S.cur, cards: [] });
  for (let i = 0; i < 2; i++) {
    if (!S.deck.length) { lose(S, 'deck'); return; }
    const c = S.deck.pop();
    S.news[0].cards.push(c);
    if (isBurst(c)) { burst(S); if (S.phase === 'lost') return; S.discard.push(c); } else P.hand.push(c);
  }
  log(S, `🃏 ${P.name} drew ${S.news[0].cards.map(cardName).join(' and ')}.`);
  const k = overLimit(S);
  if (k >= 0) { S.phase = 'discard'; S.discardSeat = k; S.resume = 'spread'; return; }
  spreadAndNext(S);
}
// 💥 Germ Burst: the spread rate goes up, a new place gets 3 germs, and the used germ cards go back on top.
function burst(S) {
  S.rateIdx++;
  const c = S.germDeck.shift(); // from the bottom
  log(S, `💥 GERM BURST! ${placeName(c)} gets 3 germs, and germs spread faster now.`);
  S.news.push({ kind: 'burst', place: c, col: landOf(c) });
  S.germDiscard.push(c);
  addGerms(S, c, landOf(c), 3);
  if (S.phase === 'lost') return;
  S.germDeck.push(...shuffle(S, S.germDiscard.splice(0)));
}
function spreadAndNext(S) {
  if (S.sleepy) {
    S.sleepy = false;
    S.news.push({ kind: 'sleepy' });
    log(S, '😴 The germs are sleeping. No spreading this time.');
  } else {
    const n = rate(S), places = [];
    for (let i = 0; i < n; i++) {
      const c = S.germDeck.pop();
      if (c == null) break;
      S.germDiscard.push(c);
      const col = landOf(c), why = S.cured[col] === 2 ? 'wiped' : blocked(S, c, col);
      places.push({ place: c, col, why });
      addGerms(S, c, col, 1);
      if (S.phase === 'lost') { S.news.push({ kind: 'spread', places }); return; }
    }
    S.news.push({ kind: 'spread', places });
    log(S, `🦠 Germs spread to ${places.map((x) => placeName(x.place) + (x.why ? ' (blocked)' : '')).join(', ')}.`);
  }
  nextTurn(S);
}
function nextTurn(S) {
  S.cur = (S.cur + 1) % S.players.length;
  S.actionsLeft = ACTIONS;
  S.builderJumped = false;
  S.turn++;
  S.phase = 'act';
}

// Skip the rest of a turn (time ran out, or the player left): the cards are still drawn and the germs still spread.
export function skipTurn(S) {
  if (S.phase !== 'act') return false;
  S.actionsLeft = 0;
  endTurn(S);
  return true;
}

// Tallies for the screen
export const germTotal = (S, place) => S.germs[place].reduce((a, b) => a + b, 0);
export const cardsLeftTurns = (S) => Math.floor(S.deck.length / 2);
