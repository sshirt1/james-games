// Online rooms over Supabase Realtime "broadcast" instead of PeerJS's free matchmaking service and direct
// device-to-device links (bingo/net.js uses Supabase too). RelayPeer looks enough like a PeerJS Peer for a game's
// net.js to use it unchanged: on/off, connect(id) → a connection with open/send/close, disconnect/reconnect, destroy.
//
// Channels:
//   jg-rt-in-<id>    only the host of a room listens: `knock` (someone wants in), `who` / `here` (is this code taken?)
//   jg-rt-<random>   one per player, just that player and the host: `ok`, `m` (the game's messages), `ping`, `bye`
// Messages are numbered. If one goes missing the connection closes, and the game's usual reconnecting gets a fresh copy.
// Messages are bundled (at most one send every FLUSH ms per connection) to stay inside the free plan's rate limit,
// and big ones (drawings) are cut into pieces.
//
// Camera and mic still need PeerJS (media.js). It's set up on the side, with the same id, and nothing waits for it:
// if PeerJS is unreachable the game still works, just without picture and sound.
/* global Peer */

const FLUSH = 200, PIECE = 60000, PING = 4000, SILENT = 20000, KNOCK = 1500, NO_ANSWER = 7000, CLAIM = 1500;
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
const inboxTopic = (id) => `jg-rt-in-${id}`;
const opts = { config: { broadcast: { self: false, ack: false } } };

// A page that's closing or reloading can't use its live connection any more: the browser drops what it sends. So
// goodbyes sent from then on go out together as one web request that is allowed to outlive the page.
let leaving = false, lastWords = [];
if (typeof addEventListener === 'function') {
  addEventListener('pagehide', () => { leaving = true; });
  addEventListener('pageshow', () => { leaving = false; });
}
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
    Object.assign(this, { owner, cid, peer: remote, side, open: false, closed: false, queue: [], sent: 0, got: 0, part: '', behind: 0, heard: Date.now() });
  }
  listen(extra) {
    const ch = this.owner.sb.channel(`jg-rt-${this.cid}`, opts);
    this.ch = ch;
    const mine = (event, f) => ch.on('broadcast', { event }, (m) => { const p = m.payload || {}; if (!this.closed && p.s !== this.side) { this.heard = Date.now(); f(p); } });
    mine('m', (p) => this.receive(p));
    mine('ping', (p) => { this.behind = p.n > this.got ? this.behind + 1 : 0; if (this.behind >= 2) this.close(); });
    mine('bye', () => this.end());
    extra?.(mine);
    return new Promise((resolve) => ch.subscribe((s) => { if (s === 'SUBSCRIBED') resolve(); }));
  }
  start() {
    if (this.open || this.closed) return;
    this.open = true; this.heard = this.ticked = Date.now();
    this.pinger = setInterval(() => {
      const now = Date.now();
      if (now - this.ticked > PING + 6000) this.heard = now;   // this device was asleep: give the other side a chance
      this.ticked = now;
      if (now - this.heard > SILENT) { this.close(); return; }
      this.post('ping', { n: this.sent });
    }, PING);
    this.emit('open');
  }
  post(event, payload) {
    if (leaving) { lastWord(this.owner.sb, `jg-rt-${this.cid}`, event, { s: this.side, ...payload }); return undefined; }
    return this.ch.send({ type: 'broadcast', event, payload: { s: this.side, ...payload } }).catch?.(() => {});
  }
  send(msg) {
    if (!this.open) return;
    this.queue.push(JSON.stringify(msg));
    if (!this.timer) this.timer = setTimeout(() => this.flush(), Math.max(0, FLUSH - (Date.now() - (this.last || 0))));
  }
  flush() {
    clearTimeout(this.timer); this.timer = null;
    if (!this.queue.length) return;
    const text = `[${this.queue.join(',')}]`;
    this.queue = []; this.last = Date.now();
    for (let i = 0; i < text.length; i += PIECE) this.post('m', { n: ++this.sent, d: text.slice(i, i + PIECE), more: i + PIECE < text.length });
  }
  receive(p) {
    if (p.n !== this.got + 1) { if (p.n > this.got) this.close(); return; }   // one went missing
    this.got = p.n; this.part += p.d;
    if (p.more) return;
    const list = JSON.parse(this.part);
    this.part = '';
    for (const msg of list) this.emit('data', msg);
  }
  close() {
    if (this.closed) return;
    if (this.open) { this.flush(); this.post('bye', {}); }
    this.end();
  }
  end() {
    if (this.closed) return;
    const was = this.open;
    this.closed = true; this.open = false;
    clearInterval(this.pinger); clearTimeout(this.timer); clearInterval(this.knocker); clearTimeout(this.giveUp);
    this.owner.conns.delete(this.cid);
    const ch = this.ch;
    setTimeout(() => ch && this.owner.sb.removeChannel(ch), 500);   // let the goodbye go out first
    if (was) this.emit('close');
  }
}

