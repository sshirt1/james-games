// 💬 Typed chat for the live online games, for players who can't use (or don't want) a mic.
// Every game gets it from its Reactions object (reactions.js makes the Chat and puts 💬 in the top bar next to 😀),
// so a game with quick reactions has chat with no code of its own. It needs `room: () => NET.code` in the options.
//
// Messages go through the host: a player sends {t:'chat', list:[{id, text}]} to the host, who checks it, adds the
// name and time and passes it on to everyone as {t:'chat', list:[{id, seat, name, text, at}]}. Someone who joins or
// comes back asks with {t:'chat-get'} and gets the last messages ({t:'chat', old:true, list}).
// Nothing goes to the database: the chat is only on the devices in the room, and a new room code starts empty.
// People watching (watch.js) can read and write too.
//
// Options besides the Reactions ones:
//   chatGap: () => ms    big rooms (Bingo): the host sends new messages to everyone at most this often, several at
//                        once, and doesn't send older messages to people who join.
import { onWatcherChat } from './watch.js';

export const MAX_TEXT = 200;
const KEEP = 80, OLD = 50;                       // messages kept, and sent to someone who joins
const CAP = { gap: 400, max: 8, per: 12000 };    // a device can send at most `max` every `per` ms
const SAVE = 'jgChat.log';                       // sessionStorage: { room, list }, so a reload keeps the chat

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const cleanChat = (t) => (typeof t === 'string' ? t : '').replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT).trim();
const okId = (id) => typeof id === 'string' && /^[a-z0-9]{6,24}$/.test(id);
const newId = () => (Math.random().toString(36).slice(2, 12) + Date.now().toString(36)).slice(0, 24);

const CSS = `
.jgt-panel{position:fixed;z-index:73;display:flex;flex-direction:column;width:min(304px,calc(100vw - 16px));box-sizing:border-box;background:#1d2b4a;color:#fff;border-radius:18px;
  box-shadow:0 10px 34px rgba(0,0,0,.55);padding:8px;gap:6px;font:16px/1.3 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;text-align:left}
.jgt-panel[hidden]{display:none!important}
.jgt-top{display:flex;align-items:center;gap:8px;font-weight:900;font-size:17px;padding-left:4px}
.jgt-top span{flex:1}
.jgt-panel button{font:inherit;font-weight:900;border:0;border-radius:12px;min-width:44px;height:44px;padding:0;color:#fff;background:rgba(255,255,255,.15);cursor:pointer;
  -webkit-tap-highlight-color:transparent;flex:none}
.jgt-panel .jgt-send{background:#2bb673;font-size:20px;min-width:48px}
.jgt-emo{display:none;grid-template-columns:repeat(8,1fr);gap:3px}
.jgt-emo button{min-width:0;padding:0;height:40px;font-size:22px}
.jgt-list{flex:1;min-height:40px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;display:flex;flex-direction:column;gap:6px;padding:2px}
.jgt-m{max-width:86%;align-self:flex-start;background:rgba(255,255,255,.13);border-radius:6px 16px 16px 16px;padding:5px 12px 7px;overflow-wrap:anywhere;
  -webkit-user-select:text;user-select:text}
.jgt-m b{display:block;font-size:13px;opacity:.8}
.jgt-m.me{align-self:flex-end;background:#1c7ed6;border-radius:16px 6px 16px 16px}
.jgt-none{margin:auto;opacity:.75;text-align:center;padding:8px}
.jgt-form{display:flex;gap:8px;margin:0}
.jgt-form input{flex:1;min-width:0;height:44px;box-sizing:border-box;font:inherit;font-size:16px;color:#14203a;background:#fff;border:3px solid transparent;border-radius:14px;padding:0 12px;margin:0;
  -webkit-user-select:text;user-select:text;touch-action:auto;text-transform:none;letter-spacing:0;text-align:left}
.jgt-form input:focus{outline:none;border-color:#ffd43b}
.jgt-form.no{animation:jgtno .35s}
@keyframes jgtno{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
.jgt-pops{position:fixed;z-index:74;display:flex;flex-direction:column;align-items:flex-end;gap:6px;pointer-events:none;max-width:min(320px,72vw)}
.jgt-pop{background:rgba(20,30,55,.93);color:#fff;border-radius:16px;padding:7px 13px;font:700 16px/1.3 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;
  box-shadow:0 4px 14px rgba(0,0,0,.4);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;animation:jgtin .2s ease-out}
.jgt-pop b{color:#ffd43b}
@keyframes jgtin{from{opacity:0;transform:translateY(-8px)}}
@media (max-width:700px){.jgt-emo{display:grid}.jgt-short .jgt-emo button:nth-child(n+9),.jgt-tiny .jgt-emo,.jgt-typing .jgt-emo{display:none}}
@media (prefers-reduced-motion:reduce){.jgt-pop,.jgt-form.no{animation:none}}
`;

