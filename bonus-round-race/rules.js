// 🏁 Bonus Round Race rules: whose turn it is to pick, who scores what, and when things move on. No DOM and no network
// (test: node bonus-round-race/test/rules.test.mjs).
//  - Each round has 4 steps (S.phase): 'cat' (one player, taking turns, picks 1 of 3 categories for everyone), 'letters' (everyone
//    has 30 seconds to pick their own 3 consonants and a vowel), 'play' (after a 3-2-1 count, all race to type the same answer) and 'results'.
//  - First to solve it gets 3 ⭐, second 2, anyone else who solves it 1. Not solving scores 0. It's over once all have solved it or time is up.
//  - After the last round, the most ⭐ wins (then most 🥇 firsts; still tied = a shared win).
//  - Nobody is waited for forever: when a step's time runs out, or the player who picks has dropped out, the computer picks.
import { CLOCKS, DIFFS, REVEAL_MS, PICK_MS, choices, more, cleanPicks, autoPick, allPicked, solved } from '../bonus-round/engine.js';
// pick: time to pick a category (0 = no limit). Picking letters is always PICK_MS.
export const CHOICES = { diff: [...DIFFS, 'mix'], rounds: [3, 5, 7], clock: CLOCKS, pick: [20, 40, 0] };
export const DEFAULT_CFG = { diff: 'easy', rounds: 5, clock: 30, pick: 40 };
export const COUNTDOWN_MS = 3000 + REVEAL_MS, MAX_PLAYERS = 8, POINTS = [3, 2], GRACE_MS = 1500;   // GRACE: an answer typed in time may arrive a little late
const MAX_SEATS = 16;   // with people who joined late and left

export function cleanCfg(c) { const o = { ...DEFAULT_CFG }; for (const k of Object.keys(CHOICES)) if (c && CHOICES[k].includes(c[k])) o[k] = c[k]; return o; }
const blank = (p) => ({ ...p, pts: 0, firsts: 0, solved: 0, best: null });
const fresh = () => ({ picks: '', lock: false, g: {}, doneMs: null });
// used: the puzzles this host had lately, so they don't come up again soon
export function newGame({ players, cfg, id, used = [], now = Date.now() }) {
  if (!players?.length || players.length > MAX_PLAYERS) throw new Error(`Bonus Round Race is for 2 to ${MAX_PLAYERS} players.`);
  return { id: id || now.toString(36) + Math.random().toString(36).slice(2, 10), cfg: cleanCfg(cfg), players: players.map(blank), round: 0, phase: 'lobby', puz: null, picker: -1, used: used.filter(Number.isInteger).slice(-60),
    goAt: 0, endsAt: 0, prog: [], last: null, winners: [], startedAt: now, endedAt: null };
}
// 🙋 Someone joins a game that has started. If everyone is already solving, they get the usual letters and can solve too.
export const canJoin = (S) => S.phase !== 'over' && S.players.length < MAX_SEATS && S.players.filter((p) => !p.out && !p.away).length < MAX_PLAYERS;
export function addPlayer(S, p) { S.players.push(blank(p)); S.prog.push(S.phase === 'play' ? { ...fresh(), picks: autoPick(''), lock: true } : fresh()); return S.players.length - 1; }
export const here = (S) => S.players.map((_, k) => k).filter((k) => !S.players[k].away && !S.players[k].out);

