// The 3D view: builds the rooms, lights them, moves the camera and finds what was tapped. It draws only when something changed.
import * as THREE from '../dominoes/vendor/three.bundle.min.js';
import * as D from './data.js';
import { model, canvasTex, woodGrain, setNight } from './models.js';
const { HALF, HIGH } = D, PI = Math.PI, GAP = 6.14;
let seed = 11; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

// ---- floors and walls, drawn once each ----
const floorMats = new Map(), wallMats = new Map();
function floorMat(i) {
  if (floorMats.has(i)) return floorMats.get(i);
  const kind = D.FLOORS[i][0], S = 1024; let rough = 0.5;
  const planks = (cols, dark) => (g) => { const h = S / 8; for (let y = 0; y < 8; y++) { let x = -rnd() * 400; while (x < S) { const w = 300 + rnd() * 260; woodGrain(g, x, y * h, w - 2, h - 2, cols[Math.floor(rnd() * cols.length)], dark); x += w; } } };
  const grain = (base, n, a) => (g) => { g.fillStyle = base; g.fillRect(0, 0, S, S); for (let k = 0; k < n; k++) { const v = rnd() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${rnd() * a})`; g.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 3, 2 + rnd() * 3); } };
  const marble = (g, x, y, w, base) => { g.save(); g.beginPath(); g.rect(x, y, w, w); g.clip(); g.fillStyle = base; g.fillRect(x, y, w, w); for (let k = 0; k < 9; k++) { g.strokeStyle = `rgba(120,125,140,${0.05 + rnd() * 0.16})`; g.lineWidth = 1 + rnd() * 5; let a = x + rnd() * w, b = y; g.beginPath(); g.moveTo(a, b); while (b < y + w) { a += (rnd() - 0.45) * 60; b += 20 + rnd() * 40; g.lineTo(a, b); } g.stroke(); } g.restore(); };
  const draw = {
    oak: planks(['#c99a63', '#bf8f59', '#d2a56e', '#c49360'], '#6d4520'), dark: planks(['#6b452b', '#5f3c25', '#754d31'], '#2a1709'), white: planks(['#e9e3d8', '#dfd8cb', '#f0ebe1'], '#a2937e'),
    zigzag: (g) => { g.fillStyle = '#8a6238'; g.fillRect(0, 0, S, S); const w = 64, l = 256, C = ['#cda06b', '#c19159', '#d8ae7b', '#b98a52']; for (let y = -l; y < S + l; y += w * 1) { const row = y / w; for (let x = -l * 2 + ((row % 8) + 8) % 8 * w; x < S + l; x += l * 2) { woodGrain(g, x, y, l - 3, w - 3, C[(row * 7 + 100) % 4 | 0], '#5c3a18'); woodGrain(g, x + l, y - l + w, w - 3, l - 3, C[(row * 5 + 102) % 4 | 0], '#5c3a18', 'y'); } } },
    tile: (g) => { g.fillStyle = '#cfd3d6'; g.fillRect(0, 0, S, S); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) marble(g, x * 128 + 3, y * 128 + 3, 122, rnd() < 0.5 ? '#fbfbfa' : '#f5f6f6'); }, check: (g) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) marble(g, x * 128, y * 128, 127, (x + y) % 2 ? '#34373f' : '#f6f4ef'); }, marble: (g) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) marble(g, x * 256, y * 256, 255, '#f4f1ec'); },
    carpet: grain('#dfd3c1', 60000, 0.13), blue: grain('#5a83b8', 60000, 0.13), pinkc: grain('#ecabc4', 60000, 0.12), sand: grain('#ecd6a4', 40000, 0.1), space: (g) => { grain('#8b8d9b', 40000, 0.13)(g); for (let k = 0; k < 26; k++) { const x = rnd() * S, y = rnd() * S, r = 14 + rnd() * 52; g.fillStyle = 'rgba(40,42,60,.28)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.arc(x + r * 0.12, y + r * 0.14, r * 0.86, 0, 7); g.fill(); } },
    grass: grass(S), stone: (g) => { grass(S)(g); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = ['#cbc6bb', '#bdb7ab', '#d5d1c7'][Math.floor(rnd() * 3)]; g.beginPath(); g.roundRect(x * 256 + 16, y * 256 + 16, 224, 224, 46); g.fill(); } },
  }[kind];
  if (['carpet', 'blue', 'pinkc', 'grass', 'sand', 'space', 'stone'].includes(kind)) rough = 1; if (['tile', 'check', 'marble'].includes(kind)) rough = 0.16; if (kind === 'white' || kind === 'zigzag') rough = 0.42;
  const m = new THREE.MeshStandardMaterial({ map: canvasTex(S, draw, { repeat: 2 }), roughness: rough }); m.map.anisotropy = 8; floorMats.set(i, m); return m;
}
const grass = (S) => (g) => { g.fillStyle = '#79ad58'; g.fillRect(0, 0, S, S); for (let k = 0; k < 26000; k++) { g.strokeStyle = ['rgba(60,110,40,.28)', 'rgba(160,205,110,.3)', 'rgba(95,150,62,.35)'][k % 3]; const x = rnd() * S, y = rnd() * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 6 - 3, y - 5 - rnd() * 7); g.stroke(); } };
function wallMat([pat, c]) {
  const id = pat + c; if (wallMats.has(id)) return wallMats.get(id);
  const S = 512, base = new THREE.Color(D.COLORS[c][1]), hex = (k, w) => '#' + base.clone().lerp(new THREE.Color(k > 0 ? '#ffffff' : '#1a1630'), Math.abs(k)).getHexString() + (w || '');
  const soft = c === 4 || c === 3 ? hex(0.06) : hex(0.24), deep = c === 4 || c === 3 ? hex(0.2) : hex(0.04), pale = c === 4 || c === 3 ? hex(0.35) : hex(0.52);
  // the picture covers 1.4 m × 1.4 m (half a wall high)
  const draw = (g) => {
    g.fillStyle = soft; g.fillRect(0, 0, S, S);
    if (pat === 'stripes') { g.fillStyle = pale; for (let x = 0; x < S; x += 128) g.fillRect(x, 0, 64, S); g.fillStyle = deep; for (let x = 0; x < S; x += 64) g.fillRect(x - 1, 0, 3, S); }
    if (pat === 'dots') { g.fillStyle = pale; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.beginPath(); g.arc(x * 64 + (y % 2 ? 32 : 0) + 16, y * 64 + 32, 9, 0, 7); g.fill(); } }
    if (pat === 'stars') for (let k = 0; k < 34; k++) { const x = rnd() * S, y = rnd() * S, r = k < 10 ? 13 + rnd() * 9 : 3 + rnd() * 4; g.fillStyle = k % 4 ? pale : '#ffe28a'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, q = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); }
    if (pat === 'bricks') { g.fillStyle = pale; g.fillRect(0, 0, S, S); for (let y = 0; y < 16; y++) for (let x = -1; x < 5; x++) { const b = new THREE.Color(soft).multiplyScalar(0.8 + rnd() * 0.3); g.fillStyle = '#' + b.getHexString(); g.fillRect(x * 128 + (y % 2 ? 64 : 0) + 3, y * 32 + 3, 122, 26); } }
    if (pat === 'tiles') { g.fillStyle = hex(0.8); g.fillRect(0, 0, S, S); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const b = new THREE.Color(soft).lerp(new THREE.Color(pale), rnd() * 0.5); g.fillStyle = '#' + b.getHexString(); g.beginPath(); g.roundRect(x * 64 + 2, y * 64 + 2, 60, 60, 5); g.fill(); } }
    if (pat === 'leaves') for (let k = 0; k < 46; k++) { g.save(); g.translate(rnd() * S, rnd() * S); g.rotate(rnd() * 7); g.fillStyle = [deep, pale, hex(-0.12)][k % 3]; const l = 26 + rnd() * 34; g.beginPath(); g.moveTo(0, -l); g.quadraticCurveTo(l * 0.6, 0, 0, l); g.quadraticCurveTo(-l * 0.6, 0, 0, -l); g.fill(); g.strokeStyle = soft; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -l); g.lineTo(0, l); g.stroke(); g.restore(); }
    if (pat === 'panels') { for (let x = 0; x < S; x += 64) { g.fillStyle = 'rgba(0,0,0,.13)'; g.fillRect(x, 0, 3, S); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x + 3, 0, 3, S); } }
    for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * 0.05})`; g.fillRect(rnd() * S, rnd() * S, 2, 2); }
  };
  const m = new THREE.MeshStandardMaterial({ map: canvasTex(S, draw), roughness: pat === 'tiles' ? 0.22 : 0.9 }); wallMats.set(id, m); return m;
}
const blobTex = () => canvasTex(128, (g, s) => { g.clearRect(0, 0, s, s); g.filter = 'blur(9px)'; g.fillStyle = 'rgba(15,8,25,.75)'; g.beginPath(); g.roundRect(20, 20, 88, 88, 14); g.fill(); });
const ringTex = () => canvasTex(256, (g, s) => { g.clearRect(0, 0, s, s); g.shadowColor = '#ffb700'; g.shadowBlur = 16; g.strokeStyle = '#ffd43b'; g.lineWidth = 11; g.beginPath(); g.roundRect(24, 24, s - 48, s - 48, 26); g.stroke(); });
const plusTex = () => canvasTex(256, (g, s) => { g.clearRect(0, 0, s, s); g.fillStyle = 'rgba(255,255,255,.3)'; g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 6; g.setLineDash([17, 13]); g.beginPath(); g.roundRect(10, 10, s - 20, s - 20, 26); g.fill(); g.stroke(); });
const addTex = () => canvasTex(128, (g, s) => { g.clearRect(0, 0, s, s); g.scale(1.45, 1.45); g.translate(-84, -84); g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 42, 0, 7); g.fill(); g.fillStyle = '#1f9d5f'; g.fillRect(106, 120, 44, 16); g.fillRect(120, 106, 16, 44); });
const edgeTex = () => canvasTex(64, (g, s) => { const q = g.createLinearGradient(0, s, 0, 0); q.addColorStop(0, 'rgba(20,10,30,.24)'); q.addColorStop(1, 'rgba(20,10,30,0)'); g.fillStyle = q; g.fillRect(0, 0, s, s); });

