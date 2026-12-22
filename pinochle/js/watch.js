// 👀 Watch mode for the online games: extra people join a room to watch, without taking a seat.
//
// A watcher joins with the room code (the 👀 Watch button beside Join, or a ?watch=<code> link). They see the game
// the way someone looking at the table would: never anybody's hidden cards, answers or secret words (each game
// decides that with its own `view`). They can talk on 🎤 and 📷 in games that have them, but they have no seat and no
// turn, the game never waits for them, and they don't count in stats, medals or the number of players.
// Between games (in the waiting room) the host can give a watcher a free seat: the watcher's device joins again
// as a player. A watcher can tap 🙋 to ask for one.
//
// How it fits in a game (see yaniv/game.js, search for "watch"):
//   host:   NET.watch = new WatchHost(NET.net, { view, seatFree, onChange: pump });
//             view()      -> the message every watcher gets (like a player's 'state' / 'lobby' message, seat -1),
//                            built from the public view only. Return null to send nothing.
//             seatFree()  -> true while a watcher could be given a seat now (waiting room with room to spare).
//           and in the game's broadcast(): NET.watch?.send();
//   client: watchClient(client, { onChange: render, onSeat: () => join again as a player });
//           right after `new NetClient(peer, code, { …, watch })`. A watcher's seat is -1, and `watching()` is true.
//   both:   the lobby shows watchLobbyHTML(); renderMedia() adds watchPeers() to media.setTargets([...])
//           and calls watchMedia(NET.media) at its end (watchers' sound and pictures).
// The 👀 pill (bottom left) shows during a game when anyone is watching; tap it to see who. A game can move it with
// --jgw-top / --jgw-bottom / --jgw-left / --jgw-right on :root. NET.watch.toWatchers(msg) sends extra messages to watchers.
// NetHost hands watchers over through `handlers.onWatch` (each game's net.js), so they never reach onJoin.

const MAX_WATCHERS = 30;
const MEDIA_LIMIT = 16; // players + watchers: above this, watchers get no camera/mic (everyone would send to everyone)
const ALLOW_KEY = 'jgWatch.allow';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let host = null;   // WatchHost when this page hosts a room
let client = null; // { net, onChange, onSeat } when this page joined a room (as a player or a watcher)
let chatHook = null; // 💬 chat.js: what a watcher typed, on the host
export function onWatcherChat(fn) { chatHook = fn; }
const state = { list: [], allow: true, seatFree: false, media: true, me: null, hand: false };

