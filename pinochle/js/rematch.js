// 🔁 Play again for the live online games.
// On the end screen everyone taps "✅ I'm in" or "👋 Not this time", and everyone sees who's in, who's out and
// who's still deciding. The host taps "▶️ Start" to play again in the same room, with the same settings and the
// players who are in (the others go back to the game's start screen with a friendly note).
//
// Host handoff: the room lives on the host's device, so if the host leaves the end screen (or the waiting room),
// the first player who tapped "I'm in" (in the waiting room: the first player who joined) opens the room again
// with the same code and settings, and the others who are in join it by themselves. When the host taps Leave we
// know at once; if the host's device just goes away, the new host waits ~20 seconds first, in case it comes back.
// A game in the middle of play is handed over by backup.js (⭐ backup host).
//
// Each game makes one (see yaniv/game.js):
//   const again = new Rematch({
//     phase: () => 'lobby' | 'over' | '',          // where this device is in an online room ('' = anywhere else)
//     isHost: () => NET.mode === 'host',
//     mySeat: () => NET.seat,
//     people: () => [{ seat, name, host, bot, gone }], // the players on the end screen (or in the waiting room)
//     toHost: (m) => NET.net?.send(m), toAll: (m) => NET.net?.broadcast(m),
//     changed: () => render(),                        // something to redraw
//     start: (keep, drop) => {},                      // host: new game with seats `keep`; `drop` are people who aren't in
//     takeOver: () => {},                             // this device opens the room again as the new host (same code, settings)
//     quit: (text) => {},                             // leave the room and go to the start screen, with a note
//     hangUp: () => NET.net?.conn?.close(),           // player: close the link to the host (it said bye)
//     lost: () => NET.lost, busy: () => NET.busy,     // still trying to get back in? busy joining right now?
//     min: 2,                                         // players needed to start (computer players count), or (keep) => number
//   });
//   host:   at the top of hostOnMessage:   if (again.fromPlayer(seat, msg)) return;
//   player: at the top of clientOnMessage: if (again.fromHost(msg)) return;
//   player: when the link to the host closes: if (again.hostGone()) return;  (before the usual reconnecting)
//   end screen: again.html(esc) in place of the old Play again / "waiting for the host" buttons;
//   lost-connection pop-up: again.lostHTML(esc) || the usual text;
//   the Leave button: again.leave(() => leaveOnline());  "you are the host" warning: again.hostLeaveNote()

import { hostSaidBye } from './rooms.js';

const CSS = `
.rm-box{margin:12px auto 4px;padding:12px 14px;border-radius:18px;background:rgba(127,127,127,.16);max-width:560px;text-align:center}
.rm-box h3{margin:0 0 8px;font-size:22px}
.rm-ppl{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:0 0 10px}
.rm-chip{display:inline-flex;align-items:center;gap:4px;padding:5px 11px;border-radius:999px;font-weight:800;font-size:16px;background:rgba(127,127,127,.22);max-width:100%}
.rm-chip b{font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:9em}
.rm-chip.in{background:rgba(43,182,115,.35)}
.rm-chip.out{opacity:.6}
.rm-acts{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
.rm-box .rm-b{width:auto;max-width:100%;flex:0 1 auto;margin:0}
.rm-b{font:inherit;font-weight:900;font-size:19px;color:#fff;border:0;border-radius:16px;min-height:58px;padding:0 18px;cursor:pointer;background:#47698c;
  box-shadow:0 4px 0 #2e4a68;-webkit-tap-highlight-color:transparent;line-height:1.1}
.rm-b small{display:block;font-weight:700;font-size:13px;opacity:.85}
.rm-b.go{background:#2bb673;box-shadow:0 4px 0 #1d7f50}
.rm-b.big{min-width:200px}
.rm-b:active{transform:translateY(3px);box-shadow:none}
.rm-b:disabled{opacity:.5;cursor:default;transform:none}
.rm-note{margin:10px 0 0;font-size:15px;opacity:.85}
`;

let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.append(s);
}
const plain = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TAKE_OVER_WAIT = 15000; // the host's device went away from the end screen without saying bye: wait this long before taking over
const LOBBY_WAIT = 12000;     // the host's page closed in the waiting room: longer, so a reload has time to open it again
const HOST_SILENT = 30000;    // ...which we notice when the end screen hears nothing from the host for this long

