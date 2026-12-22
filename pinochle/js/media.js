// Optional camera / microphone, sent peer-to-peer to every other human at the table.
// Each player calls every other player with their own stream (a small full mesh — fine for 4).

export class Media {
  constructor(onUpdate) {
    this.peer = null;
    this.local = null;          // MediaStream
    this.cam = false; this.mic = false;
    this.out = new Map();       // remotePeerId -> MediaConnection (our stream to them)
    this.remote = new Map();    // remotePeerId -> MediaStream (their stream to us)
    this.targets = [];          // remote peer ids currently at the table
    this.onUpdate = onUpdate;
  }

  attach(peer) {
    this.peer = peer;
    peer.on('media', () => { if (this.peer === peer) this.callAll(); });   // camera and mic are ready (relay.js)
    peer.on('call', (call) => {
      call.answer();
      call.on('stream', (stream) => { this.remote.set(call.peer, stream); this.onUpdate(); });
      const drop = () => { if (this.remote.get(call.peer) && call.remoteStream === this.remote.get(call.peer)) { this.remote.delete(call.peer); this.onUpdate(); } };
      call.on('close', drop);
      call.on('error', drop);
    });
  }

  async set({ cam = this.cam, mic = this.mic }) {
    if (cam === this.cam && mic === this.mic && (this.local || (!cam && !mic))) return;
    const prev = this.local;
    this.local = null;
    if (cam || mic) {
      try {
        this.local = await navigator.mediaDevices.getUserMedia({
          audio: mic ? { echoCancellation: true, noiseSuppression: true } : false,
          video: cam ? { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user', frameRate: { ideal: 15 } } : false,
        });
      } catch (e) {
        prev?.getTracks().forEach((t) => t.stop());
        this.cam = false; this.mic = false;
        this.hangUpAll();
        this.onUpdate();
        throw new Error(e.name === 'NotAllowedError' ? 'Camera/microphone permission was denied. Allow it in your browser settings.' : `Couldn't start camera/microphone: ${e.message}`);
      }
    }
    prev?.getTracks().forEach((t) => t.stop());
    this.cam = cam; this.mic = mic;
    this.hangUpAll();
    this.callAll();
    this.onUpdate();
  }

  hangUpAll() { for (const c of this.out.values()) c.close(); this.out.clear(); }

  setTargets(peerIds) {
    this.targets = peerIds.filter((id) => id && id !== this.peer?.id);
    for (const [id, c] of this.out) if (!this.targets.includes(id)) { c.close(); this.out.delete(id); }
    for (const id of [...this.remote.keys()]) if (!this.targets.includes(id)) this.remote.delete(id);
    this.callAll();
  }

  callAll() {
    if (!this.peer || !this.local) return;
    for (const id of this.targets) {
      if (this.out.has(id)) continue;
      const call = this.peer.call(id, this.local);
      if (!call) continue;
      this.out.set(id, call);
      call.on('close', () => { if (this.out.get(id) === call) this.out.delete(id); });
      call.on('error', () => { if (this.out.get(id) === call) this.out.delete(id); });
    }
  }

  // A peer re-joined (new connection): make sure we call them again.
  recall(id) { const c = this.out.get(id); if (c) { c.close(); this.out.delete(id); } this.callAll(); }

  stopAll() { this.local?.getTracks().forEach((t) => t.stop()); this.local = null; this.cam = this.mic = false; this.hangUpAll(); this.remote.clear(); }
}
