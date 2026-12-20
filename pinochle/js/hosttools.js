// Host tools for the online games, so nobody gets stuck:
//  - a 👥 button (host only) that opens a players panel: who is here, away, or played by the computer,
//    with "✖ Take out" for anyone who is stuck (asks first);
//  - a countdown clock pill for turn time limits, shown on every device.
// It brings its own styles and screens, so it looks the same on top of any game.
// Used by Yaniv, Casino, Chinese Patience, Tile Tycoon, Capture the Flag, Pinochle, Mind Match and Letter Lists.

// Turn time limits for the turn-taking games (seconds; 0 = no limit). 2 minutes to start.
export const TURN_TIMES = [[60, '1 min'], [120, '2 min'], [300, '5 min'], [0, '∞ None']];
export const TURN_DEFAULT = 120;
export const okTurnTime = (v) => TURN_TIMES.some((o) => o[0] === v);

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.ht-btn{min-width:52px;height:52px;display:grid;place-items:center;font-size:24px;background:rgba(255,255,255,.13);border:0;border-radius:14px;color:#fff;flex:none;padding:0 10px;cursor:pointer;position:relative;z-index:46}
@media (max-width:700px){.ht-btn{min-width:44px;height:44px;font-size:20px;padding:0 6px}}
.ht-clock{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 70px);transform:translateX(-50%);z-index:45;pointer-events:none;background:rgba(10,20,40,.85);color:#fff;
  font:800 20px/1 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;padding:8px 14px;border-radius:14px;box-shadow:0 4px 14px rgba(0,0,0,.4);pointer-events:none;white-space:nowrap;font-variant-numeric:tabular-nums}
