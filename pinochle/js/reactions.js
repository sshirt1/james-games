// 😀 Quick reactions for the live online games, so players without a mic or camera can still cheer.
// While you're in an online room, a small 😀 button sits at the edge of the screen. Tap it for a bar of
// emoji; tapping one floats it up everyone's screen with your name under it. Nothing is saved.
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
//     toAll: (m) => NET.net?.broadcast(m),           // the host -> every player
//   });
//   host:   at the top of hostOnMessage:  if (reacts.fromPlayer(seat, msg)) return;
//   player: at the top of clientOnMessage: if (reacts.fromHost(msg)) return;
// Bingo, whose rooms are bigger, passes { cap: ... } to keep it calm (see bingo/game.js).

export const REACTIONS = ['👏', '😂', '😮', '🔥', '👍', '😢', '🎉', '❤️'];

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.rx-btn{position:fixed;z-index:44;left:calc(env(safe-area-inset-left) + 6px);top:50%;transform:translateY(-50%);width:50px;height:50px;border-radius:50%;
  border:0;background:rgba(20,30,55,.72);box-shadow:0 3px 10px rgba(0,0,0,.35);font-size:28px;line-height:1;display:grid;place-items:center;cursor:pointer;
  -webkit-tap-highlight-color:transparent;padding:0;opacity:.85}
.rx-btn:active,.rx-btn.on{opacity:1;background:rgba(43,182,115,.9)}
.rx-btn[hidden],.rx-bar[hidden]{display:none!important}
.rx-btn.no{animation:rxno .35s}
@keyframes rxno{25%{transform:translate(-5px,-50%)}75%{transform:translate(5px,-50%)}}
.rx-bar{position:fixed;z-index:44;left:calc(env(safe-area-inset-left) + 62px);top:50%;transform:translateY(-50%);display:grid;grid-template-columns:repeat(4,52px);gap:6px;
  padding:8px;border-radius:20px;background:rgba(20,30,55,.92);box-shadow:0 8px 26px rgba(0,0,0,.45)}
.rx-bar button{width:52px;height:52px;border:0;border-radius:14px;background:rgba(255,255,255,.12);font-size:30px;line-height:1;padding:0;cursor:pointer;
  -webkit-tap-highlight-color:transparent}
.rx-bar button:active{background:rgba(255,255,255,.3);transform:scale(.92)}
.rx-fly{position:fixed;z-index:95;bottom:22%;pointer-events:none;display:flex;flex-direction:column;align-items:center;transform:translateX(-50%);
  animation:rxfly 2.8s ease-out forwards;font:800 15px/1.1 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;color:#fff}
.rx-fly .e{font-size:54px;line-height:1.1;filter:drop-shadow(0 3px 6px rgba(0,0,0,.35))}
.rx-fly .n{margin-top:2px;padding:2px 9px;border-radius:10px;background:rgba(10,20,40,.78);max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@keyframes rxfly{0%{opacity:0;translate:0 30px;scale:.6}12%{opacity:1;translate:0 0;scale:1.15}22%{scale:1}75%{opacity:1}100%{opacity:0;translate:0 -46vh}}
@media (max-width:700px){.rx-btn{width:44px;height:44px;font-size:24px}.rx-bar{left:calc(env(safe-area-inset-left) + 56px)}}
@media (prefers-reduced-motion:reduce){@keyframes rxfly{0%{opacity:0}10%{opacity:1}80%{opacity:1}100%{opacity:0}}}
`;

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
    this.btn = document.createElement('button');
    this.btn.className = 'rx-btn';
    this.btn.type = 'button';
    this.btn.hidden = true;
    this.btn.textContent = '😀';
    this.btn.setAttribute('aria-label', 'Send a reaction');
    this.bar = document.createElement('div');
    this.bar.className = 'rx-bar';
    this.bar.hidden = true;
    this.bar.innerHTML = REACTIONS.map((e) => `<button type="button" data-rx="${e}" aria-label="Send ${e}">${e}</button>`).join('');
    document.body.append(this.btn, this.bar);
    this.btn.addEventListener('click', (e) => { e.stopPropagation(); this.toggle(); });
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
    let on = false;
    try { on = !!this.o.active(); } catch (e) { /* the game isn't ready yet */ }
    if (this.btn.hidden === on) this.btn.hidden = !on;
    if (!on) this.toggle(false);
  }
  toggle(open = this.bar.hidden) {
    this.bar.hidden = !open;
    this.btn.classList.toggle('on', open);
    clearTimeout(this.closeTimer);
    if (open) this.closeTimer = setTimeout(() => this.toggle(false), 8000);
  }
  // Too many, too fast?
  tooFast(list, now) {
    while (list.length && now - list[0] > this.cap.per) list.shift();
    return list.length >= this.cap.max || (list.length && now - list[list.length - 1] < this.cap.gap);
  }
  send(e) {
    if (!REACTIONS.includes(e)) return;
    const now = Date.now();
    clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(() => this.toggle(false), 8000);
    if (this.tooFast(this.mine, now)) {
      this.btn.classList.remove('no'); void this.btn.offsetWidth; this.btn.classList.add('no');
      return;
    }
    this.mine.push(now);
    const seat = this.o.mySeat();
    this.show(e, 'You');
    if (this.o.isHost()) this.o.toAll({ t: 'react', e, seat, name: this.o.nameOf(seat) || '' });
    else this.o.toHost({ t: 'react', e });
  }
  // Host: a player sent one. True if it was a reaction message (handled here).
  fromPlayer(seat, msg) {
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
