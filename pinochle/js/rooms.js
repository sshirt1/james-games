// Online rooms, shared by every live online game but Bingo (which has its own bingo/net.js). The host's browser runs the
// game and every other player talks to it through Supabase Realtime (relay.js), so joining doesn't depend on PeerJS's
// free service or on two devices being able to reach each other directly. PeerJS is only used for camera and mic.
//
// A game's net.js is just:
//   import { makeRooms } from '../pinochle/js/rooms.js';
//   export const { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } = makeRooms('yaniv-');
// The word is the game's own, so its rooms can't mix with another game's. The game's folder is worked out from the page.
//
// Room codes are shared by the whole site (roomlist.js): two games can't use the same code at the same time, so the
// home page's 🔑 Join with a code can find the right game.
import { pickedCode } from './roomcode.js';
import { supabaseClient } from './account.js';
import { RelayPeer, awakeTimeout } from './relay.js';
import { takeSpot } from './live.js';
import { claimCode, freeCode, keepCode, findCode, thisGame } from './roomlist.js';

const crumb = (t) => { try { window.jgErr?.crumb(t); } catch (e) { /* */ } };
const report = (kind, t, more) => { try { window.jgErr?.report(kind, t, more); } catch (e) { /* */ } };

export function randomCode() {
  // 📅 A game night's room: "Open the room" on its page (night/, groups.js) saved the code planned for it. Used once.
  try {
    const n = JSON.parse(sessionStorage.getItem('jg.nightRoom') || 'null');
    sessionStorage.removeItem('jg.nightRoom');
    if (n && n.until > Date.now() && location.pathname.includes(`/${n.game}/`) && /^[A-Z0-9]{5}$/.test(n.code)) return n.code;
  } catch (e) { /* */ }
  const mine = pickedCode();   // ✏️ a code the host picked (roomcode.js)
  if (mine) return mine;
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}

// A test PeerJS server for camera and mic (?peerHost=…).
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

// The host just said goodbye (🔁 rematch.js), so for a few seconds this device can open the room without asking first.
let sureUntil = 0;
export const hostSaidBye = () => { sureUntil = Date.now() + 5000; };

// Rooms this page hosts right now. (Tapping 🔄 Reconnect just as this device becomes the ⭐ backup host looks for its own
// room: nobody answers, and that's not a problem to report.)
const mine = new Set();

// Rooms this page has been in, and how many times in a row it couldn't get back in. The room is out of reach for up to
// about 30 seconds while its host changes (⭐ backup.js), so one failed try at getting back is normal: report the third.
const been = new Set(), failed = new Map();
const TRIES = 3;
function couldntJoin(code, why) {
  if (document.visibilityState === 'hidden') return;   // a phone that was put away: it tries again when it's back
  const n = (failed.get(code) || 0) + 1, back = been.has(code);
  failed.set(code, n);
  if (back && n < TRIES) return;
  // a wrong code is nobody's fault, but a room that is open should have let this device in
  findCode(code).then((g) => {
    if (back && g === '' && failed.has(code) && !mine.has(code)) { crumb(`${code} has closed`); closedNote(code); return; }
    if (mine.has(code) || !failed.has(code) || !g || g !== thisGame()) return;
    report('room', 'Couldn’t join a room that is open', { why: `${why}, ${back ? `getting back in, ${n} tries` : 'first time in'}` });
  });
}

// Someone keeps trying to get back into a room that isn't there any more (everyone went home): tell them, instead of
// "trying to get back in" for minutes. The game keeps trying behind it, and the note goes away if it does get in.
function closedNote(code) {
  if (typeof document.createElement !== 'function' || document.getElementById('jgClosed')) return;
  const b = document.createElement('div');
  b.id = 'jgClosed'; b.setAttribute('role', 'status');
  b.style.cssText = 'position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147482000;box-sizing:border-box;'
    + 'width:min(440px,calc(100vw - 24px));padding:14px 16px;border-radius:22px;background:#fff;color:#1b2a4a;font:700 18px system-ui,-apple-system,sans-serif;text-align:center;box-shadow:0 10px 34px rgba(0,0,0,.4)';
  b.innerHTML = '<div style="margin-bottom:10px">👋 It looks like this room has closed.</div><div style="display:flex;gap:10px;justify-content:center">'
    + '<a href="../" style="display:grid;place-items:center;min-height:52px;padding:0 18px;border-radius:16px;background:#2f9e44;color:#fff;text-decoration:none;font-weight:800">🏠 All games</a>'
    + '<button type="button" style="min-height:52px;padding:0 18px;border:0;border-radius:16px;background:#eef1f7;color:#1b2a4a;font:inherit;font-weight:800;cursor:pointer">Keep trying</button></div>';
  b.querySelector('button').onclick = () => b.remove();
  document.body.appendChild(b);
}

