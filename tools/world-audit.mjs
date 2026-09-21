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
    .split('\n').slice(1, 34).map(l => l.replace(/^\/\*\s?|^ \s?\*?\s?|\s?\*\/$/, '')).join('\n'));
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
  if (kids.length === 2 && has('cone')) return 'mountain';
  if (kids.length === 2 && has('box')) return 'crate';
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

function worldAABB(o) {
  let min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
  o.traverse(n => {
    if (!n.isMesh || !n.geometry.localAABB) return;
    const bb = n.geometry.localAABB(); if (!bb) return;
    const m = n.worldMatrix();
    for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) {
      const p = affinePoint(m, { x: cx, y: cy, z: cz });
      min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y); min.z = Math.min(min.z, p.z);
      max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y); max.z = Math.max(max.z, p.z);
    }
  });
  return { min, max };
}
const aabbOverlap = (a, b) =>
  a.min.x < b.max.x - 1e-3 && a.max.x > b.min.x + 1e-3 &&
  a.min.z < b.max.z - 1e-3 && a.max.z > b.min.z + 1e-3;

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
