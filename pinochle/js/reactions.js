// 😀 Quick reactions for the live online games, so players without a mic or camera can still cheer.
// While you're in an online room, 😀 and 💬 sit in the game's top bar, just before its #micBtn (which
// is itself inside the ☰ menu: topmenu.js). Tap 😀 for a
// bar of emoji; tapping one floats it up everyone's screen with your name under it. Nothing is saved.
// 💬 is typed chat (chat.js). On phones only 💬 shows, to save room: its panel has the emoji in it too.
// A device can send about one a second (and 5 every 6 seconds); the host drops anything faster, so
// nobody can flood the room.
//
// Each game makes one and hooks in its messages (see yaniv/game.js):
//   const reacts = new Reactions({
//     active: () => online(),                        // show the 😀 button? (checked a few times a second)
//     isHost: () => NET.mode === 'host',
//     mySeat: () => NET.seat,
//     nameOf: (seat) => ...,                          // the host's name for a seat (game or waiting room)
//     toHost: (m) => NET.net?.send(m),               // a player's device -> the host
//     toAll: (m) => NET.net?.broadcast(m),           // the host -> every player (and NET.watch?.toWatchers(m))
//     room: () => NET.code,                          // the room code (a new one starts an empty chat)
//   });
//   host:   at the top of hostOnMessage:  if (reacts.fromPlayer(seat, msg)) return;
//   player: at the top of clientOnMessage: if (reacts.fromHost(msg)) return;
// Bingo, whose rooms are bigger, passes { cap: ... } to keep it calm (see bingo/game.js).

import { Chat } from './chat.js';
import { watching } from './watch.js';
import { topMenu } from './topmenu.js';

