// 🧱 Bricks: what players earn all over the site and spend on My House (dream-house/). The database works out and keeps
// them (stats/supabase/bricks.sql); this only shows them.
//   brickState()                 { balance, earned, today, cap } as last seen on this device, or null
//   checkBricks({ visit, quiet }) ask the database (visit: this counts as today's visit) and pop up what's new
//   pop(html)                    the little note at the bottom
//   onBricks(f)                  called with the new state each time
// account.js calls watchReports(): after a game's result is saved, the player sees "🧱 +10" on the end screen.
const KEY = 'jamesGames.bricks', subs = new Set();
let sb = null, account = null, last = null;
const me = () => account?.user?.id || null;
export function brickState() { try { const s = last || JSON.parse(localStorage.getItem(KEY)); return s && s.id === me() ? s : null; } catch (e) { return null; } }
export const onBricks = (f) => { subs.add(f); return () => subs.delete(f); };
// Remember new numbers. Gives back how many were earned since this device last looked.
export function setBricks(b) {
  if (!b || !me()) return 0; const was = brickState(), s = { id: me(), balance: b.balance, earned: b.earned, today: b.today, cap: b.cap, day: new Date().toDateString(), told: was?.told };
  last = s; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } for (const f of subs) f(s); return was ? Math.max(0, b.earned - was.earned) : 0;
}
export async function checkBricks({ visit = false, quiet = false } = {}) {
  if (!sb || !me()) return null;
  try {
    const { data, error } = await sb.rpc('jg_bricks', { p_visit: visit }); if (error || !data) return null; const got = setBricks(data);
    if (quiet) return data; if (data.new) pop(`🎁 <b>${data.balance} Bricks</b> to start your house!`); else if (got) pop(`🧱 <b>+${got}</b> ${visit && got === data.visit ? 'for coming back today' : 'Bricks'}`);
    if (!data.new && data.today >= data.cap && got && last.told !== last.day) { last.told = last.day; try { localStorage.setItem(KEY, JSON.stringify(last)); } catch (e) { /* */ } setTimeout(() => pop('🌙 That’s all the Bricks for today. More tomorrow!'), 4200); }
    return data;
  } catch (e) { return null; }   // offline, or not switched on yet
}
export function pop(html) {
  if (!document.getElementById('jgbCss')) { const s = document.createElement('style'); s.id = 'jgbCss'; s.textContent = '.jgb{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translate(-50%,140%);z-index:9500;max-width:calc(100vw - 24px);padding:11px 20px;border-radius:999px;background:#8c2f0b;color:#fff;font:600 18px/1.25 Fredoka,ui-rounded,system-ui,sans-serif;text-decoration:none;text-align:center;box-shadow:0 6px 22px rgba(0,0,0,.4),0 0 0 3px #ffb27a;transition:transform .35s cubic-bezier(.2,1.4,.4,1);pointer-events:none}.jgb.on{transform:translate(-50%,0)}@media(prefers-reduced-motion:reduce){.jgb{transition:none}}'; document.head.append(s); }
  document.querySelector('.jgb')?.remove(); const a = document.createElement('div'); a.className = 'jgb'; a.setAttribute('role', 'status'); a.innerHTML = html;   // not a link: a tap here must never leave a game
  (document.querySelector('dialog[open]') || document.body).append(a); requestAnimationFrame(() => requestAnimationFrame(() => a.classList.add('on'))); setTimeout(() => { a.classList.remove('on'); setTimeout(() => a.remove(), 500); }, 4000);
}
let timer = 0;
// Games with medals for levels: look for new Bricks only when a save has a newly solved level, not on every save.
const levels = {}, newLevel = (x) => { if (!['bonus_round', 'cryptograms', 'calc_quest'].includes(x?.p_game)) return false; const n = Object.keys(x.p_data?.done || {}).length, was = levels[x.p_game]; levels[x.p_game] = n; return n !== was; };
export function watchReports(client, acct) {
  sb = client; account = acct; if (!client || client.jgBricks) return; client.jgBricks = true; const rpc = client.rpc.bind(client);
  client.rpc = (fn, ...a) => {
    const q = rpc(fn, ...a); if (!/_report(_game|_solo)?$|^daily_(fours|five)_save$/.test(fn) && !(fn === 'daily_five_duel' && a[0]?.p_n === 4) && !(fn === 'word_shake_duel' && a[0]?.p_done) && !(fn === 'jg_async_move' && a[0]?.p_done) && !(fn === 'jg_small_save' && newLevel(a[0]))) return q;
    const seen = (r) => { if (!r?.error) { clearTimeout(timer); timer = setTimeout(() => checkBricks(), 900); } return r; };
    if (q instanceof Promise) { q.then(seen, () => {}); return q; }
    const then = q.then.bind(q); q.then = (ok, no) => then((r) => (ok ? ok(seen(r)) : seen(r)), no); return q;   // Supabase only sends the request once something waits for it
  };
}
