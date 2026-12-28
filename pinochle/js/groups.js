// 👥 Groups and 📅 game nights, shared by the groups/ and night/ pages, the home page, the Leaderboard and every
// online game's waiting room (lobbyhelp.js reports that a game night's room was opened).
// The database side is stats/supabase/groups.sql and stats/supabase/game_nights.sql; notifications go through
// supabase/functions/jg-push.
//
// A game night's room code is saved when it is planned. "Open the room" on the game night's page calls
// startNightRoom(): it leaves the code in this tab's sessionStorage (jg.nightRoom), the game opens that room as its page
// loads (roomToOpen() and openRoom() in lobbyhelp.js), and the waiting room's inviteButton() calls nightRoomMade(), which tells
// everyone "🎉 The room is open!".
import { account, supabaseClient as sb } from './account.js';
import { rememberAvatar } from './avatar.js';

// The live online games a game night can be for (folder, name with emoji). Word Garden is a take-your-time game, so not here.
export const NIGHT_GAMES = [
  ['bingo', '🎱 Bingo'], ['brain-wager', '💡 Brain Wager'], ['capture-the-flag', '🚩 Capture the Flag'], ['casino', '♦️ Casino'], ['chinese-patience', '🐉 Chinese Patience'],
  ['bonus-round-race', '🏁 Bonus Round Race'], ['calc-quest-race', '🏁 Calc Quest Race'], ['cryptograms-race', '🏁 Cryptogram Race'], ['dogdoku-race', '🏁 Sudogku Race'], ['doodle-telephone', '📞 Doodle Telephone'], ['draw-guess', '🎨 Draw & Guess'],
  ['family-game', '👨‍👩‍👧‍👦 The Family Game'], ['gem-hunt', '💎 Gem Hunt'], ['germ-patrol', '🦠 Germ Patrol'],
  ['island-builders', '🏝️ Island Builders'], ['letter-dash', '🔤 Letter Dash'], ['letter-lists', '📝 Letter Lists'],
  ['mind-match', '🧠 Mind Match'], ['mind-meter', '🎯 Mind Meter'], ['echo-cave', '🦇 Echo Cave'], ['secret-agents', '🕵️ Secret Agents'], ['fill-the-blank', '🖍️ Fill the Blank'], ['if-you-were', '💭 If You Were…'], ['pinochle', '♠️ Pinochle'], ['tile-tycoon', '🏢 Tile Tycoon'],
  ['spades', '♠️ Spades'], ['hearts', '♥️ Hearts'],
  ['two-truths', '🤥 Two Truths & a Lie'], ['word-shake', '🔠 Word Shake'], ['yaniv', '🃏 Yaniv'],
];
export const GROUP_EMOJIS = ['👥', '🏢', '👨‍👩‍👧‍👦', '🏠', '🎓', '⚽', '🎲', '🃏', '🌟', '🎉', '☕', '🚀'];

// The site's home address (…/james-games/), worked out from this file's own address.
export const SITE = new URL('../../', import.meta.url).href;
export const nightLink = (id) => `${SITE}night/?id=${id}`;
export const groupLink = (code) => `${SITE}groups/?join=${code}`;
export const roomLink = (game, room) => `${SITE}${game}/?join=${encodeURIComponent(room)}`;

async function rpc(fn, args) {
  if (!sb) throw new Error('Accounts aren’t available right now.');
  const { data, error } = await sb.rpc(fn, args);
  if (error) {
    const m = error.message || '';
    if (/jg_group|jg_night|schema cache|Could not find the function/i.test(m)) throw new Error('Groups and game nights aren’t switched on yet.');
    if (/not signed in|JWT|Sign in first/i.test(m)) throw new Error('Sign in first.');
    throw new Error(m);
  }
  return data;
}
const push = (body) => sb?.functions.invoke('jg-push', { body }).catch(() => {});
const keepAvatars = (list) => { for (const p of list || []) if (p?.avatar) rememberAvatar(p.id, p.avatar); return list || []; };

