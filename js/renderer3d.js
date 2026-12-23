'use strict';
/* =====================================================================
   Emberhold 3D renderer — Three.js (global build r149).
   Isometric low-poly winter town. Every mesh is generated in code;
   no external art assets. Loaded before game.js; if three.min.js is
   missing or WebGL fails, game.js silently falls back to canvas 2D.
   ===================================================================== */
(() => {
const T = globalThis.THREE;
if (!T) return;   // Three.js not loaded

function create(api) {
  const canvas = api.canvas;
  const GRID = api.GRID;
  const TS = 1;                          // world units per tile
  const OFF = (GRID - 1) / 2;
  const SPAN = GRID * TS * 0.75;
  const SNOW_N = 900;

  let renderer, scene, cam;
  let hemi, sun, fireLight;
  let glowDisc, snowPts, stars, skyDome, groundDisc, crateGrp, treasureGrp, bobberGrp, ghost, selMark;
  let flameTex, smokeTex, speeds;
  const tileMeshes = []; let tileField = null;
  const buildGrps = new Map();   // tileIdx -> { sig, grp }
  const pineGrps = new Map();    // tileIdx -> grp
  const flames = [], smokes = [], walkers = [], clouds = [];
  let lastW = 0, lastH = 0, crateKey = '', treasureKey = '';

  const wx = x => (x - OFF) * TS;
  const wz = y => (y - OFF) * TS;

  // ---------- primitive helpers ----------
  const tone = (c, hex) => c.setHex(hex).convertSRGBToLinear();      // the colour as written, not a washed-out one
  function lam(color, emissive) {
    const m = new T.MeshLambertMaterial(); tone(m.color, color);
    if (emissive) m.emissive = tone(new T.Color(), emissive);
    return m;
  }
  function sh(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; }
  function bx(w, h, d, c, x = 0, y = 0, z = 0, em) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), lam(c, em));
    m.position.set(x, y, z); return sh(m);
  }
  function cyl(rt, rb, h, sg, c, x = 0, y = 0, z = 0, em) {
    const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, sg), lam(c, em));
    m.position.set(x, y, z); return sh(m);
  }
  function cone(r, h, sg, c, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(new T.ConeGeometry(r, h, sg), lam(c));
    m.position.set(x, y, z); return sh(m);
  }
  function dod(r, c, x = 0, y = 0, z = 0, em) {
    const m = new T.Mesh(new T.DodecahedronGeometry(r), lam(c, em));
    m.position.set(x, y, z); return sh(m);
  }
  function plane(color, op) {
    const m = new T.Mesh(
      new T.PlaneGeometry(TS * 0.94, TS * 0.94),
      new T.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    return m;
  }

  // gabled roof from two slabs (+ridge); fat white snow roofs are the signature look
  function gable(w, h, d, color) {
    const g = new T.Group();
    const a = Math.atan2(h, w / 2), L = Math.hypot(w / 2, h) + 0.05;
    const l = bx(L, .08, d, color); l.position.set(-w / 4, h / 2, 0); l.rotation.z = a - Math.PI;
    const r = bx(L, .08, d, color); r.position.set(w / 4, h / 2, 0); r.rotation.z = -a;
    g.add(l); g.add(r);
    g.add(bx(.09, .09, d * 1.02, color, 0, h, 0));   // ridge beam
    return g;
  }

  // Broad snow roofs and amber windows make each hut legible at phone scale.
  function cabin(w, h, d, wallC) {
    const g = new T.Group();
    for (let i = 0; i < 3; i++) g.add(bx(w, h / 3, d, wallC, 0, h / 6 + (h / 3) * i, 0));
    const cs = Math.min(w, d) * 0.14;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) =>
      g.add(bx(cs, h + .04, cs, 0x76523a, sx * w / 2, h / 2, sz * d / 2)));
    g.add(bx(w * 1.02, .055, d * 1.02, 0x76523a, 0, .035, 0));
    const roof = gable(w * 1.28, h * 0.9, d * 1.32, 0xf8fbff);
    roof.position.y = h; g.add(roof);
    g.add(bx(.09, .25, .09, 0x6f5142, w * .28, h + h * .55, -d * .18));
    g.add(bx(.14, .075, .14, 0xf8fbff, w * .28, h + h * .55 + .14, -d * .18));
    g.add(bx(w * .22, h * .60, .035, 0x523d32, 0, h * .30, d / 2 + .015));
    g.add(bx(w * .32, .06, .16, 0x8e9aae, 0, .03, d / 2 + .10));
    for (const sx of [-1, 1]) {                                                  // white-framed windows
      g.add(bx(.18, .19, .035, 0xf6ead6, sx * w * .32, h * .61, d / 2 + .02));
      g.add(bx(.13, .14, .045, 0xffd365, sx * w * .32, h * .61, d / 2 + .045, 0xffa332));
    }
    g.add(bx(.04, .19, .18, 0xf6ead6, w / 2 + .02, h * .61, -.05));
    g.add(bx(.045, .14, .13, 0xffd365, w / 2 + .045, h * .61, -.05, 0xffa332));
    return g;
  }

  // ---------- building factories (original procedural models) ----------
  const FACTORIES = {
    furnace(b, on) {
      const g = new T.Group();
      // A tall faceted heater with a clear firebox, as in the home and upgrade references.
      g.add(cyl(.52, .57, .17, 8, 0x414b5a, 0, .23, 0));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const leg = bx(.17, .34, .19, 0x525968, sx * .43, .16, sz * .43);
        leg.rotation.z = -sx * .22; leg.rotation.x = sz * .22; g.add(leg);
      }
      const lower = cyl(.45, .48, .27, 10, 0xe44912, 0, .44, 0, 0x9f1d04);
      lower.material.emissiveIntensity = .46; g.add(lower);
      const barrel = cyl(.38, .42, 1.05, 10, 0xff5616, 0, 1.08, 0, 0x9f1d04);
      barrel.material.emissiveIntensity = .46; g.add(barrel);
      g.add(cyl(.42, .42, .10, 10, 0x444b58, 0, 1.22, 0));
      const neck = cyl(.24, .28, .43, 10, 0xf05b19, 0, 1.82, 0, 0x8f2506);
      neck.material.emissiveIntensity = .40; g.add(neck);
      g.add(cyl(.29, .29, .12, 10, 0x3d4655, 0, 2.08, 0));
      // Recessed amber opening faces the player's camera (+z).
      g.add(bx(.42, .59, .065, 0x394250, 0, .72, .425));
      g.add(bx(.32, .48, .07, 0x653820, 0, .72, .466));
      const core = new T.Mesh(new T.BoxGeometry(.26, .41, .075),
        new T.MeshBasicMaterial({ color: on ? 0xffd348 : 0x322a29, toneMapped: false }));
      core.position.set(0, .71, .505);
      g.add(core);
      g.add(bx(.49, .10, .18, 0x525968, 0, .39, .47));
      const fireBed = cyl(.21, .21, .045, 10, 0x31241e, 0, 2.16, 0, on ? 0xff7b2f : 0x000000);
      fireBed.material.emissiveIntensity = on ? 1.2 : 0;
      g.add(fireBed);
      if (b.level >= 3) g.add(cyl(.46, .46, .075, 10, 0x5b6471, 0, 1.55, 0));
      if (b.level >= 5) g.add(cyl(.31, .31, .07, 10, 0xfbaa62, 0, 1.87, 0));
      g.userData.core = core;
      g.userData.fireBed = fireBed;
      return g;
    },
    tent() {
      return cabin(0.74, 0.43, 0.66, 0x82583e);
    },
    sawmill() {
      const g = cabin(0.78, 0.46, 0.68, 0x745239);
      const l1 = cyl(.06, .06, .50, 6, 0x8a6a48, .12, .07, .38); l1.rotation.z = Math.PI / 2; g.add(l1);
      const l2 = cyl(.06, .06, .50, 6, 0x96754e, .12, .19, .38); l2.rotation.z = Math.PI / 2; g.add(l2);
      return g;
    },
    coalmine() {
      const g = new T.Group();
      g.add(bx(.55, .30, .50, 0x4a4a55, 0, .15, 0));
      g.add(bx(.22, .20, .04, 0x0c0c12, 0, .10, .26));                  // entrance
      g.add(bx(.50, .07, .44, 0xeef4fb, 0, .33, 0));                    // snow roof
      g.add(dod(.09, 0x23232c, .22, .07, .30));
      g.add(dod(.07, 0x2b2b36, -.14, .05, .32));
      return g;
    },
    hunter() {
      const g = cabin(0.72, 0.42, 0.64, 0x6f543d);
      const a1 = cyl(.025, .025, .50, 5, 0x8a6a48, 0, .72, -.15); a1.rotation.z = Math.PI / 2; g.add(a1);
      const a2 = cyl(.025, .025, .50, 5, 0x8a6a48, 0, .72, -.15); a2.rotation.x = Math.PI / 2; g.add(a2);
      return g;
    },
    clinic() {
      const g = cabin(0.76, 0.44, 0.66, 0xc7d2df);
      g.add(bx(.16, .05, .04, 0xd64545, 0, .42, .28));                   // red cross
      g.add(bx(.05, .16, .04, 0xd64545, 0, .42, .28));
      return g;
    },
    watchtower() {
      const g = new T.Group();
      [[-.16, -.16], [.16, -.16], [-.16, .16], [.16, .16]]
        .forEach(([lx, lz]) => g.add(cyl(.03, .04, .55, 5, 0x6b5a45, lx, .275, lz)));
      g.add(bx(.50, .07, .50, 0x7a6a55, 0, .58, 0));
      const r = cone(.40, .28, 4, 0x54452f, 0, .76, 0);
      r.rotation.y = Math.PI / 4; g.add(r);
      const cap = cone(.26, .14, 4, 0xeef4fb, 0, .86, 0);               // snow cap
      cap.rotation.y = Math.PI / 4; g.add(cap);
      return g;
    },
  };

  // industrial-age buildings
  Object.assign(FACTORIES, {
    steelworks() {
      const g = new T.Group();
      g.add(bx(.62, .34, .55, 0x5a4a44, 0, .17, 0));
      g.add(bx(.16, .55, .16, 0x6e5a50, -.18, .55, -.12));              // chimney
      g.add(bx(.20, .06, .20, 0x4a3e38, -.18, .84, -.12));              // chimney cap
      g.add(bx(.24, .16, .04, 0x1a120c, .12, .12, .28, 0xff6a1f));      // furnace mouth
      g.add(bx(.30, .05, .14, 0x8a93a5, .05, .37, .18));                // steel stock
      g.add(bx(.26, .05, .12, 0x9aa3b5, .05, .43, .18));
      g.add(bx(.58, .06, .50, 0xeef4fb, 0, .37, 0));                    // snow roof
      return g;
    },
    workshop() {
      const g = cabin(0.75, 0.43, 0.66, 0x89755d);
      const gear = new T.Mesh(new T.TorusGeometry(.09, .03, 6, 10), lam(0x8a93a5));
      gear.position.set(0, .20, .30); sh(gear); g.add(gear);
      return g;
    },
    barracks() {
      const g = new T.Group();
      g.add(bx(.60, .30, .55, 0x5d5248, 0, .15, 0));
      const r = cone(.48, .28, 4, 0x4a4238, 0, .44, 0);
      r.rotation.y = Math.PI / 4; g.add(r);
      const cap = cone(.36, .15, 4, 0xeef4fb, 0, .53, 0);
      cap.rotation.y = Math.PI / 4; g.add(cap);
      g.add(cyl(.02, .02, .55, 5, 0x6b4a2f, .22, .55, .18));            // banner pole
      g.add(bx(.16, .11, .02, 0xc94f4f, .22, .75, .25));                // banner
      const s1 = cyl(.02, .02, .40, 5, 0x8a93a5, -.20, .30, .26); s1.rotation.z = .7; g.add(s1);
      const s2 = cyl(.02, .02, .40, 5, 0x8a93a5, -.20, .30, .26); s2.rotation.z = -.7; g.add(s2);
      return g;
    },
    fishery() {
      const g = cabin(0.70, 0.41, 0.62, 0x748b9c);
      const hole = new T.Mesh(new T.CircleGeometry(.10, 10), lam(0x1d3a5c));
      hole.rotation.x = -Math.PI / 2; hole.position.set(.30, .005, .32); g.add(hole);
      const rod = cyl(.012, .012, .32, 4, 0x6b4a2f, .30, .16, .32); rod.rotation.z = .5; g.add(rod);
      return g;
    },
  });

  // frozen-landscape dressing: snow-capped pines + soft snowdrifts
  function seedf(x, y, k) {
    const s = Math.sin(x * 374761 + y * 668265 + k * 974711) * 43758.5453;
    return s - Math.floor(s);
  }
  function makeDecor(x, y) {
    const g = new T.Group();
    if (seedf(x, y, 0) < 0.14) {                          // wooded perimeter around the warm settlement
      const ox = (seedf(x, y, 1) - .5) * .5, oz = (seedf(x, y, 2) - .5) * .5;
      g.add(cyl(.04, .05, .18, 5, 0x6b4a2f, ox, .09, oz));
      g.add(cone(.24, .40, 6, 0x25695a, ox, .37, oz));
      g.add(cone(.19, .11, 6, 0xf7fbff, ox, .50, oz));
      g.add(cone(.15, .28, 6, 0x307e66, ox, .61, oz));
      g.add(cone(.09, .16, 6, 0xf7fbff, ox, .78, oz));
    }
    if (seedf(x, y, 3) < 0.11) {                           // quiet drifts, not visual noise
      const mounds = 1 + Math.floor(seedf(x, y, 4) * 2);
      for (let i = 0; i < mounds; i++) {
        const mx = (seedf(x, y, 5 + i * 2) - .5) * .7, mz = (seedf(x, y, 6 + i * 2) - .5) * .7;
        const r = .12 + seedf(x, y, 9 + i) * .16;
        const m = new T.Mesh(new T.SphereGeometry(r, 8, 6), lam(0xeef4fb));
        m.position.set(mx, r * .25, mz);
        m.scale.y = .45;
        m.receiveShadow = true;
        g.add(m);
      }
    }
    return g;
  }

  function makeSpriteTexture(rgb) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c2 = cv.getContext('2d');
    const gr = c2.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, `rgba(${rgb},0.95)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    c2.fillStyle = gr;
    c2.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(cv);
  }

  // ---------- the valley around the town: forest, mountains, plaza, palisade ----------
  const Kit = () => globalThis.EmberholdGfx;            // the modelling kit of the lake; without it the plain snowfield stays
  let valley = null, town = null, townKey = '';
  function place(geo, spots, mat) {
    const m = new T.InstancedMesh(geo, mat, spots.length), o = new T.Object3D();
    spots.forEach((p, i) => { o.position.set(p[0], p[4] || 0, p[1]); o.rotation.set(0, p[3] || 0, 0); o.scale.setScalar(p[2]); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    return m;
  }
  function buildValley() {
    const G = Kit(); if (!G || !G.models) return;
    const mat = valley = { mat: new T.MeshLambertMaterial({ vertexColors: true }) }, M = G.models, P = G.part, rnd = G.rngOf(515), half = GRID * TS / 2;
    // a wood on three sides; towards the camera only low things, so nothing ever stands in front of the town
    const trees = [[], []], rocks = [], front = Math.atan2(11.2, 6.1);
    for (let i = 0; i < 900 && trees[0].length + trees[1].length < 190; i++) {
      const a = rnd() * Math.PI * 2, d = half + 0.9 + Math.pow(rnd(), 1.5) * 15, off = Math.abs(Math.atan2(Math.sin(a - front), Math.cos(a - front)));
      if (off < 1.12) { if (rocks.length < 16 && d < half + 6 && off > 0.25) rocks.push([Math.cos(a) * d, Math.sin(a) * d, 0.22 + rnd() * 0.3, rnd() * 6]); continue; }
      const x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.max(Math.abs(x), Math.abs(z)) < half + 0.85) continue;      // never inside the palisade of the biggest town
      trees[i % 2].push([x, z, 0.3 + rnd() * 0.24, rnd() * 6]);
    }
    trees.forEach((spots, v) => scene.add(place(M.pine(v, 0), spots, mat.mat)));
    scene.add(place(M.rock(), rocks, mat.mat));
    // mountains: faceted, blue rock below, snow above, going pale with distance
    const parts = [];
    for (let i = 0; i < 15; i++) {
      const a = front + Math.PI + (i - 7) * 0.235 + (rnd() - 0.5) * 0.1, d = 34 + rnd() * 9, h = 6.5 + rnd() * 7.5, w = 6 + rnd() * 4, x = Math.cos(a) * d, z = Math.sin(a) * d, turn = rnd() * 6;
      const cone = new T.ConeGeometry(w, h, 7, 3).toNonIndexed(), p = cone.attributes.position;
      for (let k = 0; k < p.count; k++) {                      // rough up the slopes, the same way for corners that share a place
        const q = Math.sin(p.getX(k) * 3.1 + p.getY(k) * 5.7 + p.getZ(k) * 2.3 + i) * 0.5; if (p.getY(k) < h / 2 - 0.1) p.setXYZ(k, p.getX(k) * (1 + q * 0.16), p.getY(k) + q * 0.5, p.getZ(k) * (1 + q * 0.16));
      }
      cone.computeVertexNormals();
      const c = new Float32Array(p.count * 3), rock = G.lin(0x6f93c4), snow = G.lin(0xf4f9ff), shade = G.lin(0xb9d2ee);
      for (let k = 0; k < p.count; k += 3) {
        const y = (p.getY(k) + p.getY(k + 1) + p.getY(k + 2)) / 3 + h / 2, t = y > h * 0.45 ? snow : (k / 3) % 3 ? shade : rock;
        for (let j = 0; j < 3; j++) c.set(t, (k + j) * 3);
      }
      cone.setAttribute('color', new T.BufferAttribute(c, 3)); cone.deleteAttribute('uv');
      parts.push(P(cone, 0xffffff, { x, y: h / 2 - 1.2, z, ry: turn }));
    }
    scene.add(new T.Mesh(G.merge(parts), mat.mat));
  }
  /** What grows with the furnace: the trodden plaza with its paths, a log palisade, lamps and light strings. */
  function buildTown(rad) {
    const G = Kit(); if (!G || !valley) return;
    if (town) { scene.remove(town); town.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map && o.userData.own) o.material.map.dispose(); }); }
    town = new T.Group();
    const M = G.models, P = G.part, R = Math.min(rad + 0.95, GRID * TS / 2 + 0.2), span = R * 2 + 1.6, S = 1024, cv = document.createElement('canvas'), px = S / span, rnd = G.rngOf(90 + rad);
    cv.width = cv.height = S; const g = cv.getContext('2d'), mid = S / 2;
    const soft = (x, y, r, rgb, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${rgb},${a})`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
    for (let i = 0; i < 210; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * R * 0.92 * px; soft(mid + Math.cos(a) * d, mid + Math.sin(a) * d, (0.35 + rnd() * 0.5) * px, '172,142,118', 0.2); }      // melted, trodden earth
    const stone = (x, y, w, h, turn) => {
      g.save(); g.translate(x, y); g.rotate(turn); const t = rnd();
      g.fillStyle = 'rgba(86,78,92,.5)'; G.roundRect(g, -w / 2, -h / 2 + px * 0.022, w, h, h * 0.36); g.fill();
      g.fillStyle = t < 0.33 ? '#cdbfb4' : t < 0.66 ? '#bfb1aa' : '#dacdc0'; G.roundRect(g, -w / 2, -h / 2, w, h, h * 0.36); g.fill();
      g.fillStyle = 'rgba(255,255,255,.35)'; G.roundRect(g, -w * 0.36, -h * 0.38, w * 0.72, h * 0.2, h * 0.1); g.fill(); g.restore();
    };
    for (let k = 0; k < 4; k++) for (let d = 1.5; d < R + 0.5; d += 0.23) for (const s of [-1, 0, 1]) {                       // four paths
      const a = k * Math.PI / 2, u = d + (s ? 0.11 : 0), v = s * 0.235; if (d > R - 0.3 && rnd() < 0.4) continue;
      stone(mid + (Math.cos(a) * u - Math.sin(a) * v) * px, mid + (Math.sin(a) * u + Math.cos(a) * v) * px, 0.205 * px, 0.21 * px, a);
    }
    for (let ring = 0; ring < 5; ring++) { const r = 0.62 + ring * 0.225, n = Math.round(6.283 * r / 0.26); for (let i = 0; i < n; i++) { const a = (i + ring * 0.5) / n * 6.283; stone(mid + Math.cos(a) * r * px, mid + Math.sin(a) * r * px, 0.21 * px, 0.235 * px, a); } }
    const map = new T.CanvasTexture(cv); map.encoding = T.sRGBEncoding; map.anisotropy = 4;
    const floor = new T.Mesh(new T.PlaneGeometry(span, span), new T.MeshLambertMaterial({ map, transparent: true, depthWrite: false })); floor.userData.own = true;
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.006; floor.receiveShadow = true; town.add(floor);
    // palisade with a gap at each path
    const log = P(new T.CylinderGeometry(0.075, 0.085, 0.42, 7), 0xb5794a, { y: 0.21 }), tip = P(new T.ConeGeometry(0.077, 0.13, 7), 0xe8c08a, { y: 0.485 }), logs = [], posts = [];
    for (let v = -R; v <= R + 0.01; v += 0.158) { if (Math.abs(v) < 0.52) continue; for (const s of [-R, R]) { logs.push([v, s, 0.92 + rnd() * 0.16, rnd() * 6]); logs.push([s, v, 0.92 + rnd() * 0.16, rnd() * 6]); } }
    town.add(place(G.merge([log, tip]), logs, valley.mat));
    for (const s of [-1, 1]) for (const t of [-1, 1]) { posts.push([s * R, t * R, 0.34, 0]); posts.push([s * 0.6, t * R, 0.3, 0]); posts.push([t * R, s * 0.6, 0.3, 0]); }
    town.add(place(M.lantern({ main: 0xf0731e, dark: 0xb94c1e, light: 0xff9a55 }), posts, valley.mat));
    if (!valley.lamp) valley.lamp = new T.SpriteMaterial({ map: G.glowTexture('rgba(255,214,130,.9)', 'rgba(255,180,80,0)'), transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    for (const p of posts) { const s = new T.Sprite(valley.lamp); s.position.set(p[0], p[2] * 2.56, p[1]); s.scale.set(0.8, 0.8, 1); town.add(s); }
    scene.add(town);
  }
  function syncTown() {
    if (!valley) return;
    const rad = Math.max(1, api.heatRadius()), key = String(rad);
    if (key !== townKey) { townKey = key; buildTown(rad); }
  }

  // ---------- scene setup ----------
  function init() {
    renderer = new T.WebGLRenderer({ canvas, antialias: true });
    const compact = canvas.clientWidth < 700 ||
      (globalThis.matchMedia && globalThis.matchMedia('(pointer: coarse)').matches);
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, compact ? 1.35 : 2));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = compact ? T.BasicShadowMap : T.PCFSoftShadowMap;

    scene = new T.Scene();
    scene.background = new T.Color(0x87beef);
    scene.fog = new T.Fog(0xbedcf7, 34, 78);

    cam = new T.PerspectiveCamera(38, 1, 0.1, 100);
    cam.position.set(8, 6.4, 10.2);          // close, low mobile-style view
    cam.lookAt(0, 0.7, 0);

    hemi = new T.HemisphereLight(0xe7f3ff, 0x8ba6c2, 0.68);
    scene.add(hemi);
    sun = new T.DirectionalLight(0xfff5e5, 0.86);
    sun.position.set(-7, 12, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(compact ? 1024 : 2048, compact ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = -10; sc.right = 10; sc.top = 10; sc.bottom = -10; sc.far = 40;
    scene.add(sun);

    fireLight = new T.PointLight(0xff8c3a, 0.75, 0, 1);
    fireLight.position.set(0, 1.0, 0.45);
    scene.add(fireLight);

    // ground slabs (colors lerp when melting)
    // flat: a slab's side drew a line across the snow. All of them are one draw.
    tileField = new T.InstancedMesh(new T.PlaneGeometry(TS, TS), lam(0xffffff), GRID * GRID);
    tileField.receiveShadow = true; tileField.frustumCulled = false;
    const spot = new T.Object3D(); spot.rotation.x = -Math.PI / 2;
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      const t = { x, y, cur: tone(new T.Color(), 0xc8ddf1), want: 0 };
      spot.position.set(wx(x), 0, wz(y)); spot.updateMatrix();
      tileField.setMatrixAt(tileMeshes.length, spot.matrix); tileField.setColorAt(tileMeshes.length, t.cur);
      tileMeshes.push(t);
    }
    scene.add(tileField);

    // furnace heat-glow disc (radial-gradient texture, additive)
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const c2 = cv.getContext('2d');
    const gr = c2.createRadialGradient(128, 128, 10, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,169,83,0.50)');
    gr.addColorStop(0.6, 'rgba(255,157,77,0.10)');
    gr.addColorStop(1, 'rgba(255,110,30,0)');
    c2.fillStyle = gr; c2.fillRect(0, 0, 256, 256);
    glowDisc = new T.Mesh(
      new T.CircleGeometry(1, 48),
      new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false }));
    glowDisc.rotation.x = -Math.PI / 2;
    glowDisc.position.y = 0.015;
    scene.add(glowDisc);

    // snowfall particle field
    speeds = new Float32Array(SNOW_N);
    const pos = new Float32Array(SNOW_N * 3);
    for (let i = 0; i < SNOW_N; i++) {
      pos[i * 3]     = (Math.random() * 2 - 1) * SPAN;
      pos[i * 3 + 1] = Math.random() * 9;
      pos[i * 3 + 2] = (Math.random() * 2 - 1) * SPAN;
      speeds[i] = 0.8 + Math.random() * 1.6;
    }
    const sg = new T.BufferGeometry();
    sg.setAttribute('position', new T.BufferAttribute(pos, 3));
    snowPts = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, map: makeSpriteTexture('255,255,255'), size: 0.11, transparent: true, opacity: 0.85, depthWrite: false }));
    scene.add(snowPts);

    // night stars
    const starPos = new Float32Array(200 * 3);
    for (let i = 0; i < 200; i++) {
      const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 15;
      starPos[i * 3]     = Math.cos(a) * r;
      starPos[i * 3 + 1] = 8 + Math.random() * 14;
      starPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const stg = new T.BufferGeometry();
    stg.setAttribute('position', new T.BufferAttribute(starPos, 3));
    stars = new T.Points(stg, new T.PointsMaterial({ color: 0xcfe0ff, map: makeSpriteTexture('255,255,255'), size: 0.2, transparent: true, opacity: 0, depthWrite: false }));
    scene.add(stars);

    // ---- environment: open sky, seamless snowfield, and distant clouds ----
    const skyCv = document.createElement('canvas');
    skyCv.width = 4; skyCv.height = 256;
    const scx = skyCv.getContext('2d');
    const sgr = scx.createLinearGradient(0, 0, 0, 256);
    sgr.addColorStop(0, '#1469dc');
    sgr.addColorStop(0.6, '#449de9');
    sgr.addColorStop(1, '#dcefff');
    scx.fillStyle = sgr; scx.fillRect(0, 0, 4, 256);
    skyDome = new T.Mesh(
      new T.SphereGeometry(55, 16, 12),
      new T.MeshBasicMaterial({ map: new T.CanvasTexture(skyCv), side: T.BackSide, fog: false, depthWrite: false }));
    skyDome.renderOrder = -10;                       // always behind the mountains
    scene.add(skyDome);

    groundDisc = new T.Mesh(new T.CircleGeometry(160, 64), lam(0xcadef2));
    groundDisc.rotation.x = -Math.PI / 2;
    groundDisc.position.y = -0.006;                 // just under the tiles, so the yard has no edge
    scene.add(groundDisc);
    buildValley();



    // drifting clouds (flattened sphere clusters)
    for (let i = 0; i < 5; i++) {
      const cl = new T.Group();
      const base = 0.7 + (i % 3) * 0.25;
      [[0, 0, 0, 1], [.8, .1, .2, .75], [-.75, .05, -.1, .7]].forEach(([ox, oy, oz, s]) => {
        const puff = new T.Mesh(new T.SphereGeometry(base * s, 12, 9),
          new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0x5a6f8c, fog: false }));
        puff.scale.y = 0.6;
        puff.position.set(ox * base, oy, oz * base);
        cl.add(puff);
      });
      cl.position.set((i - 2) * 11, 13 + (i % 3) * 2.4, -16 - (i % 4) * 5);
      cl.userData.speed = 0.25 + i * 0.06;
      scene.add(cl);
      clouds.push(cl);
    }

    // furnace flame + smoke sprites
    flameTex = makeSpriteTexture('255,150,50');
    smokeTex = makeSpriteTexture('235,240,248');
    for (let i = 0; i < 14; i++) {
      const sp = new T.Sprite(new T.SpriteMaterial({ map: flameTex, transparent: true, depthWrite: false }));
      sp.userData = { t: Math.random() * 0.8, life: 0.5 + Math.random() * 0.4 };
      sp.position.set(0, 2.18, 0);
      scene.add(sp); flames.push(sp);
    }
    for (let i = 0; i < 8; i++) {
      const sp = new T.Sprite(new T.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false }));
      sp.userData = { t: Math.random() * 2, life: 2 + Math.random() * 1.2 };
      sp.position.set(0, 2.30, -0.05);
      scene.add(sp); smokes.push(sp);
    }

    // build ghost + selection marker + supply crate
    ghost = plane(0x7ee08a, 0.35); ghost.visible = false; scene.add(ghost);
    for (let i = 0; i < GRID * GRID; i++) spots.push(null);       // green marks where the chosen building fits, made when first needed
    selMark = plane(0xff9a3c, 0.30); selMark.visible = false; scene.add(selMark);
    crateGrp = new T.Group();
    crateGrp.add(bx(.30, .30, .30, 0xd9a441, 0, .15, 0));
    crateGrp.add(bx(.32, .07, .32, 0xb9862f, 0, .32, 0));
    crateGrp.visible = false;
    scene.add(crateGrp);

    // buried-treasure glint: golden gem hovering over a snow mound
    treasureGrp = new T.Group();
    treasureGrp.add(dod(.2, 0xffc93a, 0, .42, 0, 0x7a4a00));
    const shine = new T.Sprite(new T.SpriteMaterial({ map: makeSpriteTexture('255,226,130'), transparent: true, depthWrite: false })); shine.position.y = .42; shine.scale.set(1.5, 1.5, 1);
    treasureGrp.add(shine);
    const mound = new T.Mesh(new T.SphereGeometry(.22, 8, 6), lam(0xeef4fb));
    mound.scale.y = .5; mound.position.y = .02; sh(mound);
    treasureGrp.add(mound);
    treasureGrp.visible = false;
    scene.add(treasureGrp);

    // fishing bobber over the Fishery's ice hole
    bobberGrp = new T.Group();
    bobberGrp.add(new T.Mesh(new T.SphereGeometry(.045, 8, 6), lam(0xd64545)));
    const tip = new T.Mesh(new T.SphereGeometry(.028, 6, 5), lam(0xf0f5fc));
    tip.position.y = .05; bobberGrp.add(tip);
    bobberGrp.visible = false;
    scene.add(bobberGrp);

    // four glowing braziers ringing the furnace
    for (const [px, pz] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]]) {
      const g = new T.Group();
      g.add(cyl(.03, .04, .30, 5, 0x4a4f5a, 0, .15, 0));
      g.add(cyl(.09, .05, .08, 6, 0x2f333d, 0, .33, 0));
      g.add(bx(.07, .05, .07, 0x1a120c, 0, .38, 0, 0xff8c3a));          // ember bowl
      g.position.set(px, 0, pz);
      scene.add(g);
    }
  }

  // ---------- per-frame updates ----------
  const tmpColor = new T.Color();
  function tileTarget(ud) {
    const rad = api.heatRadius();
    const d = api.cheby(ud.x, ud.y);
    if (d <= rad) {
      // Keep the heated ground snowy; faint paths and warmth belong near the heater.
      const tiles = api.state().tiles;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
        const n = tiles[(ud.y + dy) * GRID + (ud.x + dx)];
        return n && n.b;
      });
      if (d === 0) return 0xe9d8cb;
      if (near) return (ud.x + ud.y) % 2 ? 0xd0e0ef : 0xd4e2f0;
      return (ud.x + ud.y) % 2 ? 0xc8ddf1 : 0xcce0f2;
    }
    if (d === rad + 1) return 0xc5d9ed;
    return (ud.x + ud.y) % 2 ? 0xc8ddf1 : 0xcce0f2;
  }
  function updateTiles(dt) {
    let moved = false;
    tileMeshes.forEach((t, i) => {
      const want = tileTarget(t);
      if (t.want !== want) { t.want = want; t.left = 2.5; }
      if (!(t.left > 0)) return;
      t.left -= dt; moved = true;
      t.cur.lerp(tone(tmpColor, want), Math.min(1, dt * 3));           // smooth melt
      tileField.setColorAt(i, t.cur);
    });
    if (moved) tileField.instanceColor.needsUpdate = true;
  }

  /** One draw for a building's walls and one for its lit windows, instead of one for every plank. */
  function fuse(grp, frozen) {
    const G = Kit(); if (!G || !valley) return grp;
    const solid = [], lit = [], out = new T.Group(), c = new T.Color();
    grp.updateMatrixWorld(true);
    grp.traverse(o => {
      if (!o.isMesh) return;
      const e = !frozen && o.material.emissive && o.material.emissive.getHex() ? o.material.emissive : null;
      c.copy(o.material.color); if (e) c.multiplyScalar(0.6).add(e);
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b)], i * 3);
      g.applyMatrix4(o.matrixWorld); g.setAttribute('color', new T.BufferAttribute(a, 3));
      (e ? lit : solid).push(g); o.geometry.dispose(); o.material.dispose();
    });
    if (!valley.ice) { valley.ice = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x14304a, emissiveIntensity: 0.7 }); valley.lit = new T.MeshBasicMaterial({ vertexColors: true }); }
    if (solid.length) out.add(sh(new T.Mesh(G.merge(solid), frozen ? valley.ice : valley.mat)));
    if (lit.length) out.add(new T.Mesh(G.merge(lit), valley.lit));
    out.userData.fused = true;
    return out;
  }

  // rebuild building models only when their signature changes
  function syncBuildings() {
    const S = api.state();
    const rad = api.heatRadius();
    for (const t of S.tiles) {
      const i = t.y * GRID + t.x;
      const b = t.b;
      const frozen = b && b.type !== 'furnace' && api.cheby(t.x, t.y) > rad;
      const sig = b ? `${b.type}:${b.level}:${frozen ? 1 : 0}:${b.type === 'furnace' && S.furnaceOn ? 1 : 0}` : '';
      const cur = buildGrps.get(i);
      if (cur && cur.sig === sig) continue;
      if (cur) { scene.remove(cur.grp); if (cur.grp.userData.fused) cur.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); }); buildGrps.delete(i); }
      if (b) {
        const raw = FACTORIES[b.type](b, S.furnaceOn), grp = b.type === 'furnace' ? raw : fuse(raw, frozen);
        grp.position.set(wx(t.x), 0, wz(t.y));
        grp.scale.y = 1 + 0.15 * (b.level - 1);
        grp.userData.born = performance.now();
        grp.userData.baseY = grp.scale.y;
        if (frozen && grp === raw) grp.traverse(o => {
          if (o.isMesh) { o.material.emissive = new T.Color(0x14304a); o.material.emissiveIntensity = 0.7; }
        });
        scene.add(grp);
        buildGrps.set(i, { sig, grp });
      }
    }
    // construction pop-in animation (ease-out cubic over 400ms)
    const tnow = performance.now();
    for (const e of buildGrps.values()) {
      const k = Math.min(1, (tnow - (e.grp.userData.born || 0)) / 400);
      const s = 0.25 + 0.75 * (1 - Math.pow(1 - k, 3));
      e.grp.scale.x = s; e.grp.scale.z = s;
      e.grp.scale.y = (e.grp.userData.baseY || 1) * s;
    }
  }

  function syncPines() {
    const S = api.state();
    const rad = api.heatRadius();
    for (const t of S.tiles) {
      const i = t.y * GRID + t.x;
      const has = pineGrps.get(i);
      const want = !t.b && !(S.treasure && S.treasure.x === t.x && S.treasure.y === t.y) && api.cheby(t.x, t.y) > rad + (valley ? 1 : 0) && t.y <= OFF + 2;
      if (want && !has) {
        const p = makeDecor(t.x, t.y);
        p.position.set(wx(t.x), 0, wz(t.y));
        scene.add(p); pineGrps.set(i, p);
      } else if (!want && has) {
        scene.remove(has); pineGrps.delete(i);
      }
    }
  }

  // ---------- wandering survivors (chibi parka folk, walk between warm tiles) ----------
  const PARKAS = [0xf0731e, 0xd64545, 0x3f6fd0, 0x4a9e5c, 0x8a5fc0, 0x3fa8b8];
  const FUR = 0xf3e9d4, SKIN = 0xf7cfa8, GEAR = 0x2e3448, LEGS = 0x2e7f8f;
  function makeWalker(i) {
    const c = PARKAS[i % PARKAS.length];
    const g = new T.Group();
    // chunky boots + teal legs
    for (const s of [-1, 1]) {
      g.add(bx(.10, .08, .14, GEAR, s * .055, .04, .01));                        // boot
      const leg = new T.Mesh(new T.CapsuleGeometry(.035, .06, 4, 6), lam(LEGS));
      leg.position.set(s * .055, .14, 0); sh(leg); g.add(leg);
    }
    // plump parka body
    const body = new T.Mesh(new T.CapsuleGeometry(.11, .12, 4, 10), lam(c));
    body.position.y = .30; sh(body); body.userData.part = 'body'; g.add(body);
    // arms ending in dark mittens
    for (const s of [-1, 1]) {
      const arm = new T.Mesh(new T.CapsuleGeometry(.032, .10, 4, 6), lam(c));
      arm.position.set(s * .135, .31, 0); arm.rotation.z = s * .28; sh(arm); g.add(arm);
      const mitt = new T.Mesh(new T.SphereGeometry(.038, 8, 6), lam(GEAR));
      mitt.position.set(s * .168, .215, 0); sh(mitt); g.add(mitt);
    }
    // backpack
    g.add(bx(.15, .17, .08, GEAR, 0, .33, -.15));
    // headwear: parka hood, or a pom-pom beanie on every third survivor (samples 06/08)
    const beanie = i % 3 === 2;
    const BEANIE_C = [0x7a5a3f, 0x2f8f8a, 0xd64545, 0x3f6fd0];
    // big head, skin face poking out of the hood
    const head = new T.Mesh(new T.SphereGeometry(.105, 12, 10), lam(SKIN));
    head.position.set(0, .50, .028); sh(head); head.userData.part = 'head'; g.add(head);
    // hood/beanie dome behind the face
    const dome = new T.Mesh(new T.SphereGeometry(.125, 12, 10), lam(beanie ? BEANIE_C[i % BEANIE_C.length] : c));
    dome.position.set(0, .515, -.028); dome.scale.set(1, 1.05, 1); sh(dome); dome.userData.part = 'dome'; g.add(dome);
    if (beanie) {
      const pom = new T.Mesh(new T.SphereGeometry(.045, 8, 6), lam(FUR));
      pom.position.set(0, .665, -.01); sh(pom); g.add(pom);
    }
    // cream fur ring framing the face
    const ring = new T.Mesh(new T.TorusGeometry(.088, .034, 8, 14), lam(FUR));
    ring.position.set(0, .505, .078); sh(ring); ring.userData.part = 'hood'; g.add(ring);
    // simple black oval eyes
    for (const s of [-1, 1]) {
      const eye = new T.Mesh(new T.SphereGeometry(.014, 6, 5), lam(0x141414));
      eye.scale.set(1, 1.5, .6);
      eye.position.set(s * .040, .515, .126); eye.userData.part = 'eye'; g.add(eye);
    }
    g.scale.set(1.25, 1.25, 1.25);
    g.userData = { tx: 0, tz: 0, pause: 0, speed: .45 + Math.random() * .3, phase: Math.random() * 6 };
    return g;
  }
  function randomMelted() {
    const S = api.state();
    const rad = api.heatRadius();
    const open = S.tiles.filter(t => !t.b && api.cheby(t.x, t.y) <= rad && api.cheby(t.x, t.y) > 0);
    const front = open.filter(t => t.x + t.y >= 2 * OFF);
    const opts = front.length ? front : open;
    if (!opts.length) return { x: .8, z: 0 };
    const t = opts[(Math.random() * opts.length) | 0];
    return { x: wx(t.x) + (Math.random() - .5) * .6, z: wz(t.y) + (Math.random() - .5) * .6 };
  }
  function updateWalkers(now, dt) {
    const S = api.state();
    const healthy = Math.max(0, S.pop - Math.ceil(S.sick));
    const want = Math.min(healthy, 7, 2 + Math.floor(S.pop / 6));
    while (walkers.length < want) {
      const w = makeWalker(walkers.length);
      const p = randomMelted();
      w.position.set(p.x, 0, p.z);
      const t = randomMelted();
      w.userData.tx = t.x; w.userData.tz = t.z;
      scene.add(w); walkers.push(w);
    }
    while (walkers.length > want) scene.remove(walkers.pop());
    for (const w of walkers) {
      const ud = w.userData;
      if (ud.pause > 0) { ud.pause -= dt; }
      else {
        const dx = ud.tx - w.position.x, dz = ud.tz - w.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < .06) {
          const t = randomMelted();
          ud.tx = t.x; ud.tz = t.z;
          ud.pause = 1 + Math.random() * 2.5;
        } else {
          const nx = w.position.x + (dx / dist) * ud.speed * dt;
          const nz = w.position.z + (dz / dist) * ud.speed * dt;
          const tx = Math.round(nx / TS + OFF), ty = Math.round(nz / TS + OFF);
          const blocked = S.tiles[ty * GRID + tx];
          if (blocked && blocked.b) {
            const t = randomMelted();
            ud.tx = t.x; ud.tz = t.z;
            ud.pause = .2;
          } else {
            w.position.x = nx; w.position.z = nz;
            w.rotation.y = Math.atan2(dx, dz);
          }
        }
      }
      w.position.y = Math.abs(Math.sin(now / 120 + ud.phase)) * .03;   // walk bob
    }
  }

  function updateFire(now, dt) {
    const S = api.state();
    const on = S.furnaceOn;
    const flick = 0.9 + 0.1 * Math.sin(now / 90) + 0.05 * Math.sin(now / 31);
    const rad = api.heatRadius();
    fireLight.intensity = on ? (0.75 + (S.storm.active ? 0.3 : 0)) * flick : 0;
    fireLight.distance = (rad + 2.5) * TS;

    glowDisc.visible = rad > 0;
    if (glowDisc.visible) {
      const r = (rad + 0.9) * TS * flick;
      glowDisc.scale.set(r, r, 1);
      glowDisc.material.opacity = on ? 0.75 + 0.12 * Math.sin(now / 140) : 0;
    }

    const fg = buildGrps.get(OFF * GRID + OFF);
    if (fg) {
      const core = fg.grp.userData.core;
      const fireBed = fg.grp.userData.fireBed;
      if (core) tone(core.material.color, on ? 0xffd348 : 0x322a29);
      if (fireBed) {
        if (fireBed.material.emissive && fireBed.material.emissive.setHex) fireBed.material.emissive.setHex(on ? 0xff7b2f : 0x000000);
        fireBed.material.emissiveIntensity = on ? 0.8 * flick : 0;
      }
    }

    for (const sp of flames) {
      sp.visible = on;
      if (!on) continue;
      const ud = sp.userData;
      ud.t += dt;
      if (ud.t >= ud.life) {
        ud.t = 0;
        sp.position.set((Math.random() - 0.5) * 0.18, 2.18, (Math.random() - 0.5) * 0.18);
      }
      const k = ud.t / ud.life;
      sp.position.y += dt * 0.55;
      const s = 0.16 * (1 - k) + 0.03;
      sp.scale.set(s, s, 1);
      sp.material.opacity = 0.85 * (1 - k);
    }
    for (const sp of smokes) {
      sp.visible = on;
      if (!on) continue;
      const ud = sp.userData;
      ud.t += dt;
      if (ud.t >= ud.life) {
        ud.t = 0;
        sp.position.set((Math.random() - 0.5) * 0.10, 2.30, 0);
      }
      const k = ud.t / ud.life;
      sp.position.y += dt * 0.4;
      sp.position.x += dt * 0.1;
      const s = 0.12 + 0.5 * k;
      sp.scale.set(s, s, 1);
      sp.material.opacity = 0.22 * (1 - k);
    }
  }

  function updateSnow(now, dt) {
    const storm = api.state().storm.active;
    const n = storm ? SNOW_N : 100;
    const pos = snowPts.geometry.attributes.position;
    const arr = pos.array;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      arr[i3 + 1] -= speeds[i] * dt * (storm ? 2.2 : 1);
      arr[i3] += Math.sin(now / 900 + i) * dt * (storm ? 1.4 : 0.5);
      if (arr[i3 + 1] < 0) {
        arr[i3 + 1] = 9;
        arr[i3] = (Math.random() * 2 - 1) * SPAN;
        arr[i3 + 2] = (Math.random() * 2 - 1) * SPAN;
      }
    }
    snowPts.geometry.setDrawRange(0, n);
    pos.needsUpdate = true;
    snowPts.material.opacity = storm ? 0.95 : 0.55;
  }

  const dayBg = new T.Color(0x87beef), nightBg = new T.Color(0x1b3557);
  const dayHaze = new T.Color(0xb4d2f2).convertSRGBToLinear();
  const daySun = new T.Color(0xfff2d8), nightSun = new T.Color(0x7fa8ff);
  const daySky = new T.Color(0xffffff), nightSky = new T.Color(0x394c7a);
  function updateDayNight() {
    const dk = api.darkness();
    scene.background.copy(dayBg).lerp(nightBg, dk);
    scene.fog.color.copy(dayHaze).lerp(nightBg, dk);
    skyDome.material.color.copy(daySky).lerp(nightSky, dk);
    hemi.intensity = 0.68 - 0.30 * dk;
    sun.intensity = 0.86 - 0.64 * dk;
    sun.color.copy(daySun).lerp(nightSun, dk);
    stars.material.opacity = dk * 0.9;
    stars.visible = dk > 0.05;
    if (valley && valley.lamp) valley.lamp.opacity = 0.22 + 0.6 * dk;
  }

  const spots = []; let spotT = 0, spotsOn = false;
  function updateSpots(now, dt) {
    const bm = api.getBuildMode();
    if (!bm && !spotsOn) return;
    spotT -= dt;
    if (!bm || spotT <= 0) {
      spotT = 0.25; spotsOn = !!bm;
      for (let i = 0; i < spots.length; i++) {
        const x = i % GRID, y = (i / GRID) | 0, ok = !!bm && api.canPlace(x, y);
        if (ok && !spots[i]) { spots[i] = plane(0x43d65a, 0.4); spots[i].position.set(wx(x), 0.018, wz(y)); scene.add(spots[i]); }
        if (spots[i]) spots[i].visible = ok;
      }
    }
    const o = 0.36 + 0.14 * Math.sin(now / 260);
    for (const m of spots) if (m && m.visible) m.material.opacity = o;
  }

  function updateMarkers(now, dt) {
    updateSpots(now, dt);
    const hov = api.getHover();
    const bm = api.getBuildMode();
    if (bm && hov && hov.x >= 0 && hov.x < GRID && hov.y >= 0 && hov.y < GRID) {
      ghost.visible = true;
      ghost.position.set(wx(hov.x), 0.02, wz(hov.y));
      ghost.material.color.setHex(api.canPlace(hov.x, hov.y) ? 0x7ee08a : 0xff6b6b);
    } else ghost.visible = false;

    const sel = api.getSelected();
    if (sel) {
      selMark.visible = true;
      selMark.position.set(wx(sel.x), 0.021, wz(sel.y));
      selMark.material.opacity = 0.25 + 0.15 * Math.sin(now / 150);
    } else selMark.visible = false;

    const S = api.state();
    if (S.crate) {
      const key = S.crate.x + ':' + S.crate.y;
      if (key !== crateKey) { crateKey = key; crateGrp.position.set(wx(S.crate.x), 0, wz(S.crate.y)); }
      crateGrp.visible = true;
      crateGrp.position.y = 0.06 + 0.05 * Math.sin(now / 180);
      crateGrp.rotation.y += dt * 1.2;
    } else { crateGrp.visible = false; crateKey = ''; }

    if (S.treasure) {
      const key = S.treasure.x + ':' + S.treasure.y;
      if (key !== treasureKey) { treasureKey = key; treasureGrp.position.set(wx(S.treasure.x), 0, wz(S.treasure.y)); }
      treasureGrp.visible = true;
      treasureGrp.position.y = 0.12 + 0.07 * Math.sin(now / 140);
      treasureGrp.rotation.y += dt * 2.6;
    } else { treasureGrp.visible = false; treasureKey = ''; }

    if (S.fishing) {
      bobberGrp.visible = true;
      const bite = S.fishing.phase === 'bite';
      bobberGrp.position.set(wx(S.fishing.x) + 0.30,
        bite ? 0.02 + 0.05 * Math.abs(Math.sin(now / 60)) : 0.06,
        wz(S.fishing.y) + 0.32);
    } else bobberGrp.visible = false;
  }

  function fit() {
    const w = canvas.clientWidth || 720, h = canvas.clientHeight || 720;
    if (w === lastW && h === lastH) return;
    lastW = w; lastH = h;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }

  // Fit playable tile corners and representative building heights in perspective.
  // The closer exact corner fit makes the first settlement larger on phones while
  // keeping every heated tile selectable as the radius grows.
  function updateCamera() {
    const tall = cam.aspect < 1;                         // upright: more from the front and from above, so the town fills the narrow screen
    const lookY = 0.7, ox = tall ? 4.2 : 8, oy = tall ? 7.4 : 4.2, oz = tall ? 12.2 : 10.2;
    const horiz = Math.hypot(ox, oz), len = Math.hypot(ox, oy, oz);
    const rightX = oz / horiz, rightZ = -ox / horiz;
    const forwardX = -ox / len, forwardY = -oy / len, forwardZ = -oz / len;
    const upX = -ox * oy / (horiz * len), upY = horiz / len, upZ = -oz * oy / (horiz * len);
    const radius = Math.max(2, Math.min((GRID - 1) / 2, api.heatRadius()));
    const edge = Math.min((GRID - 1) / 2 + .5, radius + (valley ? .8 : .55)) * TS;
    const tanV = Math.tan(38 * Math.PI / 360);
    const tanH = tanV * Math.max(0.1, cam.aspect || 1);
    let distance = 0;
    for (const x of [-edge, edge]) for (const z of [-edge, edge]) {
      for (const y of [0, 1.15]) {
        const dy = y - lookY;
        const screenX = rightX * x + rightZ * z;
        const screenY = upX * x + upY * dy + upZ * z;
        const depth = forwardX * x + forwardY * dy + forwardZ * z;
        distance = Math.max(distance,
          Math.abs(screenX) / (tanH * .92) - depth,
          Math.abs(screenY) / (tanV * .92) - depth);
      }
    }
    const furnace = api.state().tiles[OFF * GRID + OFF].b;
    const furnaceScale = 1 + .15 * (furnace ? furnace.level - 1 : 0);
    const topY = 2.25 * furnaceScale - lookY;
    distance = Math.max(distance, Math.abs(upY * topY) / (tanV * (cam.aspect > 1.3 ? .6 : .92)) - forwardY * topY);      // sideways the resource bar takes the top
    const k = distance / len;
    cam.position.set(ox * k, lookY + oy * k, oz * k);
    cam.lookAt(0, lookY, 0);
    skyDome.position.copy(cam.position);
    scene.fog.near = distance + edge + 7; scene.fog.far = distance + edge + 72;      // the haze starts behind the town, however big it is
  }

  function draw(now, dt) {
    fit();
    updateCamera();
    updateTiles(dt);
    syncTown();
    syncBuildings();
    syncPines();
    updateWalkers(now, dt);
    updateFire(now, dt);
    updateSnow(now, dt);
    updateDayNight();
    updateMarkers(now, dt);
    renderer.render(scene, cam);
  }

  // ---------- input: raycast mouse -> tile ----------
  const raycaster = new T.Raycaster();
  const groundPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const hitPt = new T.Vector3();
  function tileFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new T.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, cam);
    if (!raycaster.ray.intersectPlane(groundPlane, hitPt)) return { x: -1, y: -1 };
    return {
      x: Math.floor(hitPt.x / TS + OFF + 0.5),
      y: Math.floor(hitPt.z / TS + OFF + 0.5),
    };
  }

  return { init, draw, tileFromEvent };
}

globalThis.FrostRenderer3D = { create };
})();