export class Chat {
  // o: the game's Reactions options. ui: { btn, emoji: [...], react(e), below() -> {top, right} } from reactions.js.
  constructor(o, ui) {
    this.o = o; this.ui = ui;
    this.room = ''; this.list = []; this.unread = 0;
    this.sent = [];              // when this device last sent
    this.seen = new Map();       // host: who -> recent send times
    this.queue = []; this.lastOut = 0; this.outTimer = 0;   // host, with chatGap
    this.on = false; this.asks = 0; this.askAt = 0; this.told = false;
    onWatcherChat((w, msg) => this.fromPlayer(`w${w.id}`, msg, `👀 ${w.name}`));
    if (typeof document === 'undefined') return;
    const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
    this.panel = document.createElement('div');
    this.panel.className = 'jgt-panel'; this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog'); this.panel.setAttribute('aria-label', 'Chat');
    this.panel.innerHTML = `<div class="jgt-top"><span>💬 Chat</span><button type="button" data-jgt="close" aria-label="Close chat">✕</button></div>
      <div class="jgt-emo">${ui.emoji.map((e) => `<button type="button" data-jgt="e" data-e="${e}" aria-label="Send ${e}">${e}</button>`).join('')}</div>
      <div class="jgt-list" aria-live="polite"></div>
      <form class="jgt-form" autocomplete="off"><input type="text" maxlength="${MAX_TEXT}" placeholder="Type a message" aria-label="Type a message" enterkeyhint="send"><button class="jgt-send" aria-label="Send">➤</button></form>`;
    this.box = this.panel.querySelector('.jgt-list');
    this.form = this.panel.querySelector('form');
    this.input = this.panel.querySelector('input');
    this.pops = document.createElement('div'); this.pops.className = 'jgt-pops'; this.pops.setAttribute('aria-live', 'polite');
    document.body.append(this.panel, this.pops);
    this.form.addEventListener('submit', (e) => { e.preventDefault(); this.send(this.input.value); });
    this.panel.addEventListener('click', (e) => {
      const b = e.target.closest('[data-jgt]');
      if (b?.dataset.jgt === 'close') this.toggle(false);
      else if (b) ui.react(b.dataset.e);
    });
    // Typing here must never reach the game (some games play with the keyboard, or listen for every tap).
    for (const ev of ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'change', 'paste', 'submit', 'focusin', 'focusout']) {
      this.panel.addEventListener(ev, (e) => { if (ev === 'keydown') { if (e.key === 'Tab') this.leaveAt = Date.now(); if (e.key === 'Escape') this.toggle(false); } e.stopPropagation(); }, { passive: true });
    }
    // Some games put the cursor in their own answer box when the screen changes: keep it here while someone is typing
    // (unless they tapped somewhere else themselves).
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('.jgt-panel,.rx-tray')) this.leaveAt = Date.now(); }, true);
    this.input.addEventListener('blur', (e) => {
      if (!e.relatedTarget || this.panel.contains(e.relatedTarget) || this.panel.hidden || Date.now() - (this.leaveAt || 0) < 600) return;
      setTimeout(() => { if (!this.panel.hidden) this.input.focus({ preventScroll: true }); }, 0);
    });
    const place = () => this.place();
    this.input.addEventListener('focus', place);
    this.input.addEventListener('blur', () => setTimeout(place, 150));   // (after a tap on ➤ or an emoji has landed)
    addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
  }

  /* ───────── the room ───────── */
  // A different room code: forget the last room's chat.
  sync() {
    let r = '';
    try { r = String(this.o.room?.() || ''); } catch (e) { /* the game isn't ready yet */ }
    if (!r || r === this.room) return;
    this.room = r; this.list = []; this.unread = 0; this.queue = []; this.seen.clear();
    try {
      const s = JSON.parse(sessionStorage.getItem(SAVE));
      if (s && s.room === r && Array.isArray(s.list)) this.list = s.list.filter((m) => m && okId(m.id) && typeof m.text === 'string').slice(-KEEP);
    } catch (e) { /* */ }
    if (this.input) this.input.value = '';
    this.draw();
  }
  save() { try { sessionStorage.setItem(SAVE, JSON.stringify({ room: this.room, list: this.list })); } catch (e) { /* */ } }
  // Checked a few times a second (reactions.js): is chat on right now?
  check(on) {
    this.sync();
    if (on && !this.on) { this.asks = 0; this.told = false; this.askAt = 0; }
    this.on = on;
    if (!on) { if (this.panel && !this.panel.hidden) this.toggle(false); return; }
    // Just came in (or back): ask for what was said before.
    if (!this.o.isHost() && !this.o.chatGap && !this.told && this.asks < 3 && Date.now() - this.askAt > 3000) {
      this.asks++; this.askAt = Date.now();
      this.o.toHost({ t: 'chat-get' });
    }
  }

  /* ───────── sending ───────── */
  tooFast(list, now) {
    while (list.length && now - list[0] > CAP.per) list.shift();
    return list.length >= CAP.max || (list.length > 0 && now - list[list.length - 1] < CAP.gap);
  }
  send(raw) {
    const text = cleanChat(raw), now = Date.now();
    if (!text || !this.on) return;
    if (this.tooFast(this.sent, now)) {   // too many, too fast: the message stays in the box
      this.form.classList.remove('no'); void this.form.offsetWidth; this.form.classList.add('no');
      return;
    }
    this.sent.push(now);
    this.input.value = '';
    const seat = this.o.mySeat(), m = { id: newId(), seat, name: this.o.nameOf(seat) || 'Someone', text, at: now, me: true };
    this.add([m]);
    if (this.o.isHost()) this.out({ ...m, me: undefined });
    else this.o.toHost({ t: 'chat', list: [{ id: m.id, text }] });
  }
  // Host: pass a message on to everyone (in a big room several at once, not too often).
  out(m) {
    this.queue.push(m);
    const flush = () => { this.outTimer = 0; const list = this.queue.splice(0, 20); if (!list.length) return; this.lastOut = Date.now(); this.o.toAll({ t: 'chat', list }); if (this.queue.length) this.later(flush); };
    if (!this.o.chatGap) return flush();
    this.later(flush);
  }
  later(flush) { if (!this.outTimer) this.outTimer = setTimeout(flush, Math.max(0, this.lastOut + this.o.chatGap() - Date.now())); }

  /* ───────── receiving ───────── */
  // Host: from a player (by seat) or a watcher. True if it was a chat message.
  fromPlayer(who, msg, watcherName) {
    if (!msg || (msg.t !== 'chat' && msg.t !== 'chat-get')) return false;
    this.sync();
    if (msg.t === 'chat-get') {
      if (this.o.chatGap) return true;
      const key = `get:${who}`, now = Date.now(), last = this.seen.get(key) || 0;
      if (now - last < 1500) return true;
      this.seen.set(key, now);
      this.o.toAll({ t: 'chat', old: true, list: this.list.slice(-OLD).map(({ me, ...m }) => m) });
      return true;
    }
    const x = Array.isArray(msg.list) ? msg.list[0] : null, text = cleanChat(x?.text), now = Date.now();
    if (!text || !okId(x.id) || this.list.some((m) => m.id === x.id)) return true;
    const times = this.seen.get(who) || [];
    this.seen.set(who, times);
    if (this.tooFast(times, now + 300)) return true;   // a little slack for the network
    times.push(now);
    const m = { id: x.id, seat: watcherName ? -1 : who, name: String(watcherName || this.o.nameOf(who) || 'Someone').slice(0, 24), text, at: now };
    this.add([m]);
    this.out(m);
    return true;
  }
  // Player or watcher: from the host. True if it was a chat message.
  fromHost(msg) {
    if (!msg || msg.t !== 'chat') return false;
    this.sync();
    if (msg.old) this.told = true;
    const list = (Array.isArray(msg.list) ? msg.list : []).slice(0, OLD).map((m) => ({
      id: m?.id, seat: m?.seat ?? -1, name: String(m?.name || 'Someone').slice(0, 24), text: cleanChat(m?.text), at: Number(m?.at) || Date.now(),
    })).filter((m) => okId(m.id) && m.text);
    this.add(list, !!msg.old);
    return true;
  }
  add(list, old = false) {
    let fresh = 0;
    for (const m of list) {
      const have = this.list.find((x) => x.id === m.id);
      if (have) { have.at = m.at; continue; }   // mine coming back from the host, or one I already have
      this.list.push(m); fresh++;
      if (old || m.me) continue;
      if (!this.panel || this.panel.hidden) { this.unread++; this.pop(m); }
    }
    this.list.sort((a, b) => a.at - b.at);
    this.list = this.list.slice(-KEEP);
    this.save();
    if (fresh) this.draw();
  }

  /* ───────── on screen ───────── */
  toggle(open = this.panel.hidden) {
    this.panel.hidden = !open;
    this.ui.btn.classList.toggle('on', open);
    if (!open) { this.input.blur(); return; }
    this.unread = 0; this.pops.innerHTML = '';
    this.draw(); this.place();
    this.box.scrollTop = this.box.scrollHeight;
    // With a real keyboard, start typing right away. On a tablet that would pop the keyboard up over the game.
    if (matchMedia('(hover:hover) and (pointer:fine)').matches) this.input.focus({ preventScroll: true });
  }
  // A small box at the right edge, under the top bar. It's short enough to sit above the on-screen keyboard, so tapping the
  // text box doesn't move it or change its size (only a very low screen, like a phone on its side, makes it shorter).
  place() {
    if (!this.panel) return;
    const { top, right } = this.ui.below(), vv = window.visualViewport;
    const vTop = vv?.offsetTop || 0, vH = vv?.height || innerHeight;
    const here = document.activeElement === this.input, typing = here && !matchMedia('(hover:hover) and (pointer:fine)').matches;
    if (!here || !this.full) { this.full = Math.max(200, Math.min(300, Math.round(innerHeight * 0.4))); this.top = top; }
    const y = Math.max(this.top, vTop + 6), tall = Math.max(150, Math.min(this.full, vTop + vH - y - 6));
    this.panel.style.top = `${y}px`;
    this.panel.style.right = 'calc(env(safe-area-inset-right) + 8px)';
    this.panel.style.height = `${tall}px`;
    this.panel.classList.toggle('jgt-typing', typing);         // the messages get the emoji's room
    this.panel.classList.toggle('jgt-short', tall < 245);      // little room: one row of emoji, or none
    this.panel.classList.toggle('jgt-tiny', tall < 200);
    this.pops.style.top = `${top}px`; this.pops.style.right = `${right}px`;
    if (here) this.box.scrollTop = this.box.scrollHeight;
  }
  pop(m) {
    if (!this.pops || !this.on) return;
    this.place();
    const el = document.createElement('div');
    el.className = 'jgt-pop';
    el.innerHTML = `<b>${esc(m.name)}:</b> ${esc(m.text)}`;
    this.pops.append(el);
    while (this.pops.children.length > 3) this.pops.firstChild.remove();
    setTimeout(() => el.remove(), 5000 + m.text.length * 30);
  }
  draw() {
    if (!this.panel) return;
    this.ui.btn.dataset.n = this.unread ? (this.unread > 9 ? '9+' : this.unread) : '';
    this.ui.btn.setAttribute('aria-label', this.unread ? `Chat, ${this.unread} new` : 'Chat');
    if (this.panel.hidden) return;
    const atEnd = this.box.scrollHeight - this.box.scrollTop - this.box.clientHeight < 60 || this.list.at(-1)?.me;
    this.box.innerHTML = this.list.length
      ? this.list.map((m) => `<div class="jgt-m ${m.me ? 'me' : ''}"><b>${esc(m.me ? 'You' : m.name)}</b>${esc(m.text)}</div>`).join('')
      : `<div class="jgt-none">Say hi! 👋<br>Everyone in the room can read this.</div>`;
    if (atEnd) this.box.scrollTop = this.box.scrollHeight;
  }
}
