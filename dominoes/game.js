// Domino Rally: build domino runs on an iPad, then knock them down.
// No build step: this module imports a vendored three.js bundle.
import * as THREE from './vendor/three.bundle.min.js';
// 🎓 Learn to play: a coached first build (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { makeCloud, NOW } from './cloud.js';
import { accounts, openSignIn } from '../pinochle/js/cloudlogin.js';

// ---------------------------------------------------------------- constants
const H = 1, W = 0.5, T = 0.16;     // domino height, width, thickness (1 unit is about 5 cm)
const D = 0.56;                      // centre-to-centre spacing that always topples the next one
const G = 120;                       // gravity (a little floaty so kids can see what happens)
const K = 1.5 * G / H;               // angular acceleration factor for a toppling slab
const MAX_INST = 12000;              // instance slots (dominoes plus tower parts)
const MAX_BLOCKS = 3000;
const LIMIT = 10000;                 // pieces a kid can place
const STEP = 1 / 240;                // simulation sub-step
const SAVE_KEY = 'dominoRally.v1';
const HALF_PI = Math.PI / 2;

// ---------------------------------------------------------------- renderer & scene
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe6ff);
scene.fog = new THREE.Fog(0xbfe6ff, 70, 190);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
const cam = { tx: 0, tz: 0, yaw: 0.6, pitch: 0.85, dist: 18 };

scene.add(new THREE.HemisphereLight(0xffffff, 0x8fae9a, 1.25));
const sun = new THREE.DirectionalLight(0xfff6e8, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

// play-mat floor with a soft grid
(function makeFloor() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#b9e3c9'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 4;
  g.strokeRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(100, 100);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  floor.rotation.x = -HALF_PI; floor.receiveShadow = true;
  scene.add(floor);
})();

// dominoes: one instanced mesh for every domino and tower part
const dominoGeo = new THREE.RoundedBoxGeometry(W, H, T, 1, 0.035)  // 108 triangles: light enough for 10,000 on older iPads;
const dominoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.0 });
const dominoMesh = new THREE.InstancedMesh(dominoGeo, dominoMat, MAX_INST);
dominoMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
dominoMesh.castShadow = dominoMesh.receiveShadow = true;
dominoMesh.frustumCulled = false;
dominoMesh.setColorAt(0, new THREE.Color(1, 1, 1));
dominoMesh.count = 0;
scene.add(dominoMesh);

// wooden blocks (stairs)
const blockGeo = new THREE.BoxGeometry(1, 1, 1); blockGeo.translate(0, 0.5, 0);
const blockMesh = new THREE.InstancedMesh(blockGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), MAX_BLOCKS);
blockMesh.castShadow = blockMesh.receiveShadow = true;
blockMesh.frustumCulled = false;
blockMesh.setColorAt(0, new THREE.Color(1, 1, 1));
blockMesh.count = 0;
scene.add(blockMesh);

// ---------------------------------------------------------------- state
const pieces = new Map();     // id -> piece
let nextId = 1;
let endId = null;             // where building continues
let mode = 'build';
let tool = 'one';
let stuntKind = 'stairs';
let starter = 'finger';
let speed = 1;
let follow = true;
let realMode = false;          // grown-up setting: dominoes only knock what they really touch
const SETTINGS_KEY = 'dominoRally.settings';
let colorMode = { type: 'rainbow' };
let colorCounter = 0;
let needRebuild = false;
let matrixDirty = false;
let instOwner = [];           // instance index -> [pieceId, partIndex]
let blockOwner = [];
const spawning = [];          // pop-in animations
const undoStack = [];

const isStruct = (p) => p.type === 'tower' || p.type === 'pyramid';
const isProp = (p) => p.type === 'popper' || p.type === 'rocket' || p.type === 'bell';
const fwdOf = (yaw) => [Math.sin(yaw), Math.cos(yaw)];
const rightOf = (yaw) => [Math.cos(yaw), -Math.sin(yaw)];
function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
function steer(yaw, target, max) { const d = angDiff(yaw, target); return yaw + Math.max(-max, Math.min(max, d)); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- colors
const SOLIDS = ['#ff4d4d', '#ff8c1a', '#ffd21f', '#7ed957', '#1fbf6a', '#20c9c9', '#3b8bff', '#5b4dff', '#b04dff', '#ff5fbf', '#ffffff', '#2b2d42'];
const PATTERNS = [
  { name: 'Rainbow', type: 'rainbow' },
  { name: 'Candy', type: 'seq', colors: ['#ff5fbf', '#ffffff'] },
  { name: 'Ocean', type: 'seq', colors: ['#1d4ed8', '#3b8bff', '#20c9c9', '#a5f3fc'] },
  { name: 'Fire', type: 'seq', colors: ['#ff2d2d', '#ff8c1a', '#ffd21f'] },
  { name: 'Bee', type: 'seq', colors: ['#ffd21f', '#2b2d42'] },
  { name: 'Jungle', type: 'seq', colors: ['#14532d', '#1fbf6a', '#7ed957'] },
  { name: 'Surprise', type: 'random' },
];
const _col = new THREE.Color();
function nextColor() {
  const i = colorCounter++;
  switch (colorMode.type) {
    case 'solid': return colorMode.colors[0];
    case 'seq': return colorMode.colors[i % colorMode.colors.length];
    case 'random': return SOLIDS[(Math.random() * 10) | 0];
    default: { _col.setHSL(((i * 13) % 360) / 360, 0.85, 0.55); return '#' + _col.getHexString(); }
  }
}
function patternCSS(cm) {
  if (cm.type === 'rainbow') return 'linear-gradient(90deg,#ff4d4d,#ffd21f,#1fbf6a,#3b8bff,#b04dff)';
  if (cm.type === 'random') return 'conic-gradient(#ff4d4d,#ffd21f,#1fbf6a,#3b8bff,#ff5fbf,#ff4d4d)';
  const c = cm.colors; if (c.length === 1) return c[0];
  const stops = c.map((x, i) => `${x} ${(i / c.length) * 100}% ${((i + 1) / c.length) * 100}%`).join(',');
  return `linear-gradient(90deg,${stops})`;
}

// ---------------------------------------------------------------- matrices
const mA = new THREE.Matrix4(), mB = new THREE.Matrix4();
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
const vA = new THREE.Vector3(), vB = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

function dominoMatrix(p, ang, s, out) {
  out.makeTranslation(p.x, p.y, p.z);
  out.multiply(mB.makeRotationY(p.yaw));
  out.multiply(mB.makeTranslation(0, 0, T / 2));
  if (ang) out.multiply(mB.makeRotationX(ang));
  if (s !== 1) out.multiply(mB.makeScale(s, s, s));
  out.multiply(mB.makeTranslation(0, H / 2, -T / 2));
  return out;
}

// tower and pyramid parts are built from little "rooms": 4 walls plus a 2-piece roof
const Q_STAND = new THREE.Quaternion();
const Q_SIDE = new THREE.Quaternion().setFromAxisAngle(UP, HALF_PI);
const Q_FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), HALF_PI);
function room(cx, cy, out) {
  const y = cy + H / 2;
  out.push({ x: cx, y, z: -0.4, q: Q_STAND }, { x: cx, y, z: 0.4, q: Q_STAND },
           { x: cx - 0.4, y, z: 0, q: Q_SIDE }, { x: cx + 0.4, y, z: 0, q: Q_SIDE },
           { x: cx - 0.25, y: cy + H + T / 2, z: 0, q: Q_FLAT }, { x: cx + 0.25, y: cy + H + T / 2, z: 0, q: Q_FLAT });
}
function partsOf(p) {
  if (p._parts) return p._parts;
  const out = [];
  if (p.type === 'tower') for (let f = 0; f < 5; f++) room(0, f * (H + T), out);
  else for (let L = 0; L < 4; L++) { const n = 4 - L; for (let j = 0; j < n; j++) room(j - (n - 1) / 2, L * (H + T), out); }
  p._parts = out;
  return out;
}
function partWorld(p, part, pos, quat) {
  // local +x is the piece's right, local +z its forward
  qA.setFromAxisAngle(UP, p.yaw);
  vA.set(part.x, part.y, part.z).applyQuaternion(qA);
  pos.set(p.x + vA.x, p.y + vA.y, p.z + vA.z);
  quat.copy(qA).multiply(part.q);
}

function setPieceMatrix(p, s = 1) {
  if (p.type === 'domino') {
    if (p._i === undefined) return;
    dominoMesh.setMatrixAt(p._i, dominoMatrix(p, p._a || 0, s, mA));
  } else if (isStruct(p)) {
    if (p._i === undefined) return;
    const parts = partsOf(p);
    for (let k = 0; k < parts.length; k++) {
      const d = p._deb && p._deb[k];
      if (d) mA.compose(d.p, d.q, s === 1 ? ONE : vB.set(s, s, s));
      else { partWorld(p, parts[k], vA, qB); mA.compose(vA, qB, vB.set(s, s, s)); }
      dominoMesh.setMatrixAt(p._i + k, mA);
    }
  } else if (p.type === 'block') {
    if (p._b === undefined) return;
    mA.makeTranslation(p.x, p.b || 0, p.z).multiply(mB.makeRotationY(p.yaw)).multiply(mB.makeScale(p.w * s, p.h * s, p.l * s));
    blockMesh.setMatrixAt(p._b, mA);
    blockMesh.instanceMatrix.needsUpdate = true;
    return;
  } else if (isProp(p)) {
    if (p._g) p._g.scale.setScalar(Math.max(0.001, s));
    return;
  }
  matrixDirty = true;
}

function instancesNeeded(p) { return p.type === 'domino' ? 1 : isStruct(p) ? partsOf(p).length : 0; }

function appendInstances(p) {
  if (p.type === 'domino' || isStruct(p)) {
    const n = instancesNeeded(p);
    if (dominoMesh.count + n > MAX_INST) return false;
    p._i = dominoMesh.count;
    for (let k = 0; k < n; k++) {
      instOwner[p._i + k] = [p.id, k];
      dominoMesh.setColorAt(p._i + k, _col.set(p.type === 'domino' ? p.color : p.colors[k % p.colors.length]));
    }
    dominoMesh.count += n;
    dominoMesh.instanceColor.needsUpdate = true;
  } else if (p.type === 'block') {
    if (blockMesh.count >= MAX_BLOCKS) return false;
    p._b = blockMesh.count++;
    blockOwner[p._b] = p.id;
    blockMesh.setColorAt(p._b, _col.set(p.color));
    blockMesh.instanceColor.needsUpdate = true;
  } else if (isProp(p)) {
    makePropMesh(p);
  }
  setPieceMatrix(p, p._spawnT !== undefined ? 0 : 1);
  dominoMesh.boundingSphere = null; blockMesh.boundingSphere = null;
  return true;
}

function rebuildInstances() {
  dominoMesh.count = 0; blockMesh.count = 0; instOwner = []; blockOwner = [];
  for (const g of propGroup.children.slice()) propGroup.remove(g);
  for (const p of pieces.values()) { p._i = p._b = undefined; p._g = null; appendInstances(p); }
  occDirty = true;
  dominoMesh.instanceMatrix.needsUpdate = true; blockMesh.instanceMatrix.needsUpdate = true;
  updateCount();
}

// ---------------------------------------------------------------- props: confetti popper, rocket, bell
const propGroup = new THREE.Group(); scene.add(propGroup);
const PROP_HALF = 0.32;
const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.3, metalness: 0.4 });
const greyMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.7 });
const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.4 });
const redMat = new THREE.MeshStandardMaterial({ color: 0xff3b3b, roughness: 0.35 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x7fd3ff, roughness: 0.1 });
const brownMat = new THREE.MeshStandardMaterial({ color: 0x9a6b3f, roughness: 0.8 });
function mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m; }
function makePropMesh(p) {
  const g = new THREE.Group();
  const own = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.4 });
  const P = {};
  if (p.type === 'popper') {
    g.add(mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.5, 20), own, 0, 0.25));
    g.add(P.top = mesh(new THREE.ConeGeometry(0.24, 0.55, 20), goldMat, 0, 0.775));
  } else if (p.type === 'rocket') {
    g.add(mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.12, 20), greyMat, 0, 0.06));
    const fly = new THREE.Group();
    fly.add(mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.85, 18), whiteMat, 0, 0.55));
    fly.add(mesh(new THREE.ConeGeometry(0.17, 0.38, 18), redMat, 0, 1.16));
    fly.add(mesh(new THREE.SphereGeometry(0.075, 12, 10), glassMat, 0, 0.72, -0.16));
    const band = mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.12, 18), own, 0, 0.35); fly.add(band);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const fin = mesh(new THREE.BoxGeometry(0.04, 0.3, 0.2), own, Math.sin(a) * 0.2, 0.28, Math.cos(a) * 0.2);
      fin.rotation.y = a; fly.add(fin);
    }
    g.add(P.fly = fly);
  } else if (p.type === 'bell') {
    for (const x of [-0.42, 0.42]) g.add(mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.6, 10), brownMat, x, 0.8));
    const bar = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.95, 10), brownMat, 0, 1.58); bar.rotation.z = HALF_PI; g.add(bar);
    const swing = new THREE.Group(); swing.position.y = 1.55;
    const bellGeo = new THREE.LatheGeometry([[0.05, 0], [0.13, -0.04], [0.16, -0.2], [0.2, -0.36], [0.27, -0.46], [0.27, -0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 24);
    const bell = mesh(bellGeo, goldMat); bell.material = goldMat.clone(); bell.material.side = THREE.DoubleSide;
    swing.add(bell, mesh(new THREE.SphereGeometry(0.07, 10, 8), brownMat, 0, -0.45));
    g.add(P.swing = swing);
  }
  g.position.set(p.x, 0, p.z); g.rotation.y = p.yaw;
  g.userData.id = p.id; p._g = g; p._P = P;
  propGroup.add(g);
}
function resetProp(p) {
  const P = p._P; if (!P) return;
  if (P.top) P.top.visible = true;
  if (P.fly) { P.fly.position.set(0, 0, 0); P.fly.rotation.set(0, 0, 0); P.fly.visible = true; }
  if (P.swing) P.swing.rotation.x = 0;
  p._boom = false; p._t = 0; p._ding = -1;
}

