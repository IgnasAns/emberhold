#!/usr/bin/env node
/* =====================================================================
   Emberhold world audit — headless inspector for the 3D renderer.

   Loads js/renderer3d.js against an instrumented THREE stub (no WebGL,
   no browser — same idea as test/render3d.js, but the stub keeps real
   geometry/material/transform data so the scene can be audited),
   rebuilds a representative town, steps frames, then audits the world.

   Usage:
     node tools/world-audit.mjs                 full world audit
     node tools/world-audit.mjs --faces         render ONLY the character faces
     node tools/world-audit.mjs --faces --color ANSI true-color face portraits

   Options:
     --faces      audit/render only the walker (survivor) faces — the rest
                  of the world is skipped entirely
     --frames=N   simulated frames before auditing   (default 40)
     --pop=N      survivor population                (default 8)
     --sick=N     sick survivors                     (default 0)
     --radius=N   furnace heat radius                (default 3)
     --storm      blizzard active during the audit
     --night      force deep-night darkness
     --seed=N     RNG seed for deterministic audits  (default 1)
     --color      ANSI true-color output (faces mode)
     --json       machine-readable report
     --help       show this help

   Exit code: 1 when any error-level check fails, 0 otherwise.
   ===================================================================== */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---------- CLI ----------
const opt = {
  faces: false, frames: 40, pop: 8, sick: 0, radius: 3,
  storm: false, night: false, seed: 1, color: false, json: false,
};
const HELP = process.argv.includes('--help');
for (const a of process.argv.slice(2)) {
  if (a === '--help') continue;
  else if (a === '--faces') opt.faces = true;
  else if (a === '--storm') opt.storm = true;
  else if (a === '--night') opt.night = true;
  else if (a === '--color') opt.color = true;
  else if (a === '--json') opt.json = true;
  else if (a.startsWith('--frames=')) opt.frames = Math.max(1, parseInt(a.slice(9), 10) || opt.frames);
  else if (a.startsWith('--pop=')) opt.pop = Math.max(0, parseInt(a.slice(6), 10) || 0);
  else if (a.startsWith('--sick=')) opt.sick = Math.max(0, parseInt(a.slice(7), 10) || 0);
  else if (a.startsWith('--radius=')) opt.radius = Math.max(0, parseInt(a.slice(9), 10) || 0);
  else if (a.startsWith('--seed=')) opt.seed = parseInt(a.slice(7), 10) || 0;
  else { console.error(`world-audit: unknown option '${a}' (try --help)`); process.exit(2); }
}
if (HELP) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8')
    .split('\n').slice(1, 30).map(l => l.replace(/^\/\*\s?|^ \s?\*?\s?|\s?\*\/$/, '')).join('\n'));
  process.exit(0);
}

// ---------- deterministic RNG (renderer uses Math.random everywhere) ----------
let rngState = (opt.seed >>> 0) || 1;
Math.random = function mulberry32() {
  rngState |= 0; rngState = (rngState + 0x6D2B79F5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ---------- minimal math (real values, so the audit sees true transforms) ----------
class Vector2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
}
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
}
class Euler {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
// THREE-style color: rgb floats 0..1 (tile colors lerp per frame, so ints won't do)
class Color {
  constructor(hex = 0xffffff) { this.setHex(hex); }
  setHex(hex) {
    this.r = ((hex >> 16) & 255) / 255; this.g = ((hex >> 8) & 255) / 255; this.b = (hex & 255) / 255;
    return this;
  }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
  hex() {
    const c = v => Math.round(Math.min(1, Math.max(0, v)) * 255);
    return (c(this.r) << 16) | (c(this.g) << 8) | c(this.b);
  }
  getHexString() { return this.hex().toString(16).padStart(6, '0'); }
}

// affine 3x4 matrices (R = Rx*Ry*Rz, then scale columns, then translate)
function affineCompose(pos, rot, scl) {
  const cx = Math.cos(rot.x), sx = Math.sin(rot.x);
  const cy = Math.cos(rot.y), sy = Math.sin(rot.y);
  const cz = Math.cos(rot.z), sz = Math.sin(rot.z);
  const R = [
    [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz],
    [cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz],
    [-sy, sx * cy, cx * cy],
  ];
  const s = [scl.x, scl.y, scl.z];
  return R.map((row, i) => [row[0] * s[0], row[1] * s[1], row[2] * s[2], [pos.x, pos.y, pos.z][i]]);
}
function affineMul(A, B) {   // A ∘ B
  const out = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) out[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
    out[i][3] = A[i][0] * B[0][3] + A[i][1] * B[1][3] + A[i][2] * B[2][3] + A[i][3];
  }
  return out;
}
function affinePoint(m, p) {
  return {
    x: m[0][0] * p.x + m[0][1] * p.y + m[0][2] * p.z + m[0][3],
    y: m[1][0] * p.x + m[1][1] * p.y + m[1][2] * p.z + m[1][3],
    z: m[2][0] * p.x + m[2][1] * p.y + m[2][2] * p.z + m[2][3],
  };
}

