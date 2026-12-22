// 🔗 A direct link between two devices (WebRTC), used by relay.js next to its Supabase connection. Players always join
// through Supabase; then this is tried, and while it works the game's messages go over it, where nobody counts them.
// Some networks block direct links: then nothing happens and the game simply stays on Supabase.
//
// The two devices introduce themselves with one offer and one answer, sent through Supabase (4 counted messages).
// ?direct=0 in the address turns it off, for testing.
const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const GATHER = 1500, GIVE_UP = 12000, BEAT = 2500, QUIET = 9000;
export const canDirect = typeof RTCPeerConnection === 'function' && typeof location !== 'undefined' && new URLSearchParams(location.search).get('direct') !== '0';

export class DirectLink {
  // signal(event, payload): send through Supabase. onOpen, onMessage(event, payload), onDown(worked): it broke or never opened.
  constructor(id, { signal, onOpen, onMessage, onDown, beat }) {
    Object.assign(this, { id, signal, onOpen, onMessage, onDown, beat, up: false, over: false });
    this.pc = new RTCPeerConnection({ iceServers: STUN });
    this.pc.addEventListener('connectionstatechange', () => { if (this.pc.connectionState === 'failed') this.down(); });
    this.timer = setTimeout(() => this.down(), GIVE_UP);
  }
  async ready() {   // every way to reach this device, in one go
    if (this.pc.iceGatheringState !== 'complete') {
      await new Promise((r) => { setTimeout(r, GATHER); this.pc.addEventListener('icegatheringstatechange', () => { if (this.pc.iceGatheringState === 'complete') r(); }); });
    }
    return this.pc.localDescription?.sdp;
  }
  async offer() {
    try {
      this.use(this.pc.createDataChannel('game'));
      await this.pc.setLocalDescription(await this.pc.createOffer());
      const sdp = await this.ready();
      if (!this.over) this.signal('offer', { id: this.id, sdp });
    } catch (e) { this.down(); }
  }
  async answer(sdp) {
    try {
      this.pc.addEventListener('datachannel', (e) => this.use(e.channel));
      await this.pc.setRemoteDescription({ type: 'offer', sdp });
      await this.pc.setLocalDescription(await this.pc.createAnswer());
      const mine = await this.ready();
      if (!this.over) this.signal('answer', { id: this.id, sdp: mine });
    } catch (e) { this.down(); }
  }
  async answered(sdp) { try { await this.pc.setRemoteDescription({ type: 'answer', sdp }); } catch (e) { this.down(); } }
  use(dc) {
    this.dc = dc;
    const open = () => {
      if (this.over || this.up) return;
      this.up = true; clearTimeout(this.timer);
      this.heard = this.ticked = Date.now();
      this.timer = setInterval(() => {
        const now = Date.now();
        if (now - this.ticked > QUIET - 2000) this.heard = now;   // this device was asleep
        this.ticked = now;
        if (now - this.heard > QUIET) { this.down(); return; }
        this.beat();
      }, BEAT);
      this.onOpen();
    };
    dc.addEventListener('open', open);
    dc.addEventListener('close', () => this.down());
    dc.addEventListener('message', (e) => {
      if (this.over) return;
      open();   // the other side can be a moment quicker
      this.heard = Date.now();
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      this.onMessage(m.e, m.p || {});
    });
    if (dc.readyState === 'open') open();
  }
  // False if it couldn't be sent this way.
  send(e, p) {
    if (!this.up || this.dc.readyState !== 'open') return false;
    try { this.dc.send(JSON.stringify({ e, p })); return true; } catch (x) { return false; }
  }
  stop() {
    if (this.over) return;
    this.over = true; this.up = false;
    clearTimeout(this.timer); clearInterval(this.timer);
    try { this.pc.close(); } catch (e) { /* */ }
  }
  down() { if (this.over) return; const worked = this.up; this.stop(); this.onDown(worked); }
}