// ---------------------------------------------------------------- pieces & building
function updateCount() {
  const n = dominoMesh.count;
  countEl.textContent = mode === 'play' && fallen > 0 ? `${Math.min(fallen, n)} / ${n} fell` : `${n} domino${n === 1 ? '' : 'es'}`;
  return n;
}
let full = false;
function dominoTotal() { return dominoMesh.count; }

function addPiece(p, delay = 0) {
  if (p.type !== 'block' && !isProp(p) && dominoTotal() + instancesNeeded(p) > LIMIT) {
    if (!full) { full = true; showHint('Wow! That is the most dominoes we can hold! 🏆', 3000); }
    return null;
  }
  p.id = nextId++;
  if (!p.next && p.type !== 'block') p.next = [];
  pieces.set(p.id, p);
  if (!occDirty) occAdd(p);
  p._spawnT = performance.now() + delay;
  if (!appendInstances(p)) { pieces.delete(p.id); return null; }
  spawning.push(p);
  scheduleSave();
  updateCount();
  return p;
}
function addDomino(x, y, z, yaw, from, delay = 0) {
  const p = addPiece({ type: 'domino', x, y, z, yaw, color: nextColor() }, delay);
  if (p && from) from.next.push(p.id);
  return p;
}
function getEnd() { return endId != null ? pieces.get(endId) || null : null; }
function setEnd(id) { endId = id; }

function exitOf(p) {
  if (p.type === 'domino') return { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
  const [fx, fz] = fwdOf(p.yaw);
  // towers and pyramids overhang their footprint a little, so start the next domino clear of them
  const half = isProp(p) ? PROP_HALF : isStruct(p) ? 0.8 : 0.475;
  const o = half + 0.35 - D;
  return { x: p.x + fx * o, y: 0, z: p.z + fz * o, yaw: p.yaw };
}
function nextSpot(p) { const e = exitOf(p); const [fx, fz] = fwdOf(e.yaw); return { x: e.x + fx * D, y: e.y, z: e.z + fz * D, yaw: e.yaw }; }
function awayYaw() { return cam.yaw + Math.PI; }

let suppressSnap = false;
function snapshot() {
  if (suppressSnap) return;
  undoStack.push(serialize());
  if (undoStack.length > 40) undoStack.shift();
}

// ---------------------------------------------------------------- room to build
// Every piece takes up some floor (circles) between two heights. New dominoes
// steer around what is already there instead of crashing into it.
const CELL = 2, GAP = 0.15;
let occ = new Map(), occDirty = true;
function shapesOf(p) {
  const c = (x, z, r, y0, y1) => ({ x, z, r, y0, y1 });
  if (p.type === 'domino') return [c(p.x, p.z, 0.3, p.y, p.y + H)];
  if (p.type === 'block') return [c(p.x, p.z, 0.5, p.b || 0, (p.b || 0) + p.h)];
  if (p.type === 'tower') return [c(p.x, p.z, 0.7, 0, 5.8)];
  if (p.type === 'pyramid') { const [rx, rz] = rightOf(p.yaw); return [-1.5, -0.5, 0.5, 1.5].map((j) => c(p.x + rx * j, p.z + rz * j, 0.7, 0, 4.6)); }
  if (isProp(p)) return [c(p.x, p.z, 0.4, 0, 1.6)];
  return [];
}
function occAdd(p) {
  for (const sh of shapesOf(p)) {
    sh.id = p.id;
    const k = Math.floor(sh.x / CELL) + ',' + Math.floor(sh.z / CELL);
    let a = occ.get(k); if (!a) occ.set(k, a = []);
    a.push(sh);
  }
}
function occEach(x, z, span, fn) {
  if (occDirty) { occ = new Map(); for (const p of pieces.values()) occAdd(p); occDirty = false; }
  const i0 = Math.floor((x - span) / CELL), i1 = Math.floor((x + span) / CELL);
  const j0 = Math.floor((z - span) / CELL), j1 = Math.floor((z + span) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = occ.get(i + ',' + j);
    if (a) for (const sh of a) if (fn(sh)) return true;
  }
  return false;
}
function blocked(x, z, r, y0, y1, ignore) {
  return occEach(x, z, r + 1.2, (sh) => !ignore.has(sh.id) && y1 > sh.y0 + 0.05 && y0 < sh.y1 - 0.05 &&
    (sh.x - x) ** 2 + (sh.z - z) ** 2 < (r + sh.r + GAP) ** 2);
}
function pieceBlocked(p, ignore) { return shapesOf(p).some((sh) => blocked(sh.x, sh.z, sh.r, sh.y0, sh.y1, ignore)); }
function predOf(id) { for (const p of pieces.values()) if (p.next && p.next.includes(id)) return p; return null; }
// pieces right around the glowing end that new ones are allowed to sit next to
function nearEnd(end) {
  if (!end) return [];
  const ids = [];
  let cur = end;
  for (let i = 0; i < 4 && cur; i++) { ids.push(cur.id); cur = predOf(cur.id); }
  for (const n of end.next || []) { ids.push(n); const q = pieces.get(n); if (q && q.next) ids.push(...q.next); }
  return ids;
}

const OFFS = [0, 0.12, -0.12, 0.24, -0.24, 0.36, -0.36, 0.48, -0.48, 0.6, -0.6];
const NO_ROOM = 'No room that way! 🚧 Try another direction';
// Where the next domino after `end` should go, aiming at heading `want`.
// Tries gentle turns first, then sharper ones, and looks a few dominoes ahead.
function stepFrom(end, want, maxTurn, ign, look) {
  const e = exitOf(end);
  // building off the middle of a run: start the branch beside the existing one
  const branching = end.type === 'domino' && end.next.length > 0;
  const lats = branching ? (angDiff(e.yaw, want) >= 0 ? [0.34, -0.34] : [-0.34, 0.34]) : [0];
  const base = steer(e.yaw, want, maxTurn);
  const [rx, rz] = rightOf(e.yaw);
  let fallback = null;
  for (const lat of lats) for (const o of OFFS) {
    const yaw = e.yaw + clamp(angDiff(e.yaw, base + o), -0.6, 0.6);
    const [fx, fz] = fwdOf(yaw);
    const x = e.x + fx * D + rx * lat, z = e.z + fz * D + rz * lat;
    if (blocked(x, z, 0.3, e.y, e.y + H, ign)) continue;
    let clear = true;
    for (let k = 1; k <= look && clear; k++) if (blocked(x + fx * D * k, z + fz * D * k, 0.3, e.y, e.y + H, ign)) clear = false;
    const c = { x, y: e.y, z, yaw };
    if (clear) return c;
    fallback = fallback || c;
  }
  return fallback;
}

// a row of n dominoes, steering from the glowing end towards (gx, gz)
function placeRow(n, gx, gz) {
  snapshot();
  let end = getEnd();
  let delay = 0;
  if (!end) {
    if (blocked(gx, gz, 0.3, 0, H, new Set())) { undoStack.pop(); showHint(NO_ROOM, 2200); return; }
    end = addDomino(gx, 0, gz, awayYaw(), null); if (!end) return; n--;
  }
  const base = nearEnd(end), recent = [];
  const maxTurn = n <= 1 ? 0.55 : 0.2;
  for (let i = 0; i < n; i++) {
    const e = exitOf(end);
    const want = Math.hypot(gx - e.x, gz - e.z) > D * 1.3 ? Math.atan2(gx - e.x, gz - e.z) : e.yaw;
    const ign = new Set([...(i < 4 ? base : []), ...recent.slice(-4)]);
    const c = stepFrom(end, want, maxTurn, ign, 3);
    if (!c) { showHint(NO_ROOM, 2200); break; }
    const p = addDomino(c.x, c.y, c.z, c.yaw, end, delay += 45);
    if (!p) break;
    end = p; recent.push(p.id);
  }
  setEnd(end.id);
}

// grown-up "real physics" mode: one domino exactly where you tap, no helper
function placeFree(x, z) {
  const end = getEnd();
  if (blocked(x, z, 0, 0, H, new Set())) { showHint('Too close to another one! 🚧', 1800); return; }
  snapshot();
  let yaw = awayYaw(), from = null;
  if (end) {
    const e = exitOf(end), d = Math.hypot(x - e.x, z - e.z);
    if (d < 3) { from = end; if (d > 0.1) yaw = Math.atan2(x - e.x, z - e.z); else yaw = e.yaw; }
  }
  const p = addDomino(x, 0, z, yaw, from);
  if (p) setEnd(p.id);
}

let lastSplitEnds = [];
// ---- tricks
const STUNTS = [
  { id: 'stairs', icon: '🪜', name: 'Stairs' },
  { id: 'bridge', icon: '🌉', name: 'Bridge' },
  { id: 'spiral', icon: '🌀', name: 'Spiral' },
  { id: 'ring', icon: '⭕', name: 'Ring' },
  { id: 'zigzag', icon: '〰️', name: 'Wiggle' },
  { id: 'heart', icon: '❤️', name: 'Heart' },
  { id: 'split', icon: '🔱', name: 'Split' },
  { id: 'fan', icon: '🔺', name: 'Fan' },
  { id: 'wall', icon: '🧱', name: 'Wall' },
  { id: 'tower', icon: '🏰', name: 'Tower' },
  { id: 'pyramid', icon: '🛕', name: 'Pyramid' },
  { id: 'popper', icon: '🎉', name: 'Confetti' },
  { id: 'rocket', icon: '🚀', name: 'Rocket' },
  { id: 'bell', icon: '🔔', name: 'Bell' },
];
const MIRRORED = new Set(['spiral', 'zigzag']);

// Build the trick; if it would crash into what is already there, try it the
// other way round, and if that fails too, put everything back.
function placeStunt(kind, gx, gz) {
  snapshot();
  const before = serialize();
  const base = nearEnd(getEnd());
  for (const side of MIRRORED.has(kind) ? [1, -1] : [1]) {
    const old = new Set(pieces.keys());
    buildStunt(kind, gx, gz, side);
    const fresh = [...pieces.values()].filter((p) => !old.has(p.id));
    const ign = new Set([...base, ...fresh.map((p) => p.id)]);
    if (fresh.length && !fresh.some((p) => pieceBlocked(p, ign))) return;
    load(before);
  }
  undoStack.pop();
  const s = STUNTS.find((x) => x.id === kind);
  showHint(`No room for the ${s ? s.name : 'trick'} here 🚧 Try a clear spot`, 2600);
}

function buildStunt(kind, gx, gz, side) {
  let end = getEnd();
  if (!end) { end = addDomino(gx, 0, gz, awayYaw(), null); if (!end) return; }
  const e = exitOf(end);
  const [fx, fz] = fwdOf(e.yaw), [rx, rz] = rightOf(e.yaw);
  let delay = 0;
  const step = () => (delay += 40);
  const chain = (prev, x, y, z, yaw) => addDomino(x, y, z, yaw, prev, step());

  // dominoes walking up and down wooden steps; deck steps are thin slabs you can pass under
  const ramp = (levels, rise) => {
    let sx = e.x + fx * D / 2, sz = e.z + fz * D / 2, prev = end;
    for (const st of levels) {
      const h = st.lv * rise;
      addPiece({ type: 'block', x: sx + fx * D, z: sz + fz * D, yaw: e.yaw, w: 0.9, l: 2 * D,
        h: st.deck ? 0.22 : h, b: st.deck ? h - 0.22 : 0, color: st.deck ? '#d9a679' : '#e8c39e' }, step());
      for (const off of [0.5, 1.5]) {
        const p = chain(prev, sx + fx * D * off, h, sz + fz * D * off, e.yaw);
        if (!p) return setEnd(prev.id);
        prev = p;
      }
      sx += fx * 2 * D; sz += fz * 2 * D;
    }
    const p = chain(prev, sx + fx * D * 0.5, 0, sz + fz * D * 0.5, e.yaw);
    setEnd((p || prev).id);
  };

  if (kind === 'stairs') {
    ramp([1, 2, 3, 4, 5, 4, 3, 2, 1].map((lv) => ({ lv })), 0.26);
  } else if (kind === 'bridge') {
    const lv = [];
    for (let i = 1; i <= 6; i++) lv.push({ lv: i });
    for (let i = 0; i < 4; i++) lv.push({ lv: 6, deck: true });
    for (let i = 6; i >= 1; i--) lv.push({ lv: i });
    ramp(lv, 0.27);
  } else if (kind === 'ring') {
    // the line splits, races around both sides of a circle and meets again on the far side
    const r = 2.3, cu = D + r, a0 = 0.6 * D / r;
    const last = [];
    for (const sd of [1, -1]) {
      let prev = end;
      for (let a = a0; a <= Math.PI - a0 + 1e-6; a += D / r) {
        const u = cu - r * Math.cos(a), l = sd * r * Math.sin(a);
        const yaw = e.yaw + Math.atan2(sd * Math.cos(a), Math.sin(a));
        const p = chain(prev, e.x + fx * u + rx * l, e.y, e.z + fz * u + rz * l, yaw);
        if (!p) break;
        prev = p;
      }
      last.push(prev);
    }
    const u = cu + r + D * 0.75;
    const out = addDomino(e.x + fx * u, e.y, e.z + fz * u, e.yaw, null, step());
    if (out) { for (const q of last) q.next.push(out.id); setEnd(out.id); } else setEnd(last[0].id);
  } else if (kind === 'spiral' || kind === 'zigzag') {
    let x = e.x, z = e.z, yaw = e.yaw, prev = end;
    if (kind === 'spiral') {
      const N = 46;
      for (let i = 0; i < N; i++) {
        yaw += side * D / (3.8 - 2.3 * (i / N));
        const [ax, az] = fwdOf(yaw); x += ax * D; z += az * D;
        const p = chain(prev, x, e.y, z, yaw); if (!p) break; prev = p;
      }
    } else {
      for (let i = 1; i <= 36; i++) {
        yaw = e.yaw + side * 0.62 * Math.sin((2 * Math.PI * i) / 12);
        const [ax, az] = fwdOf(yaw); x += ax * D; z += az * D;
        const p = chain(prev, x, e.y, z, yaw); if (!p) break; prev = p;
      }
    }
    setEnd(prev.id);
  } else if (kind === 'heart') {
    // two lines trace the two halves of a heart and meet at the top
    const S = 0.2;
    const P = (t) => [16 * Math.sin(t) ** 3 * S, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 17) * S + 0.25];
    const ends = [];
    for (const sd of [1, -1]) {
      let prev = end, last = { l: 0, u: P(Math.PI)[1] };
      for (let i = 1; i <= 3000; i++) {
        const [lx, u] = P(Math.PI - (Math.PI - 0.55) * (i / 3000));
        const l = lx * sd;
        if (Math.hypot(l - last.l, u - last.u) < D) continue;
        const yaw = e.yaw + Math.atan2(l - last.l, u - last.u);
        const p = chain(prev, e.x + fx * u + rx * l, e.y, e.z + fz * u + rz * l, yaw);
        if (!p) break;
        prev = p; last = { l, u };
      }
      ends.push(prev);
    }
    setEnd(ends[0].id);
  } else if (kind === 'split') {
    const ends = [];
    for (const sd of [-1, 1]) {
      let yaw = e.yaw + sd * 0.1;
      let x = e.x + fx * D + rx * sd * 0.3, z = e.z + fz * D + rz * sd * 0.3;
      let prev = chain(end, x, e.y, z, yaw);
      if (!prev) return;
      for (let i = 0; i < 10; i++) {
        if (i < 5) yaw += sd * 0.13;
        const [ax, az] = fwdOf(yaw); x += ax * D; z += az * D;
        const p = chain(prev, x, e.y, z, yaw); if (!p) break; prev = p;
      }
      ends.push(prev);
    }
    lastSplitEnds = ends;
    setEnd(ends[1].id);
  } else if (kind === 'fan' || kind === 'wall') {
    // fan: a triangle that keeps widening. wall: widen to 5, then 6 rows of 5 marching on
    let row = [end];
    const rows = kind === 'fan' ? 6 : 10;
    for (let k = 1; k <= rows; k++) {
      const wide = kind === 'fan' ? k : Math.min(k, 4);
      const cur = [];
      for (let j = 0; j <= wide; j++) {
        const lat = (j - wide / 2) * 0.62;
        const p = addDomino(e.x + fx * D * k + rx * lat, e.y, e.z + fz * D * k + rz * lat, e.yaw, null, step());
        if (!p) break;
        cur.push(p);
      }
      if (cur.length > row.length) row.forEach((a, j) => { if (cur[j]) a.next.push(cur[j].id); if (cur[j + 1]) a.next.push(cur[j + 1].id); });
      else row.forEach((a, j) => { if (cur[j]) a.next.push(cur[j].id); });
      row = cur;
    }
    setEnd(row[Math.floor(row.length / 2)].id);
  } else if (kind === 'tower' || kind === 'pyramid') {
    const o = T / 2 + 0.42 + 0.475;
    const colors = [];
    const n = kind === 'tower' ? 30 : 60;
    for (let i = 0; i < n; i++) colors.push(nextColor());
    const p = addPiece({ type: kind, x: e.x + fx * o, y: 0, z: e.z + fz * o, yaw: e.yaw, colors }, step());
    if (p) { end.next.push(p.id); setEnd(p.id); }
  } else if (kind === 'popper' || kind === 'rocket' || kind === 'bell') {
    const o = T / 2 + 0.4 + PROP_HALF;
    const p = addPiece({ type: kind, x: e.x + fx * o, y: 0, z: e.z + fz * o, yaw: e.yaw, color: nextColor() }, step());
    if (p) { end.next.push(p.id); setEnd(p.id); }
  }
}

