// 3D renderer logic test: runs renderer3d.js against a generic THREE stub.
// No WebGL here — this catches ReferenceErrors and logic bugs in OUR code
// (sync signatures, updates, raycast math), not Three.js itself.
'use strict';
const fs = require('fs');
const path = require('path');

// chainable vector-ish stand-in
function vec() {
  return { x: 0, y: 0, z: 0, set(x, y, z) { this.x=x; this.y=y; this.z=z; return this; }, copy() { return this; }, lerp() { return this; }, setHex() { return this; }, convertSRGBToLinear() { return this; } };
}

function makeClass(name) {
  return class {
    constructor() {
      this.children = [];
      this.position = vec(); this.scale = vec(); this.rotation = vec();
      this.userData = {}; this.shadowMap = {};
      this.shadow = { mapSize: vec(), camera: {} };
      this.material = { color: vec(), emissive: vec(), opacity: 1, emissiveIntensity: 1 };
      this.attributes = { position: { array: new Float32Array(2700), needsUpdate: false } };
      this.geometry = {
        setAttribute() {}, setDrawRange() {},
        attributes: this.attributes,
      };
      this.instanceColor = {};
      this.background = vec(); this.fog = null; this.visible = true;
      this.color = vec(); this.intensity = 1; this.emissiveIntensity = 1;
      if (name === 'Raycaster') this.ray = { intersectPlane: (pl, target) => { if (target) { target.x = 3.2; target.z = -1.4; } return target; } };
      if (name === 'PerspectiveCamera') globalThis.testCamera = this;
    }
    setAttribute() {} setDrawRange() {} setMatrixAt() {} setColorAt() {} updateMatrix() {}
    add(...c) { this.children.push(...c); }
    remove(...c) { this.children = this.children.filter(x => !c.includes(x)); }
    traverse(fn) { fn(this); for (const c of this.children) { if (typeof c.traverse === 'function') c.traverse(fn); else fn(c); } }
    lookAt(x, y, z) { this.lookTarget = { x, y, z }; } render() {} setSize() {} setPixelRatio() {}
    setFromCamera() {} updateProjectionMatrix() {}
    copy() { return this; } lerp() { return this; } setHex() { return this; } convertSRGBToLinear() { return this; }
  };
}

globalThis.THREE = new Proxy({}, {
  get: (t, p) => {
    if (typeof p !== 'string') return undefined;
    if (p === 'PCFSoftShadowMap' || p === 'sRGBEncoding' || p === 'AdditiveBlending') return p;
    return makeClass(p);   // every THREE.Foo is a constructible stub
  },
});

global.document = {
  createElement: () => ({
    width: 0, height: 0, fillStyle: null,
    getContext: () => ({
      createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
      fillRect() {},
    }),
  }),
};

// ---- fake game api ----
const GRID = 15, OFF = 7;
const tiles = Array.from({ length: GRID * GRID }, (_, i) => ({ x: i % GRID, y: (i / GRID) | 0, b: null }));
tiles[7 * GRID + 7].b = { type: 'furnace', level: 1, workers: 0 };
tiles[7 * GRID + 6].b = { type: 'tent', level: 1, workers: 0 };
tiles[6 * GRID + 8].b = { type: 'sawmill', level: 2, workers: 2 };
tiles[8 * GRID + 6].b = { type: 'hunter', level: 1, workers: 2 };
tiles[9 * GRID + 9].b = { type: 'watchtower', level: 1, workers: 1 };
tiles[10 * GRID + 10].b = { type: 'coalmine', level: 1, workers: 3 };   // frozen (outside radius)
tiles[6 * GRID + 6].b = { type: 'clinic', level: 1, workers: 1 };
tiles[5 * GRID + 9].b = { type: 'workshop', level: 1, workers: 0 };
tiles[9 * GRID + 5].b = { type: 'steelworks', level: 1, workers: 2 };
tiles[4 * GRID + 10].b = { type: 'barracks', level: 1, workers: 0 };
const S = {
  tiles, furnaceOn: true, dayT: 0,
  storm: { active: false }, crate: null,
  pop: 8, sick: 0,
};
let radius = 2;

