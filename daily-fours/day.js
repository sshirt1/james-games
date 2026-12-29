// 🧩 Daily Fours: which day it is, and how everyone did. Small, because the home page loads it too (home.js).
export const START = [2026, 11, 27];   // puzzle #1's day (month counts from 0). Never change it: saved results use the numbers.
// The day's number on this device: 1 on START. Counted in UTC days, so clock changes can't skip or repeat one.
export const dayNumber = (d = new Date()) => Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(...START)) / 864e5) + 1);
// { played, solved, perfect, mine }: how many people finished that day's puzzle on its day (accounts and guests), how many
// solved it, how many of those with no mistakes, and my own account's result (null if I haven't finished it). sb: the signed-in Supabase client; without it a guest asks. No names.
export async function dayCounts(n, sb) {
  if (sb) { const { data, error } = await sb.rpc('daily_fours_day', { p_n: n }); if (error) throw new Error(error.message); return data; }
  return plain('daily_fours_day', { p_n: n });
}
// Ask the database without an account
export async function plain(fn, args) {
  const { SUPABASE_URL, SUPABASE_KEY } = await import('../pinochle/js/config.js');
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', keepalive: true, headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`daily ${r.status}`); return r.status === 204 ? null : r.json();
}
export const countsText = (c) => {
  if (!c) return ''; const t = (n) => n.toLocaleString('en-US'), played = Math.max(c.played || 0, c.solved);
  return !played ? 'Nobody has solved it yet. Be the first!' : `👥 ${t(played)} played · ${c.solved ? `${t(c.solved)} solved · ${t(c.perfect)} with no mistakes` : 'nobody has solved it yet'}`;
};