// ---------------------------------------------------------------- 👥 groups
export async function myGroups() {
  const list = (await rpc('jg_groups_mine')) || [];
  for (const g of list) keepAvatars(g.members);
  return list;
}
export const makeGroup = (name, emoji) => rpc('jg_group_create', { p_name: name, p_emoji: emoji });
export const peekGroup = (code) => rpc('jg_group_peek', { p_code: code });
export const joinGroup = (code) => rpc('jg_group_join', { p_code: code });
export async function addToGroup(group, ids) {
  const r = await rpc('jg_group_invite', { p_group: group, p_ids: ids });
  if (r?.ids?.length) push({ action: 'group', group, ids: r.ids });
  return r;
}
export const answerGroup = (group, yes) => rpc('jg_group_answer', { p_group: group, p_yes: !!yes });
export const leaveGroup = (group) => rpc('jg_group_leave', { p_group: group });
export const removeFromGroup = (group, id) => rpc('jg_group_remove', { p_group: group, p_id: id });
export const renameGroup = (group, name, emoji) => rpc('jg_group_update', { p_group: group, p_name: name, p_emoji: emoji });
export const newGroupLink = (group) => rpc('jg_group_new_link', { p_group: group });
export const deleteGroup = (group) => rpc('jg_group_delete', { p_group: group });
// One game's standings for a group (fn: the game's leaderboard function, as in stats/index.html).
export const groupBoard = (group, fn) => rpc('jg_group_board', { p_group: group, p_fn: fn });

// ---------------------------------------------------------------- 📅 game nights
export const myTimeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } };
export async function planNight({ game, label, startsAt, code, note = '', group = null, friends = [] }) {
  const r = await rpc('jg_night_create', { p_game: game, p_label: label, p_starts: new Date(startsAt).toISOString(), p_tz: myTimeZone(),
    p_note: note, p_group: group || null, p_friends: friends, p_code: code });
  // wait for this one: the page moves on right after, and leaving a page cancels what it was still sending
  if (r?.id) await Promise.race([push({ action: 'night', id: r.id }), new Promise((ok) => setTimeout(ok, 6000))]);
  return r;
}
export const myNights = async () => ((await rpc('jg_nights_mine')) || []).filter((n) => !n.cancelled && !nightOver(n));
// Take a game night off the lists once it's over: its room has been quiet for 15 minutes (the host's device keeps saying
// it's open, nightStillOpen), or nobody opened one within an hour of the start.
export function nightOver(n) {
  const now = Date.now(), t = Date.parse(n.startsAt), quiet = 15 * 60000;
  return roomOpen(n) ? now > t + quiet && now > Date.parse(n.openedAt) + quiet : now > t + 3600000;
}
// The room is still going (from lobbyhelp.js every few minutes, on the device hosting it). Tells nobody.
export const nightStillOpen = (id, code) => rpc('jg_night_opened', { p_id: id, p_room: code });
export async function getNight(id) { const n = await rpc('jg_night_get', { p_id: id }); keepAvatars(n?.people); return n; }
export const answerNight = (id, answer) => rpc('jg_night_answer', { p_id: id, p_answer: answer });
export const answerNightGuest = (id, token, name, answer) => rpc('jg_night_guest_answer', { p_id: id, p_token: token, p_name: name, p_answer: answer });
export const claimNightGuest = (id, token) => rpc('jg_night_guest_claim', { p_id: id, p_token: token });
export const removeNightGuest = (id, guest) => rpc('jg_night_guest_remove', { p_id: id, p_guest: guest });
// Waits for the notification to go out (6 seconds at most), because the page moves on right after this.
export async function cancelNight(id) {
  await rpc('jg_night_cancel', { p_id: id });
  await Promise.race([push({ action: 'night_cancel', id }), new Promise((ok) => setTimeout(ok, 6000))]);
}
// 🎟️ Site owners only: hold some of the site's live connections for a game night (stats/supabase/spots.sql). Null for everyone else.
export async function spotsInfo() {
  try {
    if (!account.user || (await sb.rpc('jg_am_owner')).data !== true) return null;
    return (await sb.rpc('jg_spots_info')).data || null;
  } catch (e) { return null; }
}
export const holdForNight = (id, n) => rpc('jg_spots_night', { p_night: id, p_n: n });
export const moveNight = (id, startsAt) => rpc('jg_night_move', { p_id: id, p_starts: new Date(startsAt).toISOString(), p_tz: myTimeZone() });
// Ask for the ⏰ reminders that are due (game_nights_cron.sql does it every 5 minutes; this is a back-up). Safe to call often.
let dueAt = 0;
export function remindersDue() {
  if (Date.now() - dueAt < 4 * 60000) return;
  dueAt = Date.now();
  push({ action: 'nights_due' });
}