function studio(renderer) { // soft light from all round, for reflections
  const s = new THREE.Scene(), box = (c, i, w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
  box('#cfd6e2', 0.75, 20, 12, 20, 0, 2, 0); box('#ffffff', 7, 7, 0.2, 7, 0, 7.6, 0); box('#fff1d8', 7, 0.2, 4, 6, 9.6, 3, 2); box('#d8eaff', 5, 6, 4, 0.2, -2, 3, 9.6); box('#b8926a', 0.8, 20, 0.2, 20, 0, -3.8, 0);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.04).texture; p.dispose(); return t;
}
function setup(canvas, o) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, ...o }); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; return r;
}

export class World {
  constructor(canvas) {
    this.cv = canvas; this.R = setup(canvas, { powerPreference: 'high-performance' }); this.R.shadowMap.enabled = true; this.R.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.env = studio(this.R); this.scene.environment = this.env; this.scene.environmentIntensity = 0.62;
    this.cam = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    this.sun = new THREE.DirectionalLight('#fff0d9', 2.5); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03; this.sun.shadow.autoUpdate = false; this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight('#e6f1ff', '#b99c7c', 0.5); this.scene.add(this.hemi);
    this.bulbs = [0, 1, 2].map(() => { const l = new THREE.PointLight('#ffcf8a', 0, 6, 1.8); this.scene.add(l); return l; });
    this.tex = { blob: blobTex(), ring: ringTex(), plus: plusTex(), edge: edgeTex() };
    this.blobMat = new THREE.MeshBasicMaterial({ map: this.tex.blob, transparent: true, depthWrite: false, opacity: 0.62 }); this.edgeMat = new THREE.MeshBasicMaterial({ map: this.tex.edge, transparent: true, depthWrite: false }); this.plusMat = new THREE.MeshBasicMaterial({ map: this.tex.plus, transparent: true, depthWrite: false, toneMapped: false });
    this.addMat = new THREE.MeshBasicMaterial({ map: addTex(), transparent: true, depthWrite: false, toneMapped: false }); this.trim = new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.45 }); this.outMat = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.85 });
    this.flat = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
    this.ring = new THREE.Mesh(this.flat, new THREE.MeshBasicMaterial({ map: this.tex.ring, transparent: true, depthWrite: false, depthTest: false, toneMapped: false })); this.ring.renderOrder = 5; this.ring.visible = false;
    this.rooms = []; this.slots = []; this.house = null; this.focus = -1; this.mode = 'house'; this.night = false; this.locked = false;
    this.goal = { yaw: 0.55, pitch: 0.86, dist: 27, x: 0, y: 0, z: 0 }; this.now = { ...this.goal }; this.look = { yaw: 0, pitch: -0.05, x: 0, z: 1.6 };
    this.ground(); this.ray = new THREE.Raycaster(); this.dirty = 2; new ResizeObserver(() => this.size()).observe(canvas.parentElement); this.size(); this.setNight(false);
    const loop = () => { requestAnimationFrame(loop); this.tick(); }; requestAnimationFrame(loop);
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); canvas.addEventListener('webglcontextrestored', () => { this.dirty = 3; });
  }
  ground() {
    const g = this.lawn = new THREE.Group(); const m = floorMat(10).clone(); m.map = m.map.clone(); m.map.repeat.set(30, 30); const f = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-PI / 2), m); f.position.y = -0.06; f.receiveShadow = true; g.add(f); this.lawnMat = m;
    const spots = [[-14, -9, 'tree'], [-12.5, 3, 'pine'], [-15, 9, 'tree'], [13.5, -11, 'pine'], [14.5, -2, 'tree'], [13, 9.5, 'pine'], [-4, -14.5, 'pine'], [5, -15, 'tree'], [-20, -16, 'pine'], [21, -17, 'tree'], [-23, 1, 'tree'], [23, 5, 'pine'], [0, -22, 'tree'], [-10.8, -13, 'bush'], [11.4, 3.5, 'bush'], [-11.5, 11.6, 'bush']];
    for (const [x, z, k] of spots) { const t = model(k, 7), s = k === 'bush' ? 1.5 : 1.35 + ((x * 7 + z * 3) % 5) * 0.09; t.scale.setScalar(s); t.position.set(x, -0.06, z); t.rotation.y = x; g.add(t); const b = new THREE.Mesh(this.flat, this.lawnBlob ||= this.blobMat.clone()); this.lawnBlob.opacity = 0.3; b.scale.set(3.2 * s * 0.8, 1, 3.2 * s * 0.8); b.position.set(x, -0.04, z); g.add(b); }
    this.scene.add(g); this.scene.fog = new THREE.Fog('#cfe6f5', 42, 95);
  }
  size() { const p = this.cv.parentElement, w = p.clientWidth || 300, h = p.clientHeight || 300; this.R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.R.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.dirty = 2; if (this.mode !== 'walk') this.frameGoal(false); }
  origin(at) { return [((at % 3) - 1) * GAP, (Math.floor(at / 3) - 1) * GAP]; }

  // ---- building ----
  setHouse(h, editable = true) {
    this.mode = 'house'; this.focus = -1;
    for (const r of this.rooms) this.scene.remove(r.group); for (const s of this.slots) this.scene.remove(s); this.rooms = []; this.slots = []; this.house = h; this.ring.visible = false; this.outMat.color.set(D.OUTS[h.out]);
    h.rooms.forEach((r) => this.rooms.push(this.buildRoom(r)));
    if (editable && h.rooms.length < D.MAX_ROOMS) for (let at = 0; at < 9; at++) if (!h.rooms.some((r) => r.at === at)) { const s = new THREE.Mesh(this.flat, this.plusMat); const [x, z] = this.origin(at); s.scale.set(5.2, 1, 5.2); s.position.set(x, 0.0, z); s.userData.slot = at; const q = new THREE.Mesh(this.flat, this.addMat); q.scale.setScalar(0.42); q.rotation.y = 0.55; q.position.y = 0.02; q.userData.slot = at; q.renderOrder = 1; s.add(q); this.scene.add(s); this.slots.push(s); }
    this.arrange(); this.changed();
  }
  buildRoom(room) {
    const g = new THREE.Group(), [ox, oz] = this.origin(room.at), open = !!D.ROOMS[room.type].open; g.position.set(ox, 0, oz); const R = { room, group: g, walls: [], things: new Map(), open };
    const f = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-PI / 2), floorMat(room.floor)); f.receiveShadow = true; f.userData.floor = true; g.add(f); R.floor = f;
    const base = new THREE.Mesh(new THREE.BoxGeometry(GAP, 0.12, GAP), this.outMat); base.position.y = -0.064; if (!open) g.add(base);
    if (!open) for (let w = 0; w < 4; w++) {
      const W = new THREE.Group(); W.rotation.y = [0, PI / 2, PI, -PI / 2][w]; W.position.set(...[[0, 0, -HALF], [-HALF, 0, 0], [0, 0, HALF], [HALF, 0, 0]][w]); g.add(W);
      const make = (h) => { const q = new THREE.Group(), geo = new THREE.PlaneGeometry(6, h); const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6 / 1.4, uv.getY(i) * h / 1.4); const face = new THREE.Mesh(geo, wallMat(room.wall)); face.position.y = h / 2; face.receiveShadow = true; face.userData.wall = w; const body = new THREE.Mesh(new THREE.BoxGeometry(GAP + 0.06, h, 0.1), this.outMat); body.position.set(0, h / 2, -0.052); const cap = new THREE.Mesh(new THREE.BoxGeometry(GAP + 0.06, 0.03, 0.12), this.trim); cap.position.set(0, h + 0.012, -0.05); const sk = new THREE.Mesh(new THREE.BoxGeometry(6, Math.min(0.13, h), 0.025), this.trim); sk.position.set(0, Math.min(0.13, h) / 2, 0.012); const ao = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.7), this.edgeMat); ao.rotation.x = -PI / 2; ao.rotation.z = PI; ao.position.set(0, 0.003, 0.35); q.add(face, body, cap, sk); if (h > 0.5) q.add(ao); W.add(q); return q; };
      const all = { full: make(HIGH), half: make(1.15), curb: make(0.16) }, hung = new THREE.Group(); W.add(hung); R.walls.push({ W, all, hung, w });
    }
    this.scene.add(g); for (const t of room.things) this.addThing(R, t); this.place(R); return R;
  }
  addThing(R, t) {
    const o = model(t.k, t.c); o.userData.thing = t; o.traverse((m) => { m.userData.thing = t; }); R.things.set(t, o);
    if (D.isWall(t.k)) { if (R.open) o.visible = false; else R.walls[t.w].hung.add(o); } else { R.group.add(o); if (!D.isFlat(t.k) && !['pool', 'fence'].includes(t.k)) { const b = new THREE.Mesh(this.flat, this.blobMat); const [, , w, d] = D.THINGS[t.k]; b.scale.set(w * 1.42 + 0.06, 1, d * 1.42 + 0.06); b.position.y = 0.024; b.userData.blob = true; o.add(b); } }
  }
  place(R) { // put every thing where its numbers say
    let flat = 0;
    for (const [t, o] of R.things) {
      if (D.isWall(t.k)) { if (!R.open) { if (o.parent !== R.walls[t.w].hung) R.walls[t.w].hung.add(o); o.position.set(t.x, t.y, 0.002); } } else { const y = D.standing(R.room, t) + (D.isFlat(t.k) ? 0.002 + 0.003 * flat++ : 0); o.position.set(t.x, y, t.z); o.rotation.y = t.r * PI / 4; const b = o.children.find((c) => c.userData.blob); if (b) { b.position.y = y ? 0.004 : 0.024; b.material = this.blobMat; } }
    }
  }
  rebuild(i) { const old = this.rooms[i]; this.scene.remove(old.group); this.rooms[i] = this.buildRoom(this.house.rooms[i]); this.arrange(); this.changed(); }
  sync(i) { // after adding, removing or recoloring things: only change what's different
    const R = this.rooms[i], want = new Set(R.room.things); for (const [t, o] of R.things) if (!want.has(t) || o.userData.c !== undefined && o.userData.c !== t.c) { o.parent?.remove(o); R.things.delete(t); }
    for (const t of R.room.things) { if (!R.things.has(t)) this.addThing(R, t); R.things.get(t).userData.c = t.c; } this.place(R); this.select(this.sel); this.changed();
  }
  changed() { this.sun.shadow.needsUpdate = true; this.lamps(); this.dirty = 2; }

  // ---- what shows ----
  arrange() {
    this.rooms.forEach((R, i) => { R.group.visible = this.mode === 'house' || i === this.focus; }); for (const s of this.slots) s.visible = this.mode === 'house'; this.lawn.visible = this.mode !== 'walk'; this.walls();
    if (this.ceil) { this.scene.remove(this.ceil); this.ceil = null; }
    if (this.mode === 'walk' && !this.rooms[this.focus].open) { const [x, z] = this.origin(this.rooms[this.focus].room.at); this.ceil = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 6.2).rotateX(PI / 2), new THREE.MeshStandardMaterial({ color: '#fdfcf8', roughness: 0.95, emissive: '#fff6e6', emissiveIntensity: this.night ? 0.05 : 0.5 })); this.ceil.position.set(x, HIGH, z); this.scene.add(this.ceil); } else if (this.mode === 'walk') this.lawn.visible = true;
    const S = this.sun, c = this.mode === 'house' ? [0, 0] : this.origin(this.rooms[this.focus].room.at), b = this.mode === 'house' ? 15 : 5.2; S.target.position.set(c[0], 0, c[1]); S.position.set(c[0] + 7, 15, c[1] + 9.5); Object.assign(S.shadow.camera, { left: -b, right: b, top: b, bottom: -b, near: 1, far: 45 }); S.shadow.camera.updateProjectionMatrix(); S.shadow.needsUpdate = true; this.dirty = 2;
  }
  walls() { // hide the walls between us and the room
    const p = this.cam.position, v = new THREE.Vector3();
    for (const R of this.rooms) for (const q of R.walls) {
      let show = 'full';
      if (this.mode !== 'walk') { const [ox, oz] = this.origin(R.room.at), n = [[0, 1], [1, 0], [0, -1], [-1, 0]][q.w]; v.set(ox - n[0] * HALF, 0, oz - n[1] * HALF); const inside = (p.x - v.x) * n[0] + (p.z - v.z) * n[1] > 0; if (!inside) show = 'curb'; else if (this.mode === 'house') { const at = R.room.at, nb = [at >= 3 ? at - 3 : -1, at % 3 ? at - 1 : -1, at < 6 ? at + 3 : -1, at % 3 < 2 ? at + 1 : -1][q.w]; if (nb >= 0 && this.house.rooms.some((r) => r.at === nb)) show = 'half'; } }
      for (const k in q.all) q.all[k].visible = k === show; q.hung.visible = show === 'full';
    }
  }
  lamps() {
    const on = []; if (this.mode !== 'house' && this.focus >= 0) { const R = this.rooms[this.focus]; if (R) for (const [t, o] of R.things) { const l = D.lightOf(t.k); if (l == null) continue; const w = new THREE.Vector3(0, l, D.isWall(t.k) ? 0.35 : 0); R.group.updateMatrixWorld(true); on.push(o.localToWorld(w)); } }
    this.bulbs.forEach((l, i) => { if (on[i]) { l.position.copy(on[i]); l.intensity = this.night ? 5 : 0.7; } else l.intensity = 0; });
  }
  setNight(on) {
    this.night = on; setNight(on); this.sun.color.set(on ? '#8ea6ff' : '#fff0d9'); this.sun.intensity = on ? 0.75 : 2.3; this.hemi.intensity = on ? 0.5 : 0.5; this.hemi.color.set(on ? '#8196e0' : '#e6f1ff'); this.scene.environmentIntensity = on ? 0.24 : 0.52; this.lawnMat.color.set(on ? '#4d5f8c' : '#ffffff');
    const c = document.createElement('canvas'); c.width = 8; c.height = 256; const g = c.getContext('2d'), q = g.createLinearGradient(0, 0, 0, 256); (on ? ['#0b1130', '#223066', '#3e4b86'] : ['#5fb0ec', '#aedcf6', '#e9f6fb']).forEach((k, i) => q.addColorStop(i / 2, k)); g.fillStyle = q; g.fillRect(0, 0, 8, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.scene.background = t; this.scene.fog.color.set(on ? '#2b376c' : '#cfe6f5'); if (this.house) this.arrange(); this.lamps(); this.dirty = 2;
  }

  // ---- the camera ----
  go(mode, i = -1) {
    this.mode = mode; this.focus = i; this.select(null);
    if (mode === 'walk') { this.look = { yaw: 0, pitch: -0.08, x: 0, z: 2.35 }; this.cam.fov = 66; } else { this.cam.fov = 38; this.goal.yaw = mode === 'house' ? 0.55 : 0.6; this.goal.pitch = mode === 'house' ? 0.86 : 0.62; this.frameGoal(true); } this.cam.updateProjectionMatrix(); this.arrange(); this.lamps(); this.dirty = 2;
  }
  frameGoal(reset) {
    const tall = this.cam.aspect < 1, a = this.cam.aspect; const fit = (w) => w / (2 * Math.tan(this.cam.fov * PI / 360) * Math.min(a, 1.25));
    if (this.mode === 'house') { this.goal.x = this.goal.z = 0; this.goal.y = 0; this.base = fit(tall ? 25 : 28); if (!this.slots.length && this.rooms.length) { const o = this.rooms.map((r) => this.origin(r.room.at)), xs = o.map((q) => q[0]), zs = o.map((q) => q[1]), w = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)); this.goal.x = (Math.max(...xs) + Math.min(...xs)) / 2; this.goal.z = (Math.max(...zs) + Math.min(...zs)) / 2; this.base = fit((w + 6) * (tall ? 1.38 : 1.55)); } } else if (this.focus >= 0) { [this.goal.x, this.goal.z] = this.origin(this.house.rooms[this.focus].at); this.goal.y = 0.75; this.base = fit(tall ? 9.4 : 10.4); } if (reset || !this.zoomed) this.goal.dist = this.base || 27; if (reset) this.zoomed = false;
  }
  orbit(dx, dy) { if (this.mode === 'walk') { this.look.yaw += dx * 0.0042; this.look.pitch = Math.max(-1.1, Math.min(0.9, this.look.pitch + dy * 0.0036)); } else { this.goal.yaw -= dx * 0.0062; this.goal.pitch = Math.max(0.16, Math.min(1.45, this.goal.pitch + dy * 0.005)); } this.dirty = 2; }
  zoom(k) { if (this.mode === 'walk') return; this.zoomed = true; this.goal.dist = Math.max(this.base * 0.4, Math.min(this.base * 1.5, this.goal.dist * k)); this.dirty = 2; }
  tick() {
    let moving = false; const n = this.now, g = this.goal, t = performance.now(), ease = 1 - Math.exp(-Math.min(0.25, (t - (this.last || t)) / 1000) * 9); this.last = t;
    if (this.mode === 'walk') { const [ox, oz] = this.origin(this.rooms[this.focus].room.at), l = this.look; if (l.to) { l.x += (l.to.x - l.x) * ease * 0.6; l.z += (l.to.z - l.z) * ease * 0.6; moving = true; if (Math.hypot(l.to.x - l.x, l.to.z - l.z) < 0.02) l.to = null; } this.cam.position.set(ox + l.x, 1.42, oz + l.z); this.cam.rotation.set(l.pitch, l.yaw, 0, 'YXZ'); } else {
      for (const k of ['yaw', 'pitch', 'dist', 'x', 'y', 'z']) { const d = g[k] - n[k]; if (Math.abs(d) > 0.0005) { n[k] += d * ease; moving = true; } }
      const c = Math.cos(n.pitch); this.cam.position.set(n.x + Math.sin(n.yaw) * c * n.dist, n.y + Math.sin(n.pitch) * n.dist, n.z + Math.cos(n.yaw) * c * n.dist); this.cam.lookAt(n.x, n.y, n.z);
    }
    if (moving) this.dirty = Math.max(this.dirty, 1); if (!this.dirty || document.hidden) return; this.dirty--; this.walls(); this.R.render(this.scene, this.cam);
  }

  // ---- tapping ----
  aim(px, py) { const r = this.cv.getBoundingClientRect(); this.cam.updateMatrixWorld(); this.ray.setFromCamera(new THREE.Vector2((px - r.left) / r.width * 2 - 1, -(py - r.top) / r.height * 2 + 1), this.cam); return this.ray; }
  pick(px, py) {
    const ray = this.aim(px, py), seen = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }, hits = ray.intersectObjects([...this.rooms.map((r) => r.group), ...this.slots], true).filter((h) => seen(h.object) && !h.object.userData.blob); let room = null;
    for (const h of hits) { const u = h.object.userData; if (u.slot != null) return { slot: u.slot }; const i = this.rooms.findIndex((R) => { let p = h.object; while (p) { if (p === R.group) return true; p = p.parent; } return false; }); room ??= i; if (u.thing) return { room: i, thing: u.thing, point: h.point }; if (u.floor || u.wall != null) return { room: i, floor: u.floor ? h.point : null, wall: u.wall }; } return room != null ? { room } : null;
  }
  floorAt(px, py, y = 0) { const p = new THREE.Vector3(), [ox, oz] = this.origin(this.house.rooms[this.focus].at); return this.aim(px, py).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? { x: p.x - ox, z: p.z - oz } : null; }
  wallAt(px, py) { // the nearest showing wall under the finger, with where along it
    const ray = this.aim(px, py).ray, R = this.rooms[this.focus]; let best = null;
    for (const q of R.walls) { if (!q.all.full.visible) continue; q.W.updateMatrixWorld(true); const o = q.W.localToWorld(new THREE.Vector3()), n = q.W.localToWorld(new THREE.Vector3(0, 0, 1)).sub(o), p = ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, o), new THREE.Vector3()); if (!p) continue; const l = q.W.worldToLocal(p.clone()), out = Math.max(0, Math.abs(l.x) - HALF) + Math.max(0, -l.y, l.y - HIGH), s = out * 10 + p.distanceTo(this.cam.position) * 0.01; if (!best || s < best.s) best = { s, w: q.w, x: l.x, y: l.y }; } return best;
  }
  shownWalls() { return this.rooms[this.focus].walls.filter((q) => q.all.full.visible).map((q) => q.w); }
  select(t) {
    this.sel = t; const g = this.ring; g.removeFromParent(); g.visible = !!t; this.dirty = 2; if (!t) return; const R = this.rooms[this.focus], o = R?.things.get(t); if (!o) { this.sel = null; g.visible = false; return; }
    const [, , w, d, h] = D.THINGS[t.k]; o.add(g); if (D.isWall(t.k)) { g.rotation.set(PI / 2, 0, 0); g.scale.set(w * 1.2 + 0.12, 1, h * 1.2 + 0.12); g.position.set(0, 0, 0.02); } else { g.rotation.set(0, 0, 0); g.scale.set(w * 1.22 + 0.16, 1, d * 1.22 + 0.16); g.position.set(0, 0.03, 0); }
  }
  screenOf(t) { const R = this.rooms[this.focus], o = R?.things.get(t); if (!o) return null; const h = D.THINGS[t.k][4], v = o.localToWorld(new THREE.Vector3(0, D.isWall(t.k) ? 0 : h * 0.45, 0)).project(this.cam), r = this.cv.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }
  picture(w, h) { const old = [this.cam.aspect, this.ring.visible]; this.ring.visible = false; this.R.setPixelRatio(1); this.R.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.R.render(this.scene, this.cam); const u = this.cv.toDataURL('image/jpeg', 0.86); this.ring.visible = old[1]; this.size(); return u; }
}