// ---- erase: the chain heals itself around the missing piece
function erasePiece(id) {
  const x = pieces.get(id); if (!x) return;
  let pred = null;
  for (const p of pieces.values()) {
    if (!p.next) continue;
    const i = p.next.indexOf(id);
    if (i >= 0) {
      p.next.splice(i, 1);
      for (const n of x.next || []) if (n !== p.id && !p.next.includes(n)) p.next.push(n);
      pred = pred || p;
    }
  }
  pieces.delete(id);
  occDirty = true;
  if (endId === id) endId = pred ? pred.id : null;
  needRebuild = true;
  scheduleSave();
}

// ---------------------------------------------------------------- save / load
function serialize() {
  const out = [];
  for (const p of pieces.values()) {
    const o = {};
    for (const k of ['id', 'type', 'x', 'y', 'z', 'yaw', 'color', 'colors', 'next', 'w', 'l', 'h', 'b']) if (p[k] !== undefined) o[k] = p[k];
    out.push(o);
  }
  return JSON.stringify({ v: 1, pieces: out, nextId, endId, colorMode, colorCounter });
}
function load(json) {
  pieces.clear(); spawning.length = 0; occDirty = true;
  try {
    const d = JSON.parse(json);
    for (const o of d.pieces) { if (o.next) o.next = o.next.slice(); pieces.set(o.id, o); }
    nextId = d.nextId; endId = d.endId;
    if (d.colorMode) colorMode = d.colorMode;
    colorCounter = d.colorCounter || 0;
  } catch (e) { pieces.clear(); nextId = 1; endId = null; }
  resetSimState();
  rebuildInstances();
  refreshSwatch();
}
let saveTimer = 0;
function scheduleSave() {
  clearTimeout(saveTimer);
  if (practice) return;   // 🎓 the practice build is never saved
  saveTimer = setTimeout(() => { try { localStorage.setItem(SAVE_KEY, serialize()); } catch (e) { /* storage full */ } nowChanged(); }, 600);
}

// ---------------------------------------------------------------- toppling simulation
let simTime = 0;
let fallen = 0;
const active = new Set();
let events = [];
let playedOnce = false;
let quietSince = 0;
let finishShown = false;

function schedule(t, fn) { events.push({ t, fn }); }

function resetSimState() {
  active.clear(); events = []; fallen = 0; finishShown = false;
  for (const p of pieces.values()) {
    p._st = 0; p._a = 0; p._v = 0; p._hit = false; p._deb = null; p._tf = undefined; p._ctx = null; p._rn = null;
    if (isProp(p)) resetProp(p);
  }
}

function triggerPiece(p, w) {
  if (!p || p._st) return;
  p._st = 1; p._tf = simTime;
  if (p.type === 'domino') {
    p._a = 0; p._v = clamp(w, 1.8, 12); p._hit = false; fallen++;
    active.add(p.id);
  } else if (isStruct(p)) {
    startCollapse(p);
  } else if (isProp(p)) {
    triggerProp(p);
  }
  playedOnce = true;
}
function triggerNexts(p, w) { for (const n of nextsOf(p)) triggerPiece(pieces.get(n), w); }

// Normal mode: each domino knocks over the ones it is linked to, always.
// Real physics mode: only what is really in front of it, close enough to touch.
function nextsOf(p) {
  if (!realMode || p.type !== 'domino') return p.next || [];
  if (!p._rn) p._rn = findContacts(p);
  return p._rn;
}
function findContacts(p) {
  const [fx, fz] = fwdOf(p.yaw), [rx, rz] = rightOf(p.yaw);
  const ax = p.x + fx * T / 2, az = p.z + fz * T / 2;
  const hits = [], seen = new Set();
  occEach(p.x, p.z, H + 2, (sh) => {
    if (sh.id === p.id || seen.has(sh.id)) return false;
    const q = pieces.get(sh.id); if (!q || q.type === 'block') return false;
    const dx = sh.x - ax, dz = sh.z - az;
    const du = dx * fx + dz * fz, lat = Math.abs(dx * rx + dz * rz);
    let gap, half;
    if (q.type === 'domino') {
      if (q.y < p.y - 0.7 || q.y > p.y + 0.9) return false;
      gap = du - T / 2; half = W * 0.9;
    } else { gap = du - sh.r; half = sh.r + W / 2; }
    if (gap > -0.05 && gap < H * 0.97 && lat < half) { seen.add(sh.id); hits.push({ id: sh.id, gap }); }
    return false;
  });
  hits.sort((a, b) => a.gap - b.gap);
  return hits.filter((h) => h.gap < hits[0].gap + 0.25).map((h) => h.id);
}

function triggerProp(p) {
  const P = p._P || {};
  const [fx, fz] = fwdOf(p.yaw);
  if (p.type === 'popper') {
    if (P.top) P.top.visible = false;
    confettiBurst(p.x, 1.1, p.z, 170, { vx: fx * 2, vz: fz * 2, up: 9 });
    sfx.pop();
    schedule(simTime + 0.25, () => triggerNexts(p, 4));
  } else {
    p._t = 0; p._boom = false; p._ding = -1;
    active.add(p.id);
    if (p.type === 'rocket') sfx.fizz();
    schedule(simTime + 0.3, () => triggerNexts(p, 4));
  }
}
const SMOKE = ['#e9e9e9', '#cfcfcf', '#ffb347', '#ff7b39'];
function updateProp(p, dt) {
  const P = p._P; if (!P) { active.delete(p.id); p._st = 3; return; }
  p._t += dt;
  if (p.type === 'rocket') {
    if (!p._boom) {
      const y = 7 * p._t * p._t;
      P.fly.position.y = y; P.fly.rotation.y = p._t * 5;
      if (Math.random() < 0.15) confettiBurst(p.x, y + 0.15, p.z, 2, { up: -2, spread: 0.6, palette: SMOKE, life: 1.2 });
      if (p._t > 1.45) {
        p._boom = true; P.fly.visible = false;
        confettiBurst(p.x, y + 0.8, p.z, 300, { sphere: 8 });
        sfx.boom();
      }
    } else if (p._t > 2.4) { p._st = 3; active.delete(p.id); }
  } else if (p.type === 'bell') {
    P.swing.rotation.x = -0.75 * Math.exp(-p._t * 0.7) * Math.sin(p._t * 6);
    const k = Math.floor(p._t * 6 / Math.PI);
    if (k !== p._ding && k < 8) { p._ding = k; sfx.ding(Math.exp(-p._t * 0.7)); }
    if (p._t > 4.5) { P.swing.rotation.x = 0; p._st = 3; active.delete(p.id); }
  }
}

// 2D contact test in the falling plane of domino A: does A (tilted a) overlap B (tilted b)?
const qa = new Float64Array(8), qb = new Float64Array(8);
function quad(out, du, dv, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const pts = [-T, 0, 0, 0, 0, H, -T, H];
  for (let i = 0; i < 8; i += 2) {
    const u = pts[i], v = pts[i + 1];
    out[i] = du + u * c + v * s; out[i + 1] = dv - u * s + v * c;
  }
}
function sepAxis(A, B) {
  for (let i = 0; i < 8; i += 2) {
    const j = (i + 2) % 8;
    const nx = -(A[j + 1] - A[i + 1]), ny = A[j] - A[i];
    let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
    for (let k = 0; k < 8; k += 2) {
      const pa = A[k] * nx + A[k + 1] * ny; if (pa < amin) amin = pa; if (pa > amax) amax = pa;
      const pb = B[k] * nx + B[k + 1] * ny; if (pb < bmin) bmin = pb; if (pb > bmax) bmax = pb;
    }
    if (amax <= bmin + 1e-5 || bmax <= amin + 1e-5) return true;
  }
  return false;
}
function overlaps(ctx, a, b) {
  quad(qa, 0, 0, a); quad(qb, ctx.du, ctx.dv, b);
  return !(sepAxis(qa, qb) || sepAxis(qb, qa));
}
function pairCtx(p, n) {
  if (p._ctx && p._ctx.n === n.id) return p._ctx;
  const [fx, fz] = fwdOf(p.yaw), [gx, gz] = fwdOf(n.yaw);
  const ax = p.x + fx * T / 2, az = p.z + fz * T / 2;
  const bx = n.x + gx * T / 2, bz = n.z + gz * T / 2;
  p._ctx = { n: n.id, du: (bx - ax) * fx + (bz - az) * fz, dv: n.y - p.y };
  return p._ctx;
}
// largest angle in [lo, hi] where A does not overlap B
function solveMax(ctx, lo, hi, b) {
  if (!overlaps(ctx, hi, b)) return hi;
  if (overlaps(ctx, lo, b)) return lo;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (overlaps(ctx, m, b)) hi = m; else lo = m; }
  return lo;
}
function structGap(p, n) {
  const [fx, fz] = fwdOf(p.yaw);
  const near = isProp(n) ? PROP_HALF : 0.475;
  return (n.x - p.x) * fx + (n.z - p.z) * fz - T / 2 - near;
}

function updateDomino(p, dt) {
  const nx = nextsOf(p);
  const n = nx.length ? pieces.get(nx[0]) : null;
  if (p._st === 1) {
    const a0 = p._a;
    p._v = Math.min(p._v + K * Math.sin(Math.max(p._a, 0.03)) * dt, 14);
    p._a += p._v * dt;
    if (n && !p._hit) {
      if (n.type === 'domino') {
        const ctx = pairCtx(p, n);
        if (overlaps(ctx, Math.min(p._a, HALF_PI), n._a || 0)) {
          p._a = solveMax(ctx, a0, Math.min(p._a, HALF_PI), n._a || 0);
          p._hit = true;
          triggerNexts(p, Math.max(2.4, p._v * 0.75));
          sfx.clack(1);
          p._st = 2; p._v = 0;
        }
      } else if (H * Math.sin(p._a) >= structGap(p, n)) {
        p._hit = true; triggerNexts(p, p._v); sfx.clack(1);
      }
    }
    if (p._st === 1 && p._a >= HALF_PI) {
      p._a = HALF_PI; p._st = 3; active.delete(p.id); sfx.clack(0.5);
      // magic: even if something was out of reach, the run keeps going
      // (in real physics mode nothing was in reach, so nothing happens)
      if (!p._hit) { p._hit = true; triggerNexts(p, 2.6); }
    }
  } else if (p._st === 2) {
    if (!n || n.type !== 'domino') { p._st = 1; }
    else {
      const s = solveMax(pairCtx(p, n), p._a, HALF_PI, n._a || 0);
      if (s > p._a + 1e-5) { p._a = s; p._sf = 0; } else p._sf = (p._sf || 0) + 1;
      // settle once the one we lean on has stopped moving: keeps long runs cheap
      if (n._st === 3 || (n._st === 2 && n._sf > 40)) { p._st = 3; active.delete(p.id); }
    }
  }
  setPieceMatrix(p);
}