// "Fri, Dec 26 at 7:00 PM" in this device's own time zone.
export function whenText(iso, { weekday = 'long' } = {}) {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { weekday, month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${day} at ${time}`;
}
// Short, for a list row: "Today 7:00 PM", "Tomorrow 7:00 PM", "Sat 7:00 PM" (this week) or "Jan 9, 7:00 PM".
export function shortWhen(iso) {
  const d = new Date(iso), now = new Date();
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(now)) / 864e5);
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (diff === 0) return `Today ${time}`;
  if (diff === 1) return `Tomorrow ${time}`;
  if (diff > 1 && diff < 7) return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}
// "in 3 days", "in 20 minutes", "now", "2 hours ago"
export function fromNow(iso) {
  const m = Math.round((Date.parse(iso) - Date.now()) / 60000), a = Math.abs(m);
  const t = a < 1 ? '' : a < 60 ? `${a} minute${a === 1 ? '' : 's'}` : a < 36 * 60 ? `${Math.round(a / 60)} hour${Math.round(a / 60) === 1 ? '' : 's'}` : `${Math.round(a / 1440)} days`;
  return !t ? 'now' : m > 0 ? `in ${t}` : `${t} ago`;
}
// Can this person open the room now? The host from 2 hours before; anyone invited once it's 5 minutes before the start.
export function canOpen(n) {
  if (!n || n.cancelled) return false;
  const t = Date.parse(n.startsAt), now = Date.now();
  if (now > t + 6 * 3600000) return false;
  return n.isHost ? now > t - 2 * 3600000 : !!n.invited && !n.openedAt && now > t - 5 * 60000;
}
// Is the room open (or should people just try to join)?
export const roomOpen = (n) => !!n?.openedAt && Date.parse(n.openedAt) > Date.parse(n.startsAt) - 2 * 3600000;

// ---------------------------------------------------------------- the room
// Go to the game to open the room with the saved code. The game's next randomCode() gives this code (once).
export function startNightRoom(n) {
  try {
    sessionStorage.setItem('jg.nightRoom', JSON.stringify({ game: n.game, code: n.code, until: Date.now() + 3 * 3600000 }));
    sessionStorage.setItem('jg.nightOpen', JSON.stringify({ id: n.id, game: n.game, until: Date.now() + 3 * 3600000 }));
  } catch (e) { /* private browsing: the room just gets a new code, which the game night still learns below */ }
  // ?host=CODE: if this device was already hosting this room's game, it carries on with it
  location.href = `${SITE}${n.game}/?host=${encodeURIComponent(n.code)}`;
}
// Go into a game night's open room. name: what a guest without an account called themselves on the game night's page,
// handed to the game so it doesn't ask again. Most games keep it as <gameName>.name; these are the others.
const NAME_KEYS = { 'capture-the-flag': 'captureFlag.name', 'doodle-telephone': 'doodleTel.name', 'letter-dash': 'letterDash.v1.name' };
function giveName(game, name) {
  const key = NAME_KEYS[game] || `${game.replace(/-(.)/g, (_, c) => c.toUpperCase())}.name`;
  try { if (name && !localStorage.getItem(key)) localStorage.setItem(key, game === 'pinochle' ? JSON.stringify(name.slice(0, 16)) : name.slice(0, 16)); } catch (e) { /* private browsing: the game asks */ }
}
export function enterRoom(n, name) {
  giveName(n.game, name);
  location.href = roomLink(n.game, n.room || n.code);
}
// 🗳️ Vote together (vote/) picked this device to host the winning game: open its room with this code, the way a
// game night's "Open the room" does (the game's roomToOpen() reads jg.nightRoom), but without telling a game night.
export function hostRoomFor(game, code, name) {
  giveName(game, name);
  try { sessionStorage.setItem('jg.nightRoom', JSON.stringify({ game, code, until: Date.now() + 15 * 60000 })); } catch (e) { /* the game makes its own code */ }
  location.href = `${SITE}${game}/?host=${encodeURIComponent(code)}`;
}
// The waiting room of a game night's room is showing (lobbyhelp.js inviteButton): save the room's code and tell everyone.
export async function nightRoomMade(id, code) {
  const r = await rpc('jg_night_opened', { p_id: id, p_room: code });
  if (r?.notify) push({ action: 'night_open', id });
  return r;
}

// ---------------------------------------------------------------- 📅 calendar
const icsText = (t) => String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsTime = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// Calendar files keep lines to 75 bytes: longer ones go on to the next line, which starts with a space (never splitting a letter).
const fold = (line) => {
  const out = []; let cur = '', bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > 73) { out.push(cur); cur = ' '; bytes = 1; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n');
};
const NIGHT_LENGTH = 90 * 60000;   // calendar entries last 1½ hours
function calText(n) {
  const link = nightLink(n.id);
  return { title: `${n.label || 'Game night'} game night`,
    details: `${n.hostName ? `${n.hostName} planned a game night on James Games.` : 'A game night on James Games.'}${n.note ? `\n${n.note}` : ''}\n\n`
      + `Join here: ${link}\nRoom code: ${n.room || n.code}\n\nThe room opens when the host starts it. Tap the link at game time to join.`,
    link };
}
// The .ics file (works with Apple Calendar, Google Calendar and Outlook), with a reminder 15 minutes before.
export function icsFile(n) {
  const c = calText(n), start = Date.parse(n.startsAt);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//James Games//Game night//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${n.id}@james-games`, `DTSTAMP:${icsTime(Date.now())}`, `DTSTART:${icsTime(start)}`, `DTEND:${icsTime(start + NIGHT_LENGTH)}`,
    `SUMMARY:${icsText(c.title)}`, `DESCRIPTION:${icsText(c.details)}`, `URL:${c.link}`, `LOCATION:${icsText(c.link)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(c.title)}`, 'TRIGGER:-PT15M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}
export function downloadIcs(n) {
  const blob = new Blob([icsFile(n)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `game-night-${String(n.label || n.game).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'james-games'}.ics`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function googleCalLink(n) {
  const c = calText(n), start = Date.parse(n.startsAt);
  const q = new URLSearchParams({ action: 'TEMPLATE', text: c.title, dates: `${icsTime(start)}/${icsTime(start + NIGHT_LENGTH)}`, details: c.details, location: c.link });
  return `https://calendar.google.com/calendar/render?${q}`;
}
export function outlookCalLink(n) {
  const c = calText(n), start = Date.parse(n.startsAt);
  const q = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: c.title, body: c.details, location: c.link,
    startdt: new Date(start).toISOString(), enddt: new Date(start + NIGHT_LENGTH).toISOString() });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${q}`;
}

// Copy text (falls back to a hidden text box for older browsers). → true when it worked.
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* */ }
  try {
    const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch (e) { return false; }
}
// Share with the phone's Share sheet when there is one, else copy. → 'shared' | 'copied' | ''
export async function shareLink(title, text, url) {
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return ''; }
  }
  return (await copyText(`${text} ${url}`)) ? 'copied' : '';
}
export { account };