// ---------- instrumented THREE stub ----------
class Object3D {
  constructor() {
    this.children = []; this.parent = null;
    this.position = new Vector3(); this.scale = new Vector3(1, 1, 1); this.rotation = new Euler();
    this.userData = {}; this.visible = true; this.castShadow = false; this.receiveShadow = false;
  }
  add(...cs) { for (const c of cs) { c.parent = this; this.children.push(c); } return this; }
  remove(...cs) { for (const c of cs) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; } return this; }
  traverse(fn) { fn(this); for (const c of [...this.children]) c.traverse ? c.traverse(fn) : fn(c); }
  lookAt(x, y, z) { this.lookAtTarget = { x, y, z }; }
  worldMatrix() {
    const chain = [];
    for (let o = this; o; o = o.parent) chain.unshift(o);
    let m = null;
    for (const o of chain) {
      const local = affineCompose(o.position, o.rotation, o.scale);
      m = m ? affineMul(m, local) : local;
    }
    return m;
  }
}
class Group extends Object3D {}
class Scene extends Object3D {
  constructor() { super(); this.background = null; this.fog = null; }
}
class Mesh extends Object3D {
  constructor(geometry, material) { super(); this.isMesh = true; this.geometry = geometry; this.material = material; }
}
class Sprite extends Object3D {
  constructor(material) { super(); this.isSprite = true; this.material = material; }
}
class Points extends Object3D {
  constructor(geometry, material) { super(); this.isPoints = true; this.geometry = geometry; this.material = material; }
}

// geometries keep their constructor params so the audit can measure everything
class BoxGeometry {
  constructor(w = 1, h = 1, d = 1) { this.type = 'box'; this.params = { w, h, d }; }
  localAABB() { const { w, h, d } = this.params; return { min: { x: -w / 2, y: -h / 2, z: -d / 2 }, max: { x: w / 2, y: h / 2, z: d / 2 } }; }
}
class SphereGeometry {
  constructor(radius = 1, ws = 32, hs = 16, phiStart = 0, phiLength = Math.PI * 2, thetaStart = 0, thetaLength = Math.PI) {
    this.type = 'sphere';
    this.params = { radius, widthSegments: ws, heightSegments: hs, phiStart, phiLength, thetaStart, thetaLength };
  }
  localAABB() { const r = this.params.radius; return { min: { x: -r, y: -r, z: -r }, max: { x: r, y: r, z: r } }; }
}
class CylinderGeometry {
  constructor(rt = 1, rb = 1, h = 1, seg = 32) { this.type = 'cylinder'; this.params = { radiusTop: rt, radiusBottom: rb, height: h, segments: seg }; }
  localAABB() { const r = Math.max(this.params.radiusTop, this.params.radiusBottom), h = this.params.height; return { min: { x: -r, y: -h / 2, z: -r }, max: { x: r, y: h / 2, z: r } }; }
}
class ConeGeometry {
  constructor(r = 1, h = 1, seg = 32) { this.type = 'cone'; this.params = { radius: r, height: h, segments: seg }; }
  localAABB() { const { radius: r, height: h } = this.params; return { min: { x: -r, y: -h / 2, z: -r }, max: { x: r, y: h / 2, z: r } }; }
}
class CircleGeometry {
  constructor(r = 1, seg = 32) { this.type = 'circle'; this.params = { radius: r, segments: seg }; }
  localAABB() { const r = this.params.radius; return { min: { x: -r, y: -r, z: 0 }, max: { x: r, y: r, z: 0 } }; }
}
class PlaneGeometry {
  constructor(w = 1, h = 1) { this.type = 'plane'; this.params = { w, h }; }
  localAABB() { const { w, h } = this.params; return { min: { x: -w / 2, y: -h / 2, z: 0 }, max: { x: w / 2, y: h / 2, z: 0 } }; }
}
class DodecahedronGeometry {
  constructor(r = 1) { this.type = 'dodecahedron'; this.params = { radius: r }; }
  localAABB() { const r = this.params.radius; return { min: { x: -r, y: -r, z: -r }, max: { x: r, y: r, z: r } }; }
}
class TorusGeometry {
  constructor(r = 1, t = 0.4, rs = 8, ts = 16) { this.type = 'torus'; this.params = { radius: r, tube: t, radialSegments: rs, tubularSegments: ts }; }
  localAABB() { const { radius: r, tube: t } = this.params; return { min: { x: -(r + t), y: -(r + t), z: -t }, max: { x: r + t, y: r + t, z: t } }; }
}
class CapsuleGeometry {
  constructor(radius = 1, length = 1, capSeg = 4, radSeg = 8) {
    this.type = 'capsule'; this.params = { radius, length, capSegments: capSeg, radialSegments: radSeg };
  }
  localAABB() { const { radius: r, length: l } = this.params; return { min: { x: -r, y: -l / 2 - r, z: -r }, max: { x: r, y: l / 2 + r, z: r } }; }
}
class BufferAttribute {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.needsUpdate = false; }
}
class BufferGeometry {
  constructor() { this.type = 'buffer'; this.attributes = {}; this.drawRange = { start: 0, count: Infinity }; }
  setAttribute(name, attr) { this.attributes[name] = attr; return this; }
  setDrawRange(start, count) { this.drawRange = { start, count }; }
  localAABB() {
    const a = this.attributes.position && this.attributes.position.array;
    if (!a) return null;
    const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (let i = 0; i < a.length; i += 3) {
      min.x = Math.min(min.x, a[i]); min.y = Math.min(min.y, a[i + 1]); min.z = Math.min(min.z, a[i + 2]);
      max.x = Math.max(max.x, a[i]); max.y = Math.max(max.y, a[i + 1]); max.z = Math.max(max.z, a[i + 2]);
    }
    return { min, max };
  }
}