/* ───────── host ───────── */
export class WatchHost {
  constructor(net, { view, seatFree = () => false, onChange = () => {} } = {}) {
    this.net = net;
    this.view = view;
    this.seatFree = seatFree;
    this.onChange = onChange;
    this.w = new Map(); // conn -> watcher
    this.next = 1;
    this.told = new WeakMap(); // conn -> the last watcher list it was sent
    let a = true; try { a = localStorage.getItem(ALLOW_KEY) !== '0'; } catch (e) { /* */ }
    this.allow = a;
    net.h.onWatch = (conn, msg) => this.join(conn, msg);
    host = this; client = null;
    setup();
  }
  get live() { return !this.net.peer.destroyed; }
  join(conn, msg) {
    const no = (error) => { try { conn.send({ t: 'error', error, fatal: true }); } catch (e) { /* */ } setTimeout(() => { try { conn.close(); } catch (e) { /* */ } }, 500); };
    if (!this.allow) return no('This room isn’t taking watchers right now. Ask the host to turn on 👀 Allow watchers.');
    const token = typeof msg.token === 'string' ? msg.token.slice(0, 40) : null;
    // the same device coming back: forget its old connection
    for (const [c, x] of [...this.w]) if (token && x.token === token) { this.w.delete(c); try { c.close(); } catch (e) { /* */ } }
    if (this.w.size >= MAX_WATCHERS) return no(`This room already has ${MAX_WATCHERS} watchers, the most it can take.`);
    const w = {
      id: this.next++,
      name: String(msg.name || 'Watcher').trim().slice(0, 16) || 'Watcher',
      userId: typeof msg.userId === 'string' && /^[0-9a-f-]{36}$/i.test(msg.userId) ? msg.userId : null,
      peerId: conn.peer, token, cam: false, mic: false, hand: false,
    };
    this.w.set(conn, w);
    conn.on('data', (m) => this.onData(conn, m));
    conn.on('close', () => { if (this.w.delete(conn)) this.changed(); });
    conn.send({ t: 'welcome', seat: -1, watch: true, code: this.net.code });
    toast(`👀 ${w.name} is watching.`);
    this.changed();
    this.send(); // their first look at the game
  }
  onData(conn, m) {
    const w = this.w.get(conn);
    if (!w || !m || typeof m !== 'object') return;
    if (m.t === 'media') { w.cam = !!m.cam; w.mic = !!m.mic; this.changed(); }
    else if (m.t === 'w-hand') { w.hand = !!m.on; if (w.hand) toast(`🙋 ${w.name} would like to play.`); this.changed(); }
    else if (m.t === 'join' && !m.watch) { this.w.delete(conn); this.changed(); } // now a player (the game's onJoin has them)
    else if (m.t === 'chat' || m.t === 'chat-get') chatHook?.(w, m);
    // anything else (a move, a vote…) is ignored: watchers can't play
  }
  changed() { this.onChange(); this.announce(); }
  // The game's broadcast() calls this: every watcher gets the public view, everyone gets the watcher list.
  send() {
    if (this.w.size && this.view) {
      const m = this.view();
      if (m) for (const c of this.w.keys()) if (c.open) c.send(m);
    }
    this.announce();
  }
  info() {
    const list = [...this.w.values()].map(({ id, name, userId, peerId, cam, mic, hand }) => ({ id, name, userId, peerId, cam, mic, hand }));
    const players = new Set([...this.net.conns.keys()].map((c) => c.peer)).size + 1;
    return { list, allow: this.allow, seatFree: !!this.seatFree(), media: players + list.length <= MEDIA_LIMIT };
  }
  announce() {
    const info = this.info();
    Object.assign(state, info, { me: null, hand: false });
    const tell = (c, me) => {
      if (!c.open) return;
      const m = { t: 'watchers', ...info, me };
      const j = JSON.stringify(m);
      if (this.told.get(c) === j) return;
      this.told.set(c, j); c.send(m);
    };
    for (const c of this.net.conns.keys()) tell(c, null);
    for (const [c, w] of this.w) tell(c, w.id);
    renderPill();
  }
  setAllow(on) {
    this.allow = !!on;
    try { localStorage.setItem(ALLOW_KEY, on ? '1' : '0'); } catch (e) { /* */ }
    if (!on) for (const [c] of [...this.w]) this.out(c, 'The host turned off watching for this room.');
    this.changed();
  }
  out(c, error) {
    this.w.delete(c);
    try { if (c.open) c.send({ t: 'error', error, fatal: true }); } catch (e) { /* */ }
    setTimeout(() => { try { c.close(); } catch (e) { /* */ } }, 600);
  }
  // Send one message to every watcher (e.g. a game's chat or drawing strokes).
  toWatchers(msg) { for (const c of this.w.keys()) if (c.open) c.send(msg); }
  byId(id) { for (const [c, w] of this.w) if (w.id === id) return [c, w]; return []; }
  seat(id) {
    const [c, w] = this.byId(id);
    if (!c) return;
    if (!this.seatFree()) { toast('There’s no free seat right now.'); return; }
    c.send({ t: 'w-seat' });
    toast(`🪑 ${w.name} is taking a seat…`);
  }
  remove(id) { const [c] = this.byId(id); if (c) { this.out(c, 'The host took you out of the room.'); this.changed(); } }
}

/* ───────── joining someone's room ───────── */
// Call right after `new NetClient(...)`, for players and watchers alike (players need it to see who's watching).
export function watchClient(net, { onChange = () => {}, onSeat = () => {} } = {}) {
  client = { net, onChange, onSeat }; host = null;
  Object.assign(state, { list: [], allow: true, seatFree: false, media: true, me: null, hand: false });
  const orig = net.onMessage;
  net.onMessage = (msg) => {
    if (msg && msg.t === 'watchers') {
      if (client?.net !== net) return;
      Object.assign(state, { list: msg.list || [], allow: !!msg.allow, seatFree: !!msg.seatFree, media: msg.media !== false, me: msg.me ?? null });
      if (state.me != null) state.hand = !!state.list.find((w) => w.id === state.me)?.hand;
      renderPill(); onChange();
      return;
    }
    if (msg && msg.t === 'w-seat') { if (client?.net === net && net.watch) { closePanel(); onSeat(); } return; }
    orig(msg);
  };
  setup();
}