.ht-clock[hidden]{display:none}
.ht-clock.high{top:calc(env(safe-area-inset-top) + 32px)}
.ht-btn[hidden],.ht-ov[hidden],.ht-clock[hidden]{display:none!important}
.ht-clock.low{background:#e03131;animation:htpulse 1s infinite}
@keyframes htpulse{50%{transform:translateX(-50%) scale(1.08)}}
.ht-ov{position:fixed;inset:0;z-index:60;background:rgba(5,10,25,.75);display:grid;place-items:center;padding:12px;font:17px/1.3 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;color:#fff}
.ht-ov[hidden]{display:none}
.ht-box{background:#24395e;border-radius:24px;padding:20px;max-width:620px;width:100%;max-height:94dvh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.5);text-align:center}
.ht-box h2{margin:0 0 8px;font-size:28px}
.ht-box p{margin:8px 0}
.ht-soft{color:#b9cbe6;font-size:15px}
.ht-row{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.08);border-radius:12px;padding:6px 10px;margin:6px 0;text-align:left}
.ht-row .av{font-size:26px;display:inline-flex;align-items:center}
.ht-row .nm{flex:1;min-width:0;font-weight:800;font-size:19px;overflow:hidden;text-overflow:ellipsis}
.ht-row .nm small{display:block;font-weight:600;font-size:14px;color:#b9cbe6}
.ht-b{font:inherit;font-weight:800;font-size:17px;color:#fff;border:0;border-radius:14px;min-height:48px;padding:0 14px;cursor:pointer;background:#47698c;box-shadow:0 4px 0 #2e4a68;white-space:nowrap}
.ht-b.kick{background:#c92a2a;box-shadow:0 4px 0 #8f1d1d}
.ht-b.go{background:#2bb673;box-shadow:0 4px 0 #1d7f50}
.ht-b:active{transform:translateY(3px);box-shadow:none}
.ht-acts{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:14px}
.ht-code{font-weight:900;color:#ffe066;font-size:24px;letter-spacing:3px}
`;
let styled = false;
function style() {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.append(s);
}

export class HostTools {
  // opts: {
  //   before: element the 👥 button goes in front of (in the game's top bar),
  //   rows(): [{ seat, name, avatar (html), status (text), canKick, actions: [{ id, label, kind }] }],
  //   kickText(row): what "Take out" does in this game (one sentence),
  //   onKick(seat), onAction(id, seat),
  //   code(): the room code (shown so new people can join), note: extra line under the title,
  // }
  constructor(opts) {
    style();
    this.o = opts;
    this.ask = null;   // seat waiting for "are you sure?"
    this.btn = document.createElement('button');
    this.btn.className = 'ht-btn';
    this.btn.type = 'button';
    this.btn.textContent = '👥';
    this.btn.setAttribute('aria-label', 'Players (host)');
    this.btn.hidden = true;
    this.btn.onclick = () => this.open();
    if (opts.before) {
      // match the size of the game's own top-bar buttons
      if (opts.before.className) this.btn.className = opts.before.className + ' ht-btn';
      opts.before.parentNode.insertBefore(this.btn, opts.before);
    }
    this.ov = document.createElement('div');
    this.ov.className = 'ht-ov';
    this.ov.hidden = true;
    this.ov.innerHTML = '<div class="ht-box"></div>';
    this.ov.addEventListener('click', (e) => {
      if (e.target === this.ov) { this.close(); return; }
      const b = e.target.closest('[data-ht]');
      if (!b) return;
      const seat = Number(b.dataset.seat), id = b.dataset.ht;
      if (id === 'close') this.close();
      else if (id === 'ask') { this.ask = seat; this.draw(); }
      else if (id === 'no') { this.ask = null; this.draw(); }
      else if (id === 'kick') { this.ask = null; this.o.onKick(seat); this.draw(); }
      else { this.o.onAction?.(id, seat); this.draw(); }
    });
    document.body.append(this.ov);
    this.clockEl = document.createElement('div');
    this.clockEl.className = 'ht-clock';
    this.clockEl.hidden = true;
    document.body.append(this.clockEl);
    this.until = 0; this.label = '';
    setInterval(() => this.tickClock(), 500);
  }
  // Show the 👥 button (host, in a game or lobby) or hide it.
  show(on) { this.btn.hidden = !on; if (!on) this.close(); }
  open() { this.ask = null; this.ov.hidden = false; this.draw(); }
  close() { this.ov.hidden = true; this.ask = null; }
  get isOpen() { return !this.ov.hidden; }
  // Redraw if open (call from the game's render()).
  refresh() { if (this.isOpen) this.draw(); }
  draw() {
    const box = this.ov.firstChild;
    const rows = this.o.rows() || [];
    if (this.ask != null) {
      const r = rows.find((x) => x.seat === this.ask);
      if (!r) { this.ask = null; return this.draw(); }
      box.innerHTML = `<h2>✖ Take ${esc(r.name)} out?</h2><p>${esc(this.o.kickText ? this.o.kickText(r) : 'The game won’t wait for them anymore.')}</p>
        <p class="ht-soft">They can come back with the room code.</p>
        <div class="ht-acts"><button class="ht-b" data-ht="no">↩️ No</button><button class="ht-b kick" data-ht="kick" data-seat="${r.seat}">✖ Take out</button></div>`;
      return;
    }
    const code = this.o.code?.();
    box.innerHTML = `<h2>👥 Players</h2>${code ? `<p>🌐 Room code <span class="ht-code">${esc(code)}</span></p>` : ''}
      <p class="ht-soft">${esc(this.o.note || 'If someone has left or is stuck, take them out so the game can go on.')}</p>
      ${rows.map((r) => `<div class="ht-row"><span class="av">${r.avatar || '🙂'}</span><span class="nm">${esc(r.name)}<small>${esc(r.status || '')}</small></span>
        ${(r.actions || []).map((a) => `<button class="ht-b ${a.kind || ''}" data-ht="${esc(a.id)}" data-seat="${r.seat}">${esc(a.label)}</button>`).join('')}
        ${r.canKick ? `<button class="ht-b kick" data-ht="ask" data-seat="${r.seat}">✖ Take out</button>` : ''}</div>`).join('')}
      <div class="ht-acts"><button class="ht-b go" data-ht="close">👍 Done</button></div>`;
  }
  // The countdown pill: until = this device's clock time (ms) when time runs out, 0 = hide.
  // high: sit higher, over the top of a full-screen pop-up (leave about 44 px at the top of the pop-up for it).
  clock(until, label = '', high = false) { this.until = until || 0; this.label = label; this.clockEl.classList.toggle('high', !!high); this.tickClock(); }
  tickClock() {
    const el = this.clockEl;
    if (!this.until) { el.hidden = true; return; }
    const left = Math.max(0, Math.ceil((this.until - Date.now()) / 1000));
    el.hidden = false;
    const txt = `⏱️ ${this.label ? this.label + ' ' : ''}${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (el.textContent !== txt) el.textContent = txt;
    el.classList.toggle('low', left <= 10);
  }
}

// Turn timer bookkeeping for the host of a turn-taking game.
// key(): a string that changes on every new turn ('' when no one is on a clock, e.g. a computer's turn
// or between rounds). When the key changes, the clock restarts; when it runs out, onTimeUp() is called once.
export class TurnClock {
  constructor({ key, seconds, onTimeUp }) {
    this.key = key; this.seconds = seconds; this.onTimeUp = onTimeUp;
    this.last = null; this.ends = 0;
    setInterval(() => this.check(), 500);
    (window.__turnClocks ||= []).push(this);   // lets tests run the clock out early
  }
  // Call after every change on the host. Returns the end time (host clock, ms) or 0.
  update() {
    const k = this.key() || '';
    if (k !== this.last) {
      this.last = k;
      const s = k ? this.seconds() : 0;
      this.ends = s ? Date.now() + s * 1000 : 0;
    }
    return this.ends;
  }
  reset() { this.last = null; this.ends = 0; }
  check() {
    if (!this.ends || Date.now() < this.ends) return;
    if ((this.key() || '') !== this.last) { this.update(); return; }
    this.ends = 0;
    this.onTimeUp();
  }
}
