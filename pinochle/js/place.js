// 🏅 "You're in 3rd place of 12 players" for games with a path of levels (stats/supabase/path_place.sql).
//   placeHTML('bonus_round', 9, 'first')   Bonus Round counts only levels solved on the first try, on the page and in jg_path_levels().
//   placeHTML('cryptograms', 16)   a line for the start screen or the "you solved it" box. It fills itself in when the answer comes.
// Place = how many levels you've solved, against everyone who has solved at least one. Only numbers come back, never names.
// Call it when the box is shown, not earlier: the answer is written into the page, so a line that isn't there yet would miss it.
// Signed-in players only; for guests, or with no internet, the line stays hidden.
import { accounts } from './cloudlogin.js';
const got = new Map(), FRESH = 60000;   // 'game:solved' → { at, text }
let signed = null;
export const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export function placeText(r, what = 'level') {
  if (!r) return ''; if (what === 'first') return firstText(r);
  const all = r.players === 1 ? '1 player' : `${r.players} players`;
  if (!r.place) return r.players ? `🏅 ${all} so far. Solve your first ${what} to get a place!` : `🏅 Nobody has solved a ${what} yet. Be the first!`;
  if (r.players === 1) return `🥇 You’re in <b>1st place</b>! Nobody else has solved a ${what} yet.`;
  const at = `${['🥇', '🥈', '🥉'][r.place - 1] || '🏅'} You’re ${r.tied ? 'tied for' : 'in'} <b>${ordinal(r.place)} place</b> of ${all}.`;
  return r.place === 1 ? (r.tied ? at : `${at}${r.lead ? `<br>🚀 You’re <b>${r.lead} ${what}${r.lead === 1 ? '' : 's'}</b> ahead of the next player${r.lead === 1 ? '. Keep going!' : '!'}` : ' Further than anyone!'}`) : `${at}<br>🏃 The next player is ${r.next === 1 ? 'just ' : ''}<b>${r.next} ${what}${r.next === 1 ? '' : 's'}</b> ahead. ${r.next === 1 ? 'Catch them!' : 'Can you catch up?'}`;
}
function firstText(r) {   // Bonus Round: ranked by levels solved on the first try
  const n = (k) => `<b>${k} first-try solve${k === 1 ? '' : 's'}</b>`, all = r.players === 1 ? '1 player' : `${r.players} players`;
  if (!r.place) return r.players ? `🏅 ${all} so far. Solve a level on your first try to get a place!` : '🏅 Nobody has solved a level on the first try yet. Be the first!';
  if (r.players === 1) return '🥇 You’re in <b>1st place</b>! Nobody else has a first-try solve yet.';
  const at = `${['🥇', '🥈', '🥉'][r.place - 1] || '🏅'} You’re ${r.tied ? 'tied for' : 'in'} <b>${ordinal(r.place)} place</b> of ${all} for first-try solves.`;
  if (r.place > 1) return `${at}<br>🏃 The next player is ${n(r.next)} ahead. Can you catch up?`;
  return !r.tied && r.lead ? `${at}<br>🚀 You’re ${n(r.lead)} ahead of the next player!` : at;
}
export function placeHTML(game, solved, what = 'level') {
  const key = `${game}:${solved}`, had = got.get(key); if (!had || Date.now() - had.at > FRESH) fetchPlace(game, solved, what, key);
  const text = had?.text ?? (signed ? '🏅 Finding your place…' : '');
  return `<p data-place="${key}"${text ? '' : ' hidden'}>${text}</p>`;
}
async function fetchPlace(game, solved, what, key) {
  const old = got.get(key); got.set(key, { at: Date.now(), text: old?.text }); let text = old?.text || '';
  try {
    const a = await accounts(); signed = a?.account.user?.id || null;
    if (signed) { const { data, error } = await a.sb.rpc('jg_path_place', { p_game: game, p_mine: solved }); if (!error) text = placeText(data, what); else got.delete(key); }
    else { text = ''; got.delete(key); }
  } catch (e) { got.delete(key); }
  if (got.has(key)) got.set(key, { at: Date.now(), text });
  for (const p of document.querySelectorAll(`[data-place="${key}"]`)) { p.innerHTML = text; p.hidden = !text; }
}