class Material {
  constructor(o = {}) {
    const { color, emissive, opacity, ...rest } = o;
    Object.assign(this, rest);                       // map, side, blending, fog, size, depthWrite...
    this.color = new Color(color ?? 0xffffff);
    if (emissive !== undefined) this.emissive = new Color(emissive);
    this.opacity = opacity ?? 1;
    this.transparent = !!o.transparent;
  }
}
class MeshLambertMaterial extends Material { constructor(o) { super(o); this.kind = 'lambert'; } }
class MeshBasicMaterial extends Material { constructor(o) { super(o); this.kind = 'basic'; } }
class PointsMaterial extends Material { constructor(o) { super(o); this.kind = 'points'; } }
class SpriteMaterial extends Material { constructor(o) { super(o); this.kind = 'sprite'; } }

class HemisphereLight extends Object3D {
  constructor(sky = 0xffffff, ground = 0xffffff, intensity = 1) {
    super(); this.isLight = true; this.kind = 'hemisphere';
    this.color = new Color(sky); this.groundColor = new Color(ground); this.intensity = intensity;
  }
}
class DirectionalLight extends Object3D {
  constructor(color = 0xffffff, intensity = 1) {
    super(); this.isLight = true; this.kind = 'directional';
    this.color = new Color(color); this.intensity = intensity;
    this.shadow = { mapSize: new Vector3(), camera: {} };
  }
}
class PointLight extends Object3D {
  constructor(color = 0xffffff, intensity = 1, distance = 0, decay = 1) {
    super(); this.isLight = true; this.kind = 'point';
    this.color = new Color(color); this.intensity = intensity; this.distance = distance; this.decay = decay;
  }
}
class PerspectiveCamera extends Object3D {
  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) {
    super(); this.fov = fov; this.aspect = aspect; this.near = near; this.far = far;
  }
  updateProjectionMatrix() {}
}
class WebGLRenderer {
  constructor(o = {}) {
    this.options = o; this.shadowMap = {}; this.frames = 0; this.size = { w: 0, h: 0 }; this.outputEncoding = null;
    WebGLRenderer.registry.push(this);   // lets the audit reach the live scene
  }
  setPixelRatio(r) { this.pixelRatio = r; }
  setSize(w, h) { this.size = { w, h }; }
  render(scene, cam) { this.frames++; this.lastScene = scene; this.lastCamera = cam; }
}
WebGLRenderer.registry = [];
class Raycaster {
  constructor() { this.ray = { intersectPlane: (plane, target) => { target.x = 3.2; target.z = -1.4; return target; } }; }
  setFromCamera() {}
}
class Plane { constructor(normal, constant) { this.normal = normal; this.constant = constant; } }
class CanvasTexture { constructor(canvas) { this.image = canvas; } }
class Fog { constructor(color, near, far) { this.color = new Color(color); this.near = near; this.far = far; } }

globalThis.THREE = {
  Vector2, Vector3, Color, Object3D, Group, Scene, Mesh, Sprite, Points,
  BoxGeometry, SphereGeometry, CylinderGeometry, ConeGeometry, CircleGeometry, PlaneGeometry,
  DodecahedronGeometry, TorusGeometry, CapsuleGeometry, BufferGeometry, BufferAttribute,
  MeshLambertMaterial, MeshBasicMaterial, PointsMaterial, SpriteMaterial,
  HemisphereLight, DirectionalLight, PointLight, PerspectiveCamera, WebGLRenderer,
  Raycaster, Plane, CanvasTexture, Fog,
  PCFSoftShadowMap: 'PCFSoftShadowMap', sRGBEncoding: 'sRGBEncoding',
  AdditiveBlending: 'AdditiveBlending', BackSide: 'BackSide', FrontSide: 'FrontSide',
};

// ---------- DOM stub (gradient canvases for glow/flame/sky textures) ----------
globalThis.document = {
  createElement: () => ({
    width: 0, height: 0, fillStyle: null,
    getContext: () => ({
      createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
      fillRect() {},
    }),
  }),
};


// ---------- fake game: a representative town ----------
// Every building type is placed; most inside the heat radius, two frozen
// outside it, so both visual states get audited.
const GRID = 15, OFF = 7, TS = 1;
const wx = x => (x - OFF) * TS, wz = y => (y - OFF) * TS;
const cheby = (x, y) => Math.max(Math.abs(x - OFF), Math.abs(y - OFF));