export const REACTIONS = ['👏', '😂', '😮', '🔥', '👍', '😢', '🎉', '❤️',
  '😡', '😱', '🤔', '😎', '🤪', '🙈', '😴', '💪'];   // two rows of 8 in the chat panel, four rows of 4 under 😀

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.rx-tray{display:flex;gap:inherit;flex:none;align-items:center;position:relative}
.rx-tray[hidden],.rx-bar[hidden]{display:none!important}
.rx-tray.rx-float{position:fixed;z-index:72;top:calc(env(safe-area-inset-top) + 8px);right:calc(env(safe-area-inset-right) + 8px);gap:8px}
.rx-tray button{position:relative;cursor:pointer;-webkit-tap-highlight-color:transparent}
.rx-tray button.rx-plain{width:48px;height:48px;border:0;border-radius:14px;background:rgba(20,30,55,.8);font-size:25px;line-height:1;padding:0;display:grid;place-items:center}
.rx-tray button.on{background:#2bb673}
.rx-tray .jgt-btn[data-n]:not([data-n=""])::after{content:attr(data-n);position:absolute;top:-5px;right:-5px;min-width:22px;height:22px;box-sizing:border-box;padding:0 5px;border-radius:11px;
  background:#e03131;color:#fff;font:900 14px/22px system-ui,sans-serif;text-align:center}
.rx-btn.no{animation:rxno .35s}
@keyframes rxno{25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}
.rx-bar{position:fixed;z-index:72;display:grid;grid-template-columns:repeat(4,52px);gap:6px;
  padding:8px;border-radius:20px;background:rgba(20,30,55,.94);box-shadow:0 8px 26px rgba(0,0,0,.45)}
.rx-bar button{width:52px;height:52px;border:0;border-radius:14px;background:rgba(255,255,255,.12);font-size:30px;line-height:1;padding:0;cursor:pointer;
  -webkit-tap-highlight-color:transparent}
.rx-bar button:active{background:rgba(255,255,255,.3);transform:scale(.92)}
.rx-fly{position:fixed;z-index:95;bottom:22%;pointer-events:none;display:flex;flex-direction:column;align-items:center;transform:translateX(-50%);
  animation:rxfly 2.8s ease-out forwards;font:800 15px/1.1 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;color:#fff}
.rx-fly .e{font-size:54px;line-height:1.1;filter:drop-shadow(0 3px 6px rgba(0,0,0,.35))}
.rx-fly .n{margin-top:2px;padding:2px 9px;border-radius:10px;background:rgba(10,20,40,.78);max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@keyframes rxfly{0%{opacity:0;translate:0 30px;scale:.6}12%{opacity:1;translate:0 0;scale:1.15}22%{scale:1}75%{opacity:1}100%{opacity:0;translate:0 -46vh}}
/* the top bar is too full (see fit()): each step makes a bit more room */
.rx-fit1>h1{display:none!important}
.rx-fit2{gap:4px!important}
.rx-fit2>.icon,.rx-fit2>.ht-btn,.rx-fit2>.rx-tray>.icon{width:auto!important;min-width:42px!important;height:44px!important;font-size:20px!important;padding:0 3px!important}
.rx-fit3>#roomTag{display:none!important}
.rx-fit4{flex-wrap:wrap!important;row-gap:3px!important}
.rx-fit4>#status,.rx-fit4>#turnBox{order:20;flex-basis:100%!important}
@media (max-width:700px){.rx-tray .rx-btn{display:none!important}}
@media (prefers-reduced-motion:reduce){@keyframes rxfly{0%{opacity:0}10%{opacity:1}80%{opacity:1}100%{opacity:0}}}
`;

// Where the buttons go: just before the first of these that's on screen (each game's 🎤 button, kept hidden in its top bar).
const SPOTS = ['#micBtn', '#micG', '#micR', '#helperToggle'];
const shown = (el) => !!el && el.getClientRects().length > 0;
// Is the top bar behind a full-screen box right now (the waiting room, a menu, the end of a game)?
const covered = (bar) => {
  const r = bar.getBoundingClientRect(), y = r.top + Math.min(r.height / 2, 24);
  return [r.left + 4, r.right - 4].some((x) => !!document.elementFromPoint(x, y)?.closest('#overlay,.overlay,.ov'));
};

export class Reactions {
  constructor(o) {
    this.o = o;
    this.cap = o.cap || { gap: 800, max: 5, per: 6000 }; // at most `max` every `per` ms, `gap` ms apart
    this.mine = [];                 // when this device last sent
    this.seen = new Map();          // host: seat -> recent send times
    this.flying = 0;
    if (typeof document === 'undefined') return;
    const s = document.createElement('style');
    s.textContent = CSS;
    document.head.append(s);
    topMenu();   // ☰ holds 🎤 📷 ❓ and other options
    const make = (cls, text, label) => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.cls = cls; b.className = `${cls} rx-plain`; b.textContent = text; b.setAttribute('aria-label', label);
      return b;
    };
    this.btn = make('rx-btn', '😀', 'Send a reaction');
    this.chatBtn = make('jgt-btn', '💬', 'Chat');
    this.tray = document.createElement('span');
    this.tray.className = 'rx-tray rx-float';
    this.tray.hidden = true;
    this.tray.append(this.btn, this.chatBtn);
    this.bar = document.createElement('div');
    this.bar.className = 'rx-bar';
    this.bar.hidden = true;
    this.bar.innerHTML = REACTIONS.map((e) => `<button type="button" data-rx="${e}" aria-label="Send ${e}">${e}</button>`).join('');
    document.body.append(this.tray, this.bar);
    this.chat = new Chat(o, { btn: this.chatBtn, emoji: REACTIONS, react: (e) => this.send(e), below: () => this.below() });
    this.btn.addEventListener('click', (e) => { e.stopPropagation(); this.chat.toggle(false); this.toggle(); });
    this.chatBtn.addEventListener('click', (e) => { e.stopPropagation(); this.toggle(false); this.chat.toggle(); });
    this.bar.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-rx]');
      if (b) this.send(b.dataset.rx);
    });
    // a tap anywhere else closes the bar
    document.addEventListener('pointerdown', (e) => { if (!this.bar.hidden && !e.target.closest?.('.rx-bar,.rx-btn')) this.toggle(false); }, true);
    setInterval(() => this.check(), 400);
  }
  check() {
    let on = false, watch = false;
    try { on = !!this.o.active(); watch = !on && watching(); } catch (e) { /* the game isn't ready yet */ }
    if (on || watch) this.mount();
    if (this.tray.hidden === (on || watch)) this.tray.hidden = !(on || watch);
    this.btn.style.display = on ? '' : 'none';   // people watching can chat, but don't send reactions
    this.fit(on || watch);
    this.chat.check(on || watch);
    if (!on) this.toggle(false);
  }
  // Into the top bar that's showing, dressed like its other buttons. No top bar, or it's covered: the top right corner.
  mount() {
    const at = SPOTS.map((q) => document.querySelector(q)).find((el) => el && shown(el.parentElement) && !covered(el.parentElement)) || null;
    if (at ? this.tray.nextElementSibling === at : this.tray.parentElement === document.body) return;
    const look = at ? ['icon', 'iconbtn'].filter((c) => at.classList.contains(c)).join(' ') : '';
    for (const b of [this.btn, this.chatBtn]) b.className = `${b.dataset.cls} ${look || 'rx-plain'}`;
    this.tray.classList.toggle('rx-float', !at);
    if (at) at.before(this.tray); else document.body.append(this.tray);
    this.chat.place();
  }
  // Our two buttons (and the host's 👥) can make a top bar too full for a phone or an iPad held upright. Then make room, one
  // step at a time, until every button fits: no title, smaller buttons, no room code, the status text on its own line.
  fit(on) {
    const bar = on ? this.tray.parentElement : null, steps = [1, 2, 3, 4].map((n) => `rx-fit${n}`);
    if (this.fitted && this.fitted !== bar) { this.fitted.classList.remove(...steps); this.fitted = null; this.fitKey = ''; }
    if (!bar || bar === document.body || bar.matches('.top-media')) return;
    this.fitted = bar;
    const kids = [...bar.children].filter((el) => !el.matches('h1,#roomTag'));
    const key = `${innerWidth}:${kids.filter(shown).length}:${this.btn.style.display}`;
    if (key !== this.fitKey) { this.fitKey = key; bar.classList.remove(...steps); }
    const full = () => { const edge = Math.min(bar.getBoundingClientRect().right, document.documentElement.clientWidth); return [...bar.children].some((el) => shown(el) && el.getBoundingClientRect().right > edge + 1); };
    for (const c of steps) { if (!full()) break; bar.classList.add(c); }
    // the status text squeezed to nothing: it matters more than the room code (👥 and the waiting room show that too)
    const st = bar.querySelector(':scope>#status,:scope>#turnBox');
    if (st && shown(st) && st.textContent.trim() && st.getBoundingClientRect().width < 70) bar.classList.add(steps[2]);
  }
  // Where things that open from the buttons go: just under them, and always fully on screen.
  below() {
    const r = this.tray.getBoundingClientRect(), wide = innerWidth;
    return { top: Math.round((r.height ? r.bottom : 56) + 8), right: Math.round(Math.max(8, Math.min(wide - r.right, wide - 388))) };
  }
  toggle(open = this.bar.hidden) {
    this.bar.hidden = !open;
    this.btn.classList.toggle('on', open);
    clearTimeout(this.closeTimer);
    if (!open) return;
    const { top, right } = this.below();
    this.bar.style.top = `${top}px`; this.bar.style.right = `${right}px`;
    this.closeTimer = setTimeout(() => this.toggle(false), 8000);
  }
  // Too many, too fast?
  tooFast(list, now) {
    while (list.length && now - list[0] > this.cap.per) list.shift();
    return list.length >= this.cap.max || (list.length && now - list[list.length - 1] < this.cap.gap);
  }
  send(e) {
    if (!REACTIONS.includes(e)) return;
    const now = Date.now();
    if (this.tooFast(this.mine, now)) {
      this.btn.classList.remove('no'); void this.btn.offsetWidth; this.btn.classList.add('no');
      return;
    }
    this.mine.push(now);
    this.toggle(false); // close the bar, so it doesn't sit over the game's buttons
    const seat = this.o.mySeat();
    this.show(e, 'You');
    if (this.o.isHost()) this.o.toAll({ t: 'react', e, seat, name: this.o.nameOf(seat) || '' });
    else this.o.toHost({ t: 'react', e });
  }
  // Host: a player sent one. True if it was a reaction message (handled here).
  fromPlayer(seat, msg) {
    if (this.chat?.fromPlayer(seat, msg)) return true;
    if (!msg || msg.t !== 'react') return false;
    if (!REACTIONS.includes(msg.e)) return true;
    const now = Date.now();
    const list = this.seen.get(seat) || [];
    this.seen.set(seat, list);
    if (this.tooFast(list, now - 150)) return true; // a little slack for the network
    list.push(now);
    const name = String(this.o.nameOf(seat) || 'Someone').slice(0, 20);
    this.show(msg.e, name);
    this.o.toAll({ t: 'react', e: msg.e, seat, name });
    return true;
  }
  // Player: the host passed one on. True if it was a reaction message.
  fromHost(msg) {
    if (this.chat?.fromHost(msg)) return true;
    if (!msg || msg.t !== 'react') return false;
    if (!REACTIONS.includes(msg.e)) return true;
    if (msg.seat === this.o.mySeat()) return true; // mine: already shown when I tapped
    this.show(msg.e, String(msg.name || 'Someone').slice(0, 20));
    return true;
  }
  show(e, name) {
    if (typeof document === 'undefined' || this.flying >= 14) return;
    if (document.visibilityState === 'hidden') return;
    const el = document.createElement('div');
    el.className = 'rx-fly';
    el.style.left = `${12 + Math.random() * 76}%`;
    el.innerHTML = `<span class="e">${e}</span><span class="n">${esc(name)}</span>`;
    this.flying++;
    const done = () => { if (!el.isConnected) return; el.remove(); this.flying--; };
    el.addEventListener('animationend', done);
    setTimeout(done, 3500);
    document.body.append(el);
  }
}