export class RelayPeer extends Emitter {
  // id: the room's public name, for a host. Leave it out to join rooms. media: PeerJS options, for camera and mic.
  constructor(sb, id, media) {
    super();
    Object.assign(this, { sb, id: id || `jg-${rid()}`, hosting: !!id, mediaOpts: media, conns: new Map(), open: false, destroyed: false, disconnected: false, silent: false });
    setTimeout(() => (this.hosting ? this.claim() : this.ready()), 0);
  }
  ready() { if (this.destroyed) return; this.open = true; this.disconnected = false; this.emit('open', this.id); }
  fail(type) { const e = new Error(type); e.type = type; this.emit('error', e); }
  // Send one message to a room's inbox without listening to it. The unused channel is left in place: removing it
  // could pull it out from under a device that is just starting to listen there (a backup host taking over).
  async tell(id, event, payload) {
    const topic = inboxTopic(id), ch = this.sb.channel(topic, opts);
    try {
      if (ch.httpSend) await ch.httpSend(event, payload); else await ch.send({ type: 'broadcast', event, payload });
    } catch (e) { /* tried again, or timed out, by the caller */ }
  }
  listenInbox() {
    const ch = this.sb.channel(inboxTopic(this.id), opts);
    this.inbox = ch;
    ch.on('broadcast', { event: 'knock' }, (m) => this.knocked(m.payload || {}));
    ch.on('broadcast', { event: 'who' }, (m) => { if (this.open && !this.silent && m.payload?.n !== this.nonce) this.tell(this.id, 'here', { to: m.payload?.n }); });
    ch.on('broadcast', { event: 'here' }, (m) => { if (m.payload?.to === this.nonce) this.taken = true; });
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('no server')), 12000);
      ch.subscribe((s) => { if (s === 'SUBSCRIBED') { clearTimeout(t); resolve(); } });
    });
  }
  // Is anyone else already hosting under this id?
  async someoneElse() {
    this.nonce = rid(); this.taken = false;
    await this.tell(this.id, 'who', { n: this.nonce });
    await new Promise((r) => setTimeout(r, CLAIM));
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
      const again = this.wasOpen;
      if (await this.someoneElse()) {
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
    conn.listen((mine) => mine('ok', () => { clearInterval(conn.knocker); clearTimeout(conn.giveUp); conn.start(); })).then(() => {
      if (conn.closed || conn.open) return;
      const knock = () => this.tell(to, 'knock', { c: conn.cid, from: this.id });
      knock();
      conn.knocker = setInterval(knock, KNOCK);
    });
    conn.giveUp = setTimeout(() => { if (conn.open) return; conn.end(); this.fail('peer-unavailable'); }, NO_ANSWER);
    return conn;
  }
  // Like PeerJS: stop counting as "in the matchmaking"; players already connected stay.
  disconnect() { if (this.destroyed || this.disconnected) return; this.disconnected = true; this.emit('disconnected'); }
  reconnect() { if (this.destroyed || !this.disconnected) return; if (this.hosting) this.claim(); else this.ready(); }
  destroy() {
    if (this.destroyed) return;
    for (const c of [...this.conns.values()]) c.close();
    this.destroyed = true; this.open = false;
    if (this.inbox) { this.sb.removeChannel(this.inbox); this.inbox = null; }
    try { this.av?.destroy(); } catch (e) { /* */ }
  }
  // ---- camera and mic (media.js)
  media() {
    if (this.av || this.destroyed || !window.Peer) return this.av;
    try {
      this.av = new Peer(this.id, this.mediaOpts);
      this.av.on('error', () => {});
      this.av.on('disconnected', () => setTimeout(() => { if (!this.destroyed && this.av.disconnected && !this.av.destroyed) this.av.reconnect(); }, 5000));
    } catch (e) { this.av = null; }
    return this.av;
  }
  on(e, f) {
    if (e === 'call') { this.media()?.on('call', f); return this; }
    return super.on(e, f);
  }
  call(id, stream) { return this.av?.open ? this.av.call(id, stream) : undefined; }
}