const tiles = Array.from({ length: GRID * GRID }, (_, i) => ({ x: i % GRID, y: (i / GRID) | 0, b: null }));
const PLACED = [
  [7, 7, 'furnace', 2, 0], [6, 7, 'tent', 1, 0], [8, 7, 'sawmill', 2, 2],
  [7, 6, 'hunter', 1, 2], [6, 6, 'clinic', 1, 1], [8, 6, 'workshop', 1, 0],
  [6, 8, 'steelworks', 1, 2], [8, 8, 'watchtower', 1, 1], [7, 8, 'barracks', 1, 0],
  [5, 7, 'fishery', 1, 1],
  [11, 9, 'coalmine', 1, 3],          // frozen: cheby 4 > radius
  [3, 4, 'tent', 1, 0],               // frozen
];
for (const [x, y, type, level, workers] of PLACED) tiles[y * GRID + x].b = { type, level, workers };

const S = {
  tiles, furnaceOn: true, dayT: 0,
  storm: { active: opt.storm }, crate: null,
  pop: opt.pop, sick: opt.sick,
};
const api = {
  canvas: {
    clientWidth: 720, clientHeight: 720,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 720, height: 720 }),
  },
  state: () => S, GRID, cheby,
  heatRadius: () => opt.radius,
  darkness: () => (opt.night ? 0.95 : 0.15),
  workerScale: () => 1,
  canPlace: () => true,
  getBuildMode: () => null,
  getSelected: () => ({ x: 6, y: 7 }),
  getHover: () => null,
};

// ---------- boot the real renderer against the stub ----------
const src = readFileSync(path.join(__dirname, '..', 'js', 'renderer3d.js'), 'utf8');
(0, eval)(src);
const R = globalThis.FrostRenderer3D;
if (!R) { console.error('world-audit: FrostRenderer3D not registered by js/renderer3d.js'); process.exit(2); }

const inst = R.create(api);
inst.init();

let now = 0;
for (let i = 0; i < opt.frames; i++) { now += 100; inst.draw(now, 0.1); }
// the construction pop-in animation runs on real performance.now(), so let it
// settle for real before auditing (otherwise every building is mid-pop at ~25% scale)
await new Promise(r => setTimeout(r, 500));
now += 100; inst.draw(now, 0.1);
const FRAMES = opt.frames + 1;

const gl = WebGLRenderer.registry[WebGLRenderer.registry.length - 1];
const scene = gl.lastScene;



// ---------- scene classification (structural — the audit only sees the graph) ----------
function classify(o) {
  if (o.isLight) return 'light';
  if (o.isSprite) return 'sprite';
  if (o.isPoints) return 'points';
  if (o.isMesh) {
    if (typeof o.userData.x === 'number') return 'tile';
    const g = o.geometry;
    if (g.type === 'circle' && g.params.radius > 10) return 'snowfield';
    if (g.type === 'circle') return 'glow-disc';
    if (g.type === 'sphere') return 'sky-dome';
    if (g.type === 'cylinder') return 'plateau';
    if (g.type === 'plane') return 'marker';
    return 'mesh';
  }
  const kids = o.children || [];
  const has = t => kids.some(k => k.isMesh && k.geometry.type === t);
  if (o.userData.phase !== undefined && has('capsule')) return 'walker';
  if (o.userData.born !== undefined) return 'building';
  if (o.userData.speed !== undefined && kids.length === 3 && has('sphere')) return 'cloud';
  if (kids.length === 2 && has('dodecahedron')) return 'treasure';
  if (kids.length === 2 && has('cone')) return 'mountain';
  if (kids.length === 2 && has('box')) return 'crate';
  if (kids.length === 2 && kids.every(k => k.isMesh && k.geometry.type === 'sphere' && k.geometry.params.radius < 0.1)) return 'bobber';
  if (kids.length === 3 && has('cylinder') && has('box')) return 'brazier';
  return 'decor';
}

const bags = new Map();   // category -> [objects]
for (const child of scene.children) {
  const cat = classify(child);
  if (!bags.has(cat)) bags.set(cat, []);
  bags.get(cat).push(child);
}
const bag = c => bags.get(c) || [];

function worldAABB(o, groundOnly = false) {
  let min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
  o.traverse(n => {
    if (!n.isMesh || !n.geometry.localAABB) return;
    const bb = n.geometry.localAABB(); if (!bb) return;
    const m = n.worldMatrix();
    const pts = [];
    for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z])
      pts.push(affinePoint(m, { x: cx, y: cy, z: cz }));
    if (groundOnly && Math.min(...pts.map(p => p.y)) > 0.25) return;   // roofs & chimneys: above ground-floor walls
    for (const p of pts) {
      min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y); min.z = Math.min(min.z, p.z);
      max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y); max.z = Math.max(max.z, p.z);
    }
  });
  return { min, max };
}
// adjacent-tile buildings may legitimately graze (roof slab corners vs round
// bases); only a ground-footprint overlap deeper than 2% of a tile is reported
const aabbOverlap = (a, b) =>
  Number.isFinite(a.min.x) && Number.isFinite(b.min.x) &&
  a.min.x < b.max.x - 0.02 && a.max.x > b.min.x + 0.02 &&
  a.min.z < b.max.z - 0.02 && a.max.z > b.min.z + 0.02;

