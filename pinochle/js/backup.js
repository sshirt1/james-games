// ⭐ Backup host: a live online game keeps going when its host leaves. Every online game uses this but Bingo (its own
// code does the same).
//
// The host's device runs the game, so it sends a copy to one other player, the backup: the first connected player in
// seat order (usually whoever joined first), and the next one if they go. Only what changed is sent, along with the
// moves. When the host
//   - taps Leave: the backup opens the same room at once and everyone goes back into it by themselves;
//   - closes the page: the same after CLOSED ms (a page that is only reloading opens its own room again first);
//   - goes silent (flat battery, no signal, a phone left in another app): the same once the link has been quiet for a
//     while (relay.js SILENT). The backup first checks that nobody has the room, so there is never more than one host.
// A host that comes back finds the new host and joins as a player, in its old seat.
// (The waiting room and the end screen are handed over by rematch.js. This is for a game in the middle of play.)
//
// Each game makes one (see yaniv/game.js):
//   const backup = new BackupHost({
//     net: NET, probe: probeRoom, toast, name: myName,
//     isHost: () => boolean, isPlayer: () => boolean,   // hosting? / in someone else's room, with a seat (not watching)?
//     playing: () => boolean,                           // host: is a game being played (not the waiting room, end screen or practice)?
//     state: () => S,                                   // host: the whole game, as plain data
//     people: () => [{ seat, name, here }],             // host: the other people in the game; here: connected right now
//     clocks: ['deadline'],                             // state fields holding a time (ms) the game is counting to or from
//     ready: (st, seat) => {},                          // new host: make `seat` the host in this copy of the game
//     host: (st, handoff) => hostGame(st, null, handoff), // open the room with it; resolves to true if it worked
//     join: (code) => {},                               // stop hosting and go into this room as a player
//     changed: () => pump(),                            // host: something to redraw and send
//     done: () => {},                                   // optional, old host: forget it was a resumed ⏸️ game
//     left: (seat) => kick(seat),                       // optional, new host: the old host left for good
//   });
//   broadcast(): backup.send() at the end                clientOnMessage(): if (backup.fromHost(msg)) return; first
//   autoReconnect(): waits backup.wait() ms, then        if (await backup.takeOver()) return; before joining again
//   the Leave button: again.leave(() => backup.leave(leaveOnline))
//   NetHost's handlers: onTaken: () => backup.replaced()
//   opening a saved online game after a reload: backup.reopen(code, (h) => hostGame(saved, null, h))
//   holding(): … || backup.holding() (the game waits a few seconds for everyone to get back in)
import { hostMoved, donePaused } from './pause.js';

const CLOSED = 4000;        // the host's page closed: this long for it to be a reload
const HOLD = 9000;          // the new host waits this long at most for the others to come back
const LEAST = 15000;        // a clock that was running has at least this much left
const crumb = (t) => { try { window.jgErr?.crumb(t); } catch (e) { /* */ } };

// What changed in st since last time, two levels deep (so a new drawing or one player's hand doesn't send all of them).
// sent: what the other side has, as { key: json } or { key: { list, parts: { key: json } } }; brought up to date here.
// → { set: { key: value }, part: { key: { set, gone, n } }, gone: [keys] }
export function diff(sent, st) {
  const d = { set: {}, part: {}, gone: [] };
  for (const k of Object.keys(st)) {
    const v = st[k], was = sent[k];
    if (v === undefined || typeof v === 'function') continue;
    if (v === null || typeof v !== 'object') {
      const j = JSON.stringify(v);
      if (was !== j) { sent[k] = j; d.set[k] = v; }
      continue;
    }
    const list = Array.isArray(v), parts = {};
    for (const i of Object.keys(v)) { const j = JSON.stringify(v[i]); if (j !== undefined) parts[i] = j; }
    if (!was || typeof was === 'string' || was.list !== list) { sent[k] = { list, parts, n: list ? v.length : undefined }; d.set[k] = JSON.parse(JSON.stringify(v)); continue; }
    const p = { set: {}, gone: Object.keys(was.parts).filter((i) => !(i in parts)), n: list ? v.length : undefined };
    for (const i in parts) if (parts[i] !== was.parts[i]) p.set[i] = JSON.parse(parts[i]);
    if (Object.keys(p.set).length || p.gone.length || (list && v.length !== was.n)) d.part[k] = p;
    sent[k] = { list, parts, n: list ? v.length : undefined };
  }
  for (const k of Object.keys(sent)) if (st[k] === undefined) { delete sent[k]; d.gone.push(k); }
  return d;
}
export function patch(st, d) {
  Object.assign(st, d.set);
  for (const [k, p] of Object.entries(d.part)) {
    if (!st[k] || typeof st[k] !== 'object') st[k] = p.n === undefined ? {} : [];
    Object.assign(st[k], p.set);
    for (const i of p.gone) delete st[k][i];
    if (p.n !== undefined) st[k].length = p.n;
  }
  for (const k of d.gone) delete st[k];
  return st;
}