const active = () => (host && host.live ? 'host' : client && !client.net.peer.destroyed ? 'client' : null);
// True when this page is watching (not playing).
export const watching = () => active() === 'client' && !!client.net.watch;
// The watchers' PeerJS ids, to add to media.setTargets() (none when the room is too big for everyone's camera).
export function watchPeers() { return active() && state.media ? state.list.map((w) => w.peerId).filter(Boolean) : []; }
// How many are watching right now.
export const watcherCount = () => (active() ? state.list.length : 0);

/* ───────── the waiting room ───────── */
// A box for the waiting room: who's watching, and for the host 👀 Allow watchers, 📤 Watch link,
// 🪑 give a seat and ✖ take out. A watcher sees "You're watching" and 🙋 I'd like to play.
export function watchLobbyHTML() {
  const who = active();
  if (!who) return '';
  const L = state.list, isHost = who === 'host', me = watching();
  const rows = L.map((w) => `<div class="jgw-row"><span class="jgw-nm">👀 ${esc(w.name)}${w.id === state.me ? ' <span class="jgw-you">you</span>' : ''}${w.hand ? ' 🙋' : ''}${w.mic ? ' 🎤' : ''}${w.cam ? ' 📷' : ''}</span>${isHost ? `${state.seatFree ? `<button class="jgw-b jgw-go" data-jgw="seat" data-id="${w.id}">🪑 Seat</button>` : ''}<button class="jgw-b" data-jgw="remove" data-id="${w.id}" aria-label="Take ${esc(w.name)} out">✖</button>` : ''}</div>`).join('');
  let top = '';
  if (me) {
    top = `<p class="jgw-me">👀 <b>You’re watching.</b> You can see the game and talk, but you won’t get a turn.</p>
      <button class="jgw-b ${state.hand ? 'jgw-go' : ''} jgw-wide" data-jgw="hand">${state.hand ? '🙋 You asked to play' : '🙋 I’d like to play'}</button>
      ${state.hand ? `<p class="jgw-soft">${state.seatFree ? 'The host can give you a seat now.' : 'The host can give you a seat when one is free, between games.'}</p>` : ''}`;
  } else if (isHost) {
    top = `<div class="jgw-tools"><button class="jgw-b ${state.allow ? 'jgw-go' : ''}" data-jgw="allow" aria-pressed="${state.allow}">${state.allow ? '✅' : '🚫'} Allow watchers</button>
      ${state.allow ? '<button class="jgw-b" data-jgw="link">📤 Watch link</button>' : ''}</div>
      <p class="jgw-soft">${state.allow ? 'People can tap 👀 Watch with this code to see the game without playing.' : 'Nobody can join just to watch.'}</p>`;
  }
  if (!L.length && !me && !isHost) return '';
  const count = L.length ? `<h4>👀 ${L.length} watching</h4>` : '<h4>👀 Nobody watching yet</h4>';
  const media = L.length && !state.media ? `<p class="jgw-soft">With this many people, watchers can’t use 🎤 and 📷.</p>` : '';
  return `<div class="jgw-lobby">${count}${top}${rows}${media}</div>`;
}

/* ───────── watchers' sound and pictures ───────── */
// Call at the end of the game's renderMedia(), with its Media object (or null).
let lastMedia = null;
export function watchMedia(m) {
  lastMedia = m || null;
  const box = audioBox();
  if (!box) return;
  const want = new Map();
  if (m && active() && state.media) {
    for (const w of state.list) {
      if (w.id === state.me || !w.mic) continue;
      const st = m.remote.get(w.peerId);
      if (st && st.getAudioTracks().length) want.set(w.peerId, st);
    }
  }
  for (const el of [...box.children]) { if (!want.has(el.dataset.peer) || el.srcObject !== want.get(el.dataset.peer)) el.remove(); else want.delete(el.dataset.peer); }
  for (const [id, st] of want) {
    const a = document.createElement('audio');
    a.autoplay = true; a.setAttribute('playsinline', ''); a.dataset.peer = id; a.srcObject = st;
    box.append(a); a.play().catch(() => {});
  }
  renderPill();
}

