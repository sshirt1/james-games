// Online rooms over Supabase Realtime "broadcast" instead of PeerJS's free matchmaking service and direct
// device-to-device links (bingo/net.js uses Supabase too). RelayPeer looks enough like a PeerJS Peer for a game's
// net.js to use it unchanged: on/off, connect(id) → a connection with open/send/close, disconnect/reconnect, destroy.
//
// Channels:
//   jg-rt-in-<id>    only the host of a room listens: `knock` (someone wants in), `who` / `here` (is this code taken?)
//   jg-rt-<random>   one per player, just that player and the host: `ok`, `m` (the game's messages), `ping`, `bye`
// Messages are numbered. If one goes missing the connection closes, and the game's usual reconnecting gets a fresh copy.
//
// 🔗 Direct links (direct.js): once a player is in, the two devices also try to reach each other directly. While that link
// works the messages go over it (free, unlimited and quicker) and Supabase stays connected as the spare. If it never
// opens, nothing changes. If it breaks, everything the other side hasn't confirmed (`a`) is sent again over Supabase; the
// numbers make sure nothing is lost, doubled or out of order.
//
// Supabase counts every message it takes in and hands out (free plan: 100 a second and 2 million a month, for the whole
// site), so there are as few as possible:
//   - Messages are bundled. The first goes out at once; the next waits (gapFor), longer in a fuller room, so a host never
//     sends more than about 8 bundles a second however many people play.
//   - Only the newest copy of the game is sent: one still waiting is dropped when a newer one comes.
//   - A `ping` only goes out when nothing else has for a while. Big ones (drawings) are cut into pieces.
// meter.js counts them for the owner's 📈 Usage page, and doubles the waits when the month's allowance runs low.
// A page that closes says `bye` for all its connections, so the other side knows at once; a device that just vanishes
// (flat battery, no signal) is noticed after SILENT ms.
//
// Camera and mic still need PeerJS (media.js). It's set up on the side, with the same id, and nothing waits for it:
// if PeerJS is unreachable the game still works, just without picture and sound.
/* global Peer */
import { countMessages, slower } from './meter.js';
import { DirectLink, canDirect } from './direct.js';

const PIECE = 60000, PIECE_DIRECT = 16000, GAP = 4000, PING = 10000, PING_BACK = 20000, SILENT = 26000, SILENT_PLAYER = 50000, KNOCK = 1500, NO_ANSWER = 7000, CLAIM = 1500;
// How long (ms) after the last bundle the next may go: the game itself (and the ⭐ backup host's copy), things sent all the
// time while someone draws or drags, and everything else.
const GAME = new Set(['state', 'lobby', 'bk']), STREAM = new Set(['op', 'move', 'draft']);
const gapFor = (t, people) => slower() * (GAME.has(t) ? Math.min(1000, Math.max(250, 130 * people)) : STREAM.has(t) ? 700 : Math.min(600, Math.max(250, 60 * people)));
const gapDirect = (t) => (GAME.has(t) || STREAM.has(t) ? 60 : 20);
const crumb = (t) => { try { window.jgErr?.crumb(t); } catch (e) { /* */ } };
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
const inboxTopic = (id) => `jg-rt-in-${id}`;
const opts = { config: { broadcast: { self: false, ack: false } } };

// Like setTimeout, but only time this device was awake for counts. A phone freezes a page in the background, and when it
// wakes up every timer that was due goes off at once, before an answer can arrive: so after a sleep the wait starts over.
// Returns a function that stops it.
const ASLEEP = 3000;
export function awakeTimeout(f, ms) {
  let left = ms, last = Date.now();
  const t = setInterval(() => {
    const gone = Date.now() - last;
    last += gone;
    left = gone > ASLEEP ? ms : left - gone;
    if (left <= 0) { clearInterval(t); f(); }
  }, 500);
  return () => clearInterval(t);
}