// mirror of the renderer's tileTarget(); keep in sync with js/renderer3d.js
function tileTargetHex(x, y) {
  const rad = api.heatRadius(), d = api.cheby(x, y);
  if (d <= rad) {
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const n = tiles[(y + dy) * GRID + (x + dx)];
      return n && n.b;
    });
    if (near && d > 0) return 0x574a3c;
    return (x + y) % 2 ? 0x655647 : 0x6d5c4b;
  }
  if (d === rad + 1) return 0xd3e2f2;
  return (x + y) % 2 ? 0xdde7f3 : 0xe6edf7;
}


// ---------- checks ----------
const issues = [];
const err = msg => issues.push({ level: 'error', msg });
const warn = msg => issues.push({ level: 'warn', msg });
const okChecks = [];
const ok = msg => okChecks.push(msg);

function checkCommon() {
  // NaN / non-finite transform check across the whole scene
  let bad = 0;
  scene.traverse(o => {
    for (const v of [o.position.x, o.position.y, o.position.z, o.scale.x, o.scale.y, o.scale.z])
      if (!Number.isFinite(v)) bad++;
  });
  bad ? err(`${bad} non-finite position/scale components in scene`) : ok('all transforms finite');

  if (gl.frames !== FRAMES) err(`renderer rendered ${gl.frames} frames, expected ${FRAMES}`);
  else ok(`renderer produced ${FRAMES} frames @ ${gl.size.w}x${gl.size.h}`);

  const hit = inst.tileFromEvent({ clientX: 100, clientY: 100 });
  Number.isFinite(hit.x) && Number.isFinite(hit.y)
    ? ok(`tileFromEvent returns finite tile (${hit.x},${hit.y})`)
    : err('tileFromEvent returned non-finite tile');

  // walkers (shared with --faces mode)
  const wantWalkers = Math.min(Math.max(0, S.pop - Math.ceil(S.sick)), 12);
  const wl = bag('walker');
  wl.length === wantWalkers
    ? ok(`walker count ${wl.length} == pop-sick expectation`)
    : err(`walker count ${wl.length}, expected ${wantWalkers}`);
  for (const [i, w] of wl.entries()) {
    const r = Math.max(Math.abs(w.position.x), Math.abs(w.position.z)) / TS;
    if (r > opt.radius + 0.31) warn(`walker ${i} strays outside heat radius (r=${r.toFixed(2)})`);
  }
  return wl;
}

// exercise the event props (supply crate, buried treasure, fishing bobber):
// show them for a frame, verify placement/visibility, clear, verify they hide
function probeEvents() {
  const grp = pred => scene.children.find(o =>
    !o.isMesh && !o.isLight && !o.isSprite && !o.isPoints && o.children && pred(o.children));
  const isTreasure = k => k.length === 2 && k.some(c => c.isMesh && c.geometry.type === 'dodecahedron');
  const isCrate = k => k.length === 2 && k.every(c => c.isMesh && c.geometry.type === 'box');
  const isBobber = k => k.length === 2 && k.every(c => c.isMesh && c.geometry.type === 'sphere');

  S.treasure = { x: 12, y: 12, t: 25 };
  S.fishing = { phase: 'bite', until: 99, x: 5, y: 7 };
  S.crate = { x: 4, y: 4, t: 10 };
  now += 100; inst.draw(now, 0.1);

  const tr = grp(isTreasure), cr = grp(isCrate), bb = grp(isBobber);
  tr && tr.visible && Math.abs(tr.position.x - wx(12)) < 1e-6 && Math.abs(tr.position.z - wz(12)) < 1e-6
    ? ok('treasure glint appears at the buried-treasure tile')
    : err('treasure glint missing/misplaced while S.treasure is set');
  if (tr && tr.visible && (tr.position.y < 0.04 || tr.position.y > 0.2))
    warn(`treasure hover height ${tr.position.y.toFixed(3)} outside the expected bob range`);
  cr && cr.visible && Math.abs(cr.position.x - wx(4)) < 1e-6 && Math.abs(cr.position.z - wz(4)) < 1e-6
    ? ok('supply crate drops at the crate tile')
    : err('supply crate missing/misplaced while S.crate is set');
  bb && bb.visible && Math.abs(bb.position.x - (wx(5) + 0.30)) < 1e-6 && Math.abs(bb.position.z - (wz(7) + 0.32)) < 1e-6
    ? ok('fishing bobber sits over the Fishery ice hole')
    : err('fishing bobber missing/misplaced while S.fishing is set');

  S.treasure = null; S.fishing = null; S.crate = null;
  now += 100; inst.draw(now, 0.1);
  tr && bb && cr && !tr.visible && !bb.visible && !cr.visible
    ? ok('event props hide again once state clears')
    : err('event props stay visible after state clears');
}