export class Rematch {
  constructor(o) {
    this.o = { min: 2, ...o };
    this.votes = {};        // seat -> 'in' | 'out'
    this.order = [];        // seats in the order they tapped "I'm in"
    this.bye = '';          // the host said it's leaving ('over' or 'lobby')
    this.gone = 0;          // when the host's link closed (0 = it hasn't)
    this.goneFrom = '';     // ...and from where ('over' or 'lobby')
    this.taking = false;    // this device is opening the room again
    this.lastSend = 0;
    if (typeof document === 'undefined') return;
    style();
    document.addEventListener('click', (e) => {
      const el = e.target.closest?.('[data-again]');
      if (!el || el.disabled) return;
      e.preventDefault(); e.stopPropagation();
      this.tap(el.dataset.again);
    });
    // Closing the page on the end screen: tell the others so the next host can take over straight away.
    // In the waiting room it's often just a reload (phones do that after a trip to Messages), and the host's page opens
    // the same room again by itself (lobbyhelp.js roomToOpen): the others go back to it, and only take over if it stays away.
    addEventListener('pagehide', () => {
      if (!this.o.isHost() || this.handOffTo() == null) return;
      const ph = this.phase();
      this.o.toAll({ t: 'again', ...(ph === 'lobby' ? { back: 1 } : { bye: ph }) });
    });
    setInterval(() => this.tick(), 1000);
  }

  phase() { try { return this.o.phase() || ''; } catch (e) { return ''; } }
  people() { try { return this.o.people() || []; } catch (e) { return []; } }
  hostSeat() { return this.people().find((p) => p.host)?.seat; }
  // Who opens the room again if the host goes: the first "I'm in" (end screen) or the first who joined (waiting room).
  handOffTo(from = this.phase()) {
    const ps = this.people().filter((p) => !p.host && !p.bot && !p.gone);
    if (from === 'over') return this.order.find((s) => this.votes[s] === 'in' && ps.some((p) => p.seat === s)) ?? null;
    if (from === 'lobby') return ps.length ? ps.reduce((a, b) => (b.seat < a.seat ? b : a)).seat : null;
    return null;
  }
  // Player: the same, but settled the moment the host said it's going. The first player to hang up drops off the host's
  // last list, which would make the one after them think they're next too, and both would open the room.
  nextHost(from) {
    const k = this.said;
    if (k && k.from === from) return { me: k.me, name: k.name, none: k.none };
    const next = this.handOffTo(from);
    return { me: next != null && next === this.o.mySeat(), name: this.nameOf(next), none: next == null };
  }
  settle(from) { this.said = null; this.said = { from, ...this.nextHost(from) }; }
  nameOf(seat) { return this.people().find((p) => p.seat === seat)?.name || 'Someone'; }

  tick() {
    const ph = this.phase();
    if (ph !== this.lastPhase) { this.lastPhase = ph; this.heard = Date.now(); }
    if (ph !== 'over' && (this.order.length || Object.keys(this.votes).length)) { this.votes = {}; this.order = []; }
    if (this.o.isHost()) {
      this.bye = ''; this.gone = 0; this.taking = false;
      if (ph !== 'over') return;
      // forget anyone who has left, and say it again now and then for anyone who just reconnected
      const here = new Set(this.people().filter((p) => !p.gone).map((p) => p.seat));
      let dropped = false;
      for (const s of Object.keys(this.votes).map(Number)) if (!here.has(s)) { delete this.votes[s]; dropped = true; }
      this.order = this.order.filter((s) => this.votes[s] === 'in');
      if (dropped || Date.now() - this.lastSend > 10000) this.share(dropped);
      return;
    }
    // On the end screen the host says the votes every 10 seconds. Silence for 30 seconds means its device has gone
    // (closing a page doesn't always close the link right away): hang up, so the usual reconnecting starts.
    if (ph === 'over' && !this.o.lost() && Date.now() - this.heard > HOST_SILENT) { this.heard = Date.now(); try { this.o.hangUp(); } catch (e) { /* */ } }
    // The host's device went quiet on the end screen: after a while, the next host takes over.
    if (this.gone && !this.taking && Date.now() - this.gone > (this.goneFrom === 'lobby' ? LOBBY_WAIT : TAKE_OVER_WAIT) && this.o.lost() && !this.o.busy()
      && this.nextHost(this.goneFrom).me) this.takeOver();
    if (!this.o.lost()) { this.gone = 0; this.goneFrom = ''; if (Date.now() - Math.max(this.byeAt || 0, this.away || 0) > 10000) { this.bye = ''; this.said = null; } }
  }