const canvas = {
  clientWidth: 720, clientHeight: 720,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 720, height: 720 }),
};
const api = {
  canvas, state: () => S, GRID,
  cheby: (x, y) => Math.max(Math.abs(x - OFF), Math.abs(y - OFF)),
  heatRadius: () => radius,
  darkness: () => 0.5,
  workerScale: () => 1,
  canPlace: () => true,
  getBuildMode: () => 'tent',
  getSelected: () => ({ x: 6, y: 7 }),
  getHover: () => ({ x: 6, y: 8 }),
};

eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'renderer3d.js'), 'utf8'));

const R = globalThis.FrostRenderer3D;
if (!R) throw new Error('FrostRenderer3D not registered');
const inst = R.create(api);
inst.init();

let now = 0;
const step = () => { now += 100; inst.draw(now, 0.1); };

for (let i = 0; i < 60; i++) step();        // 60 frames day, furnace on
S.storm.active = true; for (let i = 0; i < 20; i++) step();   // blizzard frames
S.furnaceOn = false; for (let i = 0; i < 20; i++) step();     // flameout rebuild
S.furnaceOn = true;
radius = 5; for (let i = 0; i < 20; i++) step();              // heat expands, pines removed
S.crate = { x: 5, y: 5, t: 10 }; for (let i = 0; i < 10; i++) step();  // crate shown
S.crate = null; step();

const hit = inst.tileFromEvent({ clientX: 100, clientY: 100 });
if (typeof hit.x !== 'number' || isNaN(hit.x)) throw new Error('tileFromEvent broken');

// upgrade furnace -> signature change path
tiles[7 * GRID + 7].b.level = 5;
for (let i = 0; i < 10; i++) step();

// Every heated edge tile stays in the camera frustum at both phone orientations.
function assertCameraFits(width, height, heat) {
  canvas.clientWidth = width; canvas.clientHeight = height;
  radius = heat; step();
  const c = globalThis.testCamera, target = c.lookTarget;
  const ox = c.position.x - target.x, oy = c.position.y - target.y, oz = c.position.z - target.z;
  const horizontal = Math.hypot(ox, oz), distance = Math.hypot(ox, oy, oz);
  const right = [oz / horizontal, 0, -ox / horizontal];
  const up = [-ox * oy / (horizontal * distance), horizontal / distance, -oz * oy / (horizontal * distance)];
  const forward = [-ox / distance, -oy / distance, -oz / distance];
  const tanV = Math.tan(38 * Math.PI / 360), tanH = tanV * c.aspect;
  const edge = Math.min(OFF + .5, heat + .55);
  function assertVisible(x, y, z) {
    const v = [x - c.position.x, y - c.position.y, z - c.position.z];
    const depth = v.reduce((s, n, i) => s + n * forward[i], 0);
    const sx = v.reduce((s, n, i) => s + n * right[i], 0) / (depth * tanH);
    const sy = v.reduce((s, n, i) => s + n * up[i], 0) / (depth * tanV);
    if (depth <= 0 || Math.abs(sx) > .93 || Math.abs(sy) > .93)
      throw new Error(`Camera crops radius ${heat} at ${width}x${height}: ${x}, ${y}, ${z} -> ${sx}, ${sy}`);
  }
  for (const x of [-edge, edge]) for (const z of [-edge, edge]) for (const y of [0, 1.15])
    assertVisible(x, y, z);
  assertVisible(0, 2.2 * (1 + .15 * (tiles[7 * GRID + 7].b.level - 1)), 0);
}
for (const [w, h] of [[1280, 720], [720, 1280]]) {
  assertCameraFits(w, h, 2);
  assertCameraFits(w, h, 7);
}

console.log('RENDER3D OK');
console.log(`  frames rendered=${Math.round(now / 100)} tileFromEvent=(${hit.x},${hit.y})`);
