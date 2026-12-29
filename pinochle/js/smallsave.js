// ☁️ One small save per account for little one-player games (stats/supabase/small_saves.sql).
//   const save = smallSave({ game: 'jam_room', key: 'jamRoom.v1', empty: () => ({}), merge: (a, b) => both, changed: render });
//   save.data        what's saved now. Change it, then call save.put().
//   save.user()      the signed-in account, or null.   save.signIn(why) shows the name and PIN box.
// The device keeps a copy, so it works offline. What's on the device and on the account are always merged, so nothing is lost.
import { accounts, openSignIn } from './cloudlogin.js';
export function smallSave({ game, key, empty, merge, changed }) {
  let acct = null, timer = 0, S = { owner: null, data: empty() };
  try { const x = JSON.parse(localStorage.getItem(key)); if (x?.data) S = { owner: x.owner || null, dirty: x.dirty || 0, data: merge(empty(), x.data) }; } catch (e) { /* a broken save starts fresh */ }
  const local = () => { try { localStorage.setItem(key, JSON.stringify(S)); } catch (e) { /* storage full or private mode */ } };
  const user = () => acct?.account.user || null;
  const rpc = async (fn, args) => { const { data, error } = await acct.sb.rpc(fn, args); if (error) throw new Error(error.message); return data; };
  async function sync() {
    const id = user()?.id; clearTimeout(timer); if (!id) return;
    if (S.owner && S.owner !== id) S = { owner: null, data: empty() };   // someone else's (a sibling on the same iPad)
    S.owner = id; const was = S.dirty;
    try {
      const got = await rpc('jg_small_load', { p_game: game }); if (user()?.id !== id) return;
      const before = JSON.stringify(got || null);
      S.data = merge(got || empty(), S.data);
      if (JSON.stringify(S.data) !== before) await rpc('jg_small_save', { p_game: game, p_data: S.data });
      if (S.dirty === was) S.dirty = 0;
    } catch (e) { console.warn('save', e); timer = setTimeout(sync, 60000); }
    local(); changed?.();
  }
  const api = {
    get data() { return S.data; }, user, sync,   // sync: only needed after signing in through another save on the same page
    put() { S.dirty = Date.now(); local(); if (user()) { clearTimeout(timer); timer = setTimeout(sync, 4000); } },
    async signIn(why) { const ok = await openSignIn(why); acct = await accounts(); if (ok) await sync(); return ok; },
  };
  accounts().then((a) => { acct = a; return sync(); }).then(() => changed?.()).catch(() => {});
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.dirty && user()) sync(); });
  return api;
}