/* ───────── the 👀 pill and its panel ───────── */
const CSS = `
.jgw-lobby{margin:12px auto;padding:10px 12px;border-radius:16px;background:rgba(127,127,127,.16);max-width:460px;text-align:left}
.jgw-lobby h4{margin:0 0 6px;font-size:18px;text-align:center}
.jgw-row{display:flex;align-items:center;gap:8px;min-height:48px;padding:2px 4px;border-top:1px solid rgba(127,127,127,.25)}
.jgw-nm{flex:1;min-width:0;overflow-wrap:anywhere;font-weight:700}
.jgw-you{font-size:13px;padding:1px 7px;border-radius:9px;background:rgba(127,127,127,.3)}
.jgw-tools{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
.jgw-b{font:inherit;font-weight:800;font-size:16px;min-height:44px;min-width:44px;padding:4px 14px;border:0;border-radius:14px;cursor:pointer;
  background:rgba(127,127,127,.28);color:inherit;-webkit-tap-highlight-color:transparent}
.jgw-b:active{transform:translateY(2px)}
.jgw-go{background:#2bb673;color:#fff}
.jgw-wide{display:block;margin:6px auto;min-height:52px;font-size:18px}
.jgw-me{margin:4px 0;text-align:center}
.jgw-soft{margin:4px 0;font-size:14px;opacity:.75;text-align:center}
#jgw-pill{position:fixed;z-index:80;left:var(--jgw-left,calc(8px + env(safe-area-inset-left)));right:var(--jgw-right,auto);bottom:var(--jgw-bottom,calc(8px + env(safe-area-inset-bottom)));
  top:var(--jgw-top,auto);min-height:44px;padding:0 14px;border:0;border-radius:22px;background:rgba(20,30,55,.82);color:#fff;
  font:800 16px/44px ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;box-shadow:0 3px 10px rgba(0,0,0,.3);cursor:pointer;
  -webkit-tap-highlight-color:transparent}
#jgw-pill[hidden]{display:none}
#jgw-pill.me{background:#7048e8}
.jgw-ov{position:fixed;inset:0;z-index:95;background:rgba(5,10,25,.6);display:grid;place-items:center;padding:16px;
  font:18px/1.35 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;color:#fff}
.jgw-ov[hidden]{display:none}
.jgw-box{background:#24395e;border-radius:24px;padding:18px 20px;max-width:480px;width:100%;max-height:88dvh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.jgw-box .jgw-lobby{background:none;padding:0}
.jgw-vids{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:8px 0}
.jgw-vids figure{margin:0;text-align:center;font-size:13px}
.jgw-vids video{width:120px;height:90px;object-fit:cover;border-radius:12px;background:#000;display:block}
.jgw-vids video.mirror{transform:scaleX(-1)}
.jgw-close{display:block;margin:12px auto 0;font:inherit;font-weight:900;font-size:20px;color:#fff;border:0;border-radius:16px;min-height:56px;min-width:140px;
  cursor:pointer;background:#2bb673;box-shadow:0 4px 0 #1d7f50}
#jgw-toast{position:fixed;z-index:99;left:50%;top:calc(12px + env(safe-area-inset-top));transform:translateX(-50%);background:rgba(20,30,55,.92);color:#fff;
  padding:10px 18px;border-radius:16px;font:700 17px/1.3 ui-rounded,system-ui,sans-serif;pointer-events:none;max-width:90vw;text-align:center}
#jgw-toast[hidden]{display:none}
`;

let ready = false, pill = null, ov = null, toastEl = null, toastT = 0, panelOpen = false;
function setup() {
  if (ready || typeof document === 'undefined') return;
  ready = true;
  const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
  pill = document.createElement('button'); pill.id = 'jgw-pill'; pill.hidden = true; pill.type = 'button';
  pill.addEventListener('click', (e) => { e.stopPropagation(); openPanel(); });
  ov = document.createElement('div'); ov.className = 'jgw-ov'; ov.hidden = true;
  ov.innerHTML = '<div class="jgw-box" role="dialog" aria-modal="true" aria-label="Who is watching"></div>';
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('.jgw-close')) { e.stopPropagation(); closePanel(); } });
  toastEl = document.createElement('div'); toastEl.id = 'jgw-toast'; toastEl.hidden = true;
  const a = document.createElement('div'); a.id = 'jgw-audio'; a.hidden = true;
  document.body.append(pill, ov, toastEl, a);
  document.addEventListener('click', onClick);
  setInterval(renderPill, 1500); // leaving a room on any screen hides the pill
}
function audioBox() { return typeof document !== 'undefined' ? document.getElementById('jgw-audio') : null; }