// ---- little pictures of the furniture for the shelf ----
let TH = null; const pics = new Map();
export function thumb(k, c) {
  const id = k + c; if (pics.has(id)) return pics.get(id);
  if (!TH) { const cv = document.createElement('canvas'); cv.width = cv.height = 176; const R = setup(cv, { alpha: true }); R.setPixelRatio(1); R.setSize(176, 176, false); const s = new THREE.Scene(); s.environment = studio(R); s.environmentIntensity = 0.75; const l = new THREE.DirectionalLight('#fff4e4', 2.4); l.position.set(3, 5, 4); s.add(l); TH = { R, s, cam: new THREE.PerspectiveCamera(24, 1, 0.1, 60), cv }; }
  const o = model(k, c), [, , w, d, h] = D.THINGS[k], wall = D.isWall(k), v = new THREE.Vector3(wall ? 0.35 : 0.75, wall ? 0.15 : 0.62, 1).normalize(), R0 = Math.hypot(w, d, h) / 2; TH.s.add(o); TH.cam.position.copy(v).multiplyScalar(R0 / Math.sin(12 * PI / 180) * 0.92); if (!wall) TH.cam.position.y += h / 2; TH.cam.lookAt(0, wall ? 0 : h / 2, 0); TH.R.render(TH.s, TH.cam); const u = TH.cv.toDataURL('image/png'); TH.s.remove(o); pics.set(id, u); return u;
}