export function makeRooms(prefix) {
  const hostPeerId = (code) => prefix + code;

  // id: a room's name (hostPeerId), to host it; leave it out to join rooms.
  // sure: the last host said it was leaving, so open the room without asking whether someone still has it.
  async function createPeer(id, { sure = false } = {}) {
    if (!supabaseClient) throw new Error('Online play isn’t set up.');
    const code = id ? id.slice(prefix.length) : '';
    if (code && Date.now() < sureUntil) { sure = true; sureUntil = 0; }
    if (code) await takeSpot(supabaseClient, code);   // 🎟️ throws when the site is full
    if (code && !await claimCode(code)) { const e = new Error('unavailable-id'); e.type = 'unavailable-id'; throw e; }
    return new Promise((resolve, reject) => {
      const peer = new RelayPeer(supabaseClient, id, peerOptions(), sure);
      let done = false;
      const fail = (e) => {
        if (done) return;
        done = true; clearTimeout(t); peer.destroy();
        if (e.type !== 'unavailable-id') report('room', id ? 'Couldn’t open a room' : 'Couldn’t reach the room server', { why: e.type || e.message });
        reject(e.type === 'network' ? new Error(SERVER) : e);
      };
      const SERVER = 'Could not reach the game server. Check your connection and try again.';
      const t = setTimeout(() => fail(new Error(SERVER)), 15000);
      peer.on('open', () => { if (done) return; done = true; clearTimeout(t); if (code) crumb(`hosting ${code}`); resolve(peer); });
      peer.on('error', fail);
    });
  }

  // ---------------------------------------------------------------- host side
  class NetHost {
    constructor(peer, code, handlers) {
      this.peer = peer;
      this.code = code;
      this.h = handlers; // { onJoin(conn, msg) -> seat|{error}, onMessage(seat, msg, conn), onLeave(seat), onTaken() }
      this.conns = new Map(); // conn -> seat
      peer.on('connection', (conn) => this.accept(conn));
      // New players can only find the room while the host is linked to the server. The host's phone, tablet or computer
      // can drop that link when the browser goes to the background (sending the code in Messages, a locked screen, a
      // sleeping laptop), so keep trying until it's back, and check again on return.
      this.onStatus = handlers.onStatus || (() => {});
      peer.on('disconnected', () => { this.onStatus(); this.relink(1500); });
      peer.on('open', () => this.onStatus());
      peer.on('error', (e) => {
        if (e?.type === 'unavailable-id') { crumb('another device is hosting now'); handlers.onTaken?.(); }   // ⭐ backup.js replaced()
        if (peer.disconnected) this.relink(3000);
      });
      this.wake = () => { if (document.visibilityState === 'visible') this.relink(0, true); };
      document.addEventListener('visibilitychange', this.wake);
      addEventListener('online', this.wake);
      this.relinkWatch = setInterval(() => this.relink(0), 5000);
      this.stopKeep = keepCode(code);
      mine.add(code);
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
        // 👀 Someone who only wants to watch: watch.js looks after them, so they never take a seat.
        // (Tile Tycoon's 📺 board screen joins with watch: 'board' and gets a seat of its own from onJoin.)
        if (msg.t === 'join' && msg.watch && msg.watch !== 'board' && this.h.onWatch && !this.conns.has(conn)) { this.h.onWatch(conn, msg); return; }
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
        // Everyone gone at once? It may be this device that was away, and someone else is hosting by now: check.
        if (!this.conns.size) this.relink(0, true);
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
    // handedOver: another device has the room now (⭐ backup.js), so its code stays in use.
    close(handedOver = this.handedOver) {
      if (this.stopKeep) mine.delete(this.code);
      this.stopKeep?.(); this.stopKeep = null;
      if (!handedOver) freeCode(this.code);
      clearInterval(this.relinkWatch); clearTimeout(this.relinkTimer);
      document.removeEventListener('visibilitychange', this.wake); removeEventListener('online', this.wake);
      for (const c of this.conns.keys()) c.close();
      this.peer.destroy();
    }
  }

  // ---------------------------------------------------------------- client side
  class NetClient {
    constructor(peer, code, { name, token, userId, watch = false, onMessage, onClose }) {
      this.peer = peer;
      this.code = code;
      this.onMessage = onMessage;
      this.onClose = onClose;
      this.name = name; this.token = token; this.userId = userId; this.watch = watch;
    }
    // Tries twice: a room whose host just came back to the page can need a few seconds to be findable again.
    async connect() {
      if (!been.has(this.code)) await takeSpot(supabaseClient, this.code);   // 🎟️ throws when the site is full
      try { await this.tryConnect(); } catch (e) {
        if (!['timeout', 'peer-unavailable'].includes(e.type) || this.peer.destroyed || mine.has(this.code)) throw e;
        crumb(`no answer from ${this.code}, trying again`);
        await new Promise((r) => setTimeout(r, 2500));
        if (this.peer.destroyed) throw e;
        try { await this.tryConnect(); } catch (x) {
          crumb(`couldn't join ${this.code} (${x.type})`);
          couldntJoin(this.code, x.type);
          throw x;
        }
      }
      been.add(this.code); failed.delete(this.code);
      document.getElementById?.('jgClosed')?.remove();
      crumb(`joined ${this.code}`);
    }
    tryConnect() {
      return new Promise((resolve, reject) => {
        const fail = (type, text) => { const e = new Error(text); e.type = type; reject(e); };
        const conn = this.peer.connect(hostPeerId(this.code), { reliable: true });
        this.conn = conn;
        const again = 'go back to the game screen (and keep it open), wait 10 seconds, then tap Join again.';
        const stop = awakeTimeout(() => { this.peer.off('error', onErr); this.conn = null; try { conn.close(); } catch (x) { /* */ } fail('timeout', `Room ${this.code} didn't answer. Ask the host to ${again}`); }, 15000);
        const onErr = (e) => {
          if (e.type !== 'peer-unavailable') return;
          stop(); this.peer.off('error', onErr);
          fail('peer-unavailable', `Can't find room ${this.code} right now. Check the code. If it's right, ask the host to ${again}`);
        };
        this.peer.on('error', onErr);
        conn.on('open', () => {
          if (this.conn !== conn) return;
          stop(); this.peer.off('error', onErr);
          conn.send({ t: 'join', name: this.name, token: this.token, userId: this.userId, watch: this.watch });
          resolve();
        });
        conn.on('data', (msg) => { if (this.conn === conn) this.onMessage(msg); });
        conn.on('close', () => { if (this.conn === conn) { crumb(`lost the link to ${this.code}`); this.onClose?.(); } });
        conn.on('error', () => {});
      });
    }
    send(msg) { if (this.conn?.open) this.conn.send(msg); }
    close() { this.conn?.close(); this.peer.destroy(); }
  }

  // Is some device hosting this room right now? (Used by a host that was away, before it opens the room again.)
  async function probeRoom(code) {
    let peer;
    try { peer = await createPeer(); } catch (e) { return false; }
    return new Promise((resolve) => {
      const done = (yes) => { stop(); try { peer.destroy(); } catch (e) { /* */ } resolve(yes); };
      const stop = awakeTimeout(() => done(false), 8000);
      peer.on('error', (e) => { if (e.type === 'peer-unavailable') done(false); });
      peer.connect(hostPeerId(code)).on('open', () => done(true));
    });
  }

  return { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom };
}
