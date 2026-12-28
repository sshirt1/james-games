// 🎁 Bricks for friends (stats/supabase/bricks.sql): 5 a day to each friend, once you finished any game that day. The friend
// collects them on the home page within 24 hours, or they're gone. The Friends pop-up (friends.js) has the send buttons.
import { supabaseClient as sb } from './account.js';
import { setBricks, pop } from './bricks.js';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const names = (l) => (l.length < 3 ? l.join(' and ') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args).then((r) => r, () => ({ error: {} }));
  if (error) throw new Error(error.code === 'P0001' ? error.message : 'That didn’t work. Check your internet and try again.'); return data;   // P0001: our own message
}
export const giftState = () => rpc('jg_gifts');
export async function sendGift(to) { const id = await rpc('jg_gift_send', { p_to: to }); sb.functions.invoke('jg-push', { body: { action: 'gift', id } }).catch(() => {}); }
// The home page's box: what's waiting, then who to send some back to
export function giftBox(box) {
  const KEY = 'jamesGames.giftNo', no = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }; let s = null, busy = false, jump = location.hash === '#gifts';
  if (jump) history.replaceState(null, '', location.pathname + location.search);
  function draw() {
    const w = s?.waiting || [], back = (s?.back || []).filter((g) => !no().includes(g.id)); box.hidden = !w.length && !back.length; if (box.hidden) { box.innerHTML = ''; return; }
    const total = w.reduce((a, g) => a + g.n, 0), full = !!w.length && s.got + w[0].n > s.cap, h = w.length ? Math.max(1, Math.ceil((Date.parse(w[0].until) - Date.now()) / 36e5)) : 0;
    box.innerHTML = `<div class="sechead"><div><h2 class="sec">🎁 Bricks from friends</h2><p class="secsub">${w.length ? (full ? `You collected ${s.got} today, the most in a day. Come back tomorrow for more!` : 'Collect them before they’re gone!') : s.played ? 'Send some back! It doesn’t cost you any.' : 'Finish any game today, then you can send some back.'}</p></div></div><div class="tlist">${
      w.length ? `<div class="titem gift${full ? ' wait' : ''}"><span class="e">🎁</span><span class="w"><b>${total} Bricks</b><span>From ${esc(names([...new Set(w.map((g) => g.name))]))}</span><span>⏳ ${h} hour${h === 1 ? '' : 's'} left</span></span><button class="go" data-gift="get"${full || busy ? ' disabled' : ''}>${full ? '🌙 Tomorrow' : 'Collect'}</button></div>` : ''}${
      back.map((g) => `<div class="titem gift back${s.played ? '' : ' wait'}"><span class="e">🧱</span><span class="w"><b>${esc(g.name)}</b><span>sent you Bricks</span></span><button class="go" data-gift="send" data-id="${esc(g.from)}"${busy ? ' disabled' : ''}>🎁 Send ${s.n}</button><button class="invx" data-gift="no" data-id="${esc(g.id)}" aria-label="Not now">✖</button></div>`).join('')}</div>`;
    if (jump) { jump = false; box.scrollIntoView({ block: 'center' }); }
  }
  const load = async () => { try { s = await giftState(); draw(); } catch (e) { /* offline */ } };
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-gift]'); if (!b || busy) return; const id = b.dataset.id;
    if (b.dataset.gift === 'no') { try { localStorage.setItem(KEY, JSON.stringify([...no().slice(-40), id])); } catch (x) { /* */ } draw(); return; }
    busy = true; draw();
    try {
      if (b.dataset.gift === 'get') { const r = await rpc('jg_gift_collect'); setBricks(r.bricks); if (r.got) pop(`🎁 <b>+${r.got}</b> from ${esc(names([...new Set(r.names)]))}`); }
      else { await sendGift(id); pop(`🎁 Sent to <b>${esc(s.back.find((g) => g.from === id)?.name)}</b>!`); }
    } catch (x) { pop(esc(x.message)); }
    busy = false; draw(); load();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy) load(); });
  addEventListener('hashchange', () => { if (location.hash !== '#gifts') return; history.replaceState(null, '', location.pathname + location.search); jump = true; load(); });   // from the notification
  addEventListener('jg-gift', load);   // sent one from the Friends pop-up
  return load();
}
