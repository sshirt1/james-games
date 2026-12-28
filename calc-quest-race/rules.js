// 🏁 Calc Quest Race rules: who scores what, and when a round ends. No DOM and no network (test: node calc-quest-race/test/rules.test.mjs).
//  - Everyone gets the same puzzles (1, 3 or 5 in a round) at the same moment, after a 3-2-1 count, and does them in order.
//  - Each device keeps its own presses and sends them to the host, which checks them and stamps the finishing time.
//  - First to do all of them gets 3 ⭐, second 2, anyone else who finishes 1. Not finishing scores 0.
//  - Everyone keeps going until all have finished or given up, the time runs out, or the host ends it. A racer who dropped
//    out of the room (💤) is waited for up to AWAY_WAIT_MS.
//  - After the last round, the most ⭐ wins (then most 🥇 firsts; still tied = a shared win).
import { makeSet, solves, run } from '../calc-quest/engine.js';
export const DIFFS = ['easy', 'medium', 'hard'];
export const CHOICES = { diff: ['easy', 'medium', 'hard', 'mix'], n: [1, 3, 5], rounds: [1, 3, 5], hints: [0, 1, 3], time: [60, 120, 180, 300, 0] };
export const DEFAULT_CFG = { diff: 'easy', n: 3, rounds: 3, hints: 1, time: 180 };
export const COUNTDOWN_MS = 4000, MAX_PLAYERS = 8, AWAY_WAIT_MS = 60000, POINTS = [3, 2];
const MAX_SEATS = 16;   // with people who joined late and left

export function cleanCfg(c) { const o = { ...DEFAULT_CFG }; for (const k of Object.keys(CHOICES)) if (c && CHOICES[k].includes(c[k])) o[k] = c[k]; return o; }
const blank = (p) => ({ ...p, pts: 0, firsts: 0, solved: 0, best: null });
const fresh = () => ({ g: [], m: [], h: 0, v: 0, doneMs: null, outMs: null });   // g: the presses for each finished puzzle, m: for the one being done
export function newGame({ players, cfg, id, now = Date.now() }) {
  if (!players?.length || players.length > MAX_PLAYERS) throw new Error(`Calc Quest Race is for 2 to ${MAX_PLAYERS} players.`);
  return { id: id || now.toString(36) + Math.random().toString(36).slice(2, 10), cfg: cleanCfg(cfg), players: players.map(blank), round: 0, phase: 'lobby', puz: null,
    goAt: 0, endsAt: 0, waitAway: 0, prog: [], last: null, winners: [], startedAt: now, endedAt: null };
}
// 🙋 Someone joins a race that has started: they get the puzzles being raced now, with the time that's left.
export const canJoin = (S) => S.phase !== 'over' && S.players.length < MAX_SEATS && S.players.filter((p) => !p.out && !p.away).length < MAX_PLAYERS;
export function addPlayer(S, p) { S.players.push(blank(p)); S.prog.push(fresh()); return S.players.length - 1; }

export function startRound(S, now = Date.now(), R = Math.random) {
  S.round++; const diff = S.cfg.diff === 'mix' ? DIFFS[Math.floor(R() * 3) % 3] : S.cfg.diff; S.puz = { diff, list: makeSet(diff, S.cfg.n, R) }; S.prog = S.players.map(fresh);
  S.goAt = now + COUNTDOWN_MS; S.endsAt = S.cfg.time ? S.goAt + S.cfg.time * 1000 : 0; S.phase = 'play'; S.last = null; S.waitAway = 0; return S;
}
export const finished = (pr) => !!pr && (pr.doneMs != null || pr.outMs != null);

// How a player is doing (msg: { g, m, h: hints used, v: which version, quit }) → true if anything changed.
// A later version replaces an earlier one, so a late message never undoes anything. Every finished puzzle is checked.
export function progress(S, seat, msg, now) {
  const pr = S.prog[seat]; if (S.phase !== 'play' || now < S.goAt || !pr || finished(pr)) return false;
  if (msg.quit) { pr.outMs = now - S.goAt; return true; }
  const v = Math.floor(+msg.v) || 0; if (v <= pr.v) return false;
  const g = [], L = S.puz.list; for (const m of Array.isArray(msg.g) ? msg.g : []) { if (!L[g.length] || !solves(L[g.length], m)) break; g.push(m); }
  const p = L[g.length], m = Array.isArray(msg.m) && p && msg.m.length <= p[2] && run(p, msg.m) ? msg.m : [];
  if (g.length < pr.g.length) return false;
  pr.v = v; pr.g = g; pr.m = m; pr.h = Math.min(S.cfg.hints, Math.max(pr.h, Math.floor(+msg.h) || 0)); if (g.length >= L.length) pr.doneMs = now - S.goAt;
  return true;
}
export const awayRacing = (S) => S.players.map((_, k) => k).filter((k) => S.players[k].away && !S.players[k].out && !finished(S.prog[k]));
// Should the round end now? playing: seats here and not taken out. Sets S.waitAway while only 💤 racers are left.
export function shouldEnd(S, now, playing) {
  if (S.phase !== 'play' || now < S.goAt) return false; if (S.endsAt && now >= S.endsAt) return true;
  if (!playing.length || !playing.every((k) => finished(S.prog[k]))) { S.waitAway = 0; return false; }
  if (!awayRacing(S).length) return true; if (!S.waitAway) S.waitAway = now + AWAY_WAIT_MS; return now >= S.waitAway;
}
// why: 'done', 'time' or 'host'
export function endRound(S, now, why = 'done') {
  if (S.phase !== 'play') return S;
  const right = S.prog.map((pr) => pr.g.length), t = (k) => S.prog[k].doneMs ?? Infinity; let fi = 0;
  const results = S.players.map((_, k) => k).sort((a, b) => (t(a) === t(b) ? right[b] - right[a] || a - b : t(a) - t(b))).map((k) => {
    const pr = S.prog[k], me = S.players[k], done = pr.doneMs != null, pts = done ? POINTS[fi] ?? 1 : 0, first = done && fi === 0; if (done) fi++;
    me.pts += pts; if (first) me.firsts++; if (done) { me.solved++; me.best = Math.min(me.best ?? Infinity, pr.doneMs); }
    return { seat: k, ms: pr.doneMs, right: right[k], h: pr.h, out: pr.outMs != null, away: !done && !!me.away, gone: !!me.out, pts, first };
  });
  S.last = { round: S.round, diff: S.puz.diff, n: S.puz.list.length, results, why }; S.waitAway = 0;
  if (S.round >= S.cfg.rounds) { S.phase = 'over'; S.endedAt = now; S.winners = standings(S).filter((x) => x.place === 1).map((x) => x.seat); } else S.phase = 'results';
  return S;
}
export function standings(S) {
  const l = S.players.map((p, seat) => ({ seat, pts: p.pts, firsts: p.firsts })).sort((a, b) => b.pts - a.pts || b.firsts - a.firsts || a.seat - b.seat);
  l.forEach((x, i) => { const w = l[i - 1]; x.place = w && w.pts === x.pts && w.firsts === x.firsts ? w.place : i + 1; }); return l;
}
export function shiftClocks(S, d) { if (d > 0) for (const k of ['goAt', 'endsAt', 'waitAway']) if (S[k]) S[k] += d; }
