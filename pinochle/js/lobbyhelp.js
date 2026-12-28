// Waiting-room help for the online games, so players know what the host's settings mean:
//  - lobbyHelpButton(): a big "❓ How to play" button for the waiting room (it sends the game's own
//    data-a="help" action, so the game opens its usual How to play screen and goes back to the room after);
//  - tip(label, title, text): wraps a setting's label in a tappable button with a small ❓ badge.
//    Tapping it pops up the setting's name and what it means. The host uses it beside their choice buttons;
//  - settingsList(rows, heading): the host's settings for everyone else, one tappable row each ("📣 Call Yaniv at · 7 ❓").
//    Each row is { label, value, text } and tapping it pops up what that setting means.
// The pop-up lives outside the game's own screen, so a waiting room that redraws (someone joins, the host
// changes a setting) doesn't close it. It brings its own styles, which follow the text colour, so they work on
// dark and light screens alike.
// Used by the online games' waiting rooms (see CLAUDE.md).
import { codeUsed } from './roomcode.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.lh-q{font:inherit;color:inherit;background:none;border:0;padding:4px 0;margin:0;cursor:pointer;text-align:inherit;min-height:44px;
  display:inline-flex;align-items:center;gap:6px;-webkit-tap-highlight-color:transparent}
.lh-q:active{opacity:.7}
.lh-i{flex:none;display:inline-grid;place-items:center;width:22px;height:22px;box-sizing:border-box;border-radius:50%;border:2px solid currentColor;
  background:rgba(127,127,127,.2);color:inherit;font:900 13px/1 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif}
.lh-list{margin:12px 0 4px;text-align:left}
.lh-list h4{margin:0 0 2px;font-size:18px;text-align:center}
.lh-hint{margin:0 0 6px;font-size:14px;opacity:.75;text-align:center}
.lh-row{display:flex;width:100%;align-items:center;gap:10px;min-height:52px;margin:6px 0;padding:6px 12px;border:0;border-radius:14px;
  background:rgba(127,127,127,.18);color:inherit;font:inherit;font-size:17px;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}