function onClick(e) {
  const b = e.target.closest?.('[data-jgw]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const id = Number(b.dataset.id), what = b.dataset.jgw;
  if (what === 'allow' && host) host.setAllow(!host.allow);
  else if (what === 'seat' && host) host.seat(id);
  else if (what === 'remove' && host) {
    // tap twice, so nobody is taken out by accident
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Take out?'; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.textContent = '✖'; } }, 3000); return; }
    host.remove(id);
  } else if (what === 'hand' && watching()) {
    state.hand = !state.hand;
    client.net.send({ t: 'w-hand', on: state.hand });
    client.onChange(); renderPanel();
  } else if (what === 'link' && host) shareWatchLink(host.net.code);
  if (panelOpen) renderPanel();
}

function shareWatchLink(code) {
  const u = new URL(location.href); u.search = '';
  u.searchParams.set('watch', code);
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  const link = u.toString();
  if (navigator.share) { navigator.share({ title: 'Come watch our game', text: `👀 Watch our game (room ${code})`, url: link }).catch(() => {}); return; }
  navigator.clipboard?.writeText(link).then(() => toast('📋 Watch link copied. Paste it to whoever wants to watch.'), () => toast(link));
}

function toast(t) {
  if (!toastEl) return;
  toastEl.textContent = t; toastEl.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 3200);
}

function renderPill() {
  if (!pill) return;
  const who = active();
  if (!who) { pill.hidden = true; if (panelOpen) closePanel(); for (const el of [...(audioBox()?.children || [])]) el.remove(); return; }
  const me = watching(), n = state.list.length;
  // In the waiting room the box there already shows this.
  const inLobby = [...document.querySelectorAll('.jgw-lobby:not(.jgw-in)')].some((el) => el.offsetParent || el.getClientRects().length);
  pill.hidden = inLobby || (!me && !n);
  pill.classList.toggle('me', me);
  pill.textContent = me ? `👀 Watching${n > 1 ? ` · ${n}` : ''}` : `👀 ${n}`;
  pill.setAttribute('aria-label', me ? 'You are watching. Tap to see who else is.' : `${n} watching. Tap to see who.`);
  if (panelOpen) renderVideos();
}

function openPanel() { panelOpen = true; ov.hidden = false; renderPanel(); }
function closePanel() { panelOpen = false; if (ov) { ov.hidden = true; ov.firstElementChild.innerHTML = ''; } }
function renderPanel() {
  if (!panelOpen) return;
  const box = ov.firstElementChild;
  box.innerHTML = `${watchLobbyHTML().replace('class="jgw-lobby"', 'class="jgw-lobby jgw-in"')}<div class="jgw-vids"></div><button class="jgw-close">👍 OK</button>`;
  renderVideos();
}
// Watchers' cameras, shown in the panel (players' cameras stay where each game puts them).
function renderVideos() {
  const spot = ov?.querySelector('.jgw-vids');
  if (!spot) return;
  const m = lastMedia, rows = [];
  if (m && state.media) {
    for (const w of state.list) {
      const mine = w.id === state.me;
      const st = mine ? (m.cam ? m.local : null) : (w.cam ? m.remote.get(w.peerId) : null);
      if (st && st.getVideoTracks().length) rows.push([w, st, mine]);
    }
  }
  const have = [...spot.querySelectorAll('figure')];
  if (have.length === rows.length && have.every((f, i) => f.dataset.peer === rows[i][0].peerId && f.querySelector('video').srcObject === rows[i][1])) return;
  spot.innerHTML = '';
  for (const [w, st, mine] of rows) {
    const f = document.createElement('figure'); f.dataset.peer = w.peerId;
    const v = document.createElement('video'); v.autoplay = true; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', '');
    if (mine) v.className = 'mirror';
    v.srcObject = st; f.append(v);
    const c = document.createElement('figcaption'); c.textContent = w.name; f.append(c);
    spot.append(f); v.play().catch(() => {});
  }
}