function checkWorld() {
  const wl = checkCommon();

  // --- census expectations ---
  const expect = {
    tile: GRID * GRID, building: PLACED.length, mountain: 9, cloud: 5, brazier: 4,
    sprite: 22, points: 2, 'sky-dome': 1, snowfield: 1, plateau: 1, 'glow-disc': 1,
    light: 3, treasure: 1, bobber: 1, crate: 1,
  };
  for (const [cat, n] of Object.entries(expect))
    bag(cat).length === n
      ? ok(`${cat} count ${n}`)
      : err(`${cat} count ${bag(cat).length}, expected ${n}`);

  probeEvents();

  // --- tiles melt to their target colors ---
  let drift = 0;
  for (const t of bag('tile')) {
    const target = tileTargetHex(t.userData.x, t.userData.y);
    const cur = t.material.color.hex();
    const dc = h => [((h >> 16) & 255), ((h >> 8) & 255), (h & 255)];
    const a = dc(cur), b = dc(target);
    if (Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) > 2) drift++;
  }
  drift ? err(`${drift} tiles have not converged to their melt/snow target color`) : ok('all 225 tiles settled to target melt/snow colors');

  // --- buildings: placement, construction scale, furnace core, frozen tint ---
  const byPos = new Map();
  for (const g of bag('building')) byPos.set(`${Math.round(g.position.x / TS + OFF)},${Math.round(g.position.z / TS + OFF)}`, g);
  for (const [x, y, type, level] of PLACED) {
    const g = byPos.get(`${x},${y}`);
    if (!g) { err(`no building group at (${x},${y}) for ${type}`); continue; }
    if (g.scale.x < 0.99 || Math.abs(g.scale.y - (1 + 0.15 * (level - 1))) > 0.01)
      warn(`${type} @(${x},${y}) construction scale not settled (x=${g.scale.x.toFixed(2)} y=${g.scale.y.toFixed(2)})`);
    if (type === 'furnace' && !(g.userData.core && g.userData.core.isMesh)) err('furnace group lost its glowing core');
    const frozen = type !== 'furnace' && cheby(x, y) > opt.radius;
    let tinted = 0, meshes = 0;
    g.traverse(n => {
      if (n.isMesh) {
        meshes++;
        if (n.material.emissive && n.material.emissive.hex() === 0x14304a && n.material.emissiveIntensity === 0.7) tinted++;
      }
    });
    if (frozen && tinted !== meshes) err(`${type} @(${x},${y}) is frozen but only ${tinted}/${meshes} meshes carry the ice tint`);
    if (!frozen && tinted !== 0) err(`${type} @(${x},${y}) is melted but ${tinted} meshes still carry the ice tint`);
  }
  const stray = bag('building').filter(g =>
    !PLACED.some(([x, y]) => `${x},${y}` === `${Math.round(g.position.x / TS + OFF)},${Math.round(g.position.z / TS + OFF)}`));
  stray.length ? err(`${stray.length} building groups sit on tiles with no building in state`) : ok('every building group matches a state tile 1:1');

  // --- building ground footprints must never intersect (roofs may graze) ---
  const bbs = bag('building').map(g => ({ g, bb: worldAABB(g, true) }));
  let overlaps = 0;
  for (let i = 0; i < bbs.length; i++) for (let j = i + 1; j < bbs.length; j++)
    if (aabbOverlap(bbs[i].bb, bbs[j].bb)) {
      overlaps++;
      warn(`building ground footprints overlap: @(${bbs[i].g.position.x},${bbs[i].g.position.z}) x @(${bbs[j].g.position.x},${bbs[j].g.position.z})`);
    }
  if (!overlaps) ok('no building ground footprints overlap');

  // --- decor only on frozen, empty tiles ---
  for (const d of bag('decor')) {
    const tx = Math.round(d.position.x / TS + OFF), ty = Math.round(d.position.z / TS + OFF);
    const t = tiles[ty * GRID + tx];
    if (!t || t.b || cheby(tx, ty) <= opt.radius) {
      const sig = d.children.map(c => c.isMesh ? c.geometry.type : '?').join('+') || 'empty';
      warn(`decor group on invalid tile (${tx},${ty}) — pos (${d.position.x.toFixed(2)}, ${d.position.y.toFixed(2)}, ${d.position.z.toFixed(2)}), children: ${sig}`);
    }
  }

  // --- environment & atmosphere ---
  const dk = api.darkness();
  const hemi = bag('light').find(l => l.kind === 'hemisphere');
  const sun = bag('light').find(l => l.kind === 'directional');
  const fire = bag('light').find(l => l.kind === 'point');
  if (hemi && Math.abs(hemi.intensity - (0.8 - 0.45 * dk)) > 1e-6) err(`hemisphere intensity ${hemi.intensity} off for darkness ${dk}`);
  if (sun && Math.abs(sun.intensity - (0.95 - 0.8 * dk)) > 1e-6) err(`sun intensity ${sun.intensity} off for darkness ${dk}`);
  if (fire && !(fire.intensity > 1)) err('furnace fire light is not burning while furnaceOn=true');
  if (fire && Math.abs(fire.distance - (opt.radius + 2.5) * TS) > 1e-6) err(`fire light radius ${fire.distance} != heat radius + 2.5`);

  const stars = bag('points').find(p => p.geometry.attributes.position.array.length === 200 * 3);
  const snow = bag('points').find(p => p.geometry.attributes.position.array.length === 900 * 3);
  if (!stars || !snow) err('missing snow or star particle fields');
  else {
    const wantSnow = opt.storm ? 900 : 320;
    snow.geometry.drawRange.count === wantSnow
      ? ok(`snowfall density ${wantSnow}`)
      : err(`snowfall drawRange ${snow.geometry.drawRange.count}, expected ${wantSnow}`);
    if (Math.abs(stars.material.opacity - dk * 0.9) > 1e-6) err('star opacity does not track darkness');
  }
  const glow = bag('glow-disc')[0];
  if (glow && (!glow.visible || glow.scale.x < opt.radius)) err('furnace heat glow disc missing/shrunk while furnace on');

  return { walkers: wl };
}


