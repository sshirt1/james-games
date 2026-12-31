// 🐶 Daily Sudogku's part of "Today's puzzles" on the home page (with daily-fours/home.js and daily-five/home.js): a reminder
// until today's puzzle is finished, then your time and how everyone did. Reads the game's saves on this device (game.js) and
// asks dogdoku_daily_day() (dogdoku/supabase/dogdoku_daily.sql), which also knows a result from another device.
const START = [2026, 11, 30];   // day 1, as DAILY_START in engine.js
export const dayNumber = (d = new Date()) => Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(...START)) / 864e5) + 1);
const el = document.getElementById('dailydog'), KEEP = 'jamesGames.dailydog';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const who = () => read('pinochle.account')?.id || 'guest';
const fmt = (s) => { s = Math.max(0, Math.round(+s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const nth = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
let at = 0, client = null;
export function dailyCard() {
  if (!el) return;
  const n = dayNumber(), me = who(), d = read(`dogdoku.v1.daily.${me}`), k = read(KEEP), c = k?.n === n && k.me === me ? k : null;
  const mine = (d?.day === n ? d.res : null) || c?.mine || null, done = !!mine;
  const play = read(`dogdoku.v1.play.${me}.daily`), going = !done && play?.day === n && (play.found?.length || play.bad?.length);
  const all = c?.solved ? `🏆 Fastest ${fmt(c.best)} · ${c.solved} solved` : '';
  el.className = `dcard${done ? ' done' : ''}`;
  el.innerHTML = done
    ? `<span class="e" aria-hidden="true">✅</span><span class="w"><b>Daily Sudogku</b><span>${mine.solved ? `Your time ${fmt(mine.score)}${c?.mine?.place ? ` · ${nth(c.mine.place)}` : ''}` : 'Done for today'}</span>${all ? `<span>${all}</span>` : ''}</span>`
    : `<span class="e" aria-hidden="true">🐶</span><span class="w"><b>Daily Sudogku</b><span>${going ? 'You’re in the middle of it!' : 'Find the dogs fast!'}</span>${all ? `<span>${all}</span>` : ''}</span><span class="bk">▶️ ${going ? 'Finish' : 'Play'}</span>`;
}
async function ask(n, sb) {
  if (sb) { const { data, error } = await sb.rpc('dogdoku_daily_day', { p_day: n }); if (error) throw new Error(error.message); return data; }
  const { SUPABASE_URL, SUPABASE_KEY } = await import('../pinochle/js/config.js');
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/dogdoku_daily_day`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ p_day: n }) });
  if (!r.ok) throw new Error(`daily ${r.status}`); return r.json();
}
// sb: the signed-in client, once there is one
export async function dailyAsk(sb) {
  const n = dayNumber(), me = who(); at = Date.now();
  try { const c = await ask(n, sb); if (c && me === who()) localStorage.setItem(KEEP, JSON.stringify({ n, me: sb ? me : 'guest', solved: c.solved, best: c.best, mine: sb ? c.mine : null })); } catch (e) { /* offline: the card works without the numbers */ }
  dailyCard();
}
export const dailySignedIn = (sb) => { client = sb; return dailyAsk(sb); };
const again = () => { dailyCard(); if (Date.now() - at > 60000) dailyAsk(client); };
dailyCard();
if (who() === 'guest') dailyAsk();                                 // a signed-in player's numbers come once they're checked in (index.html)
addEventListener('pageshow', (e) => { if (e.persisted) { at = 0; again(); } });   // back from the game
document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); });   // also shows the new day's puzzle
