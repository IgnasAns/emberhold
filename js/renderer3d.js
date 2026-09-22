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
  const tileMeshes = [];
  const buildGrps = new Map();   // tileIdx -> { sig, grp }
  const pineGrps = new Map();    // tileIdx -> grp
  const flames = [], smokes = [], walkers = [], clouds = [];
  let lastW = 0, lastH = 0, crateKey = '', treasureKey = '';

  const wx = x => (x - OFF) * TS;
  const wz = y => (y - OFF) * TS;

  // ---------- primitive helpers ----------
  function lam(color, emissive) {
    const m = new T.MeshLambertMaterial({ color });
    if (emissive) m.emissive = new T.Color(emissive);
    return m;
  }
  function sh(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; }
  function bx(w, h, d, c, x = 0, y = 0, z = 0, em) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), lam(c, em));
    m.position.set(x, y, z); return sh(m);
  }
  function cyl(rt, rb, h, sg, c, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, sg), lam(c));
    m.position.set(x, y, z); return sh(m);
  }
  function cone(r, h, sg, c, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(new T.ConeGeometry(r, h, sg), lam(c));
    m.position.set(x, y, z); return sh(m);
  }
  function dod(r, c, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(new T.DodecahedronGeometry(r), lam(c));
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

  // log cabin, sample-style: log courses, corner logs, fat snow roof, warm windows
  function cabin(w, h, d, wallC) {
    const g = new T.Group();
    for (let i = 0; i < 3; i++) g.add(bx(w, h / 3, d, wallC, 0, h / 6 + (h / 3) * i, 0));
    const cs = Math.min(w, d) * 0.14;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) =>
      g.add(bx(cs, h + .04, cs, 0x6b4a2f, sx * w / 2, h / 2, sz * d / 2)));
    const roof = gable(w * 1.3, h * 0.85, d * 1.35, 0xf0f5fc);
    roof.position.y = h; g.add(roof);
    g.add(bx(.09, .26, .09, 0x5d5248, w * .28, h + h * .55, -d * .18));          // chimney
    g.add(bx(.13, .08, .13, 0xf0f5fc, w * .28, h + h * .55 + .15, -d * .18));    // chimney snow
    g.add(bx(w * .18, h * .55, .03, 0xd86a28, 0, h * .28, d / 2 + .01));         // orange door
    g.add(bx(w * .30, .05, .12, 0x9aa3b5, 0, .025, d / 2 + .07));                // stone step
    for (const sx of [-1, 1]) {                                                  // white-framed windows
      g.add(bx(.14, .14, .03, 0xf0f5fc, sx * w * .3, h * .58, d / 2 + .005));
      g.add(bx(.11, .11, .04, 0x3f7fd0, sx * w * .3, h * .58, d / 2 + .008, 0x9fc8ff));
    }
    return g;
  }

  // ---------- building factories (original procedural models) ----------
  const FACTORIES = {
    furnace(b, on) {
      const g = new T.Group();
      g.add(cyl(.54, .60, .22, 12, 0x3a3f4a, 0, .11, 0));                          // stone base
      g.add(bx(.16, .16, .04, 0x1a120c, 0, .13, .54, on ? 0xffc93c : 0x000000));   // firebox
      g.add(cyl(.34, .41, .72, 12, 0xe8622a, 0, .57, 0));                          // orange tower
      g.add(cyl(.38, .38, .08, 12, 0x3a3f4a, 0, .34, 0));                          // iron band low
      g.add(cyl(.36, .36, .08, 12, 0x3a3f4a, 0, .76, 0));                          // iron band high
      g.add(cyl(.39, .34, .10, 12, 0x2f333d, 0, .98, 0));                          // rim
      const core = cyl(.30, .30, .06, 12, 0x14100c, 0, 1.03, 0, on ? 0xffc93c : 0x000000);
      g.add(core);                                                                 // glowing mouth
      if (b.level >= 3) g.add(cyl(.44, .44, .06, 12, 0x555b66, 0, .55, 0));        // extra band
      if (b.level >= 5) g.add(cyl(.05, .12, .30, 6, 0x8a93a5, 0, 1.2, -.2));       // exhaust spike
      g.userData.core = core;
      return g;
    },
    tent() {
      return cabin(0.55, 0.34, 0.50, 0x8a6242);
    },
    sawmill() {
      const g = cabin(0.62, 0.36, 0.55, 0x7a5c3e);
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
      const g = cabin(0.55, 0.32, 0.50, 0x6e5a41);
      const a1 = cyl(.025, .025, .50, 5, 0x8a6a48, 0, .72, -.15); a1.rotation.z = Math.PI / 2; g.add(a1);
      const a2 = cyl(.025, .025, .50, 5, 0x8a6a48, 0, .72, -.15); a2.rotation.x = Math.PI / 2; g.add(a2);
      return g;
    },
    clinic() {
      const g = cabin(0.58, 0.34, 0.52, 0xcfd6e4);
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
      const g = cabin(0.58, 0.32, 0.50, 0x7a6a55);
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
      const g = cabin(0.50, 0.30, 0.45, 0x6e7a8a);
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
    if (seedf(x, y, 0) >= 0.45) {                          // pine on ~55% of frozen tiles
      const ox = (seedf(x, y, 1) - .5) * .5, oz = (seedf(x, y, 2) - .5) * .5;
      g.add(cyl(.04, .05, .18, 5, 0x6b4a2f, ox, .09, oz));
      g.add(cone(.22, .36, 6, 0x2e5d46, ox, .34, oz));
      g.add(cone(.17, .10, 6, 0xeef4fb, ox, .45, oz));      // snow band
      g.add(cone(.13, .24, 6, 0x386e54, ox, .55, oz));
      g.add(cone(.07, .12, 6, 0xeef4fb, ox, .68, oz));      // snowy tip
    }
    if (seedf(x, y, 3) >= 0.4) {                           // snowdrifts on ~60%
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

  // ---------- scene setup ----------
  function init() {
    renderer = new T.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;

    scene = new T.Scene();
    scene.background = new T.Color(0x9fc3e8);
    scene.fog = new T.Fog(0x9fc3e8, 20, 55);   // subtle depth haze, keeps town crisp

    cam = new T.PerspectiveCamera(38, 1, 0.1, 100);
    cam.position.set(8, 6.4, 10.2);          // close, low mobile-style view
    cam.lookAt(0, 0.7, 0);

    hemi = new T.HemisphereLight(0xbcd6ff, 0x4a4238, 0.8);
    scene.add(hemi);
    sun = new T.DirectionalLight(0xfff2d8, 0.95);
    sun.position.set(8, 12, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -10; sc.right = 10; sc.top = 10; sc.bottom = -10; sc.far = 40;
    scene.add(sun);

    fireLight = new T.PointLight(0xff8c3a, 1.6, 0, 1);   // distance set per frame
    fireLight.position.set(0, 1.4, 0);
    scene.add(fireLight);

    // ground slabs (one material each, colors lerp when melting)
    const gGeo = new T.BoxGeometry(TS, 0.22, TS);
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      const m = new T.Mesh(gGeo, lam(0xe8f0fa));
      m.position.set(wx(x), -0.11, wz(y));
      m.receiveShadow = true;
      m.userData = { x, y, cur: new T.Color(0xe8f0fa) };
      scene.add(m);
      tileMeshes.push(m);
    }

    // furnace heat-glow disc (radial-gradient texture, additive)
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const c2 = cv.getContext('2d');
    const gr = c2.createRadialGradient(128, 128, 10, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,150,60,0.55)');
    gr.addColorStop(0.6, 'rgba(255,120,40,0.18)');
    gr.addColorStop(1, 'rgba(255,110,30,0)');
    c2.fillStyle = gr; c2.fillRect(0, 0, 256, 256);
    glowDisc = new T.Mesh(
      new T.CircleGeometry(1, 48),
      new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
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
    snowPts = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 0.07, transparent: true, opacity: 0.75 }));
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
    stars = new T.Points(stg, new T.PointsMaterial({ color: 0xcfe0ff, size: 0.14, transparent: true, opacity: 0 }));
    scene.add(stars);

    // ---- environment: sky dome, snowfield, plateau, mountains, clouds ----
    const skyCv = document.createElement('canvas');
    skyCv.width = 4; skyCv.height = 256;
    const scx = skyCv.getContext('2d');
    const sgr = scx.createLinearGradient(0, 0, 0, 256);
    sgr.addColorStop(0, '#3f8fe0');
    sgr.addColorStop(0.6, '#7fb8ef');
    sgr.addColorStop(1, '#dcecfb');
    scx.fillStyle = sgr; scx.fillRect(0, 0, 4, 256);
    skyDome = new T.Mesh(
      new T.SphereGeometry(55, 16, 12),
      new T.MeshBasicMaterial({ map: new T.CanvasTexture(skyCv), side: T.BackSide, fog: false }));
    scene.add(skyDome);

    groundDisc = new T.Mesh(new T.CircleGeometry(50, 40), lam(0xe9f0f9));   // endless snowfield
    groundDisc.rotation.x = -Math.PI / 2;
    groundDisc.position.y = -0.24;
    scene.add(groundDisc);

    const plateau = new T.Mesh(new T.CylinderGeometry(10.8, 11.6, 1.7, 48), lam(0xdfe9f6));
    plateau.position.y = -1.06;                                            // top just under tiles
    scene.add(plateau);

    // ring of snow-capped mountains
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.35;
      const r = 17 + (i % 3) * 2.5;
      const h = 3.5 + ((i * 37) % 40) / 10;
      const mx = Math.cos(a) * r, mz = Math.sin(a) * r;
      const mtn = new T.Group();
      mtn.add(cone(2.2 + h * 0.22, h, 5, 0x7a9fd0, 0, h / 2 - 0.2, 0));
      mtn.add(cone(0.9 + h * 0.09, h * 0.38, 5, 0xf0f5fc, 0, h - h * 0.19 - 0.2, 0));
      mtn.position.set(mx, 0, mz);
      mtn.rotation.y = a;
      scene.add(mtn);
    }

    // drifting clouds (flattened sphere clusters)
    for (let i = 0; i < 5; i++) {
      const cl = new T.Group();
      const base = 0.7 + (i % 3) * 0.25;
      [[0, 0, 0, 1], [.8, .1, .2, .75], [-.75, .05, -.1, .7]].forEach(([ox, oy, oz, s]) => {
        const puff = new T.Mesh(new T.SphereGeometry(base * s, 8, 6),
          new T.MeshBasicMaterial({ color: 0xffffff, fog: false }));
        puff.scale.y = 0.6;
        puff.position.set(ox * base, oy, oz * base);
        cl.add(puff);
      });
      cl.position.set((i - 2) * 9, 9 + (i % 3) * 1.6, -6 + (i % 4) * 4);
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
      sp.position.set(0, 0.5, 0);
      scene.add(sp); flames.push(sp);
    }
    for (let i = 0; i < 8; i++) {
      const sp = new T.Sprite(new T.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false }));
      sp.userData = { t: Math.random() * 2, life: 2 + Math.random() * 1.2 };
      sp.position.set(0, 0.75, -0.14);
      scene.add(sp); smokes.push(sp);
    }

    // build ghost + selection marker + supply crate
    ghost = plane(0x7ee08a, 0.35); ghost.visible = false; scene.add(ghost);
    selMark = plane(0xff9a3c, 0.30); selMark.visible = false; scene.add(selMark);
    crateGrp = new T.Group();
    crateGrp.add(bx(.30, .30, .30, 0xd9a441, 0, .15, 0));
    crateGrp.add(bx(.32, .07, .32, 0xb9862f, 0, .32, 0));
    crateGrp.visible = false;
    scene.add(crateGrp);

    // buried-treasure glint: golden gem hovering over a snow mound
    treasureGrp = new T.Group();
    treasureGrp.add(dod(.14, 0xffd75e, 0, .30, 0));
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
      // trampled paths appear beside buildings
      const tiles = api.state().tiles;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
        const n = tiles[(ud.y + dy) * GRID + (ud.x + dx)];
        return n && n.b;
      });
      if (near && d > 0) return 0x574a3c;
      return (ud.x + ud.y) % 2 ? 0x655647 : 0x6d5c4b;
    }
    if (d === rad + 1) return 0xd3e2f2;                             // thawing edge
    return (ud.x + ud.y) % 2 ? 0xdde7f3 : 0xe6edf7;                 // snow
  }
  function updateTiles(dt) {
    for (const m of tileMeshes) {
      tmpColor.setHex(tileTarget(m.userData));
      m.userData.cur.lerp(tmpColor, Math.min(1, dt * 3));           // smooth melt
      m.material.color.copy(m.userData.cur);
    }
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
      if (cur) { scene.remove(cur.grp); buildGrps.delete(i); }
      if (b) {
        const grp = FACTORIES[b.type](b, S.furnaceOn);
        grp.position.set(wx(t.x), 0, wz(t.y));
        grp.scale.y = 1 + 0.15 * (b.level - 1);
        grp.userData.born = performance.now();
        grp.userData.baseY = grp.scale.y;
        if (frozen) grp.traverse(o => {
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
      const want = !t.b && api.cheby(t.x, t.y) > rad;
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
    // big head, skin face poking out of the hood
    const head = new T.Mesh(new T.SphereGeometry(.105, 12, 10), lam(SKIN));
    head.position.set(0, .50, .028); sh(head); head.userData.part = 'head'; g.add(head);
    // hood dome (parka color) behind the face
    const dome = new T.Mesh(new T.SphereGeometry(.125, 12, 10), lam(c));
    dome.position.set(0, .515, -.028); dome.scale.set(1, 1.05, 1); sh(dome); dome.userData.part = 'dome'; g.add(dome);
    // cream fur ring framing the face
    const ring = new T.Mesh(new T.TorusGeometry(.088, .034, 8, 14), lam(FUR));
    ring.position.set(0, .505, .078); sh(ring); ring.userData.part = 'hood'; g.add(ring);
    // simple black oval eyes
    for (const s of [-1, 1]) {
      const eye = new T.Mesh(new T.SphereGeometry(.014, 6, 5), lam(0x141414));
      eye.scale.set(1, 1.5, .6);
      eye.position.set(s * .040, .515, .126); eye.userData.part = 'eye'; g.add(eye);
    }
    g.userData = { tx: 0, tz: 0, pause: 0, speed: .45 + Math.random() * .3, phase: Math.random() * 6 };
    return g;
  }
  function randomMelted() {
    const S = api.state();
    const rad = api.heatRadius();
    const opts = S.tiles.filter(t => api.cheby(t.x, t.y) <= rad);
    const t = opts[(Math.random() * opts.length) | 0] || S.tiles[OFF * GRID + OFF];
    return { x: wx(t.x) + (Math.random() - .5) * .6, z: wz(t.y) + (Math.random() - .5) * .6 };
  }
  function updateWalkers(now, dt) {
    const S = api.state();
    const want = Math.min(Math.max(0, S.pop - Math.ceil(S.sick)), 12);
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
          w.position.x += (dx / dist) * ud.speed * dt;
          w.position.z += (dz / dist) * ud.speed * dt;
          w.rotation.y = Math.atan2(dx, dz);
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
    fireLight.intensity = on ? (1.5 + (S.storm.active ? 0.4 : 0)) * flick : 0;
    fireLight.distance = (rad + 2.5) * TS;

    glowDisc.visible = rad > 0;
    if (glowDisc.visible) {
      const r = (rad + 0.9) * TS * flick;
      glowDisc.scale.set(r, r, 1);
      glowDisc.material.opacity = 0.75 + 0.15 * Math.sin(now / 140);
    }

    const fg = buildGrps.get(OFF * GRID + OFF);
    if (fg && fg.grp.userData.core) {
      fg.grp.userData.core.material.emissiveIntensity = on ? 1.4 * flick : 0.2;
    }

    for (const sp of flames) {
      sp.visible = on;
      if (!on) continue;
      const ud = sp.userData;
      ud.t += dt;
      if (ud.t >= ud.life) {
        ud.t = 0;
        sp.position.set((Math.random() - 0.5) * 0.16, 0.5, (Math.random() - 0.5) * 0.16 + 0.02);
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
        sp.position.set((Math.random() - 0.5) * 0.1, 0.75, -0.14);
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
    const n = storm ? SNOW_N : 320;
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
    snowPts.material.opacity = storm ? 0.95 : 0.75;
  }

  const dayBg = new T.Color(0x9fc3e8), nightBg = new T.Color(0x0b1626);
  const daySun = new T.Color(0xfff2d8), nightSun = new T.Color(0x7fa8ff);
  function updateDayNight() {
    const dk = api.darkness();
    scene.background.copy(dayBg).lerp(nightBg, dk);
    scene.fog.color.copy(scene.background);
    hemi.intensity = 0.8 - 0.45 * dk;
    sun.intensity = 0.95 - 0.8 * dk;
    sun.color.copy(daySun).lerp(nightSun, dk);
    stars.material.opacity = dk * 0.9;
    stars.visible = dk > 0.05;
  }

  function updateMarkers(now, dt) {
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

  // camera pulls in close early on and eases back as the warm zone grows
  function updateCamera() {
    const k = (11.5 + api.heatRadius() * 1.55) / 14.2;   // 14.2 = length of base offset
    cam.position.set(8 * k, 6.4 * k, 10.2 * k);
    cam.lookAt(0, 0.7, 0);
  }

  function draw(now, dt) {
    fit();
    updateCamera();
    updateTiles(dt);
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