// ---------- faces mode: render ONLY the character faces ----------
// A walker's face = head (skin sphere) + hood dome (parka sphere) + fur ring
// (torus) + eyes. Meshes carry userData.part tags. Everything else is skipped.
function faceParts(w) {
  // walkers tag their meshes: userData.part = body | head | dome | hood | eye
  const parts = { body: null, head: null, dome: null, hood: null, eyes: [] };
  for (const c of w.children) {
    if (!c.isMesh) continue;
    const tag = c.userData && c.userData.part;
    if (tag === 'body') parts.body = c;
    else if (tag === 'head') parts.head = c;
    else if (tag === 'dome') parts.dome = c;
    else if (tag === 'hood') parts.hood = c;      // fur ring (torus)
    else if (tag === 'eye') parts.eyes.push(c);
  }
  return parts;
}

// front view of a (possibly partial) sphere: returns depth toward viewer, or null
function sphereFrontZ(mesh, sx, sy) {
  const p = mesh.geometry.params, r = p.radius;
  const lx = sx - mesh.position.x, ly = sy - mesh.position.y;
  const rho2 = lx * lx + ly * ly;
  if (rho2 > r * r) return null;
  const ts = p.thetaStart ?? 0, tl = p.thetaLength ?? Math.PI;
  const yMin = r * Math.cos(Math.min(ts + tl, Math.PI));   // cap only covers y >= yMin
  const yMax = r * Math.cos(Math.min(ts, Math.PI));
  if (ly < yMin - 1e-9 || ly > yMax + 1e-9) return null;
  return mesh.position.z + Math.sqrt(r * r - rho2);
}

// front view of a fur-ring torus lying in the XY plane: depth toward viewer, or null
function torusFrontZ(mesh, sx, sy) {
  const p = mesh.geometry.params, R = p.radius, t = p.tube;
  const lx = sx - mesh.position.x, ly = sy - mesh.position.y;
  const d = Math.abs(Math.hypot(lx, ly) - R);
  if (d > t) return null;
  return mesh.position.z + Math.sqrt(t * t - d * d);
}

const ansi = hex => `\x1b[38;2;${(hex >> 16) & 255};${(hex >> 8) & 255};${hex & 255}m`;

function facePortrait(parts) {
  const COLS = 40, ROWS = 18;
  const X0 = -0.15, X1 = 0.15, Y0 = 0.36, Y1 = 0.66;   // face region, walker-local units
  const layers = [
    [parts.dome, '#', sphereFrontZ],
    [parts.hood, '#', torusFrontZ],
    [parts.head, 'o', sphereFrontZ],
    ...parts.eyes.map(e => [e, 'x', sphereFrontZ]),
  ].filter(([m]) => m);
  const lines = [];
  for (let r = 0; r < ROWS; r++) {
    const y = Y1 - (r + 0.5) * (Y1 - Y0) / ROWS;
    let line = '';
    for (let c = 0; c < COLS; c++) {
      const x = X0 + (c + 0.5) * (X1 - X0) / COLS;
      let best = null, mark = ' ', srcMesh = null;
      for (const [m, ch, depthFn] of layers) {
        const z = depthFn(m, x, y);
        if (z !== null && (best === null || z > best)) { best = z; mark = ch; srcMesh = m; }
      }
      if (opt.color && best !== null) line += ansi(srcMesh.material.color.hex()) + mark + '\x1b[0m';
      else line += mark;
    }
    lines.push(line);
  }
  return lines;
}

function checkFaces() {
  const wl = checkCommon();
  const faces = [];
  for (const [i, w] of wl.entries()) {
    const parts = faceParts(w);
    if (!parts.head) err(`walker ${i} has no face: missing head (skin sphere)`);
    if (!parts.dome) err(`walker ${i} has no face: missing hood dome (parka sphere)`);
    if (!parts.hood) err(`walker ${i} has no face: missing fur ring (torus)`);
    if (parts.eyes.length !== 2) err(`walker ${i} should have 2 eyes, has ${parts.eyes.length}`);
    if (parts.head && parts.dome) {
      const hr = parts.head.geometry.params.radius, dr = parts.dome.geometry.params.radius;
      if (dr < hr) err(`walker ${i} dome radius ${dr} smaller than head radius ${hr}`);
    }
    if (parts.head && parts.hood) {
      const p = parts.hood.geometry.params, ringOuter = p.radius + p.tube;
      if (ringOuter < parts.head.geometry.params.radius)
        err(`walker ${i} fur ring outer radius ${ringOuter} does not frame head radius ${parts.head.geometry.params.radius}`);
    }
    faces.push({ i, w, parts });
  }
  if (wl.length && faces.every(f => f.parts.head && f.parts.dome && f.parts.hood && f.parts.eyes.length === 2))
    ok(`all ${wl.length} walkers have a complete face (head + dome + fur ring + eyes)`);
  return faces;
}



