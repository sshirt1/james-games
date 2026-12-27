// 🔑 Which game is using which room code (table jg_rooms, stats/supabase/rooms.sql). Every online game says so when it
// opens a room, so two games never have the same code at once and the home page's "Join with a code" can find the game.
// Nothing about the players is kept: just the code, the game and when the room was last open. A room is free
// again as soon as the host closes the page, or after 8 quiet minutes if the host's device just vanished.
//
// If the list can't be reached, a room opens anyway: only the home page's box would miss it.
import { supabaseClient as sb } from './account.js';

const KEEP = 3 * 60000;
export const thisGame = () => {
  const root = new URL('../../', import.meta.url).pathname;
  const rest = location.pathname.startsWith(root) ? location.pathname.slice(root.length) : '';
  const folder = rest.split('/')[0];
  return /^[a-z0-9-]{1,32}$/.test(folder) ? folder : '';
};
// A made-up number for this device, so only the device that opened a room can say it's closed (and it can use its own code again at once).
let owner = '';
function me() {
  if (owner) return owner;
  owner = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
  try { owner = localStorage.getItem('jamesGames.roomOwner') || owner; localStorage.setItem('jamesGames.roomOwner', owner); } catch (e) { /* */ }
  return owner;
}
async function rpc(fn, args, ms = 4000) {
  if (!sb) return null;
  try {
    const r = await Promise.race([sb.rpc(fn, args), new Promise((ok) => setTimeout(() => ok(null), ms))]);
    return r && !r.error ? r.data : null;
  } catch (e) { return null; }
}

// This device is about to open this room. False: another game is using the code.
export async function claimCode(code, game = thisGame()) {
  if (!game || !/^[A-Z0-9]{5}$/.test(code)) return true;
  return await rpc('jg_room_claim', { p_code: code, p_game: game, p_owner: me() }) !== false;
}
// While the room is open, keep saying so. Returns a function that stops it.
export function keepCode(code, game = thisGame()) {
  const t = setInterval(() => { claimCode(code, game); free('-'); }, KEEP);
  // The host's page closes or goes to another page: the room closes with it, so take it off the list right away. (It used
  // to look open for 8 more minutes, and people tapping an old link kept knocking on an empty room.) A page that is only
  // reloading, or a ⭐ backup host taking over, puts it back when it opens the room; `soon` says it once more, in case the
  // goodbye of a reloading page arrives late.
  const soon = setTimeout(() => { claimCode(code, game); }, 10000);
  // free('-') closes nothing: it only gets the browser's permission check for this address done beforehand (it remembers
  // it for a few minutes), because a page that is closing has no time left for one and the goodbye would be lost.
  const free = (p_code) => {
    if (!sb || !game) return;
    fetch(`${sb.supabaseUrl}/rest/v1/rpc/jg_room_free`, { method: 'POST', keepalive: true, headers: { apikey: sb.supabaseKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code, p_game: game, p_owner: me() }) }).catch(() => {});
  };
  const back = (e) => { if (e.persisted) claimCode(code, game); };   // the browser kept the page and brought it back
  const bye = () => free(code);
  free('-');
  addEventListener('pagehide', bye); addEventListener('pageshow', back);
  return () => { clearInterval(t); clearTimeout(soon); removeEventListener('pagehide', bye); removeEventListener('pageshow', back); };
}
export function freeCode(code, game = thisGame()) {
  if (game) rpc('jg_room_free', { p_code: code, p_game: game, p_owner: me() });
}
// The game a code belongs to: a folder name, '' when nobody is using it, or null when the list can't be reached.
export async function findCode(code) {
  const r = await rpc('jg_room_find', { p_code: code }, 8000);
  return r === null ? null : r.game || '';
}
