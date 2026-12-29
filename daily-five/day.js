// 🖐️ Daily Five: which day it is, and how everyone did. Small, because the home page loads it too (home.js).
export const START = [2026, 11, 28];   // word #1's day (month counts from 0). Never change it: saved results use the numbers.
export const MISS = 7;                 // what a day counts as when the word wasn't found
// The day's number on this device: 1 on START. Counted in UTC days, so clock changes can't skip or repeat one.
export const dayNumber = (d = new Date()) => Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(...START)) / 864e5) + 1);
// { played, solved, avg, mine }: how many people finished that day's word on its day (accounts and guests), how many found it,
// their average guesses (a miss is 7), and my own account's result (null if I haven't finished it). No names.
export async function dayCounts(n, sb) {
  if (sb) { const { data, error } = await sb.rpc('daily_five_day', { p_n: n }); if (error) throw new Error(error.message); return data; }
  return plain('daily_five_day', { p_n: n });
}
// Ask the database without an account
export async function plain(fn, args) {
  const { SUPABASE_URL, SUPABASE_KEY } = await import('../pinochle/js/config.js');
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', keepalive: true, headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`daily ${r.status}`); return r.status === 204 ? null : r.json();
}
export const countsText = (c) => (!c?.played ? '' : `👥 ${c.played.toLocaleString('en-US')} played · ${c.solved.toLocaleString('en-US')} solved${c.avg ? ` · average ${(+c.avg).toFixed(1)}` : ''}`);
