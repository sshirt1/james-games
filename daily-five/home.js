// 🖐️ Daily Five's half of "Today's puzzles" on the home page (the other half is daily-fours/home.js): a reminder until today's
// word is finished, then how everyone did. Reads the game's saves on this device and asks daily_five_day().
import { dayNumber, dayCounts, MISS } from './day.js';
const el = document.getElementById('daily5'), KEEP = 'jamesGames.daily5';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const who = () => read('pinochle.account')?.id || 'guest';
let at = 0, client = null;
export function dailyCard() {
  const n = dayNumber(), me = who(), days = me === 'guest' ? {} : read(`dailyFive.v1.${me}`)?.days || {}, cur = read(`dailyFive.v1.${me}.cur`), k = read(KEEP), c = k?.n === n ? k : null;
  const mine = days[n] ?? (cur?.n === n && cur.over ? cur.v : null) ?? (c?.me === me ? c.mine : null) ?? null, done = mine != null, going = !done && cur?.n === n && cur.tries?.length > 0;
  let run = 0; while (days[n - 1 - run] < MISS) run++;
  const all = c?.played ? `👥 ${c.played.toLocaleString('en-US')} played${done && c.avg ? ` · average ${(+c.avg).toFixed(1)}` : ''}` : '';
  el.className = `dcard${done ? ' done' : ''}`;
  el.innerHTML = `<span class="e" aria-hidden="true">${done ? '✅' : '🖐️'}</span><span class="w"><b>Daily Five</b><span>${done ? (mine < MISS ? `Got it in ${mine}!` : 'Done for today') : going ? 'You’re in the middle of it!' : run > 1 ? `🔥 Keep your ${run}-day streak!` : 'Guess the secret word'}</span>${all ? `<span>${all}</span>` : ''}</span>${done ? '' : `<span class="bk">▶️ ${going ? 'Finish' : 'Play'}</span>`}`;
}
export async function dailyAsk(sb) {
  const n = dayNumber(), me = who(); at = Date.now();
  try { const c = await dayCounts(n, sb); if (c && me === who()) localStorage.setItem(KEEP, JSON.stringify({ n, me: sb ? me : 'guest', played: c.played, avg: c.avg, mine: c.mine })); } catch (e) { /* offline: the card works without the numbers */ }
  dailyCard();
}
export const dailySignedIn = (sb) => { client = sb; return dailyAsk(sb); };
const again = () => { dailyCard(); if (Date.now() - at > 60000) dailyAsk(client); };
dailyCard();
if (who() === 'guest') dailyAsk();
addEventListener('pageshow', (e) => { if (e.persisted) { at = 0; again(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); });
