// 🧩 Daily Fours: which day it is, and how everyone did. Small, because the home page loads it too (home.js).
export const START = [2026, 11, 27];   // puzzle #1's day (month counts from 0). Never change it: saved results use the numbers.
// The day's number on this device: 1 on START. Counted in UTC days, so clock changes can't skip or repeat one.
export const dayNumber = (d = new Date()) => Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(...START)) / 864e5) + 1);
// { solved, perfect, mine }: how many accounts solved that day's puzzle on its day, how many of them with no mistakes, and
// my own result (null if I haven't finished it). sb: the signed-in Supabase client; without it a guest asks. No names.
export async function dayCounts(n, sb) {
  if (sb) { const { data, error } = await sb.rpc('daily_fours_day', { p_n: n }); if (error) throw new Error(error.message); return data; }
  const { SUPABASE_URL, SUPABASE_KEY } = await import('../pinochle/js/config.js');
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/daily_fours_day`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ p_n: n }) });
  if (!r.ok) throw new Error(`daily ${r.status}`); return r.json();
}
export const countsText = (c) => (!c ? '' : !c.solved ? 'Nobody has solved it yet. Be the first!' : `👥 ${c.solved.toLocaleString('en-US')} solved it today · 💯 ${c.perfect.toLocaleString('en-US')} with no mistakes`);