.lh-row:active{background:rgba(127,127,127,.32)}
.lh-row .lh-l{flex:1;min-width:0}
.lh-row .lh-v{font-weight:800;text-align:right;max-width:60%;overflow-wrap:anywhere}
.lh-help{display:block;margin:12px auto 4px;min-height:64px;padding:8px 22px;border:0;border-radius:18px;background:#ffd43b;color:#1b2a4a;
  box-shadow:0 5px 0 #c9a227;font:inherit;font-weight:900;font-size:20px;cursor:pointer;line-height:1.15}
.lh-help small{display:block;font-weight:700;font-size:14px;opacity:.8}
.lh-help:active{transform:translateY(4px);box-shadow:0 1px 0 #c9a227}
.lh-inv{background:#74c0fc;box-shadow:0 4px 0 #3b8ed6}
.lh-inv:active{box-shadow:0 1px 0 #3b8ed6}
.lh-ov{position:fixed;inset:0;z-index:90;background:rgba(5,10,25,.6);display:grid;place-items:center;padding:16px;
  font:18px/1.35 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;color:#fff}
.lh-ov[hidden]{display:none}
.lh-box{background:#24395e;border-radius:24px;padding:20px 22px;max-width:480px;width:100%;max-height:90dvh;overflow:auto;
  box-shadow:0 20px 60px rgba(0,0,0,.5);text-align:center}
.lh-box h3{margin:0 0 6px;font-size:24px}
.lh-box .lh-now{display:inline-block;margin:2px 0 8px;padding:4px 12px;border-radius:12px;background:rgba(255,255,255,.12);font-weight:800}
.lh-box p{margin:8px 0;text-align:left}
.lh-ok{font:inherit;font-weight:900;font-size:20px;color:#fff;border:0;border-radius:16px;min-height:56px;min-width:140px;margin-top:10px;
  padding:0 20px;cursor:pointer;background:#2bb673;box-shadow:0 4px 0 #1d7f50}
.lh-ok:active{transform:translateY(3px);box-shadow:none}
.lh-toast{position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:95;max-width:min(520px,calc(100% - 24px));
  padding:12px 18px;border-radius:18px;background:#1b2a4a;color:#fff;box-shadow:0 10px 30px rgba(0,0,0,.4);text-align:center;
  font:800 18px/1.3 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;pointer-events:none}
`;

let toastEl = null, toastT = 0;
function toast(text, ms = 4500) {
  if (typeof document === 'undefined' || !document.body) return;
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'lh-toast'; toastEl.setAttribute('role', 'status'); document.body.append(toastEl); }
  toastEl.textContent = text; toastEl.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, ms);
}

// 📨 "Play with …" on a profile (profile/index.html) picks a game and opens it. The invite waits here (30 minutes, this
// device) and goes out to those friends as soon as this game's waiting room shows its room code (inviteButton below).
export const PENDING_INVITE = 'jamesGames.pendingInvite';
function pendingInvite() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PENDING_INVITE) || 'null'); } catch (e) { return null; }
  if (!p || !Array.isArray(p.ids) || !p.ids.length || !(Date.now() < p.until)) {
    if (p) try { localStorage.removeItem(PENDING_INVITE); } catch (e) { /* */ }
    return null;
  }
  return typeof location !== 'undefined' && location.pathname.includes(`/${p.game}/`) ? p : null;
}
function sendPending(code) {
  const p = pendingInvite();
  if (!p) return;
  try { localStorage.removeItem(PENDING_INVITE); } catch (e) { /* */ }
  import('./friends.js')
    .then((m) => m.sendInvites(p.ids, { game: p.game, code }))
    .then((r) => toast(r?.ids?.length ? `📨 Invited ${p.names || 'your friend'} to this room!` : `😕 Couldn’t invite ${p.names || 'them'}. Try 📨 Invite friends.`))
    .catch(() => toast('😕 That invite didn’t go out. Try 📨 Invite friends.'));
}

let ov = null;
function setup() {
  if (ov || typeof document === 'undefined') return;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.append(s);
  ov = document.createElement('div');
  ov.className = 'lh-ov';
  ov.hidden = true;
  ov.innerHTML = '<div class="lh-box" role="dialog" aria-modal="true"></div>';
  ov.addEventListener('click', (e) => {
    // tap the OK button or outside the box to close
    if (e.target === ov || e.target.closest('.lh-ok')) { e.stopPropagation(); closeTip(); }
  });
  document.body.append(ov);
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-lh-t]');
    if (!el) return;
    e.preventDefault();
    showTip(el.dataset.lhT, el.dataset.lhD, el.dataset.lhV);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ov && !ov.hidden) closeTip(); });
  // 📨 Invite friends (inviteButton below): the friends pop-up is loaded only when someone taps it
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-jg-invite]');
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    import('./friends.js').then((m) => m.openInvite({ code: el.dataset.jgInvite })).catch(() => {});
  }, true);
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-jg-befriend]');
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    let list = []; try { list = JSON.parse(el.dataset.jgBefriend); } catch (x) { /* */ }
    import('./friends.js').then((m) => m.openAddFromGame(list)).catch(() => {});
  }, true);
  const p = pendingInvite();
  if (p) toast(`📨 Start an online game here, and ${p.names || 'your friend'} will be invited as soon as your room is ready.`, 7000);
}
if (typeof document !== 'undefined') {
  if (document.body) setup();
  else document.addEventListener('DOMContentLoaded', setup);
}

// Pop up what a setting means. `value` (optional) is what it is set to now.
export function showTip(title, text, value) {
  setup();
  const box = ov.firstElementChild;
  box.innerHTML = `<h3>${esc(title)}</h3>${value ? `<div class="lh-now">${esc(value)}</div>` : ''}`
    + String(text ?? '').split('\n').filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('')
    + '<button class="lh-ok">👍 OK</button>';
  ov.hidden = false;
  box.querySelector('.lh-ok').focus({ preventScroll: true });
}
export function closeTip() { if (ov) ov.hidden = true; }


const attrs = (title, text, value) => `data-lh-t="${esc(title)}" data-lh-d="${esc(text)}"${value != null && value !== '' ? ` data-lh-v="${esc(value)}"` : ''}`;
const plain = (html) => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

// A setting's label as a tappable button. `labelHTML` is shown as is (it can hold emoji or markup);
// `title` and `text` are plain text for the pop-up (`title` defaults to the label's text).
export function tip(labelHTML, text, title) {
  const t = title || plain(labelHTML);
  return `<button type="button" class="lh-q" ${attrs(t, text)} aria-label="What is ${esc(t)}?">${labelHTML}<span class="lh-i" aria-hidden="true">?</span></button>`;
}

// The host's settings as tappable rows, for the players who can't change them.
// rows: [{ label, value, text }] (label and value are HTML; text is plain). Rows with no text are left as plain rows.
export function settingsList(rows, heading = '⚙️ The host’s settings') {
  const list = rows.filter(Boolean).map((r) => {
    const t = plain(r.label), v = plain(r.value);
    if (!r.text) return `<div class="lh-row"><span class="lh-l">${r.label}</span><span class="lh-v">${r.value ?? ''}</span></div>`;
    return `<button type="button" class="lh-row" ${attrs(t, r.text, v)}><span class="lh-l">${r.label}</span><span class="lh-v">${r.value ?? ''}</span><span class="lh-i" aria-hidden="true">?</span></button>`;
  }).join('');
  if (!list) return '';
  return `<div class="lh-list">${heading ? `<h4>${heading}</h4><p class="lh-hint">Tap one to see what it means.</p>` : ''}${list}</div>`;
}

// The big "❓ How to play" button for the waiting room. It uses the game's own action (default data-a="help").
export function lobbyHelpButton(action = 'help', value = '', sub = 'How the game works') {
  return `<button type="button" class="lh-help" data-a="${esc(action)}"${value ? ` data-v="${esc(value)}"` : ''}>❓ How to play${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
}

// The "📨 Invite friends" button for an online game's waiting room: friends get a 🔔 notification and an invite on the
// home page that opens this room (pinochle/js/friends.js). Shown only on a device that's signed in to an account.
export function inviteButton(code) {
  nightRoomShown(code); codeUsed(code);
  // remember the waiting room this tab is hosting, so a reload opens it again (roomToOpen above)
  try {
    if (code && new URLSearchParams(location.search).get('host') === code) sessionStorage.setItem('jg.lobby', JSON.stringify({ code, path: location.pathname, at: Date.now() }));
  } catch (e) { /* */ }
  let signedIn = false;
  try { signedIn = !!JSON.parse(localStorage.getItem('pinochle.account') || 'null'); } catch (e) { /* */ }
  if (!code || !signedIn) return '';
  setTimeout(() => sendPending(String(code).toUpperCase()), 0);
  return `<button type="button" class="lh-help lh-inv" data-jg-invite="${esc(code)}">📨 Invite friends<small>Friends or a whole group</small></button>`;
}

// ---- getting into rooms from links (each game calls these when its page opens; see the end of yaniv/game.js)
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const LOBBY_KEEP = 3 * 3600000;

// The room this page should open as its host, or '': the one from "Open the room" on a game night's page
// (pinochle/js/groups.js), or the waiting room this tab was hosting before the page reloaded (phones often reload a
// page after a trip to Messages; the address still says ?host=CODE).
export function roomToOpen() {
  try {
    const n = JSON.parse(sessionStorage.getItem('jg.nightRoom') || 'null');
    if (n && location.pathname.includes(`/${n.game}/`)) {
      sessionStorage.removeItem('jg.nightRoom');
      if (n.until > Date.now() && /^[A-Z0-9]{5}$/.test(n.code)) return n.code;
    }
    const code = new URLSearchParams(location.search).get('host'), l = JSON.parse(sessionStorage.getItem('jg.lobby') || 'null');
    if (code && l && l.code === code && l.path === location.pathname && Date.now() - l.at < LOBBY_KEEP) return code;
  } catch (e) { /* private browsing */ }
  return '';
}
// Open that room, always with the same code, so every link people already have keeps working. If someone else is
// already hosting it (a friend opened it first, or took over), join them instead of making a second room.
//   net: the game's NET ({ mode }); host({ code, tries }) and join(code) are the game's own functions.
export async function openRoom(code, { net, host, join }) {
  await host({ code, tries: 3 });
  if (net.mode === 'host') return;
  await join(code);
  if (net.mode === 'client') return;
  await host({ code });   // the old page's link can hold the code for a minute
}
// 🔑 Codes are typed on the home page (homeplay.js), not in the games. On a game's start screen this is one small link to it,
// unless someone came with a room's link or invite (code): then it's that room's Join and Watch buttons, and starting a
// room of your own steps aside. attr: what the game's own buttons use instead of data-a.
export function joinBox(code, busy = false, { attr = 'data-a', cls = 'btn', watchCls = 'btn gray', watch = true } = {}) {
  const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), off = busy ? 'disabled' : '';
  const link = (href, text) => `<a href="${href}" style="display:inline-flex;align-items:center;min-height:44px;padding:0 10px;color:inherit;font-weight:700;font-size:16px;text-underline-offset:3px">${text}</a>`;
  if (c.length !== 5) return `<div style="text-align:center;margin:8px 0">${link('../#join', '🔑 Got a room code?')}</div>`;
  return `<style>[${attr}="host"],.rc-row{display:none!important}</style><div class="jgjoin" style="text-align:center;margin:12px 0">
    <div style="font-weight:800;font-size:20px;margin-bottom:8px">🔑 Room ${c}</div>
    <div style="display:flex;gap:10px;justify-content:center"><button class="${cls} go" ${attr}="join" ${off} style="min-height:60px;flex:1 1 0;max-width:260px">▶️ Join</button>${watch ? `<button class="${watchCls}" ${attr}="watch" ${off} style="min-height:60px">👀 Watch</button>` : ''}</div>
    ${link('./', '↩️ Not this room')}</div>`;
}

// Join from a ?join= link. When the room isn't there yet (the host hasn't opened it, or their phone is asleep), keep
// trying for a few minutes instead of leaving people at an error. Any tap on a button stops it.
//   net: the game's NET ({ mode, msg }); join(code) is the game's own function; render() redraws the start screen.
export async function joinFromLink(code, { net, join, render }) {
  const until = Date.now() + 5 * 60000;
  let stop = false;
  const tapped = (e) => { if (e.target.closest?.('button, a')) stop = true; };
  document.addEventListener('click', tapped, true);
  try {
    for (;;) {
      await join(code);
      if (net.mode === 'client' || net.mode === 'host' || stop) return;
      const full = /are full right now/.test(net.msg || '');   // 🎟️ live.js FULL
      if (!full && !/find room|answer|reach/i.test(net.msg || '')) return;   // a real problem, like a wrong code
      if (Date.now() > until) return;
      const note = net.msg = full ? '⏳ Online games are full right now. Keep this page open: you’ll go in by yourself when there’s a spot.' : `⏳ Room ${code} isn’t open yet. Keep this page open: you’ll go in by yourself when it is.`;
      render();
      await nap(full ? 10000 : 3000);
      if (stop) { if (net.msg === note) { net.msg = 'Tap Join to try again.'; render(); } return; }
    }
  } finally { document.removeEventListener('click', tapped, true); }
}

// 📅 This tab came from "Open the room" on a game night's page (pinochle/js/groups.js startNightRoom): the room is
// made, so save its code on the game night and tell everyone it's open. Once.
function nightRoomShown(code) {
  let n = null;
  try { n = JSON.parse(sessionStorage.getItem('jg.nightOpen') || 'null'); } catch (e) { return; }
  if (!n || !code) return;
  if (!(n.until > Date.now())) { try { sessionStorage.removeItem('jg.nightOpen'); } catch (e) { /* */ } return; }
  if (!location.pathname.includes(`/${n.game}/`)) return;
  try { sessionStorage.removeItem('jg.nightOpen'); } catch (e) { /* */ }
  // everyone's links depend on this, so a bad moment on the phone network gets a few more tries
  (async () => {
    for (let i = 0; i < 4; i++) {
      try { await (await import('./groups.js')).nightRoomMade(n.id, String(code).toUpperCase());
        try { sessionStorage.setItem('jg.nightLive', JSON.stringify({ id: n.id, code: String(code).toUpperCase(), path: location.pathname, until: Date.now() + 6 * 3600000 })); } catch (e) { /* */ }
        return; } catch (e) { await nap(3000 * (i + 1)); }
    }
    toast('😕 Couldn’t tell everyone the room is open. Share the room code with them.', 8000);
  })();
}

// While that room is still in this tab's address, keep telling the game night it's open (also after a reload). When it
// stops, the lists drop the game night after 15 minutes (groups.js nightOver).
async function nightAlive() {
  let n = null;
  try { n = JSON.parse(sessionStorage.getItem('jg.nightLive') || 'null'); } catch (e) { return; }
  if (!n || !(n.until > Date.now()) || n.path !== location.pathname) return;
  if (![...new URLSearchParams(location.search).values()].includes(n.code)) return;
  try { await (await import('./groups.js')).nightStillOpen(n.id, n.code); } catch (e) { /* next time */ }
}
if (typeof document !== 'undefined') setInterval(nightAlive, 4 * 60000);

// The "👥 Add friends" button for a game's end screen: the other signed-in players in the game, to ask to be friends
// (pinochle/js/friends.js). players: the game's players or seats, each with userId (or id) and name. Shown only when
// this device is signed in and someone else in the game has an account.
export function friendButton(players) {
  let me = null;
  try { me = JSON.parse(localStorage.getItem('pinochle.account') || 'null'); } catch (e) { /* */ }
  if (!me?.id) return '';
  const seen = new Set([me.id]), list = [];
  for (const p of players || []) {
    const id = p?.userId || p?.id;
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id) || seen.has(id)) continue;
    seen.add(id); list.push({ id, name: String(p.name || '').replace(/ 🤖$/, '').slice(0, 30) });
    if (list.length >= 30) break;
  }
  if (!list.length) return '';
  return `<button type="button" class="lh-help lh-inv" data-jg-befriend="${esc(JSON.stringify(list))}">👥 Add friends from this game<small>Then you can invite each other to play</small></button>`;
}

// What the shared turn time limit (hosttools.js TURN_TIMES) means, for the turn-taking games.
export const TURN_TIME_TEXT = 'How long each player gets for a turn. When the time runs out, the computer makes that one move for them, so nobody is left waiting. “∞ None” means there is no time limit.';