// ---- towers and pyramids collapse into tumbling pieces
const _corner = new THREE.Vector3();
function startCollapse(p) {
  const parts = partsOf(p);
  const [fx, fz] = fwdOf(p.yaw), [rx, rz] = rightOf(p.yaw);
  fallen += parts.length;
  p._deb = parts.map((part, k) => {
    const d = { k, p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3(), done: false, landed: false };
    partWorld(p, part, d.p, d.q);
    const push = 1.2 + Math.random() * 3 + part.y * 0.5;
    const lat = (Math.random() - 0.5) * 2.4 + part.x * 0.9;
    d.v.set(fx * push + rx * lat, Math.random() * 1.5, fz * push + rz * lat);
    d.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9);
    d.t = simTime + 0.02 + 0.09 * (part.z + 0.5) + 0.03 * part.y + Math.random() * 0.06;
    return d;
  });
  active.add(p.id);
  sfx.clack(1);
  schedule(simTime + 0.6, () => triggerNexts(p, 3.5));
}
function updateStruct(p, dt) {
  let all = true;
  for (const d of p._deb) {
    if (d.done) continue;
    all = false;
    if (simTime < d.t) continue;
    d.v.y -= G * 0.55 * dt;
    d.p.addScaledVector(d.v, dt);
    const wl = d.w.length();
    if (wl > 1e-4) { qA.setFromAxisAngle(vA.copy(d.w).divideScalar(wl), wl * dt); d.q.premultiply(qA); }
    // ground contact
    let minY = Infinity;
    for (let i = 0; i < 8; i++) {
      _corner.set((i & 1 ? 0.5 : -0.5) * W, (i & 2 ? 0.5 : -0.5) * H, (i & 4 ? 0.5 : -0.5) * T).applyQuaternion(d.q);
      if (_corner.y < minY) minY = _corner.y;
    }
    const bottom = d.p.y + minY;
    if (bottom < 0) {
      d.p.y -= bottom;
      if (d.v.y < -2 && !d.landed) { sfx.clack(0.35); d.landed = true; }
      if (d.v.y < 0) d.v.y *= -0.2;
      d.v.x *= 0.86; d.v.z *= 0.86; d.w.multiplyScalar(0.86);
      // ease onto the nearest flat face so pieces lie down nicely
      vA.copy(UP).applyQuaternion(qB.copy(d.q).invert());
      vB.set(0, 0, vA.z < 0 ? -1 : 1); // lie on the big flat face
      vB.applyQuaternion(d.q);
      qA.setFromUnitVectors(vB, UP).multiply(d.q);
      d.q.slerp(qA, Math.min(1, dt * 10));
      if (d.v.lengthSq() < 0.05 && d.w.lengthSq() < 0.2) { d.done = true; d.p.y += d.k * 0.004; } // tiny lift stops flicker where pieces overlap
    }
    if (simTime - d.t > 4) d.done = true;
  }
  setPieceMatrix(p);
  if (all) { p._st = 3; active.delete(p.id); }
}

function stepSim(dt) {
  simTime += dt;
  if (events.length) {
    const due = events.filter((e) => e.t <= simTime);
    if (due.length) { events = events.filter((e) => e.t > simTime); due.forEach((e) => e.fn()); }
  }
  for (const id of active) {
    const p = pieces.get(id);
    if (!p) { active.delete(id); continue; }
    if (p.type === 'domino') updateDomino(p, dt); else if (isStruct(p)) updateStruct(p, dt); else if (isProp(p)) updateProp(p, dt);
  }
  for (const s of starters.slice()) updateStarter(s, dt);
}

// ---------------------------------------------------------------- starters (finger, stick, ball, car)
const starters = [];
const skinMat = new THREE.MeshStandardMaterial({ color: 0xf6c7a1, roughness: 0.6 });
const woodMat = new THREE.MeshStandardMaterial({ color: 0x9a6b3f, roughness: 0.8 });
const ballMat = new THREE.MeshStandardMaterial({ color: 0x3b4bff, roughness: 0.15, metalness: 0.1 });
const carMat = new THREE.MeshStandardMaterial({ color: 0xff3b3b, roughness: 0.35 });
const tireMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });
const STARTERS = {
  finger: { from: 1.6, h: 0.72, w: 2.6, dur: 0.45 },
  stick: { from: 2.6, h: 0.82, w: 3.4, dur: 0.5 },
  ball: { from: 6, h: 0.34, w: 4.2, dur: 0.75 },
  car: { from: 7, h: 0.32, w: 4.0, dur: 0.95 },
};
function makeStarterMesh(kind) {
  const g = new THREE.Group();
  if (kind === 'finger') {
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.55, 6, 12), skinMat); f.rotation.x = HALF_PI; f.position.z = -0.38;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), skinMat); hand.scale.set(1, 0.8, 1.1); hand.position.set(0, -0.12, -0.95);
    const nail = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffe3e3 })); nail.position.set(0, 0.06, -0.1);
    g.add(f, hand, nail);
  } else if (kind === 'stick') {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 3.2, 10), woodMat); s.rotation.x = HALF_PI + 0.18; s.position.set(0, 0.28, -1.6);
    g.add(s);
  } else if (kind === 'ball') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.34, 28, 20), ballMat); b.position.z = -0.34;
    g.add(b); g.userData.spin = b;
  } else if (kind === 'car') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.26, 1.05), carMat); body.position.set(0, 0.26, -0.55);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.5), new THREE.MeshStandardMaterial({ color: 0xbfe9ff, roughness: 0.1 })); top.position.set(0, 0.48, -0.65);
    g.add(body, top);
    for (const [x, z] of [[-0.33, -0.25], [0.33, -0.25], [-0.33, -0.85], [0.33, -0.85]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 14), tireMat); w.rotation.z = HALF_PI; w.position.set(x, 0.13, z); g.add(w);
    }
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function launchStarter(p, kind) {
  const cfg = STARTERS[kind];
  const [fx, fz] = fwdOf(p.yaw);
  // contact point on the back of the piece
  const back = p.type === 'domino' ? T / 2 : isProp(p) ? PROP_HALF : 0.475;
  const g = makeStarterMesh(kind);
  g.rotation.y = p.yaw;
  scene.add(g);
  const s = { kind, p, g, t: 0, cfg, fx, fz, bx: p.x - fx * back, bz: p.z - fz * back, by: p.y, hit: false };
  starters.push(s);
  updateStarter(s, 0);
  if (kind === 'car') sfx.vroom();
}
function updateStarter(s, dt) {
  s.t += dt;
  const { cfg } = s;
  const approach = cfg.dur;
  let off;
  if (s.t < approach) { const u = s.t / approach; off = cfg.from * (1 - u * u * (s.kind === 'ball' || s.kind === 'car' ? 1 : 3 - 2 * u)); }
  else {
    if (!s.hit) {
      s.hit = true;
      triggerPiece(s.p, cfg.w);
      sfx.clack(1);
    }
    const u = s.t - approach;
    off = s.kind === 'ball' ? -Math.min(0.5, u * 1.2) : s.kind === 'car' ? Math.min(1.2, u * 2.2) : Math.min(1.4, u * 2.5);
    if (s.kind === 'car' && u > 0.6) off = 1.2 + (u - 0.6) * 3;
    if (u > 1.5) {
      if (!s.faded) { s.faded = true; s.g.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; } }); }
      s.g.traverse((o) => { if (o.isMesh) o.material.opacity = Math.max(0, 1 - (u - 1.5) * 2); });
    }
    if (u > 2.1) { scene.remove(s.g); starters.splice(starters.indexOf(s), 1); return; }
  }
  s.g.position.set(s.bx - s.fx * off, s.by + (s.kind === 'ball' || s.kind === 'car' ? 0 : cfg.h), s.bz - s.fz * off);
  if (s.g.userData.spin) s.g.userData.spin.rotation.x = -off / 0.34;
}
function clearStarters() { for (const s of starters) scene.remove(s.g); starters.length = 0; }

// ---------------------------------------------------------------- confetti
const CONF_MAX = 1600;
const confMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.22), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }), CONF_MAX);
confMesh.frustumCulled = false; confMesh.count = 0; confMesh.setColorAt(0, new THREE.Color(1, 1, 1));
scene.add(confMesh);
const conf = [];
function confettiBurst(x, y, z, n, o = {}) {
  const { vx = 0, vz = 0, up = 8, spread = 3, palette = null, life = 3, sphere = 0 } = o;
  for (let i = 0; i < n && conf.length < CONF_MAX; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
    const v = sphere
      ? new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(sphere * (0.6 + Math.random() * 0.4))
      : new THREE.Vector3(Math.cos(a) * r + vx, up * (0.6 + Math.random() * 0.6), Math.sin(a) * r + vz);
    conf.push({
      p: new THREE.Vector3(x, y, z),
      v,
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, 0)),
      ax: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      spin: 6 + Math.random() * 10, life: life + Math.random() * life * 0.5,
      c: palette ? palette[(Math.random() * palette.length) | 0] : SOLIDS[(Math.random() * 10) | 0],
    });
  }
}
function updateConfetti(dt) {
  for (let i = conf.length - 1; i >= 0; i--) {
    const c = conf[i];
    c.life -= dt;
    if (c.life <= 0) { conf.splice(i, 1); continue; }
    c.v.y -= 9 * dt; c.v.multiplyScalar(1 - 1.6 * dt);
    c.p.addScaledVector(c.v, dt);
    if (c.p.y < 0.02) { c.p.y = 0.02; c.v.set(0, 0, 0); c.spin = 0; }
    qA.setFromAxisAngle(c.ax, c.spin * dt); c.q.premultiply(qA);
  }
  for (let i = 0; i < conf.length; i++) {
    const c = conf[i];
    const s = Math.min(1, c.life * 2);
    confMesh.setMatrixAt(i, mA.compose(c.p, c.q, vB.set(s, s, s)));
    confMesh.setColorAt(i, _col.set(c.c));
  }
  confMesh.count = conf.length;
  if (conf.length) { confMesh.instanceMatrix.needsUpdate = true; confMesh.instanceColor.needsUpdate = true; }
}

// ---------------------------------------------------------------- stand-up rewind & replay
let rewind = null;
let recording = [];
let recStart = 0;
let replaying = false;

function startRewind(then) {
  hideFinish();
  $('#actionBtn').classList.remove('open');
  clearStarters();
  events = []; active.clear();
  const list = [...pieces.values()].filter((p) => p._st);
  if (!list.length) { resetSimState(); then && then(); return; }
  sfx.whoosh();
  const ts = list.map((p) => p._tf);
  const tMax = Math.max(...ts), tMin = Math.min(...ts), span = tMax - tMin;
  const k = span > 0 ? Math.min(1, 1.3 / span) : 0;
  for (const p of list) {
    p._rw = { delay: (tMax - p._tf) * k, a0: p._a || 0 };
    if (p._deb) {
      const parts = partsOf(p);
      p._rw.from = p._deb.map((d) => ({ p: d.p.clone(), q: d.q.clone() }));
      p._rw.to = parts.map((part) => { const o = { p: new THREE.Vector3(), q: new THREE.Quaternion() }; partWorld(p, part, o.p, o.q); return o; });
    }
  }
  rewind = { t: 0, list, then };
}
function updateRewind(dt) {
  rewind.t += dt;
  let done = true;
  for (const p of rewind.list) {
    const u = clamp((rewind.t - p._rw.delay) / 0.35, 0, 1);
    if (u < 1) done = false;
    const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    if (p.type === 'domino') { p._a = p._rw.a0 * (1 - e); setPieceMatrix(p); }
    else if (p._deb) {
      p._deb.forEach((d, k) => { d.p.lerpVectors(p._rw.from[k].p, p._rw.to[k].p, e); d.q.slerpQuaternions(p._rw.from[k].q, p._rw.to[k].q, e); });
      setPieceMatrix(p);
    } else if (isProp(p) && u > 0.5) resetProp(p);
  }
  if (done) {
    const then = rewind.then;
    rewind = null;
    resetSimState();
    for (const p of pieces.values()) setPieceMatrix(p);
    updateRoots();
    updateCount();
    then && then();
  }
}
function replay() {
  const rec = recording.slice();
  startRewind(() => {
    if (!rec.length) { showHint('Tap the first domino to knock it down!'); return; }
    replaying = true;
    engageDirector();
    const t0 = simTime + 0.3;
    for (const r of rec) schedule(t0 + r.t, () => { const p = pieces.get(r.id); if (p) launchStarter(p, r.kind); });
    schedule(t0 + 0.01, () => { replaying = false; });
  });
}

// ---------------------------------------------------------------- markers
const markerGroup = new THREE.Group(); scene.add(markerGroup);
const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 32), new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.95, side: THREE.DoubleSide }));
ring.rotation.x = -HALF_PI;
const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 16), new THREE.MeshBasicMaterial({ color: 0xffb800 }));
arrow.rotation.x = HALF_PI; arrow.position.set(0, 0.02, 0.15);
const endMarker = new THREE.Group(); endMarker.add(ring, arrow); scene.add(endMarker);

const rootGeo = new THREE.ConeGeometry(0.22, 0.5, 16); rootGeo.rotateX(Math.PI);
const rootMat = new THREE.MeshBasicMaterial({ color: 0xffd21f });
let roots = [];
function updateRoots() {
  for (const m of markerGroup.children.slice()) markerGroup.remove(m);
  roots = [];
  if (mode !== 'play') return;
  const pointed = new Set();
  for (const p of pieces.values()) if (p.next) for (const n of p.next) pointed.add(n);
  for (const p of pieces.values()) {
    if (p.type !== 'domino' || pointed.has(p.id) || p._st) continue;
    const m = new THREE.Mesh(rootGeo, rootMat); m.userData.id = p.id;
    markerGroup.add(m); roots.push(m);
    if (roots.length >= 40) break;
  }
}

