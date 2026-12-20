// ⏸️ Pause a live online game and finish it later, shared by the live games (Yaniv first).
//
// How it goes:
// 1. Any player taps ⏸️ "Finish later". Every other player who is in the room is asked "OK?" (S.pause holds the votes,
//    and the host sends it to everyone with the rest of the game).
// 2. When everyone says OK, the host's device saves the whole game in Supabase (savePaused) and the room closes.
//    It shows in "⏸️ Paused games" at the top of the home page for every signed-in player in it.
// 3. Whoever taps ▶️ Resume opens the game as the new host (resumePaused) with a new room code, and the others get a
//    🔔 notification and a ▶️ Join button. When everyone is back, the game leaves the list (donePaused).
//
// The database side is stats/supabase/paused_games.sql; the notification goes through supabase/functions/jg-push.
// A game's own code: keeps S.pause in its state, calls pauseVote() from its host's action handler, shows
// pauseHTML() in its modal, and opens `?resume=<id>` links. See yaniv/game.js (search for "pause").
import { account, supabaseClient as sb } from './account.js';

async function rpc(fn, args) {
  if (!sb) throw new Error('Family accounts aren’t available right now.');
  const { data, error } = await sb.rpc(fn, args);
  if (error) {
    const m = error.message || '';
    if (/jg_pause|jg_paused|schema cache|Could not find the function/i.test(m)) throw new Error('Pausing isn’t switched on yet.');
    if (/not signed in|JWT/i.test(m)) throw new Error('Sign in first to pause a game.');
    throw new Error(m);
  }
  return data;
}

// ---------------------------------------------------------------- the vote (runs on the host)
// S: the game's state. seat: who tapped. ok: true (pause / OK) or false (keep playing). voters: the seats that must
// say OK (the people in the room right now, not computers or anyone away). Returns 'agreed', 'asked', 'no' or 'waiting'.
export function pauseVote(S, seat, ok, voters) {
  if (!ok) {
    if (!S.pause) return 'no';
    S.pause = { ...S.pause, no: seat, yes: [] };   // shown to everyone for a moment, then cleared by the game
    return 'no';
  }
  if (!S.pause || S.pause.no != null) S.pause = { by: seat, yes: [seat], at: Date.now() };
  else if (!S.pause.yes.includes(seat)) S.pause.yes.push(seat);
  const need = voters.filter((k) => !S.pause.yes.includes(k));
  if (!need.length) { S.pause.agreed = true; return 'agreed'; }
  return S.pause.yes.length === 1 && S.pause.by === seat ? 'asked' : 'waiting';
}

// The box everyone sees while the game is being paused. nameOf(seat) → a name. Buttons: data-a="pauseYes" / "pauseNo".
export function pauseHTML(P, me, nameOf, esc = (s) => s) {
  if (!P) return '';
  if (P.saved) return `<h2>⏸️ Paused!</h2><p>The game is saved. To finish it, tap <b>▶️ Resume</b> in <b>⏸️ Paused games</b> at the top of the
    home page${P.guests ? ' (people without a family account can join with the room code once it’s open again)' : ''}.</p>
    <div class="row"><a class="btn go" href="../">🏠 Home page</a></div>`;
  if (P.failed) return `<h2>😕 Couldn’t pause</h2><p>${esc(P.failed)}</p><div class="row"><button class="btn go" data-a="pauseNo">▶️ Keep playing</button></div>`;
  if (P.no != null) return `<h2>▶️ Keep playing!</h2><p>${esc(nameOf(P.no))} wants to keep playing.</p><div class="row"><button class="btn go" data-a="pauseOk">👍 OK</button></div>`;
  if (P.agreed) return '<h2>⏸️ Pausing…</h2><p>Saving the game so you can finish it later.</p>';
  const asker = P.by === me ? 'You' : esc(nameOf(P.by));
  if (P.yes.includes(me)) {
    return `<h2>⏸️ Finish later?</h2><p>${asker} asked to stop and finish this game later. Waiting for everyone to say OK…</p>
      <div class="row"><button class="btn gray" data-a="pauseNo">▶️ Keep playing</button></div>`;
  }
  return `<h2>⏸️ Finish later?</h2><p><b>${asker}</b> needs to go and wants to stop and finish this game later. Is that OK?</p>
    <div class="row"><button class="btn gray" data-a="pauseNo">▶️ Keep playing</button><button class="btn go" data-a="pauseYes">👍 OK, finish later</button></div>`;
}

// ---------------------------------------------------------------- saving and resuming
export const canPause = () => !!sb && !!account.user;

// The host saves the game. players: [{ userId, name }] in seat order (computers too, with no userId).
export async function savePaused({ game, label, state, players, summary }) {
  return rpc('jg_pause_save', { p_game: game, p_label: label, p_players: players.map((p) => p.userId).filter(Boolean),
    p_names: players.map((p) => p.name), p_state: state, p_summary: summary || null });
}
export const listPaused = (game = null) => rpc('jg_pause_list', { p_game: game });

// Open a paused game as its new host. Returns { state, … } — or, if someone else already opened it, { code, hostName }
// with no state: join their room instead.
export async function resumePaused(id, code) {
  const row = await rpc('jg_pause_resume', { p_id: id, p_code: code });
  if (row.state) notifyResume(id);
  return row;
}
export const releasePaused = (id, state = null, summary = null) => rpc('jg_pause_release', { p_id: id, p_state: state, p_summary: summary }).catch(() => {});
export const donePaused = (id) => rpc('jg_pause_done', { p_id: id }).catch(() => {});

// 🔔 "Mom is ready to finish Yaniv!" to the other players.
export function notifyResume(id) {
  if (!sb) return;
  sb.functions.invoke('jg-push', { body: { action: 'resume', paused: id } }).catch(() => {});
}