  // Host: send everyone the votes.
  share(redraw = true) {
    this.lastSend = Date.now();
    this.o.toAll({ t: 'again', votes: this.votes, order: this.order });
    if (redraw) this.o.changed();
  }
  setVote(seat, v) {
    if (v !== 'in' && v !== 'out') return;
    this.votes[seat] = v;
    this.order = this.order.filter((s) => s !== seat);
    if (v === 'in') this.order.push(seat);
  }

  tap(what) {
    if (what === 'quit') { this.o.quit(''); return; }
    if (this.phase() !== 'over') return;
    const me = this.o.mySeat();
    if (what === 'start') {
      if (!this.o.isHost() || !this.canStart()) return;
      const { keep, drop } = this.lineup();
      this.votes = {}; this.order = [];
      this.o.start(keep, drop);
      return;
    }
    if (what !== 'in' && what !== 'out') return;
    this.setVote(me, what);
    if (this.o.isHost()) this.share();
    else { this.o.toHost({ t: 'again', v: what }); this.o.changed(); }
  }

  // Host: the seats for the new game (the host, everyone who's in, the computer players) and the people left out.
  lineup() {
    const ps = this.people();
    const keep = ps.filter((p) => p.host || p.bot || (!p.gone && this.votes[p.seat] === 'in')).map((p) => p.seat).sort((a, b) => a - b);
    const drop = ps.filter((p) => !p.host && !p.bot && !p.gone && this.votes[p.seat] !== 'in').map((p) => p.seat);
    return { keep, drop };
  }
  canStart() {
    const ps = this.people(), { keep } = this.lineup();
    const min = typeof this.o.min === 'function' ? this.o.min(keep) : this.o.min;
    return keep.length >= min && keep.some((s) => ps.some((p) => p.seat === s && !p.host && !p.bot));
  }

  // Host: a player's device sent something. True if it was ours.
  fromPlayer(seat, msg) {
    if (!msg || msg.t !== 'again') return false;
    if (this.phase() === 'over' && this.people().some((p) => p.seat === seat && !p.host && !p.bot)) { this.setVote(seat, msg.v); this.share(); }
    return true;
  }
  // Player: the host sent something. True if it was ours.
  fromHost(msg) {
    if (!msg || msg.t !== 'again') return false;
    this.heard = Date.now();
    if (msg.back) {   // the host's page closed or is reloading: hang up and try to get back in
      this.away = Date.now(); this.settle('lobby');
      setTimeout(() => { try { this.o.hangUp(); } catch (e) { /* */ } }, 50);
      return true;
    }
    if (msg.bye) {
      this.bye = msg.bye === 'lobby' ? 'lobby' : 'over'; this.byeAt = Date.now(); this.settle(this.bye);
      // don't wait for the link to notice: hang up now, so hostGone() runs straight away
      setTimeout(() => { try { this.o.hangUp(); } catch (e) { /* */ } }, 50);
      return true;
    }
    if (this.phase() !== 'over') return true;
    this.votes = {}; this.order = [];
    for (const [s, v] of Object.entries(msg.votes || {})) if (v === 'in' || v === 'out') this.votes[Number(s)] = v;
    this.order = (msg.order || []).map(Number).filter((s) => this.votes[s] === 'in');
    this.o.changed();
    return true;
  }

  // Player: the link to the host just closed. True if this handled it (don't do the usual reconnecting).
  hostGone() {
    if (this.o.isHost() || this.taking) return false;
    const from = this.bye || this.phase();
    if (from !== 'over' && from !== 'lobby') return false;
    const me = this.o.mySeat(), next = this.nextHost(from);
    if (from === 'over' && this.votes[me] === 'out') { this.o.quit('The host left the room.'); return true; }
    if (next.none) {
      if (this.bye) { this.o.quit(from === 'lobby' ? 'The host closed the room.' : 'The host left, and nobody else tapped I’m in.'); return true; }
      return false;
    }
    // a waiting room changes hosts only when the host taps Leave (a sleepy host device may come back)
    // ...but if its page was closed and doesn't come back, the next host takes over (tick)
    if (from === 'lobby' && !this.bye) {
      if (Date.now() - (this.away || 0) < 10000) { this.gone = Date.now(); this.goneFrom = from; }
      return false;
    }
    this.gone = Date.now(); this.goneFrom = from;
    if (this.bye && next.me) { this.takeOver(); return true; }
    return false; // reconnect as usual: the next host's room will answer soon
  }
  takeOver() {
    this.taking = true;
    this.gone = 0;
    if (this.bye) hostSaidBye();
    this.o.takeOver();
    setTimeout(() => { this.taking = false; }, 60000);
  }