export class BackupHost {
  constructor(o) {
    this.o = o;
    this.reset();
    addEventListener('pagehide', () => { if (this.active()) o.net.net?.broadcast({ t: 'handoff', closing: 1 }); });
  }
  reset() {
    this.to = null; this.sent = {};                          // host: the backup's connection, and what it already has
    this.copy = null; this.gone = 0; this.why = '';          // backup: the copy; when and how the host went
    this.until = 0; this.expect = [];                        // new host: waiting for these seats until then
    this.told = null; this.taking = false; this.moving = false;
  }
  active() { return this.o.isHost() && !!this.o.net.net?.conns && this.o.playing(); }

  // ---------------------------------------------------------------- host
  connOf(seat) { for (const [c, s] of this.o.net.net?.conns || []) if (s === seat && c.open) return c; return null; }
  // The seat of the backup, or -1.
  seat() {
    if (!this.active()) return -1;
    const ok = this.o.people().filter((p) => p.here && this.connOf(p.seat));
    const now = this.to?.open ? this.o.net.net.conns.get(this.to) : -1;
    return ok.some((p) => p.seat === now) ? now : ok.length ? Math.min(...ok.map((p) => p.seat)) : -1;
  }
  // Send the backup whatever has changed since last time.
  send() {
    if (!this.active()) { if (this.to?.open && this.o.isHost()) this.to.send({ t: 'bk', drop: 1 }); this.to = null; return; }
    this.welcome();
    const seat = this.seat(), conn = seat >= 0 ? this.connOf(seat) : null;
    if (conn !== this.to) {
      if (this.to?.open) this.to.send({ t: 'bk', drop: 1 });
      this.to = conn; this.sent = {};
    }
    if (!conn) return;
    const first = !Object.keys(this.sent).length;
    conn.send({ t: 'bk', first, d: diff(this.sent, this.o.state()), at: Date.now(), host: this.o.net.seat ?? this.o.net.mySeat ?? 0,
      here: this.o.people().filter((p) => p.here).map((p) => p.seat) });
  }
  // The Leave button, in the middle of a game.
  leave(done) {
    if (!this.active() || this.seat() < 0) { this.reset(); done(); return; }
    this.send();
    if (this.o.done) this.o.done(); else delete this.o.state().resumeId;   // a resumed ⏸️ game carries on with the new host
    this.o.net.net.broadcast({ t: 'handoff', left: 1 });
    this.o.net.watch?.toWatchers?.({ t: 'handoff', left: 1 });
    this.o.net.net.handedOver = true;   // the room goes on without this device
    this.handing = true;
    setTimeout(() => { done(); this.handing = false; this.reset(); }, 500);
  }
  // Tell people who come in after a change of host who it is now.
  welcome() {
    if (!this.told || Date.now() - this.told.at > 60000) return;
    for (const c of this.o.net.net.conns.keys()) if (c.open && !this.told.has.has(c)) { this.told.has.add(c); c.send({ t: 'newhost', name: this.told.name }); }
  }
  // Just took over: hold the game (computer moves, clocks) for a moment while the others get back in.
  holding() {
    if (!this.until) return false;
    const here = new Set(this.o.people().filter((p) => p.here).map((p) => p.seat));
    if (!this.o.isHost() || Date.now() >= this.until || this.expect.every((k) => here.has(k))) { this.until = 0; return false; }
    return true;
  }
  // Another device is hosting this room now (this one was away): go in as a player.
  async replaced() {
    if (this.moving || this.handing || !this.o.isHost()) return;
    this.moving = true;
    const code = this.o.net.code;
    try {
      if (await this.o.probe(code) && this.o.isHost() && this.o.net.code === code) {
        crumb('someone else is hosting now, joining them');
        this.o.toast('⭐ Someone else is the host now. Joining them…');
        if (this.o.net.net) this.o.net.net.handedOver = true;
        this.reset(); this.moving = true;
        await this.comeIn(code);
      }
    } finally { this.moving = false; }
  }
  // This device's page was reloaded while it was hosting a game.
  async reopen(code, host) {
    if (await host({ tries: 1 })) return;   // fails if someone else has the room
    crumb('reloaded: another device has the room');
    await this.comeIn(code);
  }
  // Into a room this device used to host. (It can take the new host a moment to answer.)
  async comeIn(code) {
    for (let i = 0; i < 4; i++) {
      await this.o.join(code);
      if (this.o.net.net?.conn || this.o.isHost()) return;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  // For the "leave?" question on the host's device.
  note() {
    const k = this.seat();
    return k < 0 ? '' : `${this.o.people().find((p) => p.seat === k)?.name.replace(/[<>&"']/g, '') || 'Someone'} will become the host, and the game goes on without you.`;
  }

  // ---------------------------------------------------------------- players
  // True if the message was ours.
  fromHost(msg) {
    if (msg?.t === 'welcome') { this.gone = 0; this.why = ''; this.copy = null; return false; }   // just came in: this host sends its own copy
    if (msg?.t === 'bk') {
      if (msg.drop) { this.copy = null; return true; }
      if (msg.first) this.copy = { st: {} };
      if (!this.copy) return true;
      patch(this.copy.st, msg.d);
      Object.assign(this.copy, { at: msg.at, got: Date.now(), host: msg.host, here: msg.here });
      return true;
    }
    if (msg?.t === 'handoff') {
      this.gone = Date.now(); this.why = msg.left ? 'left' : 'closed';
      hostMoved();
      setTimeout(() => { try { this.o.net.net?.conn?.close(); } catch (e) { /* */ } }, 20);   // don't wait for the link to notice
      return true;
    }
    if (msg?.t === 'newhost') { hostMoved(); this.o.toast(`👑 ${msg.name} is the host now.`); return true; }
    return false;
  }
  // The pop-up while the room changes hosts ('' if this device just lost its own connection).
  lostHTML() {
    if (!this.gone || this.why === 'silent') return '';
    return `<h2>👑 The host left</h2><p>${this.copy ? 'You’re taking over as host.' : 'Another player is taking over.'} The game goes on in a few seconds.</p>
      <div class="rm-acts"><button class="rm-b" data-again="quit">🚪 Leave</button></div>`;
  }
  can() { return this.o.isPlayer() && !!this.copy && !this.taking; }
  // How long to wait before the next try at getting back in.
  wait() {
    if (!this.gone) { this.gone = Date.now(); this.why = 'silent'; }
    const since = Date.now() - this.gone;
    if (this.can()) return this.why === 'left' ? 30 : this.why === 'closed' ? Math.max(1000, CLOSED - since) : 1500;
    if (since > 30000) return 4000;
    return this.why === 'left' ? 1200 : 2000;
  }
  // The backup opens the room here. Resolves to true if this device is the host now.
  async takeOver() {
    if (!this.can()) return false;
    this.taking = true;
    const o = this.o, me = o.net.seat ?? o.net.mySeat, { st: raw, at, got, host, here } = this.copy, left = this.why === 'left';
    try {
      const st = JSON.parse(JSON.stringify(raw));
      if (raw.resumeId) donePaused(raw.resumeId);
      delete st.pause; delete st.resumeId; delete st.goNow; delete st.holdFrom;
      // The clocks stopped when the host went. (Two devices' clocks can differ too: `at` is the old host's time.)
      const skip = Date.now() - got, move = got - at + skip;
      for (const k of o.clocks || []) {
        if (typeof st[k] !== 'number' || !(st[k] > 0)) continue;
        st[k] += move;
        if (/deadline|ends/i.test(k) && st[k] - Date.now() < LEAST) st[k] = Date.now() + LEAST;
      }
      o.ready(st, me);
      this.expect = here.filter((k) => k !== me);
      this.until = Date.now() + HOLD;
      crumb(`backup host taking over (${this.why})`);
      if (!await o.host(st, { tries: left ? 3 : 1, sure: left })) { this.until = 0; return false; }
      hostMoved();
      this.copy = null; this.gone = 0; this.why = '';
      this.to = null; this.sent = {};
      this.told = { at: Date.now(), name: o.name?.() || 'Another player', has: new Set() };
      o.toast('👑 You’re the host now. The game keeps going!');
      if (left) try { o.left?.(host); } catch (e) { console.error(e); }
      o.changed();
      const over = this.until;
      setTimeout(() => { if (o.isHost() && (!this.until || this.until <= over)) o.changed(); }, HOLD + 60);
      return true;
    } catch (e) { console.error(e); this.until = 0; return false; } finally { this.taking = false; }
  }
}
