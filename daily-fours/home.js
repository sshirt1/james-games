// 🧩 The Daily Fours card at the top of the home page: a reminder until today's puzzle is finished, then a slim line with
// how everyone did. It reads the game's saves on this device (game.js) and asks the database (daily_fours_day()), which
// also knows when the puzzle was finished on another device.
import { dayNumber, dayCounts, countsText } from './day.js';
const el = document.getElementById('daily'), KEEP = 'jamesGames.daily';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const who = () => read('pinochle.account')?.id || 'guest';
let at = 0;
export function dailyCard() {
  const n = dayNumber(), me = who(), days = me === 'guest' ? {} : read(`dailyFours.v1.${me}`)?.days || {}, cur = read(`dailyFours.v1.${me}.cur`), k = read(KEEP);
  const c = k?.n === n ? k : null, mine = days[n] ?? (c?.me === me ? c.mine : null) ?? null, done = mine != null || (cur?.n === n && !!cur.over), going = !done && cur?.n === n && cur.tries?.length > 0;
  let run = 0; while (days[n - 1 - run] >= 0) run++;
  const own = mine >= 0 && mine != null ? 1 : 0, counts = countsText(c && { played: Math.max(c.played || 0, done ? 1 : 0), solved: Math.max(c.solved, own), perfect: Math.max(c.perfect, mine === 0 ? 1 : 0) });
  el.className = `dcard${done ? ' done' : ''}`;
  el.innerHTML = done
    ? `<span class="e" aria-hidden="true">✅</span><span class="w"><b>${mine === 0 ? 'Daily Fours: no mistakes!' : own ? 'Daily Fours: solved!' : 'Daily Fours: done for today'}</b><span>${counts || 'New puzzle tomorrow!'}</span></span>`
    : `<span class="e" aria-hidden="true">🧩</span><span class="w"><b>Today’s Daily Fours</b><span>${going ? 'You’re in the middle of it!' : run > 1 ? `🔥 Keep your ${run}-day streak going!` : 'Today’s puzzle is waiting for you!'}</span>${counts ? `<span>${counts}</span>` : ''}</span><span class="bk">▶️ ${going ? 'Finish' : 'Play'}</span>`;
}
// sb: the signed-in client, once there is one
export async function dailyAsk(sb) {
  const n = dayNumber(), me = who(); at = Date.now();
  try { const c = await dayCounts(n, sb); if (c && me === who()) localStorage.setItem(KEEP, JSON.stringify({ n, me: sb ? me : 'guest', played: c.played, solved: c.solved, perfect: c.perfect, mine: c.mine })); } catch (e) { /* offline: the card works without the numbers */ }
  dailyCard();
}
let client = null; export const dailySignedIn = (sb) => { client = sb; return dailyAsk(sb); };
const again = () => { dailyCard(); if (Date.now() - at > 60000) dailyAsk(client); };
dailyCard();
if (who() === 'guest') dailyAsk();                                 // a signed-in player's numbers come once they're checked in (index.html)
addEventListener('pageshow', (e) => { if (e.persisted) { at = 0; again(); } });   // back from the game
document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); });   // also shows the new day's puzzle
window.dailyCard = dailyCard;