// A page that's closing or reloading can't use its live connection any more: the browser drops what it sends. So
// goodbyes sent from then on go out together as one web request that is allowed to outlive the page.
let leaving = false, lastWords = [];
if (typeof addEventListener === 'function') {
  addEventListener('pagehide', () => {
    leaving = true;
    // after the page's own pagehide code has sent what it wants to say
    queueMicrotask(() => { for (const p of peers) for (const c of p.conns.values()) if (c.open) { c.flush(); c.post('bye', {}); } countMessages(0, true); });
  });
  // The browser kept the page and brought it back (the Back button): its connections said goodbye, so start fresh.
  addEventListener('pageshow', (e) => { leaving = false; if (e.persisted) for (const p of peers) for (const c of [...p.conns.values()]) c.end(); });
}
const peers = new Set();
function lastWord(sb, topic, event, payload) {
  lastWords.push({ topic, event, payload });
  if (lastWords.length > 1) return;
  queueMicrotask(() => {
    const all = lastWords; lastWords = [];
    const send = (messages) => fetch(`${sb.supabaseUrl}/realtime/v1/api/broadcast`, {
      method: 'POST', keepalive: true, headers: { apikey: sb.supabaseKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ messages }),
    }).catch(() => {});
    // the browser refuses a big one (drawings): then just say goodbye
    send(JSON.stringify(all).length < 30000 ? all : all.filter((m) => m.event === 'bye'));
  });
}

// A host's own connections, remembered in this tab: if its page reloads, the players still think they're connected
// to the old one. Once the room is open again they're told to hang up, so they come straight back in.
const mineKey = (id) => `jg.relay.${id}`;
const oldLinks = (id) => { try { return JSON.parse(sessionStorage.getItem(mineKey(id)) || '[]'); } catch (e) { return []; } };
const keepLinks = (id, list) => { try { sessionStorage.setItem(mineKey(id), JSON.stringify(list.slice(-40))); } catch (e) { /* */ } };

class Emitter {
  constructor() { this.ev = {}; }
  on(e, f) { (this.ev[e] = this.ev[e] || []).push(f); return this; }
  off(e, f) { this.ev[e] = (this.ev[e] || []).filter((x) => x !== f); return this; }
  emit(e, ...a) { for (const f of [...(this.ev[e] || [])]) { try { f(...a); } catch (x) { console.error(x); } } }
}

