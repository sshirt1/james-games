// 🔁 Ongoing matches (Dec 31, 2026, the owner's choice): a head-to-head challenge isn't best of 3 or 5 any more. It's a match
// with a friend that keeps going as long as you both play: you play a round, then it's their turn, and so on. Every round
// counts in your ⚔️ record with them. Either player can 🏁 End the match: the rounds played stay in the record, and the round
// being played (if any) counts for nobody. When a turn runs out of ⏰ time, that round goes to the other player and the match
// goes quiet; either of you can pick it up again later.
// Used by duel.js (Bonus Round, Cryptograms, Calc Quest, Treat Tray, Sudogku, Comet Keys), turns.js (Two Truths) and
// Daily Five's and Word Shake's own duel.js. The database side: stats/supabase/matches.sql.
//
// Each round is its own row in jg_async_games (so records, Bricks, medals and time limits work by round), and the rows of a
// match share state.match = { id, n: rounds finished before this one, w: [wins of seat 0, seat 1], t: ties, at: 'YYYY-MM-DD' }.
// The players keep their seats in every round. Lists without states (the ⚔️ Challenges page) get it as g.match, plus g.match.end.
// A round stopped by End match has state.ended (the seat who ended it) and no winners; a finished round with state.ended
// is the last round of a match someone ended. Old best-of challenges have no state.match and are played out as before.
import { createGame, listGames, LIMIT, endMatch as endRow, notifyMove } from './async.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const DAY = 24 * 3600 * 1000;
export const QUIET_DAYS = 7;   // a quiet match stays in the 📬 box this long (after that, picking the friend in New challenge picks it up)
export const MILESTONES = [10, 25, 50, 100, 250, 500, 1000];

export const matchOf = (g) => g?.state?.match || g?.match || null;
// Who ended the match (a seat), or null
export const ended = (g) => { const x = g?.state ? g.state.ended : g?.match?.end; return x == null ? null : +x; };
// A round stopped by End match: it counts for nobody
export const dropped = (g) => g?.status === 'done' && ended(g) != null && !g.winners?.length;
const rid = () => (crypto.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, '').slice(0, 16);
export function newMatch() { return { id: rid(), n: 0, w: [0, 0], t: 0, at: new Date().toLocaleDateString('en-CA') }; }
// The match's score with this round counted, once it's finished: { id, n: rounds finished, w, t, at }
export function tally(g) {
  const m = matchOf(g); if (!m) return null;
  const w = [+m.w?.[0] || 0, +m.w?.[1] || 0]; let n = +m.n || 0, t = +m.t || 0;
  if (g.status === 'done' && !dropped(g)) {
    n++; const s = (g.winners || []).map((id) => g.players.findIndex((p) => (p.id || p) === id)).filter((i) => i >= 0);
    if (s.length === 1) w[s[0]]++; else if (s.length > 1) t++;
  }
  return { id: m.id, n, w, t, at: m.at };
}
export const nextMatch = (g) => tally(g);
// "You lead 4–3", "Ben leads 4–3, 1 tie", "Even at 2–2", from seat k's side
export function scoreText(t, k, name) {
  const a = t.w[k], b = t.w[1 - k], ties = t.t ? `, ${t.t} tie${t.t > 1 ? 's' : ''}` : '';
  return `${a > b ? `You lead ${a}–${b}` : b > a ? `${name} leads ${b}–${a}` : `Even at ${a}–${b}`}${ties}`;
}
export const cheer = (n) => (MILESTONES.includes(n) ? `🎉 ${n} rounds together!` : '');
const day = (at) => { const d = at && new Date(`${at}T12:00:00`); return d && !isNaN(d) ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''; };
const newer = (a, b) => (a.status === 'active') - (b.status === 'active') || (+matchOf(a).n || 0) - (+matchOf(b).n || 0) || Date.parse(a.updatedAt || 0) - Date.parse(b.updatedAt || 0);
// The rows to show: one a match (its newest round), and any row that isn't part of a match, in the list's own order
export function matchRows(games) {
  const best = new Map();
  for (const g of games || []) { const m = matchOf(g); if (!m) continue; const b = best.get(m.id); if (!b || newer(g, b) > 0) best.set(m.id, g); }
  return (games || []).filter((g) => { const m = matchOf(g); return !m || best.get(m.id) === g; });
}
// Every round of g's match that the list has, oldest first (g itself as it is now)
export function rounds(games, g) {
  const m = matchOf(g); if (!m) return [g];
  return [...(games || []).filter((x) => x.id !== g.id && matchOf(x)?.id === m.id), g].sort((a, b) => (+matchOf(a).n || 0) - (+matchOf(b).n || 0));
}
// The round just before g in its match, if the list has it
export const before = (games, g) => { const m = matchOf(g); return m && (games || []).find((x) => matchOf(x)?.id === m.id && +matchOf(x).n === +m.n - 1) || null; };
// Is this match's newest round worth a row in the 📬 box? Going: always. Ended: for a day. Quiet: for QUIET_DAYS.
export function inBox(g) {
  if (g.status === 'active') return true; const age = Date.now() - Date.parse(g.updatedAt || 0);
  return age < (ended(g) != null ? DAY : QUIET_DAYS * DAY);
}
// My match with this friend in this game that hasn't been ended (its newest round), so a new challenge picks it up
export function matchWith(games, them) { return matchRows(games).find((g) => matchOf(g) && ended(g) == null && g.players.some((p) => p.id === them)) || null; }