  // The host is leaving (the Leave button): tell the others first, so the next host takes over straight away.
  leave(done) {
    const ph = this.phase();
    if (this.o.isHost() && (ph === 'over' || ph === 'lobby') && this.handOffTo(ph) != null) {
      this.o.toAll({ t: 'again', bye: ph });
      setTimeout(done, 400); // let the message go before the room closes
      return;
    }
    done();
  }

  // Player: is a new host opening the room right now? (games without their own reconnecting use this to rejoin)
  handingOff() { return !!this.gone || this.taking; }

  // The words in the "you're the host" leave warning.
  hostLeaveNote() {
    const ph = this.phase();
    const next = this.o.isHost() ? this.handOffTo(ph) : null;
    if (next == null) return '';
    const who = this.nameOf(next).replace(/[<>&"']/g, '');   // games put this on the page as HTML
    return ph === 'over' ? `${who} will become the host for the next game.` : `${who} will become the host, so the others can keep the room.`;
  }
  // Player: the pop-up while the next host opens the room ('' if that isn't what's happening).
  lostHTML(esc = plain) {
    if (!this.gone || !this.o.lost()) return '';
    const next = this.nextHost(this.goneFrom);
    if (next.none) return '';
    const who = esc(next.name);
    const body = next.me
      ? `<p>${this.bye ? 'You’re the new host. Opening the room…' : 'If the host doesn’t come back soon, you’ll be the new host.'}</p>`
      : `<p>${this.goneFrom === 'lobby' && !this.bye ? 'Waiting for the host to come back.' : `${who} is opening the room again.`} You’ll be back in it in a moment.</p>`;
    return `<h2>🔁 The host left</h2>${body}<div class="rm-acts"><button class="rm-b" data-again="quit">🚪 Leave</button></div>`;
  }

  // Why the host can't start yet.
  needText() {
    const ps = this.people(), { keep } = this.lineup();
    if (!keep.some((s) => ps.some((p) => p.seat === s && !p.host && !p.bot))) return 'when someone taps I’m in';
    const min = typeof this.o.min === 'function' ? this.o.min(keep) : this.o.min;
    return `this game needs ${min} players`;
  }

  // The end screen's Play again box.
  html(esc = plain) {
    if (this.phase() !== 'over') return '';
    const me = this.o.mySeat(), host = this.o.isHost(), ps = this.people();
    const mine = host ? (this.votes[me] || 'in') : this.votes[me];
    const chips = ps.filter((p) => !p.gone).map((p) => {
      const v = p.bot ? 'in' : p.host ? (this.votes[p.seat] || 'in') : this.votes[p.seat];
      const icon = p.bot ? '🤖' : v === 'in' ? '✅' : v === 'out' ? '👋' : '🤔';
      const name = p.seat === me ? 'You' : esc(p.name);
      return `<span class="rm-chip ${v || ''}">${icon} <b>${name}</b>${p.host ? ' 👑' : ''}</span>`;
    }).join('');
    const { keep } = this.lineup();
    const deciding = ps.filter((p) => !p.host && !p.bot && !p.gone && !this.votes[p.seat]).length;
    let acts = '', note = '';
    if (host) {
      const ok = this.canStart();
      acts = mine === 'out'
        ? '<button class="rm-b go" data-again="in">✅ I’m in after all</button>'
        : `<button class="rm-b go big" data-again="start" ${ok ? '' : 'disabled'}>▶️ Start${ok ? ` with ${keep.length}` : ''}<small>${ok ? 'same settings' : this.needText()}</small></button><button class="rm-b" data-again="out">👋 Not this time</button>`;
      if (mine === 'out') { const n = this.handOffTo('over'); note = n != null ? `Tap 🚪 Leave and ${esc(this.nameOf(n))} will host the next game.` : 'You can leave now.'; }
      else if (ok && deciding) note = `${deciding === 1 ? 'One player is' : `${deciding} players are`} still deciding. If you start now, they go back to the start screen.`;
    } else if (mine === 'in') {
      acts = '<button class="rm-b" data-again="out">👋 Not this time</button>';
      note = 'You’re in! Waiting for the host to start.';
    } else if (mine === 'out') {
      acts = '<button class="rm-b go" data-again="in">✅ I’m in after all</button>';
      note = 'You can leave now, or change your mind.';
    } else acts = '<button class="rm-b go big" data-again="in">✅ I’m in</button><button class="rm-b" data-again="out">👋 Not this time</button>';
    return `<div class="rm-box"><h3>🔁 Play again?</h3><div class="rm-ppl">${chips}</div><div class="rm-acts">${acts}</div>${note ? `<p class="rm-note">${note}</p>` : ''}</div>`;
  }
}