class RelayConn extends Emitter {
  constructor(owner, cid, remote, side) {
    super();
    Object.assign(this, { owner, cid, peer: remote, side, open: false, closed: false, queue: [], sent: 0, got: 0, part: '', behind: 0, heard: Date.now(), early: new Map(), unsure: [], drops: 0 });
  }
  listen(extra) {
    const ch = this.owner.sb.channel(`jg-rt-${this.cid}`, opts);
    this.ch = ch;
    const mine = (event, f) => ch.on('broadcast', { event }, (m) => { const p = m.payload || {}; if (!this.closed && p.s !== this.side) { this.heard = Date.now(); f(p); } });
    for (const e of ['m', 'ping', 'bye']) mine(e, (p) => this.take(e, p));
    mine('offer', (p) => { if (this.side === 'h' && this.open && canDirect && p.sdp) this.link(p.id).answer(p.sdp); });
    mine('answer', (p) => { if (this.direct?.id === p.id) this.direct.answered(p.sdp); });
    mine('drop', (p) => { if (this.direct?.id === p.id) this.direct.down(); });
    extra?.(mine);
    return new Promise((resolve) => ch.subscribe((s) => { if (s === 'SUBSCRIBED') resolve(); }));
  }
  take(event, p) {
    if (event === 'm') this.receive(p);
    else if (event === 'ping') { this.behind = p.n > this.got ? this.behind + 1 : 0; if (this.behind >= 2 && !this.early.size) this.close(); }
    else if (event === 'a') this.unsure = this.unsure.filter((m) => m.n > p.n);
    // a goodbye can overtake the last message: give that a moment
    else if (event === 'bye') { if (this.early.size) setTimeout(() => this.end(), 700); else this.end(); }
  }
  // ---- 🔗 the direct link
  link(id) {
    this.direct?.stop();
    const d = new DirectLink(id, {
      signal: (e, p) => { if (!this.closed && this.direct === d) this.post(e, p); },
      onOpen: () => { crumb('direct link'); },
      onMessage: (e, p) => { if (this.closed || this.direct !== d) return; this.heard = Date.now(); this.take(e, p); if (e === 'm') d.send('a', { n: this.got }); },
      onDown: (worked) => { if (this.direct === d) this.unlink(worked, id); },
      beat: () => d.send('ping', { n: this.sent }),
    });
    this.direct = d;
    return d;
  }
  tryDirect(wait) {
    if (this.side !== 'c' || !canDirect) return;
    clearTimeout(this.linker);
    this.linker = setTimeout(() => { if (this.open && !this.closed && !leaving) this.link(rid()).offer(); }, wait);
  }
  // It broke, or never opened: back to Supabase, starting with what may not have arrived.
  unlink(worked, id) {
    this.direct = null;
    if (this.closed) return;
    crumb(worked ? 'direct link lost, using Supabase' : 'no direct link, using Supabase');
    if (worked) {
      const again = this.unsure; this.unsure = [];
      if (!leaving) this.post('drop', { id });
      for (const m of again) this.post('m', m);
      if (!again.length && !leaving) this.post('ping', { n: this.sent });
      if (++this.drops <= 4) this.tryDirect(15000 * this.drops);
    } else if (!this.missed) { this.missed = true; this.tryDirect(45000); }   // one more try, then leave it
  }
  start() {
    if (this.open || this.closed) return;
    this.open = true; this.heard = this.ticked = this.posted = Date.now();
    this.pinger = setInterval(() => {
      const now = Date.now();
      if (now - this.ticked > 11000) this.heard = now;   // this device was asleep: give the other side a chance
      this.ticked = now;
      if (now - this.heard > (this.side === 'h' ? SILENT_PLAYER : SILENT)) { this.close(); return; }
      if (!this.direct?.up && now - this.posted > (this.side === 'h' ? PING : PING_BACK) - 1000) this.post('ping', { n: this.sent });
    }, 5000);
    this.tryDirect(300);
    this.emit('open');
  }
  post(event, payload) {
    this.posted = Date.now();
    countMessages(2, false, JSON.stringify(payload || '').length + 150);   // in, and out to the other side
    if (leaving) { lastWord(this.owner.sb, `jg-rt-${this.cid}`, event, { s: this.side, ...payload }); return undefined; }
    return this.ch.send({ type: 'broadcast', event, payload: { s: this.side, ...payload } }).catch?.(() => {});
  }
  send(msg) {
    if (!this.open) return;
    const { t } = msg, clock = typeof msg.now === 'number';   // now: the host's time, put in when it really goes out
    if (t === 'state' || t === 'lobby') this.queue = this.queue.filter((q) => q.t !== t);
    this.queue.push({ t, clock, j: JSON.stringify(clock ? { ...msg, now: undefined } : msg) });
    if (leaving) { this.flush(); return; }
    const due = Math.max(Date.now(), (this.last || 0) + (this.direct?.up ? gapDirect(t) : gapFor(t, this.owner.conns.size)));
    if (this.timer && this.due <= due) return;
    clearTimeout(this.timer);
    this.due = due;
    this.timer = setTimeout(() => this.flush(), due - Date.now());
  }
  flush() {
    clearTimeout(this.timer); this.timer = null;
    if (!this.queue.length) return;
    const text = `[${this.queue.map((q) => (q.clock ? `${q.j.slice(0, -1)},"now":${Date.now()}}` : q.j)).join(',')}]`;
    this.queue = []; this.last = Date.now();
    const size = this.direct?.up ? PIECE_DIRECT : PIECE;
    for (let i = 0; i < text.length; i += size) {
      const m = { n: ++this.sent, d: text.slice(i, i + size), more: i + size < text.length };
      if (!leaving && this.direct?.up) {
        this.unsure.push(m);
        if (!this.direct.send('m', m)) this.direct.down();   // sends all of `unsure` over Supabase
      } else this.post('m', m);
    }
  }
  receive(p) {
    if (p.n <= this.got) return;   // had it already
    if (p.n > this.got + 1) {
      // One went missing, or it's still on its way over the other link: wait for it a little.
      if (!this.direct && !this.drops) { this.close(); return; }
      this.early.set(p.n, p);
      this.gapTimer = this.gapTimer || setTimeout(() => this.close(), GAP);
      return;
    }
    this.got = p.n; this.part += p.d;
    if (!p.more) {
      const list = JSON.parse(this.part);
      this.part = '';
      for (const msg of list) this.emit('data', msg);
    }
    if (this.closed) return;
    const next = this.early.get(this.got + 1);
    if (next) { this.early.delete(next.n); this.receive(next); } else if (!this.early.size) { clearTimeout(this.gapTimer); this.gapTimer = 0; }
  }
  close() {
    if (this.closed) return;
    if (this.open) { this.flush(); this.direct?.send('bye', {}); this.post('bye', {}); }
    this.end();
  }
  end() {
    if (this.closed) return;
    const was = this.open;
    this.closed = true; this.open = false;
    clearInterval(this.pinger); clearTimeout(this.timer); clearInterval(this.knocker); this.giveUp?.();
    clearTimeout(this.linker); clearTimeout(this.gapTimer);
    const link = this.direct; this.direct = null;
    if (link) setTimeout(() => link.stop(), 500);
    this.owner.conns.delete(this.cid);
    const ch = this.ch;
    setTimeout(() => ch && this.owner.sb.removeChannel(ch), 500);   // let the goodbye go out first
    if (was) this.emit('close');
  }
}