// The row's line in a 📬 box: "Your turn · round 8 · 4–3 so far", "😴 Resting · 4–3 after 7 rounds", "🏁 Match over · 4–3 in 7 rounds"
export function matchNote(g, k, me) {
  const t = tally(g), s = `${t.w[k]}–${t.w[1 - k]}${t.t ? `, ${t.t} tie${t.t > 1 ? 's' : ''}` : ''}`, rounds = `${t.n} round${t.n === 1 ? '' : 's'}`;
  if (g.status === 'active') return `${g.turn === me ? 'Your turn' : 'Their turn'} · round ${t.n + 1}${t.n ? ` · ${s} so far` : ''}`;
  if (ended(g) != null) return t.n ? `🏁 Match over · ${s} in ${rounds}` : '🏁 Match over · no rounds played';
  return t.n ? `😴 Resting · ${s} after ${rounds}` : '😴 Resting';
}
// The go button's words for the row
export function matchGo(g, me) { return g.status === 'active' ? (g.turn === me ? '▶️ Play' : '⏳ Waiting') : ended(g) != null ? '👀 See' : '▶️ Next round'; }
// The match's box on a round's own screen: "🔁 Your match with Ben · since Dec 31 · 7 rounds played · You lead 4–3", and a 🎉 at 10, 25… rounds
export function matchHTML(g, k, name) {
  const t = tally(g); if (!t) return '';
  const c = g.status === 'done' && !dropped(g) ? cheer(t.n) : '', since = day(t.at);
  return `<p class="jgm-box" style="margin:10px 0;padding:10px 12px;border-radius:14px;background:rgba(127,127,127,.14);font-size:17px;line-height:1.35">${c ? `<b style="display:block;font-size:21px">${c}</b>` : ''}🔁 <b>Your match with ${esc(name)}</b>${since ? ` · since ${esc(since)}` : ''}<br>${t.n ? `${t.n} round${t.n === 1 ? '' : 's'} played · ${esc(scoreText(t, k, name))}` : ended(g) != null ? 'No rounds played' : 'The first round'}</p>`;
}
// What the screen says about a match that stopped: who ended it, or that it's resting
export function stoppedText(g, k, name) {
  const e = ended(g); if (e != null) return `${e === k ? 'You' : esc(name)} ended the match. Every round played still counts.`;
  return '';
}
export const END_ASK = 'End the match? Every round you played still counts, and nobody loses for stopping.';

// The next round of g's match (g is finished). state: the new round's own state (m is added). The players keep their seats,
// and the time for each move stays the same. If someone else made this round first, gives back theirs.
export async function nextRound(g, { game, label, state, turn, summary }) {
  const t = tally(g);
  try { return await createGame({ game, label, players: g.players.map((p) => p.id), turn, state: { ...state, match: t }, summary, limit: g.limitHours || LIMIT }); } catch (e) {
    const L = await listGames(game).catch(() => []), x = L.find((r) => matchOf(r)?.id === t.id && +matchOf(r).n === t.n);
    if (x) return x; throw e;
  }
}
// 🏁 End the match (any round of it: the newest). Tells the friend when it stopped a round being played.
export async function endMatch(g) { const row = await endRow(g.id); if (g.status === 'active') notifyMove(row.id); return row; }
