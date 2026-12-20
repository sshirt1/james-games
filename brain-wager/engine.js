// Brain Wager: the rules, with no screens and no network, so the live game, the game on one device and the tests
// all use the same code. The take-your-time quizzes and tournaments are graded by the database instead
// (brain_wager_match() in supabase/brain_wager.sql), which follows exactly the same answer rules as isRight() here.
//
// How a round works: each question shows one at a time. Every player picks how sure they are, a number from 1 to N
// (N = the number of questions), and types an answer. Each number can be used once a round. A right answer scores
// its number; a wrong one scores 0. A player who runs out of time uses their smallest number left.

/* ───────── checking answers ───────── */
const SMALL = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

// Words like "twenty four" or "one hundred" become "24" and "100".
function numberWords(tokens) {
  const out = [];
  let cur = null, total = 0;
  const flush = () => { if (cur != null) { out.push(String(total + cur)); cur = null; total = 0; } };
  for (const t of tokens) {
    if (t in SMALL && t !== 'oh') { if (cur != null && cur % 10 === 0 && cur >= 20 && SMALL[t] < 10) cur += SMALL[t]; else { flush(); cur = SMALL[t]; } continue; }
    if (t in TENS) { flush(); cur = TENS[t]; continue; }
    if (t === 'hundred' && cur != null) { cur *= 100; continue; }
    if (t === 'thousand' && cur != null) { total += cur * 1000; cur = 0; continue; }
    if (t === 'and' && cur != null && cur >= 100) continue;   // "one hundred and twelve"
    flush(); out.push(t);
  }
  flush();
  return out;
}