// seen: the puzzles each player here has had before (hex, see engine.js)
export function startRound(S, now = Date.now(), R = Math.random, seen = []) {
  S.round++; const diff = S.cfg.diff === 'mix' ? DIFFS[Math.floor(R() * 3) % 3] : S.cfg.diff, h = here(S);
  S.picker = h.find((k) => k > S.picker) ?? h[0] ?? 0;
  S.puz = { diff, opts: choices(diff, seen, S.used, R), q: null }; S.prog = S.players.map(fresh);
  S.phase = 'cat'; S.goAt = 0; S.endsAt = S.cfg.pick ? now + S.cfg.pick * 1000 : 0; S.last = null; return S;
}
export function pickCat(S, i, now = Date.now()) {
  const q = S.puz?.opts[i]; if (S.phase !== 'cat' || q == null) return false;
  S.puz.q = q; S.used = [...S.used, q].slice(-60); S.phase = 'letters'; S.endsAt = now + PICK_MS; return true;
}
// A player's letters, once they tap Show. (auto: time ran out on their device, so fewer than 4 is fine.)
export function lockLetters(S, seat, picks, auto = false) {
  const pr = S.prog[seat], p = cleanPicks(picks); if (S.phase !== 'letters' || !pr || pr.lock || (!auto && !allPicked(p))) return false;
  pr.picks = autoPick(p); pr.lock = true; return true;
}
export function startSolving(S, now = Date.now()) {
  if (S.phase !== 'letters') return S; for (const pr of S.prog) if (!pr.lock) { pr.picks = autoPick(pr.picks); pr.lock = true; }
  S.phase = 'play'; S.goAt = now + COUNTDOWN_MS; S.endsAt = S.goAt + S.cfg.clock * 1000; return S;
}
// A player's answer (msg: { g, ms: their own time }) → true if it's right. Their own clock counts, as long as it fits when it got here,
// so a slow connection doesn't cost them the round.
export function answer(S, seat, msg, now = Date.now()) {
  const pr = S.prog[seat]; if (S.phase !== 'play' || !pr || pr.doneMs != null || now < S.goAt || now > S.endsAt + GRACE_MS) return false;
  const g = {}; for (const [i, a] of Object.entries(msg.g || {})) if (/^\d{1,2}$/.test(i) && /^[A-Z]$/.test(a)) g[i] = a;
  if (!solved(more(S.puz.q), pr.picks, g)) return false;
  const at = now - S.goAt; pr.g = g; pr.doneMs = Math.round(Math.min(at, S.cfg.clock * 1000, Math.max(at - 2500, 1, +msg.ms || at))); return true;
}
// Time to move on? → 'cat', 'letters', 'play' (this step is over) or ''
export function due(S, now = Date.now()) {
  const h = here(S), late = (g = 0) => !!S.endsAt && now >= S.endsAt + g;
  if (S.phase === 'cat') return late() || !h.includes(S.picker) ? 'cat' : '';
  if (S.phase === 'letters') return late(GRACE_MS) || (h.length && h.every((k) => S.prog[k].lock)) ? 'letters' : '';
  if (S.phase === 'play' && now >= S.goAt) return late(GRACE_MS) || (h.length && h.every((k) => S.prog[k].doneMs != null)) ? 'play' : '';
  return '';
}
// why: 'done' or 'host'
export function endRound(S, now = Date.now(), why = 'done') {
  if (S.phase !== 'play') return S;
  const t = (k) => S.prog[k].doneMs ?? Infinity; let fi = 0;
  const results = S.players.map((_, k) => k).sort((a, b) => (t(a) === t(b) ? a - b : t(a) - t(b))).map((k) => {
    const pr = S.prog[k], me = S.players[k], done = pr.doneMs != null, pts = done ? POINTS[fi] ?? 1 : 0, first = done && fi === 0; if (done) fi++;
    me.pts += pts; if (first) me.firsts++; if (done) { me.solved++; me.best = Math.min(me.best ?? Infinity, pr.doneMs); }
    return { seat: k, ms: pr.doneMs, picks: pr.picks, away: !done && !!me.away, gone: !!me.out, pts, first };
  });
  S.last = { round: S.round, diff: S.puz.diff, results, why }; S.endsAt = 0;
  if (S.round >= S.cfg.rounds) { S.phase = 'over'; S.endedAt = now; S.winners = standings(S).filter((x) => x.place === 1 && x.pts).map((x) => x.seat); } else S.phase = 'results';
  return S;
}
export function standings(S) {
  const l = S.players.map((p, seat) => ({ seat, pts: p.pts, firsts: p.firsts })).sort((a, b) => b.pts - a.pts || b.firsts - a.firsts || a.seat - b.seat);
  l.forEach((x, i) => { const w = l[i - 1]; x.place = w && w.pts === x.pts && w.firsts === x.firsts ? w.place : i + 1; }); return l;
}
export function shiftClocks(S, d) { if (d > 0) for (const k of ['goAt', 'endsAt']) if (S[k]) S[k] += d; }