// ---------------------------------------------------------------- picking
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function setRay(sx, sy) {
  ndc.set((sx / innerWidth) * 2 - 1, -(sy / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
}
function groundPoint(sx, sy) {
  setRay(sx, sy);
  const v = new THREE.Vector3();
  return raycaster.ray.intersectPlane(groundPlane, v) ? v : null;
}
function pickPiece(sx, sy, tolPx = 26) {
  setRay(sx, sy);
  const hits = raycaster.intersectObjects([dominoMesh, blockMesh, propGroup], true);
  for (const h of hits) {
    if (h.object === dominoMesh && h.instanceId !== undefined && instOwner[h.instanceId]) return instOwner[h.instanceId][0];
    if (h.object === blockMesh && h.instanceId !== undefined) return blockOwner[h.instanceId];
    let o = h.object; while (o && !o.userData.id) o = o.parent;
    if (o) return o.userData.id;
  }
  // forgiving fallback for small fingers: nearest domino on screen
  let best = null, bd = tolPx * tolPx;
  for (const p of pieces.values()) {
    if (p.type === 'block') continue;
    vA.set(p.x, p.y + 0.5, p.z).project(camera);
    const px = (vA.x + 1) / 2 * innerWidth, py = (1 - vA.y) / 2 * innerHeight;
    const d = (px - sx) ** 2 + (py - sy) ** 2;
    if (d < bd) { bd = d; best = p.id; }
  }
  return best;
}

// ---------------------------------------------------------------- input
const pointers = new Map();
let gesture = null;   // {kind:'single'|'two', ...}
let stroke = null;

canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  camFly = null;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.button === 2) { gesture = { kind: 'orbit', x: e.clientX, y: e.clientY }; return; }
  if (pointers.size === 1) {
    gesture = { kind: 'single', sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), moved: false, started: false };
    if (mode === 'build' && (tool === 'draw' || tool === 'erase')) { beginToolDrag(e.clientX, e.clientY); gesture.started = true; }
  } else if (pointers.size === 2) {
    if (gesture && gesture.started) endToolDrag();
    const [a, b] = [...pointers.values()];
    gesture = { kind: 'two', mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), cam: { ...cam } };
    userMovedCamera();
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!gesture) return;
  if (gesture.kind === 'orbit') {
    cam.yaw -= (e.clientX - gesture.x) * 0.008; cam.pitch = clamp(cam.pitch + (e.clientY - gesture.y) * 0.006, 0.2, 1.5);
    gesture.x = e.clientX; gesture.y = e.clientY; return;
  }
  if (gesture.kind === 'single') {
    const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy) > 12) gesture.moved = true;
    if (gesture.started) { moveToolDrag(e.clientX, e.clientY); }
    else if (gesture.moved) {
      if (mode === 'play') { cam.yaw -= dx * 0.008; cam.pitch = clamp(cam.pitch + dy * 0.006, 0.2, 1.5); userMovedCamera(); }
      else panBy(dx, dy);
    }
    gesture.x = e.clientX; gesture.y = e.clientY;
  } else if (gesture.kind === 'two' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dist = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
    cam.dist = clamp(gesture.cam.dist * gesture.dist / Math.max(dist, 10), 4, 140);
    cam.yaw = gesture.cam.yaw - angDiff(gesture.ang, ang);
    cam.tx = gesture.cam.tx; cam.tz = gesture.cam.tz;
    panBy(mid.x - gesture.mid.x, mid.y - gesture.mid.y);
  }
});
function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (!gesture) return;
  if (gesture.kind === 'single') {
    if (gesture.started) endToolDrag();
    else if (!gesture.moved && performance.now() - gesture.t < 700) onTap(e.clientX, e.clientY);
    gesture = null;
  } else if (gesture.kind === 'two' && pointers.size < 2) gesture = pointers.size ? { kind: 'idle' } : null;
  else if (pointers.size === 0) gesture = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => { e.preventDefault(); camFly = null; userMovedCamera(); cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0015), 4, 140); }, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

function panBy(dx, dy) {
  const scale = (2 * cam.dist * Math.tan((camera.fov * Math.PI) / 360)) / innerHeight;
  const [rx, rz] = [Math.cos(cam.yaw), -Math.sin(cam.yaw)];
  const [fx, fz] = [-Math.sin(cam.yaw), -Math.cos(cam.yaw)];
  const k = 1 / Math.max(0.35, Math.sin(cam.pitch));
  cam.tx -= (rx * dx - fx * dy * k) * scale;
  cam.tz -= (rz * dx - fz * dy * k) * scale;
}

function onTap(sx, sy) {
  if (mode === 'play') {
    const id = pickPiece(sx, sy, 40);
    const p = id && pieces.get(id);
    if (!p || p.type === 'block') { showHint('Tap a domino to knock it down! 👇', 1800); return; }
    if (p._st) return;
    if (!recording.length || replaying) { recording = []; recStart = simTime; }
    recording.push({ id: p.id, kind: starter, t: simTime - recStart });
    launchStarter(p, starter);
    engageDirector();
    hideHint();
    return;
  }
  if (tool === 'erase') return;
  const id = pickPiece(sx, sy, 18);
  const hit = id && pieces.get(id);
  if (hit && hit.type !== 'block') {
    setEnd(hit.id); sfx.blip();
    showHint('Now building from this one! ✨', 1600);
    return;
  }
  const g = groundPoint(sx, sy); if (!g) return;
  if (tool === 'one' && realMode) placeFree(g.x, g.z);
  else if (tool === 'one') placeRow(1, g.x, g.z);
  else if (tool === 'five') placeRow(5, g.x, g.z);
  else if (tool === 'ten') placeRow(10, g.x, g.z);
  else if (tool === 'stunt') placeStunt(stuntKind, g.x, g.z);
}

function beginToolDrag(sx, sy) {
  snapshot();
  if (tool === 'erase') { stroke = { erase: true }; eraseAt(sx, sy); return; }
  const id = pickPiece(sx, sy, 18);
  const hit = id && pieces.get(id);
  if (hit && hit.type !== 'block') { stroke = { lastId: hit.id, base: nearEnd(hit), recent: [], n: 0 }; setEnd(hit.id); return; }
  const g = groundPoint(sx, sy); if (!g) { stroke = null; return; }
  const end = getEnd();
  if (end) { const s = nextSpot(end); if (Math.hypot(g.x - s.x, g.z - s.z) < 1.4) { stroke = { lastId: end.id, base: nearEnd(end), recent: [], n: 0 }; return; } }
  stroke = { pending: { x: g.x, z: g.z } };
}
function moveToolDrag(sx, sy) {
  if (!stroke) return;
  if (stroke.erase) { eraseAt(sx, sy); return; }
  const g = groundPoint(sx, sy); if (!g) return;
  if (stroke.pending) {
    if (Math.hypot(g.x - stroke.pending.x, g.z - stroke.pending.z) < D * 0.7) return;
    if (blocked(stroke.pending.x, stroke.pending.z, 0.3, 0, H, new Set())) { showHint(NO_ROOM, 2000); stroke = null; return; }
    const p = addDomino(stroke.pending.x, 0, stroke.pending.z, Math.atan2(g.x - stroke.pending.x, g.z - stroke.pending.z), null);
    if (!p) { stroke = null; return; }
    stroke = { lastId: p.id, base: [p.id], recent: [], n: 0 };
  }
  for (let guard = 0; guard < 60; guard++) {
    const last = pieces.get(stroke.lastId); if (!last) return;
    const e = exitOf(last);
    if (Math.hypot(g.x - e.x, g.z - e.z) < D) break;
    const ign = new Set([...(stroke.n < 4 ? stroke.base : []), ...stroke.recent.slice(-4)]);
    const c = stepFrom(last, Math.atan2(g.x - e.x, g.z - e.z), 0.45, ign, 1);
    if (!c) { if (!stroke.warned) { stroke.warned = true; showHint('Blocked! 🚧 Lift your finger and try another way', 2200); } break; }
    const p = addDomino(c.x, c.y, c.z, c.yaw, last);
    if (!p) break;
    stroke.lastId = p.id; stroke.recent.push(p.id); stroke.n++;
  }
  setEnd(stroke.lastId);
}
function endToolDrag() {
  if (stroke && stroke.pending && !blocked(stroke.pending.x, stroke.pending.z, 0.3, 0, H, new Set())) { const p = addDomino(stroke.pending.x, 0, stroke.pending.z, awayYaw(), null); if (p) setEnd(p.id); }
  stroke = null;
}
function eraseAt(sx, sy) {
  const id = pickPiece(sx, sy, 22);
  if (id && pieces.has(id)) { erasePiece(id); sfx.poof(); }
}

// ---------------------------------------------------------------- sound (synthesised, no files)
const sfx = (() => {
  let ac = null, master = null, noise = null, muted = false, lastClack = 0, lastTick = 0;
  function ctx() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      ac = new AC(); master = ac.createGain(); master.gain.value = 0.7; master.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return ac;
  }
  function burst(freq, q, vol, len) {
    const t = ac.currentTime;
    const src = ac.createBufferSource(); src.buffer = noise;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    src.connect(bp).connect(g).connect(master); src.start(t, Math.random() * 0.4); src.stop(t + len + 0.02);
  }
  function tone(f0, f1, vol, len, type = 'sine', at = 0) {
    const t = ac.currentTime + at;
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
  }
  const ok = () => !muted && ctx() && ac.state === 'running';
  return {
    unlock() { if (ctx() && ac.state === 'suspended') ac.resume(); },
    setMuted(m) { muted = m; },
    get muted() { return muted; },
    clack(v = 1) {
      if (!ok()) return; const now = performance.now(); if (now - lastClack < 22) return; lastClack = now;
      burst(1700 + Math.random() * 2400, 5, 0.55 * v, 0.05); tone(900 + Math.random() * 500, 500, 0.08 * v, 0.04, 'triangle');
    },
    tick() { if (!ok()) return; const now = performance.now(); if (now - lastTick < 35) return; lastTick = now; tone(1300 + Math.random() * 300, 1100, 0.06, 0.05, 'triangle'); },
    blip() { if (ok()) { tone(660, 990, 0.15, 0.12); } },
    poof() { if (ok()) burst(500, 0.8, 0.35, 0.18); },
    pop() { if (ok()) { burst(900, 0.6, 0.9, 0.25); tone(300, 1400, 0.2, 0.18, 'square'); } },
    whoosh() { if (ok()) { burst(400, 0.5, 0.4, 0.5); tone(200, 900, 0.1, 0.6, 'sawtooth'); } },
    vroom() { if (ok()) tone(70, 160, 0.12, 0.9, 'sawtooth'); },
    fizz() { if (ok()) { burst(3000, 0.7, 0.25, 1.4); tone(150, 600, 0.06, 1.4, 'sawtooth'); } },
    boom() { if (ok()) { burst(120, 0.7, 1, 0.9); burst(2500, 0.5, 0.35, 0.6); } },
    ding(v = 1) { if (ok()) { tone(880, 878, 0.22 * v, 1.4, 'sine'); tone(2210, 2200, 0.07 * v, 0.9, 'sine'); } },
    shutter() { if (ok()) { burst(2500, 1, 0.5, 0.05); burst(1200, 1, 0.4, 0.07); } },
    cheer() { if (ok()) [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.18, 0.35, 'triangle', i * 0.11)); },
  };
})();

// ---------------------------------------------------------------- UI wiring
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const countEl = $('#count');
const hintEl = $('#hint');
let hintTimer = 0;
function showHint(text, ms = 3500) { hintEl.textContent = text; hintEl.classList.remove('hide'); clearTimeout(hintTimer); hintTimer = setTimeout(hideHint, ms); }
function hideHint() { hintEl.classList.add('hide'); }

const TOOL_HINTS = {
  one: 'Tap to add a domino. Keep tapping to steer! ☝️',
  five: 'Tap to add 5 dominoes that way ✋',
  ten: 'Tap to add 10 dominoes that way 🙌',
  draw: 'Draw a path with your finger ✏️',
  stunt: 'Tap to add the trick at the glowing arrow ⭐',
  erase: 'Rub over dominoes to erase them 🧽',
};

