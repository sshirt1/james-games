// Online play through Supabase Realtime (pinochle/js/relay.js). The host's browser runs the game and every other
// player talks to it through the database's live channels, so joining doesn't depend on PeerJS's free service or
// on two devices being able to reach each other directly. PeerJS is only used for camera and mic.
import { pickedCode } from '../pinochle/js/roomcode.js';
import { supabaseClient } from '../pinochle/js/account.js';
import { RelayPeer } from '../pinochle/js/relay.js';

const PREFIX = 'doodletel-';

export function randomCode() {
  // 📅 A game night's room: "Open the room" on its page (night/, pinochle/js/groups.js) saved the code planned for it. Used once.
  try {
    const n = JSON.parse(sessionStorage.getItem('jg.nightRoom') || 'null');
    sessionStorage.removeItem('jg.nightRoom');
    if (n && n.until > Date.now() && location.pathname.includes(`/${n.game}/`) && /^[A-Z0-9]{5}$/.test(n.code)) return n.code;
  } catch (e) { /* */ }
  const mine = pickedCode();   // ✏️ a code the host picked (pinochle/js/roomcode.js)
  if (mine) return mine;
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}

function peerOptions() {
  const q = new URLSearchParams(location.search);
  const o = { debug: 1 };
  if (q.get('peerHost')) {
    o.host = q.get('peerHost');
    o.port = Number(q.get('peerPort') || 9000);
    o.path = q.get('peerPath') || '/';
    o.secure = q.get('peerSecure') === '1';
  }
  return o;
}

export function createPeer(id) {
  return new Promise((resolve, reject) => {
    if (!supabaseClient) { reject(new Error('Online play isn’t set up.')); return; }
    const peer = new RelayPeer(supabaseClient, id, peerOptions());
    const t = setTimeout(() => { peer.destroy(); reject(new Error('Could not reach the game server. Check your connection and try again.')); }, 15000);
    peer.on('open', () => { clearTimeout(t); resolve(peer); });
    peer.on('error', (e) => { clearTimeout(t); peer.destroy(); reject(e); });
  });
}

// ---------------------------------------------------------------- host side
export class NetHost {
  constructor(peer, code, handlers) {
    this.peer = peer;
    this.code = code;
    this.h = handlers; // { onJoin(conn, msg) -> seat|{error}, onMessage(seat, msg, conn), onLeave(seat), onTaken() }
    this.conns = new Map(); // conn -> seat
    peer.on('connection', (conn) => this.accept(conn));
    // Players already in the room talk to the host directly, but NEW players can only find the room while the
    // host is linked to the matchmaking server. The host's phone, tablet or computer drops that link whenever
    // the browser goes to the background (sending the code in Messages, a locked screen, a sleeping laptop),
    // and a quick reconnect can be refused for up to a minute
    // while the server still holds the old link. So keep trying until it's back, and check again on return.
    this.onStatus = handlers.onStatus || (() => {});
    peer.on('disconnected', () => { this.onStatus(); this.relink(1500); });
    peer.on('open', () => this.onStatus());
    peer.on('error', (e) => {
      if (e?.type === 'unavailable-id') handlers.onTaken?.();   // the code is in use: has someone else taken over as host?
      if (peer.disconnected) this.relink(3000);
    });
    this.wake = () => { if (document.visibilityState === 'visible') this.relink(0, true); };
    document.addEventListener('visibilitychange', this.wake);
    addEventListener('online', this.wake);
    this.relinkWatch = setInterval(() => this.relink(0), 5000);
  }
  // True while new players can find this room.
  get linked() { return !this.peer.destroyed && !this.peer.disconnected && this.peer.open; }
  relink(delay, fresh) {
    if (this.peer.destroyed) return;
    clearTimeout(this.relinkTimer);
    this.relinkTimer = setTimeout(() => {
      const p = this.peer;
      if (p.destroyed) return;
      // Coming back from the background, the old link may look open but be dead: start a clean one.
      if (fresh && !p.disconnected && Date.now() - (this.lastFresh || 0) > 10000) { this.lastFresh = Date.now(); p.disconnect(); return; }
      if (!p.disconnected) return;
      try { p.reconnect(); } catch (e) { /* still connecting */ }
    }, delay);
  }
  accept(conn) {
    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      // 👀 Someone who only wants to watch: pinochle/js/watch.js looks after them, so they never take a seat.
      if (msg.t === 'join' && msg.watch && this.h.onWatch && !this.conns.has(conn)) { this.h.onWatch(conn, msg); return; }
      if (msg.t === 'join') {
        const r = this.h.onJoin(conn, msg);
        if (r && r.error) { conn.send({ t: 'error', error: r.error, fatal: true }); setTimeout(() => conn.close(), 500); return; }
        this.conns.set(conn, r.seat);
        conn.send({ t: 'welcome', seat: r.seat, code: this.code });
        this.h.onJoined?.(r.seat);
        return;
      }
      if (!this.conns.has(conn)) return;
      this.h.onMessage(this.conns.get(conn), msg, conn);
    });
    conn.on('close', () => {
      if (!this.conns.has(conn)) return;
      const seat = this.conns.get(conn);
      this.conns.delete(conn);
      this.h.onLeave(seat, conn);
    });
    conn.on('error', () => {});
  }
  setSeat(conn, seat) { this.conns.set(conn, seat); }
  // The host takes a player out: forget their connection first (so it doesn't count as leaving), tell them, close it.
  kick(seat, msg) {
    for (const [c, s] of [...this.conns]) {
      if (s !== seat) continue;
      this.conns.delete(c);
      if (c.open) c.send(msg);
      setTimeout(() => { try { c.close(); } catch (e) { /* */ } }, 600);
    }
  }
  send(seat, msg) { for (const [c, s] of this.conns) if (s === seat && c.open) c.send(msg); }
  sendConn(conn, msg) { if (conn.open) conn.send(msg); }
  broadcast(fnOrMsg) {
    for (const [c, s] of this.conns) if (c.open) c.send(typeof fnOrMsg === 'function' ? fnOrMsg(s) : fnOrMsg);
  }
  close() {
    clearInterval(this.relinkWatch); clearTimeout(this.relinkTimer);
    document.removeEventListener('visibilitychange', this.wake); removeEventListener('online', this.wake);
    for (const c of this.conns.keys()) c.close();
    this.peer.destroy();
  }
}

