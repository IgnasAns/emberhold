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
  let glowDisc, snowPts, crateGrp, ghost, selMark;
  let flameTex, smokeTex, speeds;
  const tileMeshes = [];
  const buildGrps = new Map();   // tileIdx -> { sig, grp }
  const pineGrps = new Map();    // tileIdx -> grp
  const flames = [], smokes = [];
  let lastW = 0, lastH = 0, crateKey = '';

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

  // ---------- building factories (original procedural models) ----------
  const FACTORIES = {
    furnace(b, on) {
      const g = new T.Group();
      g.add(cyl(.40, .46, .30, 10, 0x3a3f4a, 0, .15, 0));
      g.add(bx(.20, .50, .20, 0x4a4f5a, 0, .50, -.14));                 // chimney
      const core = bx(.34, .24, .34, 0x14100c, 0, .32, .04, on ? 0xff7b2f : 0x000000);
      g.add(core);
      if (b.level >= 3) g.add(cyl(.47, .47, .07, 10, 0x555b66, 0, .34, 0));
      if (b.level >= 5) g.add(cyl(.05, .12, .30, 6, 0x8a93a5, 0, .85, -.14));
      g.userData.core = core;
      return g;
    },
    tent() {
      const g = new T.Group();
      const t = cone(.42, .55, 4, 0xb08968, 0, .275, 0);
      t.rotation.y = Math.PI / 4; g.add(t);
      g.add(bx(.15, .20, .03, 0x6b4a2f, 0, .10, .27));                  // door
      return g;
    },
    sawmill() {
      const g = new T.Group();
      g.add(bx(.60, .30, .55, 0x7a5c3e, 0, .15, 0));
      const r = cone(.50, .30, 4, 0x5d4f40, 0, .45, 0);
      r.rotation.y = Math.PI / 4; g.add(r);
      const l1 = cyl(.06, .06, .50, 6, 0x8a6a48, .12, .07, .30); l1.rotation.z = Math.PI / 2; g.add(l1);
      const l2 = cyl(.06, .06, .50, 6, 0x96754e, .12, .19, .30); l2.rotation.z = Math.PI / 2; g.add(l2);
      return g;
    },
    coalmine() {
      const g = new T.Group();
      g.add(bx(.55, .30, .50, 0x4a4a55, 0, .15, 0));
      g.add(bx(.22, .20, .04, 0x0c0c12, 0, .10, .26));                  // entrance
      g.add(dod(.09, 0x23232c, .22, .07, .30));
      g.add(dod(.07, 0x2b2b36, -.14, .05, .32));
      return g;
    },
    hunter() {
      const g = new T.Group();
      g.add(bx(.50, .30, .50, 0x6e5a41, 0, .15, 0));
      const r = cone(.42, .26, 4, 0x54452f, 0, .43, 0);
      r.rotation.y = Math.PI / 4; g.add(r);
      const a1 = cyl(.025, .025, .50, 5, 0x8a6a48, 0, .56, 0); a1.rotation.z = Math.PI / 2; g.add(a1);
      const a2 = cyl(.025, .025, .50, 5, 0x8a6a48, 0, .56, 0); a2.rotation.x = Math.PI / 2; g.add(a2);
      return g;
    },
    clinic() {
      const g = new T.Group();
      g.add(bx(.55, .32, .55, 0xe8e8f0, 0, .16, 0));
      const r = cone(.46, .28, 4, 0xb9c4d4, 0, .46, 0);
      r.rotation.y = Math.PI / 4; g.add(r);
      g.add(bx(.20, .06, .04, 0xd64545, 0, .20, .28));                  // cross
      g.add(bx(.06, .20, .04, 0xd64545, 0, .20, .28));
      return g;
    },
    watchtower() {
      const g = new T.Group();
      [[-.16, -.16], [.16, -.16], [-.16, .16], [.16, .16]]
        .forEach(([lx, lz]) => g.add(cyl(.03, .04, .55, 5, 0x6b5a45, lx, .275, lz)));
      g.add(bx(.50, .07, .50, 0x7a6a55, 0, .58, 0));
      const r = cone(.40, .28, 4, 0x54452f, 0, .76, 0);
      r.rotation.y = Math.PI / 4; g.add(r);
      return g;
    },
  };

  // snow-capped pines scattered on frozen tiles
  function pineWanted(x, y) {
    const s = Math.sin(x * 374761 + y * 668265) * 43758.5453;
    return (s - Math.floor(s)) >= 0.5;
  }
  function makePine(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    const f = s - Math.floor(s);
    const ox = (f - .5) * .5, oz = (((f * 7) % 1) - .5) * .5;
    const g = new T.Group();
    g.add(cyl(.04, .05, .18, 5, 0x6b4a2f, ox, .09, oz));
    g.add(cone(.22, .36, 6, 0x2e5d46, ox, .34, oz));
    g.add(cone(.16, .28, 6, 0x386e54, ox, .52, oz));
    g.add(cone(.09, .13, 6, 0xeef4fb, ox, .66, oz));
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
    scene.fog = new T.Fog(0x9fc3e8, 16, 42);

    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    cam.position.set(20, 18, 20);          // classic isometric angle
    cam.lookAt(0, 0, 0);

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

    // furnace flame + smoke sprites
    flameTex = makeSpriteTexture('255,150,50');
    smokeTex = makeSpriteTexture('120,120,130');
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
  }

  // ---------- per-frame updates ----------
  const tmpColor = new T.Color();
  function tileTarget(ud) {
    const rad = api.heatRadius();
    const d = api.cheby(ud.x, ud.y);
    if (d <= rad) return (ud.x + ud.y) % 2 ? 0x5d4f40 : 0x655648;   // melted earth
    if (d === rad + 1) return 0xcdddf0;                             // thawing edge
    return (ud.x + ud.y) % 2 ? 0xdfe9f5 : 0xe8f0fa;                 // snow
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
        if (frozen) grp.traverse(o => {
          if (o.isMesh) { o.material.emissive = new T.Color(0x14304a); o.material.emissiveIntensity = 0.7; }
        });
        scene.add(grp);
        buildGrps.set(i, { sig, grp });
      }
    }
  }

  function syncPines() {
    const S = api.state();
    const rad = api.heatRadius();
    for (const t of S.tiles) {
      const i = t.y * GRID + t.x;
      const has = pineGrps.get(i);
      const want = !t.b && api.cheby(t.x, t.y) > rad && pineWanted(t.x, t.y);
      if (want && !has) {
        const p = makePine(t.x, t.y);
        p.position.set(wx(t.x), 0, wz(t.y));
        scene.add(p); pineGrps.set(i, p);
      } else if (!want && has) {
        scene.remove(has); pineGrps.delete(i);
      }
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
  }

  function fit() {
    const w = canvas.clientWidth || 720, h = canvas.clientHeight || 720;
    if (w === lastW && h === lastH) return;
    lastW = w; lastH = h;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    const vs = GRID * TS * 0.62;
    cam.left = -vs * aspect; cam.right = vs * aspect;
    cam.top = vs; cam.bottom = -vs;
    cam.updateProjectionMatrix();
  }

  function draw(now, dt) {
    fit();
    updateTiles(dt);
    syncBuildings();
    syncPines();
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