export class RelayPeer extends Emitter {
  // id: the room's public name, for a host. Leave it out to join rooms. media: PeerJS options, for camera and mic.
  // sure: the last host said it was leaving, so don't stop to ask whether someone still has the room.
  constructor(sb, id, media, sure = false) {
    super();
    peers.add(this);
    Object.assign(this, { sb, sure, id: id || `jg-${rid()}`, hosting: !!id, mediaOpts: media, conns: new Map(), open: false, destroyed: false, disconnected: false, silent: false });
    setTimeout(() => (this.hosting ? this.claim() : this.ready()), 0);
  }
  ready() { if (this.destroyed) return; this.open = true; this.disconnected = false; this.emit('open', this.id); }
  fail(type) { const e = new Error(type); e.type = type; this.emit('error', e); }
  // Send one message to a room's inbox without listening to it. The unused channel is left in place: removing it
  // could pull it out from under a device that is just starting to listen there (a backup host taking over).
  async tell(id, event, payload) {
    const topic = inboxTopic(id), ch = this.sb.channel(topic, opts);
    countMessages(2);
    try {
      if (ch.httpSend) await ch.httpSend(event, payload); else await ch.send({ type: 'broadcast', event, payload });
    } catch (e) { /* tried again, or timed out, by the caller */ }
  }
  listenInbox() {
    const ch = this.sb.channel(inboxTopic(this.id), opts);
    this.inbox = ch;
    ch.on('broadcast', { event: 'knock' }, (m) => this.knocked(m.payload || {}));
    ch.on('broadcast', { event: 'who' }, (m) => {
      const n = m.payload?.n;
      if (!n || n === this.nonce || this.silent) return;
      // Two devices opening the same room at the same moment: the smaller number wins, so there is never more than one host.
      if (this.asking) { if (this.nonce < n) this.tell(this.id, 'here', { to: n }); else this.taken = true; return; }
      if (this.open) this.tell(this.id, 'here', { to: n });
    });
    ch.on('broadcast', { event: 'here' }, (m) => { if (m.payload?.to === this.nonce) this.taken = true; });
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('no server')), 12000);
      let first = true;
      ch.subscribe((s) => {
        if (s !== 'SUBSCRIBED') return;
        if (first) { first = false; clearTimeout(t); resolve(); return; }
        // this device lost the internet and got it back: someone may have taken the room over meanwhile
        if (this.wasOpen && !this.busy && !this.destroyed) this.claim();
      });
    });
  }
  // Is anyone else already hosting under this id?
  async someoneElse() {
    this.nonce = rid(); this.taken = false; this.asking = true;
    try {
      await this.tell(this.id, 'who', { n: this.nonce });
      await new Promise((r) => setTimeout(r, CLAIM));
    } finally { this.asking = false; }
    return this.taken;
  }
  async claim() {
    if (this.busy || this.destroyed) return;
    this.busy = true;
    try {
      if (!this.inbox || this.inbox.state !== 'joined') {
        if (this.inbox) { await this.sb.removeChannel(this.inbox); this.inbox = null; }
        await this.listenInbox();
      }
      const again = this.wasOpen, skip = this.sure && !again;
      if (this.destroyed) return;
      if (!skip && await this.someoneElse()) {
        if (again) { this.silent = true; setTimeout(() => { this.silent = false; }, 20000); this.ready(); }
        this.fail('unavailable-id');
      } else { if (!again) this.dropOld(); this.wasOpen = true; this.ready(); }
    } catch (e) { this.fail('network'); } finally { this.busy = false; }
  }
  // This tab hosted the room before a reload: tell the players it had to connect again.
  dropOld() {
    const old = oldLinks(this.id);
    keepLinks(this.id, []);
    for (const c of old) {
      const ch = this.sb.channel(`jg-rt-${c}`, opts), msg = { s: 'h' };
      Promise.resolve(ch.httpSend ? ch.httpSend('bye', msg) : ch.send({ type: 'broadcast', event: 'bye', payload: msg }))
        .catch(() => {}).then(() => this.sb.removeChannel(ch));
    }
  }
  async knocked({ c, from }) {
    if (!this.open || this.silent || this.destroyed || typeof c !== 'string' || !/^[0-9a-f]{24}$/.test(c)) return;
    const old = this.conns.get(c);
    if (old) { if (old.open) old.post('ok', {}); return; }
    const conn = new RelayConn(this, c, String(from), 'h');
    this.conns.set(c, conn);
    await conn.listen();
    if (conn.closed) return;
    keepLinks(this.id, [...oldLinks(this.id), c]);
    this.emit('connection', conn);
    conn.start();
    conn.post('ok', {});
  }
  connect(to) {
    const conn = new RelayConn(this, rid(), to, 'c');
    this.conns.set(conn.cid, conn);
    conn.listen((mine) => mine('ok', () => { clearInterval(conn.knocker); conn.giveUp?.(); conn.start(); })).then(() => {
      if (conn.closed || conn.open) return;
      const knock = () => this.tell(to, 'knock', { c: conn.cid, from: this.id });
      knock();
      conn.knocker = setInterval(knock, KNOCK);
    });
    conn.giveUp = awakeTimeout(() => { if (conn.open) return; conn.end(); this.fail('peer-unavailable'); }, NO_ANSWER);
    return conn;
  }
  // Like PeerJS: stop counting as "in the matchmaking"; players already connected stay.
  disconnect() { if (this.destroyed || this.disconnected) return; this.disconnected = true; this.emit('disconnected'); }
  reconnect() { if (this.destroyed || !this.disconnected) return; if (this.hosting) this.claim(); else this.ready(); }
  destroy() {
    if (this.destroyed) return;
    for (const c of [...this.conns.values()]) c.close();
    this.destroyed = true; this.open = false; peers.delete(this);
    if (this.inbox) { this.sb.removeChannel(this.inbox); this.inbox = null; }
    try { this.av?.destroy(); } catch (e) { /* */ }
  }
  // ---- camera and mic (media.js)
  media() {
    if (this.av || this.destroyed || !window.Peer) return this.av;
    try {
      const av = this.av = new Peer(this.id, this.mediaOpts);
      for (const f of this.onCall || []) av.on('call', f);
      av.on('open', () => this.emit('media'));   // media.js: make the calls that had to wait
      // PeerJS can hold on to the last host's link for a moment after a change of host (⭐ backup.js): ask again
      av.on('error', (e) => {
        if (e?.type !== 'unavailable-id' || this.av !== av || this.destroyed) return;
        this.av = null;
        try { av.destroy(); } catch (x) { /* */ }
        this.avTries = (this.avTries || 0) + 1;
        if (this.avTries < 12) setTimeout(() => this.media(), 5000);
      });
      av.on('disconnected', () => setTimeout(() => { if (!this.destroyed && this.av === av && av.disconnected && !av.destroyed) av.reconnect(); }, 5000));
    } catch (e) { this.av = null; }
    return this.av;
  }
  on(e, f) {
    if (e === 'call') { (this.onCall = this.onCall || []).push(f); if (this.av) this.av.on('call', f); else this.media(); return this; }
    return super.on(e, f);
  }
  call(id, stream, options) { return this.av?.open ? this.av.call(id, stream, options) : undefined; }
}