// ---------------------------------------------------------------- client side
export class NetClient {
  constructor(peer, code, { name, token, userId, watch = false, onMessage, onClose }) {
    this.peer = peer;
    this.code = code;
    this.onMessage = onMessage;
    this.onClose = onClose;
    this.name = name; this.token = token; this.userId = userId; this.watch = watch;
  }
  // Tries twice: a room whose host just came back to the page can need a few seconds to be findable again.
  async connect() {
    try { await this.tryConnect(); } catch (e) {
      if (!['timeout', 'peer-unavailable'].includes(e.type) || this.peer.destroyed) throw e;
      await new Promise((r) => setTimeout(r, 4000));
      if (this.peer.destroyed) throw e;
      await this.tryConnect();
    }
  }
  tryConnect() {
    return new Promise((resolve, reject) => {
      const fail = (type, text) => { const e = new Error(text); e.type = type; reject(e); };
      const conn = this.peer.connect(PREFIX + this.code, { reliable: true });
      this.conn = conn;
      const again = 'go back to the game screen (and keep it open), wait 10 seconds, then tap Join again.';
      const t = setTimeout(() => { this.peer.off('error', onErr); this.conn = null; try { conn.close(); } catch (x) { /* */ } fail('timeout', `Room ${this.code} didn't answer. Ask the host to ${again}`); }, 15000);
      const onErr = (e) => {
        if (e.type !== 'peer-unavailable') return;
        clearTimeout(t); this.peer.off('error', onErr);
        fail('peer-unavailable', `Can't find room ${this.code} right now. Check the code. If it's right, ask the host to ${again}`);
      };
      this.peer.on('error', onErr);
      conn.on('open', () => {
        if (this.conn !== conn) return;
        clearTimeout(t); this.peer.off('error', onErr);
        conn.send({ t: 'join', name: this.name, token: this.token, userId: this.userId, watch: this.watch });
        resolve();
      });
      conn.on('data', (msg) => { if (this.conn === conn) this.onMessage(msg); });
      conn.on('close', () => { if (this.conn === conn) this.onClose?.(); });
      conn.on('error', () => {});
    });
  }
  send(msg) { if (this.conn?.open) this.conn.send(msg); }
  close() { this.conn?.close(); this.peer.destroy(); }
}

export const hostPeerId = (code) => PREFIX + code;

// Is some device hosting this room right now? (Used by a host that was away, before it opens the room again.)
export async function probeRoom(code) {
  let peer;
  try { peer = await createPeer(); } catch (e) { return false; }
  return new Promise((resolve) => {
    const done = (yes) => { clearTimeout(t); try { peer.destroy(); } catch (e) { /* */ } resolve(yes); };
    const t = setTimeout(() => done(false), 8000);
    peer.on('error', (e) => { if (e.type === 'peer-unavailable') done(false); });
    peer.connect(PREFIX + code, { reliable: true }).on('open', () => done(true));
  });
}