function setMode(m) {
  if (m === mode) return;
  mode = m;
  $$('#modeSwitch button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  $('#buildBar').classList.toggle('hidden', m !== 'build');
  $('#playBar').classList.toggle('hidden', m !== 'play');
  if (m === 'play') {
    endMarker.visible = false;
    recording = [];
    showHint('Tap a glowing domino to knock it down! 👇', 4000);
  } else {
    if (rewind || [...pieces.values()].some((p) => p._st)) startRewind();
    clearStarters();
    hideFinish();
    showHint(TOOL_HINTS[tool], 2500);
  }
  updateRoots();
  updateCount();
  refreshFindBtn(); findIdx = -1;
  // going to Play: if no first domino is on screen, fly to it
  if (m === 'play') { findSpot(true); if (camFly) $('#findBtn').classList.add('pulse'); }
}
$('#findBtn').addEventListener('animationend', () => $('#findBtn').classList.remove('pulse'));
$$('#modeSwitch button').forEach((b) => b.addEventListener('click', () => { sfx.unlock(); sfx.blip(); setMode(b.dataset.mode); }));

$$('#buildBar [data-tool]').forEach((b) => b.addEventListener('click', () => {
  sfx.unlock(); sfx.blip();
  if (b.dataset.tool === 'stunt') { openSheet('#stuntSheet'); return; }
  setTool(b.dataset.tool);
}));
function setTool(t) {
  tool = t;
  $$('#buildBar [data-tool]').forEach((x) => x.classList.toggle('on', x.dataset.tool === t));
  if (t === 'stunt') { const s = STUNTS.find((x) => x.id === stuntKind); $('#stuntBtn').innerHTML = `${s.icon}<small>${s.name}</small>`; }
  else $('#stuntBtn').innerHTML = '⭐<small>Tricks</small>';
  showHint(TOOL_HINTS[t], 2600);
}
$('#newLineBtn').addEventListener('click', () => { sfx.blip(); setEnd(null); showHint('Tap anywhere to start a new line ➕', 2600); });
$('#undoBtn').addEventListener('click', () => {
  sfx.blip();
  if (!undoStack.length) { showHint('Nothing to undo', 1200); return; }
  load(undoStack.pop()); scheduleSave();
});

$$('#playBar [data-starter]').forEach((b) => b.addEventListener('click', () => {
  sfx.blip(); starter = b.dataset.starter;
  $$('#playBar [data-starter]').forEach((x) => x.classList.toggle('on', x === b));
  showHint(`${b.textContent.trim().replace(/\s+/, ' ')}: now tap a domino!`, 2000);
}));
$$('#playBar [data-speed]').forEach((b) => b.addEventListener('click', () => {
  sfx.blip(); speed = parseFloat(b.dataset.speed);
  $$('#playBar [data-speed]').forEach((x) => x.classList.toggle('on', x === b));
}));
$('#followBtn').addEventListener('click', (e) => { follow = !follow; e.currentTarget.classList.toggle('on', follow); sfx.blip(); });
$('#resetBtn').addEventListener('click', () => { recording = []; startRewind(() => showHint('All standing again! ⬆️', 2000)); });
$('#actionBtn').addEventListener('click', () => { sfx.blip(); engageDirector(); });
$('#replayBtn').addEventListener('click', () => replay());
$('#finReplay').addEventListener('click', () => replay());
$('#finBuild').addEventListener('click', () => setMode('build'));

$('#soundBtn').addEventListener('click', (e) => { sfx.unlock(); sfx.setMuted(!sfx.muted); e.currentTarget.textContent = sfx.muted ? '🔇' : '🔊'; });
$('#menuBtn').addEventListener('click', () => { if (practice) { coach.exit(); return; } openSheet('#menuSheet'); });
$('#helpBtn').addEventListener('click', () => { closeSheets(); openSheet('#helpSheet'); });
// 🆕 New build (☰ menu and the 🎉 finish screen): asks first, can save to 💾 My builds, then clears the
// dominoes and removes the autosave, so Domino Rally no longer shows under "Keep playing" on the home page.
function askNewBuild() {
  if (practice) return;
  hideFinish(); closeSheets();
  if (!pieces.size) { setMode('build'); showHint('Tap the ground to put down a domino! ☝️', 3000); return; }
  $('#newText').textContent = `This clears all ${pieces.size} dominoes so you can start fresh.`;
  openSheet('#newSheet');
}
function newBuild() {
  snapshot(); pieces.clear(); endId = null; currentSlot = null; resetSimState(); rebuildInstances();
  clearTimeout(saveTimer); try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } nowChanged();
  closeSheets(); setMode('build');
  showHint('Fresh start! Tap to build ✨ (↩️ Undo brings it back)', 3000);
}
$('#clearBtn').addEventListener('click', () => { sfx.blip(); askNewBuild(); });
$('#finNew').addEventListener('click', () => { sfx.blip(); askNewBuild(); });
$('#newClearBtn').addEventListener('click', () => newBuild());
$('#newSaveBtn').addEventListener('click', async () => { if (await saveBuild(currentSlot ? false : true)) newBuild(); });
$('#exampleBtn').addEventListener('click', () => { closeSheets(); currentSlot = null; buildExample(); });

// camera buttons
$('#rotL').addEventListener('click', () => { userMovedCamera(); camAnim.yaw += 0.5; });
$('#rotR').addEventListener('click', () => { userMovedCamera(); camAnim.yaw -= 0.5; });
$('#zoomIn').addEventListener('click', () => { userMovedCamera(); camAnim.zoom *= 0.75; });
$('#zoomOut').addEventListener('click', () => { userMovedCamera(); camAnim.zoom *= 1.33; });
const VIEWS = [0.85, 1.45, 0.38];
let viewIdx = 0;
$('#viewBtn').addEventListener('click', () => {
  // during the show this button means "take me back to the action"
  if (mode === 'play' && showRunning()) { if (!follow) $('#followBtn').click(); engageDirector(); showHint('Best seat for the show 🎬', 1500); return; }
  viewIdx = (viewIdx + 1) % VIEWS.length; camAnim.pitch = VIEWS[viewIdx]; showHint(['Normal view 🎥', 'Top view (great for drawing!) 🗺️', 'Low view (watch them fall!) 👀'][viewIdx], 1600); });
const camAnim = { yaw: 0, zoom: 1, pitch: null };

// ---- 📍 find button: jump the camera back to where you are building (Build),
// or to the first domino to knock over (Play). Repeated taps in Play cycle runs.
let camFly = null, findIdx = -1;
function flyTo(x, z, dist = 15, pitch = 0.85) { camFly = { tx: x, tz: z, dist, pitch }; camAnim.pitch = null; }
// turn to look along a run (from behind and a bit to one side), choosing the side
// closer to where the camera already is so it never spins all the way round
function faceAlong(yaw) {
  const a = yaw - Math.PI + 0.55, b = yaw - Math.PI - 0.55;
  const da = angDiff(cam.yaw, a), db = angDiff(cam.yaw, b);
  camAnim.yaw = Math.abs(da) < Math.abs(db) ? da : db;
}
function lastDomino() {
  let best = null;
  for (const p of pieces.values()) if (p.type === 'domino' && (!best || p.id > best.id)) best = p;
  return best;
}
function startDominoes() {
  return roots.map((m) => pieces.get(m.userData.id)).filter((p) => p && !p._st);
}
function onScreen(x, y, z) {
  vA.set(x, y, z).project(camera);
  return Math.abs(vA.x) < 0.85 && Math.abs(vA.y) < 0.8 && vA.z < 1;
}
function findSpot(auto = false) {
  if (mode === 'build') {
    let end = getEnd();
    if (!end) { end = lastDomino(); if (!end) { if (!auto) showHint('Tap the ground to start building! ☝️', 2000); return; } setEnd(end.id); }
    const s = nextSpot(end);
    const [fx, fz] = fwdOf(s.yaw);
    // look down more steeply past tall tricks (towers, pyramids, props) so they don't hide the ring
    const tall = end.type !== 'domino' && end.type !== 'block';
    flyTo(s.x + fx * 1.5, s.z + fz * 1.5, Math.min(Math.max(cam.dist, 10), 16), tall ? 1.2 : 0.95);
    faceAlong(s.yaw);
    if (!auto) showHint('Here\'s where you left off! 📍', 1600);
    return;
  }
  if (showRunning()) { if (!follow) $('#followBtn').click(); engageDirector(); showHint('Best seat for the show 🎬', 1500); return; }
  const starts = startDominoes();
  if (!starts.length) {
    if (!auto) showHint(pieces.size ? 'Tap ⬆️ Stand up to set them up again!' : 'Build some dominoes first! 🔨', 2200);
    return;
  }
  if (auto && starts.some((p) => onScreen(p.x, p.y + 0.5, p.z))) return;
  findIdx = (findIdx + 1) % starts.length;
  const p = starts[findIdx];
  const [fx, fz] = fwdOf(p.yaw);
  // center the view just past the first domino, so the start of the run is in view
  flyTo(p.x + fx * 3, p.z + fz * 3, 13, 0.8);
  faceAlong(p.yaw);
  showHint(starts.length > 1 ? `Start ${findIdx + 1} of ${starts.length}: tap it! 👇` : 'Here\'s the first domino. Tap it! 👇', 2200);
}
function refreshFindBtn() {
  $('#findIcon').textContent = mode === 'build' ? '📍' : '🎯';
  $('#findLbl').textContent = mode === 'build' ? 'Back' : 'Start';
  $('#findBtn').title = mode === 'build' ? 'Go to where you\'re building (F)' : 'Go to the first domino (F)';
}
$('#findBtn').addEventListener('click', () => { sfx.unlock(); sfx.blip(); findSpot(); });

// keyboard, for computers: arrows/WASD slide, Q/E turn, +/- zoom, F find
const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'f' || k === 'home') { findSpot(); e.preventDefault(); return; }
  if (k === 'q') { userMovedCamera(); camAnim.yaw += 0.4; return; }
  if (k === 'e') { userMovedCamera(); camAnim.yaw -= 0.4; return; }
  if (k === '+' || k === '=') { userMovedCamera(); camAnim.zoom *= 0.8; return; }
  if (k === '-' || k === '_') { userMovedCamera(); camAnim.zoom *= 1.25; return; }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) { keys.add(k); camFly = null; userMovedCamera(); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
function keyPan(dt) {
  if (!keys.size) return;
  const sp = 900 * dt;
  let dx = 0, dy = 0;
  if (keys.has('arrowleft') || keys.has('a')) dx += sp;
  if (keys.has('arrowright') || keys.has('d')) dx -= sp;
  if (keys.has('arrowup') || keys.has('w')) dy += sp;
  if (keys.has('arrowdown') || keys.has('s')) dy -= sp;
  panBy(dx, dy);
}

// sheets
function openSheet(sel) { $(sel).classList.add('open'); }
function closeSheets() { $$('.sheetWrap').forEach((s) => s.classList.remove('open')); }
$$('.sheetWrap').forEach((w) => w.addEventListener('click', (e) => { if (e.target === w || e.target.hasAttribute('data-close')) closeSheets(); }));

// stunt cards
$('#stuntCards').innerHTML = STUNTS.map((s) => `<button class="card" data-stunt="${s.id}">${s.icon}<small>${s.name}</small></button>`).join('');
$$('#stuntCards .card').forEach((c) => c.addEventListener('click', () => {
  sfx.blip(); stuntKind = c.dataset.stunt; closeSheets(); setTool('stunt');
  $$('#stuntCards .card').forEach((x) => x.classList.toggle('on', x === c));
}));

// colors
let mixing = null;
function refreshSwatch() {
  $('#swatch').style.background = patternCSS(colorMode);
  $$('#solidGrid .sw').forEach((s) => s.classList.toggle('on', colorMode.type === 'solid' && colorMode.colors[0] === s.dataset.c));
  $$('#patGrid .pat').forEach((s, i) => s.classList.toggle('on', JSON.stringify(PATTERNS[i].colors || PATTERNS[i].type) === JSON.stringify(colorMode.colors || colorMode.type) && colorMode.type !== 'solid'));
}
$('#solidGrid').innerHTML = SOLIDS.map((c) => `<button class="sw" data-c="${c}" style="background:${c}"></button>`).join('');
$$('#solidGrid .sw').forEach((s) => s.addEventListener('click', () => {
  sfx.blip();
  if (mixing) { if (mixing.length < 6) mixing.push(s.dataset.c); renderMix(); return; }
  colorMode = { type: 'solid', colors: [s.dataset.c] }; refreshSwatch(); scheduleSave();
}));
$('#patGrid').innerHTML = PATTERNS.map((p) => `<button class="pat" style="background:${patternCSS(p)}">${p.name}</button>`).join('');
$$('#patGrid .pat').forEach((s, i) => s.addEventListener('click', () => {
  sfx.blip(); const p = PATTERNS[i]; colorMode = p.colors ? { type: p.type, colors: p.colors.slice() } : { type: p.type }; colorCounter = 0; refreshSwatch(); scheduleSave();
}));
function renderMix() {
  $('#mixChips').innerHTML = mixing ? (mixing.length ? mixing.map((c) => `<span style="background:${c}"></span>`).join('') : '<b style="opacity:.6">Tap the colors above in order…</b>') : '';
  $('#mixUse').style.display = mixing && mixing.length ? '' : 'none';
  $('#mixBtn').textContent = mixing ? '✖ Cancel' : '🧪 Mix';
}
$('#mixBtn').addEventListener('click', () => { sfx.blip(); mixing = mixing ? null : []; renderMix(); });
$('#mixUse').addEventListener('click', () => { sfx.blip(); colorMode = { type: 'seq', colors: mixing.slice() }; colorCounter = 0; mixing = null; renderMix(); refreshSwatch(); scheduleSave(); });
$('#colorBtn').addEventListener('click', () => { sfx.unlock(); sfx.blip(); openSheet('#colorSheet'); });

function showFinish() {
  finishShown = true;
  const n = updateCount();
  $('#finishSub').textContent = `${Math.min(fallen, n)} dominoes fell down!`;
  if (!practice) $('#finish').classList.add('open');   // 🎓 in practice the coach has the buttons
  sfx.cheer();
  for (let i = 0; i < 4; i++) confettiBurst(cam.tx + (Math.random() - 0.5) * 6, 2, cam.tz + (Math.random() - 0.5) * 6, 110, { up: 10 });
}
function hideFinish() { $('#finish').classList.remove('open'); }

// ---------------------------------------------------------------- photos & saved builds
function frameAll() {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pieces.values()) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  if (minX === Infinity) return;
  cam.tx = (minX + maxX) / 2; cam.tz = (minZ + maxZ) / 2; cam.dist = Math.max(maxX - minX, maxZ - minZ) * 1.05 + 6;
}
// render one clean frame (no arrows) and grab it as a JPEG
function capture(maxW = 0, frame = false, q = 0.92) {
  const saved = { ...cam };
  if (frame) { frameAll(); cam.pitch = 0.95; }
  placeCamera();
  const showEnd = endMarker.visible;
  endMarker.visible = false; markerGroup.visible = false;
  renderer.render(scene, camera);
  let url;
  if (maxW) {
    const c = document.createElement('canvas');
    c.width = maxW; c.height = Math.round(canvas.height * (maxW / canvas.width));
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    url = c.toDataURL('image/jpeg', q);
  } else url = canvas.toDataURL('image/jpeg', q);
  Object.assign(cam, saved); placeCamera();
  endMarker.visible = showEnd; markerGroup.visible = true;
  return url;
}
function dataUrlToBlob(u) {
  const [head, b64] = u.split(',');
  const bin = atob(b64), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: head.slice(5, head.indexOf(';')) });
}
// a Claude artifact page saves files through its "downloads" capability; null anywhere else
function claudeUse(name) {
  if (!window.claude || typeof window.claude.use !== 'function') return Promise.resolve(null);
  return Promise.race([Promise.resolve(window.claude.use(name)).catch(() => null), new Promise((r) => setTimeout(() => r(null), 3000))]);
}
const downloadsP = claudeUse('downloads');

