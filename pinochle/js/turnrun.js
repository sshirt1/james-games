// ▶️ Your turns in a row. Tapping a game in the home page's 🔔 Your move box (or a ▶️ Your turn row on the ⚔️ Challenges
// page) starts a run (sessionStorage jg.turnRun: the game being played). In that game, once a move hands the turn on
// (any of the MOVES calls below, after which that game is no longer waiting on you), this asks for your games once and
// shows a bar at the bottom: ▶️ the next game where it's your move (it goes there by itself after a few seconds, unless
// you tap the page or ✋ Stay here), or 🎉 All caught up. No timer, no polling: one look per move, only during a run.
// account.js loads this only while a run is on. The home page and the Challenges page end any run when they open.
const KEY = 'jg.turnRun';
export const opts = { wait: 6 };   // seconds before going on to the next game (the test page makes it longer)
const MOVES = /^(jg_async_move|daily_five_duel|word_shake_duel|secret_agents_duel|mind_match_duel)$/;
const ROOT = new URL('../../', import.meta.url);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function runOn() { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
export function startRun(id) { try { sessionStorage.setItem(KEY, JSON.stringify({ id: String(id) })); } catch (e) { /* */ } }
export function endRun() { try { sessionStorage.removeItem(KEY); } catch (e) { /* */ } }

let timer = 0, shown = false;
export function watchTurns(client, acct) {
  if (!client || client.jgTurns) return; client.jgTurns = true;
  const rpc = client.rpc.bind(client);
  client.rpc = (fn, ...a) => {
    const q = rpc(fn, ...a);
    if (!MOVES.test(fn) || !runOn() || (fn === 'word_shake_duel' && !a[0]?.p_done)) return q;   // Word Shake sends words as you find them: only a finished grid counts
    const seen = (r) => { if (!r?.error) { clearTimeout(timer); timer = setTimeout(() => check(rpc, acct), 1200); } return r; };
    if (q instanceof Promise) { q.then(seen, () => {}); return q; }
    const then = q.then.bind(q); q.then = (ok, no) => then((r) => (ok ? ok(seen(r)) : seen(r)), no); return q;   // Supabase only sends the request once something waits for it
  };
}

async function check(rpc, acct) {
  const run = runOn(), me = acct?.user?.id;
  if (!run || !me || shown) return;
  const here = new URLSearchParams(location.search).get('g') || run.id;
  const { data, error } = await rpc('jg_async_list', { p_game: null });
  if (error || !Array.isArray(data)) return;
  const mine = data.filter((g) => g.status === 'active' && g.turn === me);
  if (mine.some((g) => g.id === here)) return;   // still your move here (a turn can save more than once)
  bar(mine.filter((g) => g.id !== here), acct);
}

function bar(next, acct) {
  shown = true;
  if (!document.getElementById('jgtrCss')) {
    const s = document.createElement('style'); s.id = 'jgtrCss';
    s.textContent = `.jgtr{position:fixed;left:50%;bottom:calc(12px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9600;width:min(560px,calc(100vw - 20px));
      padding:14px 16px 16px;border-radius:24px;background:#1b2a4a;color:#fff;font:600 17px/1.3 Fredoka,ui-rounded,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.45),0 0 0 3px #69db7c;text-align:center}
      .jgtr b{display:block;font-size:20px;margin-bottom:10px}.jgtr .row{display:flex;gap:10px}.jgtr a,.jgtr button{flex:1;display:inline-flex;align-items:center;justify-content:center;min-height:56px;padding:0 14px;border:0;border-radius:18px;font:inherit;font-weight:800;text-decoration:none;cursor:pointer}
      .jgtr .go{background:#40c057;color:#fff;font-size:19px}.jgtr .stay{flex:0 0 auto;background:rgba(255,255,255,.16);color:#fff}.jgtr small{display:block;margin-top:8px;opacity:.8;font-size:15px}`;
    document.head.append(s);
  }
  document.querySelector('.jgtr')?.remove();
  const el = document.createElement('div'); el.className = 'jgtr'; el.setAttribute('role', 'status');
  const home = new URL('./', ROOT).href;
  if (!next.length) {
    endRun();
    el.innerHTML = `<b>🎉 All caught up!</b>No more turns are waiting for you right now.
      <div class="row" style="margin-top:12px"><a class="go" href="${home}">🏠 Home</a><button class="stay" data-x>✖ Close</button></div>`;
  } else {
    const g = next[0], label = g.label || g.game, others = (g.players || []).filter((p) => p.id !== acct.user.id).map((p) => p.name).join(', ');
    const href = new URL(`${g.game}/?g=${encodeURIComponent(g.id)}`, ROOT).href;
    el.innerHTML = `<b>✅ Turn sent! Next up:</b><div class="row"><a class="go" href="${esc(href)}" data-next>▶️ ${esc(label)}${others ? ` · ${esc(others)}` : ''}</a><button class="stay" data-x>✋ Stay here</button></div>
      <small data-left>${next.length > 1 ? `${next.length - 1} more after that · ` : ''}going there in <span>${opts.wait}</span>…</small>`;
    el.querySelector('[data-next]').addEventListener('click', () => startRun(g.id));
    let n = opts.wait;
    const tick = setInterval(() => {
      n -= 1; const s = el.querySelector('[data-left] span'); if (s) s.textContent = n;
      if (n <= 0) { clearInterval(tick); startRun(g.id); location.href = href; }
    }, 1000);
    const stop = () => { clearInterval(tick); const l = el.querySelector('[data-left]'); if (l) l.textContent = next.length > 1 ? `${next.length - 1} more after that` : ''; };
    el.stop = stop;
    // a tap anywhere else on the page means they're still looking: no going on by itself
    const away = (e) => { if (!el.contains(e.target)) { stop(); removeEventListener('pointerdown', away, true); } };
    addEventListener('pointerdown', away, true);
  }
  el.querySelector('[data-x]').addEventListener('click', () => { el.stop?.(); endRun(); el.remove(); });
  (document.querySelector('dialog[open]') || document.body).append(el);
}