// Lower case, no accents or punctuation, number words as digits, no leading "the", "a" or "an".
export function norm(s) {
  let t = String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/['’‘`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  if (!t) return '';
  let w = numberWords(t.split(' '));
  if (w.length > 1 && ['the', 'a', 'an'].includes(w[0])) w = w.slice(1);
  return w.join(' ');
}
// The same, with the spaces taken out too ("Washington D.C." = "washingtondc").
export const squash = (s) => norm(s).replace(/ /g, '');

// Optimal string alignment distance (a swap of two letters next to each other counts as one typo).
export function typos(a, b) {
  if (a === b) return 0;
  const n = a.length, m = b.length;
  if (!n) return m; if (!m) return n;
  let p2 = null, p1 = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur = [i];
    for (let j = 1; j <= m; j++) {
      let v = Math.min(p1[j] + 1, cur[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      cur.push(v);
    }
    p2 = p1; p1 = cur;
  }
  return p1[m];
}
// How many typos a right answer may have, by its length: none up to 4 letters, then 1, 2 and 3.
export const allowedTypos = (len) => (len <= 4 ? 0 : len <= 7 ? 1 : len <= 11 ? 2 : 3);

// Is `answer` one of the accepted answers? Numbers must match exactly; words may have a typo or two,
// and an extra or missing "s" or "es" at the end is fine ("bat" = "bats").
export function isRight(answer, accepted) {
  const a = squash(answer);
  if (!a) return false;
  for (const raw of accepted || []) {
    const b = squash(raw);
    if (!b) continue;
    if (a === b) return true;
    if (/[0-9]/.test(b) || /[0-9]/.test(a)) continue;
    if (a === b + 's' || b === a + 's' || a === b + 'es' || b === a + 'es') return true;
    if (typos(a, b) <= allowedTypos(b.length)) return true;
  }
  return false;
}

/* ───────── picking questions ───────── */
export const CATS = {
  geo: '🌍 Geography', places: '🗺️ Places', science: '🔬 Science', nature: '🐾 Animals & Nature', space: '🚀 Space & Body',
  history: '🏰 History', food: '🍕 Food', screen: '🎬 Movies & TV', arts: '🎨 Music, Art & Books', sports: '⚽ Sports & Games',
  words: '🔤 Words & Numbers', everyday: '🏠 Everyday Life', stories: '📚 Stories & Fun', world: '🌎 Science & World',
};
export const catName = (c) => CATS[c] || '❓ Trivia';

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
export function seedOf(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function shuffle(list, r) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// A question from the library as an object.
export const asQ = (row) => ({ id: row[0], cat: row[1], d: row[2], q: row[3], a: row[4] });

// Picks `count` questions: about 40% easy, 40% medium and 20% harder, spread over the categories, never two of the
// same category in a row when it can help it. `seen` maps question id → when it was last asked (ms); questions asked
// lately are only used when the library runs out, the longest-ago first.
export function pickQuestions(bank, count, { seen = new Map(), seed = Date.now() } = {}) {
  const r = rng(seed);
  const all = shuffle(bank.map(asQ), r);
  const fresh = all.filter((q) => !seen.has(q.id));
  const old = all.filter((q) => seen.has(q.id)).sort((a, b) => seen.get(a.id) - seen.get(b.id));
  const want = { 1: Math.round(count * 0.4), 3: Math.round(count * 0.2) };
  want[2] = count - want[1] - want[3];
  const maxPerCat = Math.max(2, Math.ceil(count / 5));
  const chosen = [], perCat = {};
  const take = (pool, strict) => {
    for (const q of pool) {
      if (chosen.length >= count) return;
      if (chosen.includes(q)) continue;
      if (strict && (want[q.d] || 0) <= 0) continue;
      if ((perCat[q.cat] || 0) >= maxPerCat && strict) continue;
      chosen.push(q); perCat[q.cat] = (perCat[q.cat] || 0) + 1;
      if (want[q.d] != null) want[q.d]--;
    }
  };
  take(fresh, true); take(fresh, false); take(old, false);
  // spread the categories: easy ones first and last, with the harder ones in between
  const out = [];
  let rest = shuffle(chosen, r);
  while (rest.length) {
    const prev = out[out.length - 1]?.cat;
    let k = rest.findIndex((q) => q.cat !== prev);
    if (k < 0) k = 0;
    out.push(rest[k]); rest.splice(k, 1);
  }
  return out;
}

/* ───────── a live game (online, or on this device) ───────── */
// cfg: { n: 10|15|20 questions a round, secs: seconds a question, rounds: 1.., level: 'mix'|'kids',
//        champ: 'total' | 'drop' (drop each player's lowest round), next: seconds the answer shows (0 = host taps) }
export const READY_MS = 3000;   // "Get ready…" before each question

export function newGame({ id, players, cfg, rounds }) {
  const S = {
    v: 1, id: id || Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
    cfg: { ...cfg }, players: players.map((p) => ({ ...p })),
    rounds: rounds.map((qs) => ({ qs, res: players.map(() => []) })),
    round: 0, qi: 0, phase: 'ready', drafts: {}, locked: {}, goAt: 0, endsAt: 0, startedAt: Date.now(),
    challenges: [],
  };
  return S;
}
export const curQ = (S) => S.rounds[S.round]?.qs[S.qi] || null;
export const nQ = (S) => S.rounds[S.round]?.qs.length || S.cfg.n;
// The numbers a player has used this round.
export function usedConf(S, seat, round = S.round) {
  return (S.rounds[round]?.res[seat] || []).map((x) => x?.c).filter((c) => c != null);
}
export function freeConf(S, seat, round = S.round) {
  const used = new Set(usedConf(S, seat, round)), out = [];
  for (let c = 1; c <= (S.rounds[round]?.qs.length || 0); c++) if (!used.has(c)) out.push(c);
  return out;
}

export function startQuestion(S, now = Date.now()) {
  S.phase = 'q'; S.drafts = {}; S.locked = {};
  S.goAt = now + READY_MS; S.endsAt = S.goAt + S.cfg.secs * 1000;
}
// A player's answer so far (lock = "🔒 Lock it in"; they can't change it after that).
export function setDraft(S, seat, a, c, lock = false) {
  if (S.phase !== 'q' || S.locked[seat]) return 'Your answer is already locked in.';
  if (!S.players[seat]) return 'Unknown player.';
  const free = freeConf(S, seat);
  const conf = c == null || c === '' ? null : Number(c);
  if (conf != null && !free.includes(conf)) return 'You already used that number.';
  S.drafts[seat] = { a: String(a ?? '').slice(0, 60), c: conf };
  if (lock) {
    if (conf == null) return 'Pick how sure you are first.';
    S.locked[seat] = true;
  }
  return null;
}
// Everyone who still has to answer (not away or taken out).
export const waitingFor = (S) => S.players.map((p, k) => k).filter((k) => !S.players[k].away && !S.players[k].out && !S.locked[k]);

// Time's up (or everyone locked in): grade the question.
export function closeQuestion(S, now = Date.now()) {
  if (S.phase !== 'q') return;
  const q = curQ(S);
  S.players.forEach((p, k) => {
    const d = S.drafts[k] || { a: '', c: null };
    const free = freeConf(S, k);
    const c = d.c != null && free.includes(d.c) ? d.c : free[0];
    const ok = isRight(d.a, q.a);
    S.rounds[S.round].res[k][S.qi] = { a: d.a, c, ok, pts: ok ? c : 0, late: !S.locked[k] };
  });
  S.phase = 'reveal'; S.revealAt = now;
}

// "⚖️ I was right": a player asks the host to count an answer the game marked wrong.
export function challenge(S, seat, round, qi) {
  const x = S.rounds[round]?.res[seat]?.[qi];
  if (!x || x.ok) return 'Only a wrong answer can be checked again.';
  if (!String(x.a || '').trim()) return 'There’s no answer to check.';
  if (S.challenges.some((c) => c.seat === seat && c.round === round && c.qi === qi)) return null;
  S.challenges.push({ seat, round, qi, status: 'asked' });
  return null;
}
// The host says yes (the answer now counts) or no.
export function judge(S, seat, round, qi, yes) {
  const ch = S.challenges.find((c) => c.seat === seat && c.round === round && c.qi === qi);
  const x = S.rounds[round]?.res[seat]?.[qi];
  if (!x) return 'Unknown answer.';
  if (ch) ch.status = yes ? 'yes' : 'no';
  if (yes) {
    x.ok = true; x.pts = x.c; x.fixed = true;
    // the same answer from anyone else counts too
    S.rounds[round].res.forEach((list, k) => { const y = list[qi]; if (k !== seat && y && !y.ok && squash(y.a) && squash(y.a) === squash(x.a)) { y.ok = true; y.pts = y.c; y.fixed = true; } });
  } else if (!ch) return 'Nobody asked about that answer.';
  return null;
}

// After the answer is shown: the next question, the round's scores, the next round, or the end.
export function next(S, now = Date.now()) {
  if (S.phase === 'reveal') {
    if (S.qi + 1 < nQ(S)) { S.qi++; startQuestion(S, now); return; }
    S.phase = S.round + 1 < S.rounds.length ? 'roundEnd' : 'over';
    if (S.phase === 'over') S.endedAt = now;
    return;
  }
  if (S.phase === 'roundEnd') { S.round++; S.qi = 0; startQuestion(S, now); return; }
  if (S.phase === 'ready') startQuestion(S, now);
}

/* ───────── scores and standings ───────── */
export const roundScore = (S, seat, r) => (S.rounds[r]?.res[seat] || []).reduce((t, x) => t + (x?.pts || 0), 0);
export const maxScore = (n) => (n * (n + 1)) / 2;

// Standings over the rounds played so far (or all of them once the game is over), used for live games here and,
// with the same rules, by the database for tournaments. scores[seat][round] = points.
// → [{ seat, rounds:[…], total, counted, wins, place }] sorted by place.
export function standings(scores, { champ = 'total', finished = true } = {}) {
  const nR = Math.max(0, ...scores.map((r) => r.length));
  const best = []; // each round's top score
  for (let r = 0; r < nR; r++) best[r] = Math.max(...scores.map((s) => s[r] ?? 0));
  const rows = scores.map((rs, seat) => {
    const list = Array.from({ length: nR }, (_, r) => rs[r] ?? 0);
    const total = list.reduce((a, b) => a + b, 0);
    const counted = champ === 'drop' && nR >= 2 && finished ? total - Math.min(...list) : total;
    const wins = list.filter((v, r) => v > 0 && v === best[r]).length;
    return { seat, rounds: list, total, counted, wins };
  });
  rows.sort((a, b) => b.counted - a.counted || b.wins - a.wins || a.seat - b.seat);
  rows.forEach((x, i) => { x.place = i && x.counted === rows[i - 1].counted && x.wins === rows[i - 1].wins ? rows[i - 1].place : i + 1; });
  return rows;
}
export function liveStandings(S) {
  const upto = S.phase === 'over' ? S.rounds.length : S.round + 1;
  const scores = S.players.map((_, k) => S.rounds.slice(0, upto).map((_, r) => roundScore(S, k, r)));
  return standings(scores, { champ: S.cfg.champ, finished: S.phase === 'over' });
}

const api = { norm, squash, typos, allowedTypos, isRight, CATS, catName, rng, seedOf, asQ, pickQuestions, READY_MS, newGame, curQ, nQ,
  usedConf, freeConf, startQuestion, setDraft, waitingFor, closeQuestion, challenge, judge, next, roundScore, maxScore, standings, liveStandings };
export default api;