let lastPhoto = null;
function takePhoto() {
  lastPhoto = capture(0, false, 0.92);
  sfx.shutter();
  const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  $('#photoImg').src = lastPhoto;
  hideFinish();
  openSheet('#photoSheet');
}
async function savePhoto() {
  if (!lastPhoto) return;
  const blob = dataUrlToBlob(lastPhoto);
  const d = new Date();
  const name = `domino-rally-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}-${d.getHours()}${String(d.getMinutes()).padStart(2, '0')}.jpg`;
  // iPad Safari: the share sheet has "Save Image", which puts it in Photos
  try {
    const file = new File([blob], name, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const dl = await downloadsP;
  if (dl) {
    try { await dl.save({ filename: name, data: blob }); showHint('Saved! 📸', 2000); return; }
    catch (e) { if (e && e.code === 'declined') return; }
  }
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { /* not allowed here */ }
  showHint('Tip: press and hold the picture to save it 📸', 3500);
}

// saved builds live in IndexedDB on this iPad (they can be big, with pictures)
const store = (() => {
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('dominoRally', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('builds', { keyPath: 'id' });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  }));
  const tx = async (m, fn) => {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction('builds', m), r = fn(t.objectStore('builds'));
      t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error);
    });
  };
  return { all: () => tx('readonly', (s) => s.getAll()), put: (b) => tx('readwrite', (s) => s.put(b)), del: (id) => tx('readwrite', (s) => s.delete(id)) };
})();
let currentSlot = null;
async function renderBuilds() {
  const grid = $('#buildsGrid');
  let list;
  try { list = await store.all(); } catch (e) { grid.innerHTML = '<p class="empty">Saving builds is not available in this browser.</p>'; return; }
  list.sort((a, b) => b.t - a.t);
  $('#saveNewBtn').style.display = currentSlot && list.some((b) => b.id === currentSlot) ? '' : 'none';
  grid.innerHTML = list.length ? list.map((b) => `
    <div class="bcard${b.id === currentSlot ? ' on' : ''}" data-id="${b.id}">
      ${b.thumb ? `<img src="${b.thumb}" alt="">` : '<div class="noimg">🁫</div>'}
      <div class="bname">${b.id === currentSlot ? '⭐ ' : ''}${b.name.replace(/[<>&"]/g, '')}</div>
      <div class="bmeta">${b.count} dominoes</div>
      <button class="bdel" data-del="${b.id}" aria-label="Delete">🗑️</button>
    </div>`).join('') : '<p class="empty">No saved builds yet. Tap 💾 Save to keep this one!</p>';
  for (const c of $$('#buildsGrid .bcard')) c.addEventListener('click', (e) => {
    if (e.target.closest('.bdel')) return;
    const b = list.find((x) => x.id === c.dataset.id); if (!b) return;
    sfx.blip(); snapshot(); load(b.data); currentSlot = b.id;
    closeSheets(); setMode('build'); frameAll(); scheduleSave();
    showHint(`Opened ${b.name} ✨ (↩️ Undo goes back)`, 2600);
  });
  for (const d of $$('#buildsGrid .bdel')) d.addEventListener('click', async () => {
    if (!d.dataset.armed) { d.dataset.armed = '1'; d.textContent = 'Sure?'; d.classList.add('armed'); return; }
    const b = list.find((x) => x.id === d.dataset.del);
    await store.del(d.dataset.del).catch(() => {});
    if (currentSlot === d.dataset.del) currentSlot = null;
    if (b?.owner) { gone.add({ id: b.id, owner: b.owner, t: Math.max(Date.now(), b.t) }); syncBuilds(); }
    renderBuilds();
  });
}
async function saveBuild(asNew) {
  if (!pieces.size) { showHint('Build something first! 🔨', 2000); return; }
  let list = [];
  try { list = await store.all(); } catch (e) { showHint('Saving is not available in this browser 😕', 2500); return; }
  const found = !asNew && list.find((b) => b.id === currentSlot), old = found && (!found.owner || !me() || found.owner === me()) ? found : null;   // never over someone else's
  const nums = list.map((b) => +(/(\d+)$/.exec(b.name) || [0, 0])[1]);
  const rec = {
    id: old ? old.id : 'b' + Date.now(),
    name: old ? old.name : `Build ${Math.max(0, ...nums) + 1}`,
    t: Math.max(Date.now(), old ? old.t + 1 : 0), count: dominoMesh.count, thumb: capture(360, true, 0.75), data: serialize(),
    ...(me() || old?.owner ? { owner: me() || old.owner } : {}),
  };
  try { await store.put(rec); } catch (e) { showHint('Could not save 😕', 2000); return; }
  currentSlot = rec.id; sfx.blip();
  showHint(`Saved: ${rec.name} 💾`, 2200);
  renderBuilds(); syncBuilds();
  return true;
}

// ---------------------------------------------------------------- ☁️ builds on the account (cloud.js)
// The device's copy always comes first; signed in, My builds and the build being worked on are matched with the account.
const NOW_KEY = 'dominoRally.now', GONE_KEY = 'dominoRally.gone';   // whose the current build is and which version; builds deleted here but not on the account yet
const getJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const setJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };
const gone = {
  all: () => getJSON(GONE_KEY, []), add: (g) => setJSON(GONE_KEY, [...gone.all(), g].slice(-100)),
  drop: (g) => setJSON(GONE_KEY, gone.all().filter((x) => x.id !== g.id || x.owner !== g.owner)),
};
let acct = null, cloudState = 'off', syncing = null, again = false, nowTimer = 0, edits = 0;   // cloudState: off | busy | ok | full | wait
function me() { return acct?.account.user?.id || null; }
const cloud = makeCloud({ store, gone, call: async (fn, args) => { const { data, error } = await acct.sb.rpc(fn, args); if (error) throw new Error(error.message); return data; } });
function showCloud() {
  const el = $('#cloudLine'); if (!el) return;
  const on = me(); $('#cloudBtn').style.display = on ? 'none' : '';
  el.textContent = !on ? '' : { busy: '☁️ Saving to your account…', ok: `☁️ Saved on ${acct.account.user.name}'s account`, full: '😕 Your account is full. Delete a build to save more. New ones stay on this device.', wait: '💾 Saved on this device. It goes to your account when you\'re online.' }[cloudState] || '';
}
async function syncBuilds() {
  if (!me()) { showCloud(); return null; }
  if (syncing) { again = true; return syncing; }
  cloudState = 'busy'; showCloud();
  syncing = (async () => {
    let out = null;
    try {
      do { again = false; out = await cloud.sync(me()); } while (again && me());
      cloudState = out.full ? 'full' : out.failed ? 'wait' : 'ok';
      if (out.changed && $('#buildsSheet').classList.contains('open')) renderBuilds();
    } catch (e) { console.warn('builds', e); cloudState = 'wait'; }
    syncing = null; showCloud(); return out;
  })();
  return syncing;
}
function nowChanged() {
  if (practice) return;
  edits++; setJSON(NOW_KEY, { ...getJSON(NOW_KEY, {}), dirty: edits + 1 });
  clearTimeout(nowTimer); nowTimer = setTimeout(pushNow, 15000);
}
async function pushNow() {
  clearTimeout(nowTimer);
  const m = getJSON(NOW_KEY, {}); if (!me() || !m.dirty || practice || !nowReady) return;
  const owner = me(), t = Math.max(Date.now(), (m.t || 0) + 1);
  try {
    if (pieces.size) await cloud.save({ id: NOW, name: '', t, count: dominoMesh.count, thumb: '', data: serialize() }); else await cloud.remove(NOW, t);
    setJSON(NOW_KEY, { owner, t, dirty: getJSON(NOW_KEY, {}).dirty === m.dirty ? 0 : edits + 1 });
  } catch (e) { console.warn('build', e); if (!/full|bad build/.test(e.message)) nowTimer = setTimeout(pushNow, 60000); }
}
// Keep a build in 💾 My builds, so choosing one never throws the other away.
async function keepBuild(data, count, owner) {
  const list = await store.all(), nums = list.map((b) => +(/(\d+)$/.exec(b.name) || [0, 0])[1]);
  await store.put({ id: 'b' + Date.now(), name: `Build ${Math.max(0, ...nums) + 1}`, t: Date.now(), count, thumb: '', data, owner });
}
let nowReady = false;
async function matchNow(list) {
  const id = me(), m = getJSON(NOW_KEY, {}), r = list.find((x) => x.id === NOW && !x.gone), same = m.owner === id;
  if (!r) { if (pieces.size && (!m.owner || same)) setJSON(NOW_KEY, { ...m, dirty: m.dirty || edits + 1 }); else if (!same) setJSON(NOW_KEY, { owner: id, t: 0, dirty: m.dirty && edits ? m.dirty : 0 }); nowReady = true; return pushNow(); }
  if (same && m.t >= r.t) { if (!pieces.size) setJSON(NOW_KEY, { ...m, dirty: m.dirty || edits + 1 }); nowReady = true; return pushNow(); }   // cleared here (or with ✖ on the home page)
  const b = await cloud.get(NOW); if (!b || me() !== id) return undefined;
  if (practice) { await keepBuild(b.data, b.count, id); } else if (pieces.size && serialize() === b.data) { setJSON(NOW_KEY, { owner: id, t: r.t, dirty: 0 }); nowReady = true; return undefined; } else if (!pieces.size || (m.owner && !m.dirty && !edits)) {
    load(b.data); currentSlot = null; frameAll(); updateCount(); try { localStorage.setItem(SAVE_KEY, b.data); } catch (e) { /* storage full */ }
    setJSON(NOW_KEY, { owner: id, t: r.t, dirty: 0 }); nowReady = true; showHint('Here\'s the build from your account ☁️', 3000); return undefined;
  } else await keepBuild(b.data, b.count, id);
  setJSON(NOW_KEY, { owner: id, t: r.t, dirty: edits + 1 }); nowReady = true;
  showHint('Other build kept: 💾 My builds', 4000); await pushNow(); return syncBuilds();
}
async function connect() {
  acct = await accounts(); showCloud(); if (!me()) return;
  const out = await syncBuilds(); if (!out) return;
  try { await matchNow(out.list); } catch (e) { console.warn('build', e); }
}
$('#cloudBtn').addEventListener('click', async () => { sfx.blip(); if (await openSignIn('Your builds will be saved on your account, so you can open them on any device.')) { await connect(); renderBuilds(); } });
addEventListener('online', () => { if (me()) connect(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pushNow(); });
$('#photoBtn').addEventListener('click', () => { sfx.unlock(); takePhoto(); });
$('#menuPhotoBtn').addEventListener('click', () => { closeSheets(); takePhoto(); });
$('#finPhoto').addEventListener('click', () => takePhoto());
$('#photoSave').addEventListener('click', () => savePhoto());
$('#buildsBtn').addEventListener('click', () => { closeSheets(); openSheet('#buildsSheet'); renderBuilds(); showCloud(); if (me()) syncBuilds(); });
$('#saveBtn').addEventListener('click', () => saveBuild(false));
$('#saveNewBtn').addEventListener('click', () => saveBuild(true));

// ---------------------------------------------------------------- grown-up settings (hidden behind press-and-hold)
function setReal(on) {
  realMode = on;
  $('#realBadge').classList.toggle('hidden', !on);
  $('#realToggle').textContent = on ? '✅ On' : 'Off';
  $('#realToggle').classList.toggle('go', on);
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ realMode })); } catch (e) { /* ignore */ }
  for (const p of pieces.values()) p._rn = null;
}
{
  const b = $('#grownBtn');
  let t = 0;
  const cancel = () => { clearTimeout(t); b.classList.remove('holding'); };
  b.addEventListener('pointerdown', () => {
    b.classList.add('holding');
    t = setTimeout(() => { cancel(); closeSheets(); openSheet('#grownSheet'); sfx.blip(); }, 1600);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, cancel));
  b.addEventListener('click', () => { if (!$('#grownSheet').classList.contains('open')) showHint('Grown-ups: press and hold ⚙️', 1800); });
}
$('#realToggle').addEventListener('click', () => { sfx.blip(); setReal(!realMode); });
$('#realBadge').addEventListener('click', () => showHint('Real physics is on. A grown-up can turn it off in ☰ → ⚙️', 3000));
try { const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); if (st.realMode) setReal(true); } catch (e) { /* ignore */ }

// ---------------------------------------------------------------- example build
function buildExample() {
  snapshot();
  const keepReal = realMode; realMode = false;
  pieces.clear(); endId = null; resetSimState(); rebuildInstances();
  suppressSnap = true;
  const keep = colorMode; colorMode = { type: 'rainbow' }; colorCounter = 0;
  // go n dominoes, gently turning by `turn` radians
  const go = (n, turn = 0) => { const e = exitOf(getEnd()); const y = e.yaw + turn; placeRow(n, e.x + Math.sin(y) * 80, e.z + Math.cos(y) * 80); };
  setEnd(addDomino(-16, 0, 4, HALF_PI, null).id);
  go(12); go(10, -1.1);
  placeStunt('stairs');
  go(6, 0.5); placeStunt('ring'); go(8, 0.9);
  placeStunt('split');
  const [a, b] = lastSplitEnds;
  setEnd(a.id); go(5); placeStunt('tower'); go(6); placeStunt('popper');
  setEnd(b.id); go(5); placeStunt('fan'); go(3); placeStunt('pyramid');
  suppressSnap = false;
  colorMode = keep; refreshSwatch();
  realMode = keepReal;
  frameAll();
  cam.yaw = 0.35; cam.pitch = 0.95;
  updateCount(); scheduleSave();
  showHint('Here is an example! Press ▶️ Play to knock it down', 4000);
}

