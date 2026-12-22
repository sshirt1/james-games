// Voice, camera and screen sharing between the players, sent straight from device to device
// over PeerJS. Mic and camera work like Pinochle's media.js (the one Yaniv, Casino and the other
// games use): each player calls every other player with one stream. A shared screen goes in a
// second call, marked { kind: 'screen' }, so the other side knows which picture is which.

export class Media {
  constructor(onUpdate) {
    this.peer = null;
    this.mic = false; this.cam = false; this.screen = false;
    this.micTrack = null; this.camTrack = null; this.screenTrack = null;
    this.local = null;            // our mic + camera stream, or null
    this.screenLocal = null;      // our shared screen, or null
    this.out = new Map();         // remote peer id -> our mic/camera call to them
    this.outScreen = new Map();   // remote peer id -> our screen call to them
    this.remote = new Map();      // remote peer id -> their mic/camera stream
    this.remoteScreen = new Map(); // remote peer id -> their shared screen
    this.targets = [];
    this.onUpdate = onUpdate;
    this.onScreenEnded = null;
  }
  static canShareScreen() { return !!navigator.mediaDevices?.getDisplayMedia; }

  attach(peer) {
    this.peer = peer;
    peer.on('media', () => { if (this.peer === peer) this.callAll(); });   // camera and mic are ready (relay.js)
    peer.on('call', (call) => {
      const box = call.metadata?.kind === 'screen' ? this.remoteScreen : this.remote;
      call.answer();
      call.on('stream', (stream) => { box.set(call.peer, stream); this.onUpdate(); });
      const drop = () => { if (call.remoteStream && box.get(call.peer) === call.remoteStream) { box.delete(call.peer); this.onUpdate(); } };
      call.on('close', drop);
      call.on('error', drop);
    });
  }

  async setMic(on) {
    if (on === this.mic) return;
    if (on) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
        this.micTrack = s.getAudioTracks()[0];
      } catch (e) {
        throw new Error(e.name === 'NotAllowedError' ? 'The microphone was blocked. Allow it in your browser settings.' : `Couldn't start the microphone: ${e.message}`);
      }
    } else { this.micTrack?.stop(); this.micTrack = null; }
    this.mic = on;
    this.restream();
  }

  async setCam(on) {
    if (on === this.cam) return;
    if (on) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user', frameRate: { ideal: 15 } } });
        this.camTrack = s.getVideoTracks()[0];
      } catch (e) {
        throw new Error(e.name === 'NotAllowedError' ? 'The camera was blocked. Allow it in your browser settings.' : `Couldn't start the camera: ${e.message}`);
      }
    } else { this.camTrack?.stop(); this.camTrack = null; }
    this.cam = on;
    this.restream();
  }

  async setScreen(on) {
    if (on === this.screen) return;
    if (on) {
      if (!Media.canShareScreen()) throw new Error("This device can't share its screen. Try from a computer.");
      try {
        const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 10 } }, audio: false });
        this.screenTrack = s.getVideoTracks()[0];
        // The browser's own "Stop sharing" button ends the track.
        this.screenTrack.onended = () => { if (this.screen) { this.screenTrack = null; this.screen = false; this.restreamScreen(); this.onScreenEnded?.(); } };
      } catch (e) {
        if (e.name === 'NotAllowedError') return; // they cancelled the picker
        throw new Error(`Couldn't share the screen: ${e.message}`);
      }
    } else { this.screenTrack?.stop(); this.screenTrack = null; }
    this.screen = on;
    this.restreamScreen();
  }

  // Our tracks changed: hang up and call everyone again with the new stream.
  restream() {
    const tracks = [this.micTrack, this.camTrack].filter(Boolean);
    this.local = tracks.length ? new MediaStream(tracks) : null;
    this.hangUp(this.out);
    this.callAll();
    this.onUpdate();
  }
  restreamScreen() {
    this.screenLocal = this.screenTrack ? new MediaStream([this.screenTrack]) : null;
    this.hangUp(this.outScreen);
    this.callAll();
    this.onUpdate();
  }

  hangUp(map) { for (const c of map.values()) c.close(); map.clear(); }
  hangUpAll() { this.hangUp(this.out); this.hangUp(this.outScreen); }

  setTargets(peerIds) {
    this.targets = peerIds.filter((id) => id && id !== this.peer?.id);
    for (const map of [this.out, this.outScreen]) for (const [id, c] of map) if (!this.targets.includes(id)) { c.close(); map.delete(id); }
    for (const map of [this.remote, this.remoteScreen]) for (const id of [...map.keys()]) if (!this.targets.includes(id)) map.delete(id);
    this.callAll();
  }

  callAll() {
    if (!this.peer) return;
    const send = (map, stream, options) => {
      if (!stream) return;
      for (const id of this.targets) {
        if (map.has(id)) continue;
        const call = this.peer.call(id, stream, options);
        if (!call) continue;
        map.set(id, call);
        call.on('close', () => { if (map.get(id) === call) map.delete(id); });
        call.on('error', () => { if (map.get(id) === call) map.delete(id); });
      }
    };
    send(this.out, this.local);
    send(this.outScreen, this.screenLocal, { metadata: { kind: 'screen' } });
  }

  // Someone (re)joined: call them again.
  recall(id) {
    for (const map of [this.out, this.outScreen]) { const c = map.get(id); if (c) { c.close(); map.delete(id); } }
    this.callAll();
  }

  stopAll() {
    this.micTrack?.stop(); this.camTrack?.stop(); this.screenTrack?.stop();
    this.micTrack = this.camTrack = this.screenTrack = this.local = this.screenLocal = null;
    this.mic = this.cam = this.screen = false;
    this.hangUpAll(); this.remote.clear(); this.remoteScreen.clear();
  }
}