// ---------- run + report ----------
const scenario = `frames=${FRAMES} pop=${opt.pop} sick=${opt.sick} radius=${opt.radius} ${opt.storm ? 'storm' : 'calm'} ${opt.night ? 'night' : 'day'} seed=${opt.seed}`;
const faces = opt.faces ? checkFaces() : null;
if (!opt.faces) checkWorld();

const report = {
  mode: opt.faces ? 'faces' : 'world', scenario,
  passed: okChecks,
  warnings: issues.filter(i => i.level === 'warn').map(i => i.msg),
  errors: issues.filter(i => i.level === 'error').map(i => i.msg),
};
if (faces) {
  report.faces = faces.map(f => ({
    walker: f.i,
    parka: f.parts.body ? '#' + f.parts.body.material.color.getHexString() : null,
    skin: f.parts.head ? '#' + f.parts.head.material.color.getHexString() : null,
    headRadius: f.parts.head ? f.parts.head.geometry.params.radius : null,
    hoodRadius: f.parts.hood ? f.parts.hood.geometry.params.radius : null,
    pos: { x: +f.w.position.x.toFixed(2), z: +f.w.position.z.toFixed(2) },
    state: f.w.userData.pause > 0 ? 'paused' : 'walking',
  }));
} else {
  report.census = Object.fromEntries([...bags].map(([k, v]) => [k, v.length]));
}

function printIssues() {
  console.log(`CHECKS PASSED (${okChecks.length})`);
  for (const m of okChecks) console.log(`  ✓ ${m}`);
  if (report.warnings.length) {
    console.log(`WARNINGS (${report.warnings.length})`);
    for (const m of report.warnings) console.log(`  ! ${m}`);
  }
  if (report.errors.length) {
    console.log(`ERRORS (${report.errors.length})`);
    for (const m of report.errors) console.log(`  ✗ ${m}`);
  }
  console.log(`\nRESULT: ${report.errors.length
    ? `FAILED — ${report.errors.length} error(s), ${report.warnings.length} warning(s)`
    : `OK — ${okChecks.length} checks passed, ${report.warnings.length} warning(s)`}`);
}

if (opt.json) {
  console.log(JSON.stringify(report, null, 2));
} else if (opt.faces) {
  console.log(`EMBERHOLD FACE AUDIT — ${scenario}`);
  console.log('rendering ONLY the character faces; the rest of the world was built but is not reported.\n');
  if (!report.faces.length) console.log('(no survivors in this scenario — nothing to render)');
  else {
    console.log('walker  parka     skin      head   hood   position          state');
    for (const f of report.faces)
      console.log((`  ${String(f.walker).padEnd(6)}${(f.parka || '?').padEnd(10)}${(f.skin || '?').padEnd(10)}${String(f.headRadius).padEnd(7)}${String(f.hoodRadius).padEnd(7)}(${f.pos.x}, ${f.pos.z})`).padEnd(58) + f.state);
    console.log("\nportraits:  '#' hood  ·  'o' face  ·  'x' eyes   (front view, walker-local)\n");
    for (const f of faces) {
      const parka = f.parts.body ? '#' + f.parts.body.material.color.getHexString() : '?';
      console.log(`walker ${f.i} — parka ${parka} @ (${f.w.position.x.toFixed(2)}, ${f.w.position.z.toFixed(2)})`);
      for (const line of facePortrait(f.parts)) console.log('  ' + line);
      console.log('');
    }
  }
  printIssues();
} else {
  console.log(`EMBERHOLD WORLD AUDIT — ${scenario}`);
  console.log('\nSCENE CENSUS');
  const notes = {
    tile: 'ground slabs', building: 'one per state building', decor: 'pines & snowdrifts on frozen tiles',
    walker: 'wandering survivors', mountain: 'backdrop ring', cloud: 'drifting puffs', brazier: 'furnace ring',
    sprite: 'flame + smoke particles', points: 'snowfall + stars', 'sky-dome': 'gradient sky',
    snowfield: 'endless ground disc', plateau: 'town plateau', 'glow-disc': 'furnace heat glow',
    marker: 'build ghost + selection', crate: 'supply drop', light: 'hemi + sun + fire', mesh: 'uncategorised',
    treasure: 'buried-treasure glint', bobber: 'fishing bobber',
  };
  for (const [cat, list] of [...bags].sort((a, b) => b[1].length - a[1].length))
    console.log(`  ${cat.padEnd(10)} ${String(list.length).padStart(4)}  ${notes[cat] || ''}`);
  console.log('');
  printIssues();
}

process.exitCode = report.errors.length ? 1 : 0;
