// Bingo rooms over Supabase Realtime "broadcast" (not PeerJS like the other games), so a room can hold
// a few hundred players: the host sends each call once and Supabase hands it to everyone.
//
// Two channels per room:
//   jg-bingo-<CODE>     everyone listens. The host sends `st` (the game: calls, winners…; small, sent on every
//                       change and every few seconds as a heartbeat) and `ro` (the roster, settings and history;
//                       bigger, sent only when it changes). Any device that has both can take over as host.
//                       The host also passes players' 😀 reactions on here (`react`).
//   jg-bingo-<CODE>-in  only the host and the backup host listen. Players send `hello`, `claim`, `react` and so on here,
//                       over plain HTTPS, so other players never get them (that keeps big rooms light).
// Tested with 195 listeners on the free plan: every call arrived, in about 0.05 s.

import { pickedCode } from '../pinochle/js/roomcode.js';
import { countMessages } from '../pinochle/js/meter.js';

const TOPIC = 'jg-bingo-';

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

export class Room {
  // handlers: { onMain(event, payload), onInbox(event, payload), onStatus(status) }
  constructor(sb, code, handlers) {
    this.sb = sb; this.code = code; this.h = handlers;
    this.main = null; this.inbox = null; this.out = null;
    this.status = 'connecting';
  }
  get topic() { return TOPIC + this.code; }

  // Listen to the room. Resolves once listening (or rejects after a while).
  open() {
    return new Promise((resolve, reject) => {
      const ch = this.sb.channel(this.topic, { config: { broadcast: { self: false, ack: false } } });
      this.main = ch;
      for (const ev of ['st', 'ro', 'ask', 'react']) ch.on('broadcast', { event: ev }, (m) => this.h.onMain?.(ev, m.payload || {}));
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; reject(new Error('Could not reach the game server. Check your internet and try again.')); } }, 15000);
      ch.subscribe((s) => {
        this.status = s === 'SUBSCRIBED' ? 'ok' : s === 'CLOSED' ? 'closed' : 'trouble';
        this.h.onStatus?.(this.status);
        if (s === 'SUBSCRIBED' && !done) { done = true; clearTimeout(t); resolve(); }
      });
    });
  }

  // The host (and backup host) also listen to players' messages.
  openInbox() {
    if (this.inbox) return Promise.resolve();
    return new Promise((resolve) => {
      const ch = this.sb.channel(this.topic + '-in', { config: { broadcast: { self: false, ack: false } } });
      this.inbox = ch;
      for (const ev of ['hello', 'claim', 'media', 'bye', 'react']) ch.on('broadcast', { event: ev }, (m) => this.h.onInbox?.(ev, m.payload || {}));
      const t = setTimeout(resolve, 15000);
      ch.subscribe((s) => { if (s === 'SUBSCRIBED') { clearTimeout(t); resolve(); } });
    });
  }
  closeInbox() { if (this.inbox) { this.sb.removeChannel(this.inbox); this.inbox = null; } }

  // To everyone (host only).
  send(event, payload) {
    if (!this.main) return Promise.resolve();
    const to = this.h.people?.() || 0;
    countMessages(1 + to, false, to * (JSON.stringify(payload || '').length + 150));   // in once, out to everyone listening
    return this.main.send({ type: 'broadcast', event, payload }).catch(() => {});
  }
  // To the host, over HTTPS (works even while this device's live link is reconnecting).
  async tell(event, payload) {
    countMessages(2);
    if (!this.out) this.out = this.sb.channel(this.topic + '-in', { config: { broadcast: { self: false } } });
    try {
      if (this.out.httpSend) await this.out.httpSend(event, payload);
      else await this.out.send({ type: 'broadcast', event, payload });
      return true;
    } catch (e) { return false; }
  }

  close() {
    for (const ch of [this.main, this.inbox]) if (ch) this.sb.removeChannel(ch);
    this.main = this.inbox = null;
    this.out = null;
  }
}