// ---------------------------------------------------------------- main loop
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// older iPads: if frames get slow, quietly drop to lighter settings
const perf = { t0: 0, frames: 0, level: 0 };
function checkSpeed(now) {
  perf.frames++;
  if (!perf.t0 || document.hidden) { perf.t0 = now; perf.frames = 0; return; }
  if (now - perf.t0 < 3000) return;
  const fps = (perf.frames * 1000) / (now - perf.t0);
  perf.t0 = now; perf.frames = 0;
  if (fps > 42 || perf.level >= 3) return;
  perf.level++;
  if (perf.level === 1) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  else if (perf.level === 2) { sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  else renderer.setPixelRatio(1);
  resize();
}

let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  checkSpeed(now);
  if (needRebuild) { needRebuild = false; rebuildInstances(); }

  // pop-in animation for new pieces
  for (let i = spawning.length - 1; i >= 0; i--) {
    const p = spawning[i];
    const u = (now - p._spawnT) / 200;
    if (u < 0) continue;
    if (!p._ticked) { p._ticked = true; if (p.type === 'domino') sfx.tick(); }
    const s = u >= 1 ? 1 : 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);
    if (pieces.has(p.id)) setPieceMatrix(p, Math.max(0.001, s));
    if (u >= 1) { spawning.splice(i, 1); delete p._spawnT; delete p._ticked; }
  }

  if (rewind) updateRewind(rdt);
  else if (mode === 'play') {
    let dt = rdt * speed;
    while (dt > 1e-6) { const h = Math.min(STEP, dt); stepSim(h); dt -= h; }
    if (active.size || events.length || starters.length) { quietSince = now; if (fallen) updateCount(); }
    else if (playedOnce && !finishShown && fallen > 0 && now - quietSince > 900) { playedOnce = false; $('#actionBtn').classList.remove('open'); showFinish(); }
  }
  updateConfetti(rdt);
  updateCamera(rdt, now);
  updateMarkers(now);

  if (matrixDirty) { dominoMesh.instanceMatrix.needsUpdate = true; matrixDirty = false; dominoMesh.boundingSphere = null; }
  renderer.render(scene, camera);
}

function updateCamera(dt, now) {
  if (camFly) {
    const k = Math.min(1, dt * 4.5);
    cam.tx += (camFly.tx - cam.tx) * k; cam.tz += (camFly.tz - cam.tz) * k;
    cam.dist += (camFly.dist - cam.dist) * k; cam.pitch += (camFly.pitch - cam.pitch) * k;
    if (Math.hypot(camFly.tx - cam.tx, camFly.tz - cam.tz) < 0.02 && Math.abs(camFly.dist - cam.dist) < 0.05) camFly = null;
  }
  // smooth button-driven moves
  if (Math.abs(camAnim.yaw) > 0.001) { const s = camAnim.yaw * Math.min(1, dt * 8); cam.yaw += s; camAnim.yaw -= s; }
  if (Math.abs(camAnim.zoom - 1) > 0.001) { const f = Math.pow(camAnim.zoom, Math.min(1, dt * 8)); cam.dist = clamp(cam.dist * f, 4, 140); camAnim.zoom /= f; }
  if (camAnim.pitch !== null) { cam.pitch += (camAnim.pitch - cam.pitch) * Math.min(1, dt * 6); if (Math.abs(camAnim.pitch - cam.pitch) < 0.002) camAnim.pitch = null; }
  keyPan(dt);
  if (mode === 'play' && follow && !director.paused && !rewind) directCamera(dt);
  placeCamera();
}

// ---- the director: during the show the camera finds a good seat by itself.
// It sits behind and to one side of the falling wave, looking across it,
// and zooms out when the wave splits into several fronts.
const director = { paused: false, pick: true, side: 1, dir: null };
const showRunning = () => active.size > 0 || starters.length > 0 || events.length > 0;
function engageDirector() {
  director.paused = false; director.pick = true; director.dir = null;
  $('#actionBtn').classList.remove('open');
}
function userMovedCamera() {
  if (mode !== 'play' || !follow || !showRunning()) return;
  director.paused = true;
  $('#actionBtn').classList.add('open');
}
function directCamera(dt) {
  let sx = 0, sz = 0, fx = 0, fz = 0, n = 0;
  const pts = [];
  for (const id of active) {
    const p = pieces.get(id); if (!p) continue;
    if (p.type === 'domino' && p._st !== 1 && !(p._tf > simTime - 0.4)) continue; // only what is falling right now
    const [a, b] = fwdOf(p.yaw);
    sx += p.x; sz += p.z; fx += a; fz += b; pts.push(p);
    if (++n >= 80) break;
  }
  if (!n) for (const st of starters) { const [a, b] = fwdOf(st.p.yaw); sx += st.p.x; sz += st.p.z; fx += a; fz += b; n++; }
  if (!n) return;
  const cx = sx / n, cz = sz / n;
  let spread = 0;
  for (const p of pts) spread = Math.max(spread, Math.hypot(p.x - cx, p.z - cz));
  const fl = Math.hypot(fx, fz);
  if (fl > 0.01) {
    fx /= fl; fz /= fl;
    if (!director.dir) director.dir = { x: fx, z: fz };
    else {
      const k = Math.min(1, dt * 1.2), d = director.dir;
      d.x += (fx - d.x) * k; d.z += (fz - d.z) * k;
      const l = Math.hypot(d.x, d.z) || 1; d.x /= l; d.z /= l;
    }
  }
  const d = director.dir; if (!d) return;
  const yawFor = (side) => Math.atan2(-d.x * 0.5 + side * d.z * 0.87, -d.z * 0.5 - side * d.x * 0.87);
  if (director.pick) {
    director.pick = false;
    director.side = Math.abs(angDiff(cam.yaw, yawFor(1))) <= Math.abs(angDiff(cam.yaw, yawFor(-1))) ? 1 : -1;
  }
  const k = Math.min(1, dt * 1.3);
  cam.yaw += angDiff(cam.yaw, yawFor(director.side)) * k;
  cam.pitch += (0.6 - cam.pitch) * k;
  cam.dist += (clamp(10 + spread * 1.3, 10, 45) - cam.dist) * Math.min(1, dt * 0.9);
  const kt = Math.min(1, dt * 2.5);
  cam.tx += (cx + d.x * 1.2 - cam.tx) * kt; cam.tz += (cz + d.z * 1.2 - cam.tz) * kt;
}

function placeCamera() {
  const cp = Math.cos(cam.pitch);
  camera.position.set(cam.tx + Math.sin(cam.yaw) * cp * cam.dist, Math.sin(cam.pitch) * cam.dist, cam.tz + Math.cos(cam.yaw) * cp * cam.dist);
  camera.lookAt(cam.tx, 0, cam.tz);
  // keep the shadow sharp around what you are looking at
  const span = clamp(cam.dist * 0.9, 10, 80);
  sun.position.set(cam.tx + 12, 30, cam.tz + 8);
  sun.target.position.set(cam.tx, 0, cam.tz);
  const sc = sun.shadow.camera;
  if (sc.right !== span) { sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = 90; sc.updateProjectionMatrix(); }
}

function updateMarkers(now) {
  const end = getEnd();
  endMarker.visible = mode === 'build' && !!end && !rewind;
  if (endMarker.visible) {
    const s = nextSpot(end);
    endMarker.position.set(s.x, s.y + 0.02, s.z);
    endMarker.rotation.y = s.yaw;
    const k = 1 + 0.15 * Math.sin(now / 180);
    endMarker.scale.set(k, 1, k);
  }
  for (const m of roots) {
    const p = pieces.get(m.userData.id);
    m.visible = !!p && !p._st && !rewind;
    if (p) m.position.set(p.x, p.y + H + 0.55 + 0.15 * Math.sin(now / 200), p.z);
  }
}


// ---------------------------------------------------------------- 🎓 learn to play
// A coached first build on an empty floor: put down a few dominoes one at a time, add 5 at once, switch to Play
// and knock them down. Your own build is put away first and comes back afterwards (nothing is saved meanwhile).
let practice = null;   // { saved: your build (serialized), undo: your undo steps, intro, timer }
const coach = new window.JGCoach({ name: '🁫 Domino Rally', avoid: '#buildBar, #playBar, #modeSwitch', onExit: () => endPractice() });
const lspot = document.createElement('div');
lspot.id = 'lspot'; lspot.style.cssText = 'position:fixed;pointer-events:none;width:120px;height:120px;left:-999px;top:-999px';
document.body.appendChild(lspot);
function spotAt(x, y, z, size = 120) {
  vA.set(x, y, z).project(camera);
  const r = canvas.getBoundingClientRect();
  Object.assign(lspot.style, { width: size + 'px', height: size + 'px', left: `${r.left + (vA.x + 1) / 2 * r.width - size / 2}px`, top: `${r.top + (1 - vA.y) / 2 * r.height - size / 2}px` });
}
function startPractice() {
  closeSheets(); hideFinish();
  if (!practice) practice = { saved: serialize(), undo: undoStack.splice(0) };
  practice.intro = 0;
  clearTimeout(saveTimer);
  setMode('build');
  pieces.clear(); endId = null; nextId = 1; resetSimState(); rebuildInstances(); updateCount();
  setTool('one');
  cam.tx = 0; cam.tz = 0; cam.dist = 14; camFly = null;
  clearInterval(practice.timer);
  practice.timer = setInterval(() => { if (practice) coach.show(practiceTip()); }, 250);
  coach.show(practiceTip());
}
function endPractice() {
  if (!practice) return;
  const p = practice; practice = null;
  clearInterval(p.timer); coach.close();
  hideFinish(); setMode('build');
  load(p.saved); undoStack.splice(0, undoStack.length, ...p.undo); updateCount();
  let n = 0, sx = 0, sz = 0;
  for (const q of pieces.values()) { sx += q.x; sz += q.z; n++; }
  if (n) { cam.tx = sx / n; cam.tz = sz / n; }
  showHint(n ? 'Your build is back! 🔨' : 'Tap the ground to put down a domino! ☝️', 3000);
}
const dominoCount = () => [...pieces.values()].filter((q) => q.type === 'domino').length;
function practiceTip() {
  const n = dominoCount();
  if (practice.intro === 0) return { title: '🁫 Welcome to Domino Rally!', step: '1/1', body: '<p>Build a long line of dominoes, then knock them down and watch them fall! 🎉</p><p>Don’t worry: here, your dominoes <b>always</b> fall the right way.</p>', next: () => { practice.intro = 1; coach.show(practiceTip()); } };
  if (finishShown && mode === 'play') return { title: '🎉 They all fell!', where: 'top',
    body: '<p>That’s it! Build, then knock them down. Tap 🔁 <b>Replay</b> to watch it again.</p><p>Try ✏️ <b>Draw</b> to draw a line of dominoes with your finger, and ⭐ <b>Tricks</b> for stairs, bridges, spirals and more!</p>',
    buttons: [['🔨 Build my own', () => endPractice()], ['🔁 Practice again', () => startPractice()]] };
  if (mode === 'play') {
    if ([...pieces.values()].some((q) => q._st)) return { title: '👀 Watch them fall!', body: '<p>Each domino knocks over the next one…</p>' };
    const first = [...pieces.values()].find((q) => q.type === 'domino');
    if (first) spotAt(first.x, first.y + H / 2, first.z, 90);
    return { title: '👉 Knock it down!', point: '#lspot', body: '<p>The domino with the bouncing arrow is the <b>first</b> one. Tap it!</p>' };
  }
  if (n === 0) { spotAt(0, 0, 0); return { title: '☝️ Put down a domino', point: '#lspot', body: '<p>Tap the floor to put down your first domino.</p>' }; }
  const end = getEnd();
  const ahead = (k) => { if (end) { const sp = nextSpot(end); const [fx, fz] = fwdOf(sp.yaw); spotAt(sp.x + fx * k, 0, sp.z + fz * k); } };
  if (n < 4) { ahead(1.5); return { title: '☝️ Keep going!', point: '#lspot', body: `<p>The glowing <b>arrow</b> shows where the next one goes. Tap in front of it to add more.</p><p>${n} so far. Make it <b>4</b>!</p>` }; }
  if (tool !== 'five' && n < 9) return { title: '✋ Add 5 at once', point: '[data-tool="five"]', body: '<p>Tap the <b>✋ 5</b> tool to add 5 dominoes with one tap.</p>' };
  if (n < 9) { ahead(3); return { title: '✋ Now tap the floor', point: '#lspot', body: '<p>Tap where you want the line to go. Tap to the side to make it <b>curve</b>!</p>' }; }
  return { title: '▶️ Ready to play!', point: '[data-mode="play"]', body: `<p>Great line: <b>${n}</b> dominoes! Switch to <b>▶️ Play</b> to knock them down.</p>` };
}
$('#learnBtn').addEventListener('click', () => { sfx.unlock(); sfx.blip(); startPractice(); });

// ---------------------------------------------------------------- boot
const saved = (() => { try { return localStorage.getItem(SAVE_KEY); } catch (e) { return null; } })();
if (saved) {
  load(saved);
  let n = 0, sx = 0, sz = 0;
  for (const p of pieces.values()) { sx += p.x; sz += p.z; n++; }
  if (n) { cam.tx = sx / n; cam.tz = sz / n; }
  showHint(n ? 'Welcome back! Keep building 🔨' : TOOL_HINTS.one);
} else {
  refreshSwatch();
  showHint('Tap the ground to put down a domino! ☝️', 5000);
}
updateCount();
requestAnimationFrame(frame);
connect();

// handy for testing in a browser console
window.__domino = { get practice() { return practice; }, refreshRoom() { occDirty = true; }, pieces, buildExample, setMode, placeRow, placeStunt, launchStarter, setReal, saveBuild, takePhoto, store, syncBuilds, pushNow, newBuild, get cloudState() { return cloudState; }, get simTime() { return simTime; }, get fallen() { return fallen; }, cam, director, perf, findSpot, get camFly() { return camFly; }, get endId() { return endId; }, endMarker };

// works offline and from the Home Screen when served as a website
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  try { navigator.serviceWorker.register('./sw.js').catch(() => {}); } catch (e) { /* not allowed here */ }
}
