/* Emberhold Fishery — the 3D view. Owns the renderer, camera, lights and every
 * dynamic object; reads the simulation each frame and turns its events into
 * effects and sound. No game rules live here. */
(function (root) {
  'use strict';
  const T = root.THREE, G = root.EmberholdGfx, Sim = root.EmberholdFisherySim, W3 = root.EmberholdWorld, FXL = root.EmberholdFx;
  if (!T || !G || !Sim || !W3 || !FXL) return;
  const { X, Z, MAX_LINES, lineZ, LAKE } = Sim;
  const TAU = Math.PI * 2;
  const clamp = G.clamp, smooth = G.smooth;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const easeOutBack = t => { const c = 1.70158; t -= 1; return 1 + (c + 1) * t * t * t + c * t * t; };
  const angDiff = Sim.angleDiff;
  const CAM = { yaw: Math.PI / 4, pitch: 53 * Math.PI / 180, fov: 30 };

  // every new lake has its own ice and daylight, so moving on shows at a glance
  const LOOKS = [
    { ice: 0, sky: 0xe3eaf6, light: 0xeef4ff },      // home: clear blue
    { ice: 0xf59ac0, sky: 0xf3e2ee, light: 0xffeaf4 },      // rose dusk
    { ice: 0x7fd8a4, sky: 0xdff0e6, light: 0xecfff2 },      // green ice
    { ice: 0xa892ee, sky: 0xe4def5, light: 0xf0eaff },      // violet evening
    { ice: 0xf2c065, sky: 0xf6ecd6, light: 0xfff6e2 },      // golden morning
    { ice: 0x8ba0b6, sky: 0xc9d3de, light: 0xdfe8f2 },      // storm grey
  ];
  function create(opts) {
    const sim = opts.sim, canvas = opts.canvas, audio = opts.audio || { play() {}, set() {} };
    const quality = Object.assign({ pixelRatio: Math.min(root.devicePixelRatio || 1, 2), shadowSize: 2048, softShadows: true, aa: true, lowTex: false, snow: 260 }, opts.quality);
    const renderer = new T.WebGLRenderer({ canvas, antialias: quality.aa, powerPreference: 'high-performance', alpha: false });
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = quality.softShadows ? T.PCFSoftShadowMap : T.PCFShadowMap;
    renderer.localClippingEnabled = true;
    const scene = new T.Scene();
    const water = Sim.waterOf(sim.S), look = LOOKS[water % LOOKS.length];
    scene.background = G.col(look.sky);
    scene.fog = new T.Fog(G.col(look.sky), 62, 150);
    const camera = new T.PerspectiveCamera(CAM.fov, 16 / 9, 1, 260);
    const env = G.envCube();

    // lights: soft sky fill + a high warm sun from the north-west (shadows fall down-right on screen)
    const hemi = new T.HemisphereLight(G.col(look.light), G.col(0xaebde0), 0.63);
    scene.add(hemi);
    const sun = new T.DirectionalLight(G.col(0xfff1de), 0.35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
    const sc = sun.shadow.camera;
    sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 110;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035;
    scene.add(sun); scene.add(sun.target);
    const SUN_OFF = new T.Vector3(-9, 26, -13);
    if (quality.hemi !== undefined) hemi.intensity = quality.hemi;
    if (quality.sun !== undefined) sun.intensity = quality.sun;

    // materials
    const mats = {
      lit: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, envMap: env, envMapIntensity: 0.4 }),
      gloss: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.04, envMap: env, envMapIntensity: 0.32 }),
      metal: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.45, envMap: env, envMapIntensity: 0.7 }),
      matte: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, envMap: env, envMapIntensity: 0.18 }),
    };

    const world = W3.create({ scene, mats, quality, env, lake: water });
    if (look.ice) world.ice.material.onBeforeCompile = shader => {      // repaint the blue ice, keep its light and dark streaks
      shader.uniforms.uIce = { value: G.col(look.ice) };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uIce;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          float iceL = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = mix(uIce * (0.3 + 1.5 * iceL), diffuseColor.rgb, 0.08);`);
    };
    world.dress(sim.S.levels);
    for (let k = 0; k < sim.S.lines; k++) world.buildLine(k);
    world.setLocked(sim.S.lines);
    let knownLines = sim.S.lines, opening = true;       // `opening`: what is there on the first picture is simply there, it does not grow in

    // ------------------------------------------------------------------ fx
    const discTex = G.softDisc();
    const glowTex = G.glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    const pool = new FXL.ParticlePool(900, discTex, false);
    const poolAdd = new FXL.ParticlePool(500, glowTex, true);
    const poolFlame = new FXL.ParticlePool(260, G.flameTexture(), true);
    scene.add(pool.mesh); scene.add(poolAdd.mesh); scene.add(poolFlame.mesh);
    const snowfall = new FXL.Snowfall(quality.snow, discTex);
    scene.add(snowfall.mesh);
    const lin = G.lin;
    const COL = {
      snow: [...lin(0xffffff), 0.9], ice: [...lin(0xcdf0ff), 0.95], icedark: [...lin(0x6fc4f0), 0.9],
      fire: [...lin(0xff9a2a), 0.9], fireend: [...lin(0xff3b10), 0], yellow: [...lin(0xffe27a), 1],
      fireHot: [...lin(0xff8a22), 0.5], yellowSoft: [...lin(0xffd35a), 0.4],
      flame: [...lin(0xff7a12), 0.85], flameEnd: [...lin(0xd42a0a), 0], flameCore: [...lin(0xffd23a), 0.9],
      steam: [...lin(0xffffff), 0.45], spark: [...lin(0xfff0b0), 1], green: [...lin(0x4cf046), 1], white: [...lin(0xffffff), 1],
      water: [...lin(0x5fc6f2), 0.9],
    };
    const rnd = Math.random;
    /** How many particles are due now at `rate` a second; none while the game stands still. */
    const due = (dt, rate) => { const n = dt * rate; return Math.floor(n) + (rnd() < n % 1 ? 1 : 0); };
    function burst(p, n, x, y, z, o) {
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU, s = (o.speed || 3) * (0.4 + rnd() * 0.8), up = (o.up === undefined ? 3 : o.up) * (0.4 + rnd() * 0.9);
        p.emit({ x: x + (rnd() - 0.5) * (o.spread || 0.3), y, z: z + (rnd() - 0.5) * (o.spread || 0.3), vx: Math.cos(a) * s, vy: up, vz: Math.sin(a) * s,
          life: (o.life || 0.8) * (0.7 + rnd() * 0.6), s0: o.s0 || 0.12, s1: o.s1 === undefined ? (o.s0 || 0.12) * 0.4 : o.s1,
          c0: o.c0 || COL.ice, c1: o.c1, grav: o.grav === undefined ? 9 : o.grav, drag: o.drag || 0.5, spin: (rnd() - 0.5) * 6, rot: rnd() * TAU });
      }
    }

    // labels, sprites -----------------------------------------------------------------------------
    const spriteCache = new Map();
    function textTexture(text, style) {
      const key = style + '|' + text;
      let e = spriteCache.get(key);
      if (!e) {
        const o = style === 'weight' ? {} :
          style === 'locked' ? { top: '#ff9b9b', bottom: '#e03a3a', shadow: '#6a1212' } :
          style === 'cash' ? { top: '#9bff8a', bottom: '#2cc734', shadow: '#0e5a1a', size: 84 } :
          style === 'up' ? { top: '#fff1a6', bottom: '#ffb52e', shadow: '#7a4a05', size: 80 } :
          style === 'pad' ? { top: '#ffffff', bottom: '#e3eeff', stroke: '#2b3550', shadow: '#10162a', size: 60, italic: false } : { top: '#ffffff', bottom: '#cfe6ff', shadow: '#2a4a7a', size: 70 };
        e = G.textSprite(text, o);
        spriteCache.set(key, e);
        if (spriteCache.size > 160) { const first = spriteCache.keys().next().value; spriteCache.get(first).texture.dispose(); spriteCache.delete(first); }
      }
      return e;
    }
    const floaters = [];
    function floatText(text, x, y, z, style, life, rise) {
      const e = textTexture(text, style || 'cash');
      const spr = new T.Sprite(new T.SpriteMaterial({ map: e.texture, transparent: true, depthWrite: false, depthTest: false }));
      const h = style === 'up' ? 0.85 : 0.7;
      spr.scale.set(h * e.aspect, h, 1); spr.position.set(x, y, z); spr.renderOrder = 60;
      scene.add(spr);
      floaters.push({ spr, t: 0, life: life || 1.1, rise: rise || 1.6, y0: y, sx: h * e.aspect, sy: h });
    }
    const labelMat = new T.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false });
    const label = new T.Sprite(labelMat); label.renderOrder = 61; label.visible = false; scene.add(label);
    const barBgTex = (() => { const c = G.canvas(256, 64), g = c.getContext('2d'); G.roundRect(g, 3, 3, 250, 58, 29); g.fillStyle = 'rgba(20,30,50,.88)'; g.fill(); g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke(); return G.tex(c); })();
    const barFillTex = (() => { const c = G.canvas(256, 64), g = c.getContext('2d'); G.roundRect(g, 10, 10, 236, 44, 22); const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#b6f4ff'); gr.addColorStop(1, '#2fa8f0'); g.fillStyle = gr; g.fill(); return G.tex(c); })();
    const barBg = new T.Sprite(new T.SpriteMaterial({ map: barBgTex, transparent: true, depthTest: false, depthWrite: false })); barBg.scale.set(2.0, 0.5, 1); barBg.renderOrder = 61; barBg.visible = false; scene.add(barBg);
    const barFill = new T.Sprite(new T.SpriteMaterial({ map: barFillTex, transparent: true, depthTest: false, depthWrite: false })); barFill.center.set(0, 0.5); barFill.renderOrder = 62; barFill.visible = false; scene.add(barFill);

    // ----------------------------------------------------------------- fish
    const fishGeos = {}, fishBodyGeos = {}, shardGeos = {};
    const shardMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.85, envMap: env, envMapIntensity: 1.0 });
    const clipConstFar = 1e4;
    const shellMat = new T.MeshStandardMaterial({ color: G.col(0xc9eeff), roughness: 0.08, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false, envMap: env, envMapIntensity: 0.8 });
    const crackTex = G.crackDecal(), holeTex = G.holeDecal();
    const fishViews = new Map();
    function fishView(f) {
      let fv = fishViews.get(f.id);
      if (fv) return fv;
      const kind = f.tier;
      const geo = fishGeos[kind] || (fishGeos[kind] = G.models.fish(kind, water));
      const body = fishBodyGeos[kind] || (fishBodyGeos[kind] = G.models.fishBody(kind));
      const group = new T.Group();
      const clip = new T.Plane(new T.Vector3(-1, 0, 0), clipConstFar);
      const mat = G.fishMaterial({ water, kind, gold: f.gold, env, cookX: X.arch - 0.1, size: quality.lowTex ? 256 : 512 });
      mat.clippingPlanes = [clip]; mat.clipShadows = true;
      const mesh = new T.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
      const shell = new T.Mesh(body, shellMat); shell.scale.set(1.05, 1.1, 1.16); shell.position.y = 0.012; shell.renderOrder = 4;
      group.add(shell);
      const shards = new T.Mesh(shardGeos[kind] || (shardGeos[kind] = G.models.iceShards(kind)), shardMat); shards.castShadow = true; shards.renderOrder = 4;
      group.add(shards);
      const crack = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: crackTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      crack.rotation.x = -Math.PI / 2; crack.renderOrder = 3;
      scene.add(crack);
      scene.add(group);
      fv = { id: f.id, group, mesh, mat, clip, shell, shards, crack, y: 0.1, tilt: 0, wob: 0, shake: 0, cooked: 0, hazeT: 0 };
      fishViews.set(f.id, fv);
      return fv;
    }
    function dropFishView(id) {
      const fv = fishViews.get(id);
      if (!fv) return;
      scene.remove(fv.group); scene.remove(fv.crack);
      fv.mat.dispose(); fv.crack.material.dispose(); fv.crack.geometry.dispose();
      fishViews.delete(id);
    }
    const holes = [];
    function addHole(f) {
      const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: holeTex, transparent: true, opacity: 0.96, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
      m.rotation.x = -Math.PI / 2; m.rotation.z = f.h; m.rotation.order = 'YXZ';
      m.rotation.set(-Math.PI / 2, -f.h, 0);
      m.scale.set(f.len * 1.05, f.len * 0.46, 1); m.position.set(f.x, 0.05, f.z); m.renderOrder = 3;
      scene.add(m); holes.push({ m, t: 0, life: 16 });
    }
    const rope = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1, 6), new T.MeshBasicMaterial({ color: G.col(0x2c55ff) }));
    const ropeUp = new T.Vector3(0, 1, 0), ropeDir = new T.Vector3(), ropeA = new T.Vector3(), ropeB = new T.Vector3();
    const ropes = [];
    function ropeFor(k) {
      if (!ropes[k]) { const m = rope.clone(); m.visible = false; m.castShadow = true; scene.add(m); ropes[k] = m; }
      return ropes[k];
    }

    // ------------------------------------------------------------ characters
    const playerMesh = G.models.player(mats, G.outfits[sim.S.wear]);
    scene.add(playerMesh);
    const parts = n => playerMesh.getObjectByName(n);
    const pBody = parts('body'), legL = parts('legL'), legR = parts('legR'), armL = parts('armL'), armR = parts('armR'), pSaw = parts('saw'), pDisc = pSaw.getObjectByName('sawDisc');
    /** Changing clothes swaps the shapes; the moving parts stay the same objects. */
    function dress() {
      const fresh = G.models.player(mats, G.outfits[sim.S.wear]), swap = (to, from) => { to.geometry.dispose(); to.geometry = from.geometry; };
      swap(pBody, fresh.getObjectByName('body'));
      for (const p of [legL, legR, armL, armR]) swap(p.children[0], fresh.getObjectByName(p.name).children[0]);
    }
    const PS = 1.1;
    playerMesh.scale.setScalar(PS);
    const stackMesh = new T.InstancedMesh(G.models.bill(), mats.matte, 96);
    stackMesh.castShadow = true; stackMesh.frustumCulled = false; stackMesh.count = 0;
    const stackGroup = new T.Group(); stackGroup.add(stackMesh); playerMesh.add(stackGroup);
    stackGroup.position.set(-0.52, 0.0, -0.2);
    const pv = { x: sim.player.x, z: sim.player.z, y: 0, rot: 0, walk: 0, lean: 0, shown: -1, sway: [0, 0], bobT: 0, sawT: 0 };
    // the pet walks in the angler's footsteps, so it never cuts through a machine
    const pet = { kind: '', m: null, trail: [], walk: 0, rot: 0, y: 0, x: 0, z: 0, hop: 0 };
    function syncPet(dt) {
      const p = sim.player, want = sim.S.pet || '';
      if (want !== pet.kind) {
        if (pet.m) { scene.remove(pet.m); pet.m.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
        pet.kind = want; pet.m = null; pet.trail.length = 0;
        if (want) { pet.m = G.models.pet(want, mats); pet.m.scale.setScalar(1.15); scene.add(pet.m); pet.x = p.x - Math.cos(p.heading) * 1.2; pet.z = p.z - Math.sin(p.heading) * 1.2; pet.rot = pv.rot; pet.hop = 1; }
      }
      if (!pet.m) return;
      const T0 = pet.trail, last = T0[T0.length - 1];
      if (last && Math.hypot(p.x - last.x, p.z - last.z) > 3) { T0.length = 0; pet.x = p.x; pet.z = p.z; }        // the angler was put somewhere else
      if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.18) T0.push({ x: p.x, z: p.z });
      const near = Math.hypot(p.x - pet.x, p.z - pet.z);
      let step = near > 1.75 ? Math.min(near - 1.7, Math.max(p.speed, 2.4) * 1.08 * dt) : 0, moved = 0;
      while (step > 1e-4 && T0.length) {
        const to = T0[0], d = Math.hypot(to.x - pet.x, to.z - pet.z);
        if (d <= step) { pet.x = to.x; pet.z = to.z; step -= d; moved += d; T0.shift(); if (d > 0.01) continue; }
        else { pet.rot += angDiff(pet.rot, Math.atan2(to.x - pet.x, to.z - pet.z)) * (1 - Math.exp(-dt * 9)); pet.x += (to.x - pet.x) / d * step; pet.z += (to.z - pet.z) / d * step; moved += step; step = 0; }
      }
      const go = dt > 0 ? Math.min(1, moved / dt / 2.2) : 0;
      if (dt > 0) pet.go = (pet.go || 0) + (go - (pet.go || 0)) * (1 - Math.exp(-dt * 10));
      if (!go && near < 2.5) pet.rot += angDiff(pet.rot, Math.atan2(p.x - pet.x, p.z - pet.z)) * (1 - Math.exp(-dt * 3));      // looks up at you
      pet.walk += dt * (1.6 + pet.go * 10);
      pet.hop = Math.max(0, pet.hop - dt * 1.4);
      const w = pet.walk, k = pet.go, body = pet.m.getObjectByName('petBody'), a = pet.m.getObjectByName('petLegA'), b = pet.m.getObjectByName('petLegB');
      pet.y += (groundHeight(pet.x, pet.z) - pet.y) * (1 - Math.exp(-dt * 14));
      pet.m.position.set(pet.x, pet.y + Math.abs(Math.sin(w)) * 0.07 * k + Math.abs(Math.sin(pet.hop * Math.PI * 2)) * 0.35, pet.z);
      pet.m.rotation.y = pet.rot;
      if (a) { a.rotation.x = Math.sin(w) * 0.65 * k; b.rotation.x = -a.rotation.x; body.rotation.x = Math.sin(w * 2) * 0.035 * k; body.rotation.z = Math.sin(w * 0.9) * 0.02; }
      else if (pet.kind === 'penguin') { body.rotation.z = Math.sin(w) * (0.03 + 0.17 * k); body.rotation.y = Math.sin(w) * 0.1 * k; }
      else { body.rotation.x = Math.sin(w) * (0.015 + 0.09 * k); body.rotation.z = Math.sin(w * 0.5) * 0.02; }
    }
    const helperViews = new Map();
    const helperPal = { parka: 0xf08a2a, hood: 0xff9f40, pack: 0x4aa3d8, roll: 0xf0e8d0 };
    function helperView(h) {
      let v = helperViews.get(h.id);
      if (!v) {
        const m = G.models.player(mats, helperPal); m.scale.setScalar(PS * 0.95); scene.add(m);
        v = { m, walk: Math.random() * 6, rot: Math.PI / 2 - h.heading, y: 0, saw: m.getObjectByName('saw'), disc: m.getObjectByName('saw').getObjectByName('sawDisc'), legL: m.getObjectByName('legL'), legR: m.getObjectByName('legR'), armL: m.getObjectByName('armL'), armR: m.getObjectByName('armR') };
        helperViews.set(h.id, v);
      }
      return v;
    }

    // customers (instanced), their steaks and speech bubbles ----------------------------------------
    const MAXC = 140;
    const custGeo = G.models.customer();
    const custMesh = new T.InstancedMesh(custGeo, G.crowdMaterial(mats.matte), MAXC);   // own material: it is the only mesh with per-instance colour
    custMesh.castShadow = true; custMesh.receiveShadow = true; custMesh.frustumCulled = false; custMesh.count = 0;
    custMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAXC * 3), 3);
    const custHat = new T.InstancedBufferAttribute(new Float32Array(MAXC * 3), 3); custGeo.setAttribute('instanceHat', custHat);
    scene.add(custMesh);
    const steakGeo = G.models.steak();
    const carryMesh = new T.InstancedMesh(steakGeo, mats.matte, MAXC * 3);
    carryMesh.castShadow = true; carryMesh.frustumCulled = false; carryMesh.count = 0; scene.add(carryMesh);
    const custView = new Map();
    const bubbleTex = new Map();
    function bubbleFor(n) {
      let t = bubbleTex.get(n);
      if (!t) {
        const c = G.canvas(256, 256), g = c.getContext('2d');
        g.drawImage(G.bubbleTexture().image, 0, 0);
        if (n > 1) {
          g.font = '700 68px Fredoka,"Arial Rounded MT Bold","Arial Black",Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 12; g.lineJoin = 'round';
          g.strokeStyle = '#fff'; g.strokeText('x' + n, 196, 186); g.fillStyle = '#d0481a'; g.fillText('x' + n, 196, 186);
        }
        t = G.tex(c); bubbleTex.set(n, t);
      }
      return t;
    }
    const bubbles = [];
    function bubbleSprite(i) {
      let s = bubbles[i];
      if (!s) { s = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false })); s.renderOrder = 55; s.scale.set(1.15, 1.15, 1); scene.add(s); bubbles[i] = s; }
      return s;
    }

    // per line dynamic meshes: steak pile, cash bundles, flying things ---------------------------------
    const lineDyn = [];
    const PILE_MAX = sim.cap.pile, BUNDLE_MAX = 168;
    const bundleGeo = G.models.bundle();
    function heapPos(i) {
      // deterministic messy heap on the serving plate: layers of tilted discs
      const layerCaps = [24, 20, 17, 14, 12, 10, 8, 7, 5, 3];
      let layer = 0, rest = i;
      while (rest >= layerCaps[layer] && layer < layerCaps.length - 1) { rest -= layerCaps[layer]; layer++; }
      const cap = layerCaps[layer];
      const rr = G.rngOf(i * 977 + 13);
      const ring = Math.sqrt((rest + 0.5) / cap);
      const a = rest * 2.39996 + rr() * 0.6;
      const rad = (1.3 - layer * 0.115) * ring;
      return { x: X.pile + Math.cos(a) * rad * 1.05, y: 0.1 + layer * 0.145 + rr() * 0.05, z: Math.sin(a) * rad * 1.1, ry: rr() * TAU, rx: (rr() - 0.5) * 0.5, rz: (rr() - 0.5) * 0.5 };
    }
    const heap = Array.from({ length: PILE_MAX }, (_, i) => heapPos(i));
    function buildLineDyn(k) {
      if (lineDyn[k]) return;                               // idempotent, like world.buildLine
      const L = world.lines[k];
      const pile = new T.InstancedMesh(steakGeo, mats.matte, PILE_MAX); pile.castShadow = true; pile.receiveShadow = true; pile.frustumCulled = false; pile.count = 0;
      const cash = new T.InstancedMesh(bundleGeo, mats.matte, BUNDLE_MAX); cash.castShadow = true; cash.receiveShadow = true; cash.frustumCulled = false; cash.count = 0;
      L.group.add(pile); L.group.add(cash);
      const tagArt = textTexture('MAX', 'up'), tag = new T.Sprite(new T.SpriteMaterial({ map: tagArt.texture, transparent: true, depthWrite: false, depthTest: false }));
      tag.scale.set(0.95 * tagArt.aspect, 0.95, 1); tag.position.set(X.pile, 2.7, 0); tag.renderOrder = 58; tag.visible = false; L.group.add(tag);
      lineDyn[k] = { pile, cash, tag, shownPile: -1, shownCash: -1, jam: 0 };
    }
    for (let k = 0; k < sim.S.lines; k++) buildLineDyn(k);
    const fly = { steaks: new T.InstancedMesh(steakGeo, mats.matte, 140), bills: new T.InstancedMesh(G.models.bill(), mats.matte, 140) };
    fly.steaks.frustumCulled = fly.bills.frustumCulled = false; fly.steaks.castShadow = true; fly.bills.castShadow = true;
    scene.add(fly.steaks); scene.add(fly.bills);
    const flights = [];            // {kind, from:[x,y,z], to:fn|[..], t, dur, arc, spin}
    const dm = new T.Object3D();
    const stackSpring = { side: { at: 0, v: 0 }, back: { at: 0, v: 0 } };

    // pads ----------------------------------------------------------------------------------------------
    const padViews = new Map();
    const padGeo = new T.PlaneGeometry(2.6, 2.6);
    const ringGeo = new T.RingGeometry(1.2, 1.34, 40);
    function padView(p) {
      let v = padViews.get(p.id);
      if (v) return v;
      const canvasEl = G.padCanvas(), texture = G.tex(canvasEl);
      const mat = new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
      const mesh = new T.Mesh(padGeo, mat);
      mesh.rotation.order = 'YXZ'; mesh.rotation.set(-Math.PI / 2, -Math.PI / 4, 0);
      mesh.position.set(p.x, 0.045, p.z); mesh.renderOrder = 2;
      const pulse = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: G.col(0x9bffb0), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
      pulse.rotation.x = -Math.PI / 2; pulse.position.set(p.x, 0.05, p.z); pulse.renderOrder = 3;
      scene.add(mesh); scene.add(pulse);
      v = { p, mesh, pulse, texture, canvas: canvasEl, key: '', born: opening ? sim.t - 9 : sim.t, scale: opening ? 1 : 0 };
      padViews.set(p.id, v);
      return v;
    }
    function dropPadView(id) {
      const v = padViews.get(id); if (!v) return;
      scene.remove(v.mesh); scene.remove(v.pulse); v.texture.dispose(); v.mesh.material.dispose(); v.pulse.material.dispose();
      padViews.delete(id);
    }
    const PAD_NAMES = { winch: 'Winch', slicer: 'Slicer', saw: 'Ice saw', price: 'Steak price', boots: 'Boots', magnet: 'Cash magnet', helper: 'Hire cutter', line: 'New line', lake: 'New lake' };
    const padLabel = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false }));
    padLabel.renderOrder = 59; padLabel.visible = false; scene.add(padLabel);
    function syncPadLabel() {
      let near = null, nd = 3.6;
      for (const p of sim.pads) { const d = Math.hypot(p.x - sim.player.x, p.z - sim.player.z); if (d < nd) { nd = d; near = p; } }
      if (!near) { padLabel.visible = false; return; }
      const sep = near.type === 'helper' || near.type === 'line' || near.type === 'lake' ? ' #' : ' Lv ';
      const e = textTexture(near.type === 'lake' ? `${Sim.nextLake(sim.S)} ${near.stage}/${Sim.LAKE_ROAD.length}` : PAD_NAMES[near.type] + sep + near.level, 'pad');
      if (padLabel.material.map !== e.texture) { padLabel.material.map = e.texture; padLabel.material.needsUpdate = true; }
      padLabel.scale.set(0.62 * e.aspect, 0.62, 1);
      padLabel.position.set(near.x + 1.1, 0.35, near.z - 1.1);         // just above the pad's far edge, clear of the player
      padLabel.material.opacity = clamp((3.6 - nd) / 1.2, 0, 1);
      padLabel.visible = true;
    }
    // objective arrow: a bobbing yellow down-arrow sprite plus a pulsing ground ring
    const arrow = new T.Sprite(new T.SpriteMaterial({ map: G.arrowTexture(), transparent: true, depthTest: false, depthWrite: false }));
    arrow.center.set(0.5, 0); arrow.scale.set(1.35, 2.0, 1); arrow.renderOrder = 70; arrow.visible = false; scene.add(arrow);
    const arrowRing = new T.Mesh(new T.RingGeometry(0.9, 1.1, 40), new T.MeshBasicMaterial({ color: G.col(0xffd83a), transparent: true, opacity: 0.8, depthWrite: false, depthTest: false }));
    arrowRing.rotation.x = -Math.PI / 2; arrowRing.renderOrder = 68; arrowRing.visible = false; scene.add(arrowRing);
    const shock = [];
    function shockwave(x, z, color, size) {
      const m = new T.Mesh(new T.RingGeometry(0.85, 1, 48), new T.MeshBasicMaterial({ color: G.col(color || 0xbfeaff), transparent: true, opacity: 0.9, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.07, z); m.renderOrder = 6; scene.add(m);
      shock.push({ m, t: 0, size: size || 3 });
    }

    // --------------------------------------------------------------------- camera
    const reduceMotion = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const cam = { x: sim.player.x, z: sim.player.z, h: 17, shake: 0, shakeT: 0, aspect: 16 / 9, ox: 0, oz: 0, zoom: 1, override: null };
    function resize(w, h, dpr) {
      w = Math.max(1, w | 0); h = Math.max(1, h | 0);
      if (dpr) renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      const turned = Math.abs(w / h - cam.aspect) > 0.02;
      cam.aspect = w / h;
      if (turned || opening) cam.h = wantVisibleHeight();        // right size at once, also behind the welcome card and after turning the phone
      camera.aspect = cam.aspect; camera.updateProjectionMatrix();
    }
    function wantVisibleHeight() {
      // how many world units tall the view should cover at the focus point
      const base = 16.5 + 1.2 * (sim.S.lines - 1);
      const need = 17 / Math.max(0.3, cam.aspect);       // keep at least ~17 m of width visible
      return Math.max(base, need) * cam.zoom;
    }
    function placeCamera(dt) {
      const p = sim.player;
      let lookX = p.x + p.vx * 0.35, lookZ = p.z + p.vz * 0.35;
      // while the tutorial arrow is up, lean the camera toward the goal so the player and it share the screen
      const o = view.objective;
      if (o && o.type !== 'none') {
        const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
        if (d > 3) { const k = Math.min(0.4, 5 / d); lookX += dx * k; lookZ += dz * k; }
      }
      const kx = 1 - Math.exp(-dt * 5.5);
      cam.x += (lookX - cam.x) * kx; cam.z += (lookZ - cam.z) * kx;
      const zN = lineZ(sim.S.lines - 1) - Z.plotHalf;
      const cx = clamp(cam.x, LAKE.x0 + 6, X.fence + 1.5), cz = clamp(cam.z, zN + 2, Z.south - 1);
      cam.h += (wantVisibleHeight() - cam.h) * (1 - Math.exp(-dt * 2.2));
      const dist = (cam.h / 2) / Math.tan(CAM.fov * Math.PI / 360) * Math.sin(CAM.pitch) ;
      const up = cam.aspect < 1 ? cam.h * 0.085 : 0;            // upright phone: the bars take the top, so look a little further up the yard
      let tx = cx + (cam.ox || 0) + Math.sin(CAM.yaw) * up, tz = cz + (cam.oz || 0) - Math.cos(CAM.yaw) * up, ty = 0.6;
      let yaw = CAM.yaw, pitch = CAM.pitch, d = dist;
      if (cam.override) { tx = cam.override.x; tz = cam.override.z; ty = cam.override.y || 0.6; d = cam.override.dist || d; yaw = cam.override.yaw !== undefined ? cam.override.yaw : yaw; pitch = cam.override.pitch !== undefined ? cam.override.pitch : pitch; }
      cam.shakeT += dt * 38;
      cam.shake = Math.max(0, cam.shake - dt * 2.4);
      const sh = reduceMotion ? 0.25 : 1;
      const sx = Math.sin(cam.shakeT) * cam.shake * 0.16 * sh, sz = Math.cos(cam.shakeT * 1.3) * cam.shake * 0.16 * sh;
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      camera.position.set(tx - Math.sin(yaw) * cp * d + sx, ty + sp * d, tz + Math.cos(yaw) * cp * d + sz);
      camera.lookAt(tx + sx, ty, tz + sz);
      cam.tx = tx; cam.tz = tz;
      // keep the shadow frustum glued to the view (snapped to texel size to avoid shimmer)
      const texel = 48 / quality.shadowSize;
      const sx2 = Math.round(tx / texel) * texel, sz2 = Math.round(tz / texel) * texel;
      sun.position.set(sx2 + SUN_OFF.x, SUN_OFF.y, sz2 + SUN_OFF.z);
      sun.target.position.set(sx2, 0, sz2); sun.target.updateMatrixWorld();
    }

    // ------------------------------------------------------------- event handling
    let time = 0;
    const collectAgg = new Map();         // line → {amount, t}
    function fishPos(f) { return [f.x, f.z]; }
    function headOf(f) { return [f.x + Math.cos(f.h) * f.len / 2, f.z + Math.sin(f.h) * f.len / 2]; }
    function handleEvents() {
      const events = sim.drainEvents();
      for (const e of events) try { tell(e); } catch (error) { console.error(error); }      // one that fails never takes the rest along
    }
    function tell(e) {
      if (opts.onEvent) opts.onEvent(e);
      if (e.line !== undefined && !(sim.lines[e.line] && world.lines[e.line])) return;       // about a line that is not there any more
      switch (e.type) {
        case 'pet': if (sim.S.pet) burst(pool, 22, sim.player.x, 0.8, sim.player.z, { speed: 2.4, up: 3, s0: 0.15, c0: COL.ice, life: 0.8 }); break;
        case 'wear': dress(); burst(pool, 26, sim.player.x, 1.2, sim.player.z, { speed: 2.6, up: 3.4, s0: 0.16, c0: COL.ice, life: 0.8 }); break;
        case 'freed': {
          const f = e.fish;
          addHole(f);
          burst(pool, 34, f.x, 0.5, f.z, { speed: 4.2, up: 5.5, s0: 0.2, c0: COL.ice, life: 0.9 });
          burst(pool, 16, f.x, 0.3, f.z, { speed: 2.2, up: 2.4, s0: 0.3, s1: 0.8, c0: COL.water, life: 0.8, grav: 3 });
          shockwave(f.x, f.z, 0xbfeaff, Math.min(5, 1.6 + f.len * 0.4));
          audio.play('crack'); cam.shake = Math.max(cam.shake, 0.35 + Math.min(0.6, f.len * 0.04));
          break;
        }
        case 'harpoon': {
          const L = world.lines[e.line];
          if (L) {
            const tip = new T.Vector3(); L.barrel.localToWorld(tip.set(1.6, 0, 0));
            burst(poolAdd, 8, tip.x, tip.y, tip.z, { speed: 2.5, up: 1.5, s0: 0.35, s1: 0.05, c0: COL.spark, life: 0.3, grav: 0 });
          }
          audio.play('whoosh'); break;
        }
        case 'hooked': { const f = e.fish; const h = headOf(f); burst(pool, 10, h[0], 0.8, h[1], { speed: 2, up: 3, s0: 0.18, c0: COL.snow, life: 0.6 }); audio.play('thunk'); break; }
        case 'landed': {
          const f = e.fish; const L = world.lines[e.line];
          burst(pool, 22, X.land, 0.4, L.z0, { speed: 3.5, up: 2.2, s0: 0.35, s1: 0.9, c0: COL.snow, life: 1.0, grav: 1.5, spread: 1.4 });
          audio.play('thud'); cam.shake = Math.max(cam.shake, 0.15 + Math.min(0.4, f.len * 0.03));
          if (L) L.pulse = Math.max(L.pulse, 0.4);
          break;
        }
        case 'steak': {
          const L = world.lines[e.line];
          audio.play('chop', { pitch: 0.9 + (e.j % 4) * 0.06 });
          if (L) burst(poolAdd, 3, X.mouth + 0.2, 1.0, L.z0, { speed: 2.0, up: 1.5, s0: 0.2, s1: 0.04, c0: COL.spark, life: 0.25, grav: 4 });
          break;
        }
        case 'sliceStart': audio.play('slice'); break;
        case 'jam': floatText('FULL!', X.pile, 2.8, world.lines[e.line].z0, 'locked', 1.4, 1.0); break;
        case 'customer': audio.play('pop', { vol: 0.18, pitch: 0.8 + Math.random() * 0.4 }); break;
        case 'take': {
          const L = world.lines[e.line], c = e.customer;
          const topIndex = Math.min(PILE_MAX - 1, Math.max(0, sim.lines[e.line].pile.count));
          const hp = heap[topIndex];
          flights.push({ kind: 'steak', from: [hp.x, hp.y + 0.2, L.z0 + hp.z], to: () => [c.x, 1.05, c.z], t: 0, dur: 0.26, arc: 0.9, spin: 7 });
          audio.play('take', { vol: 0.2, pitch: 0.9 + Math.random() * 0.3 });
          break;
        }
        case 'pay': {
          const L = world.lines[e.line], c = e.customer;
          flights.push({ kind: 'bill', from: [c.x, 1.2, c.z], to: [X.cash + (Math.random() - 0.5) * 2, 0.5, L.z0 + Z.cash + (Math.random() - 0.5) * 1.6], t: 0, dur: 0.5, arc: 1.4, spin: 9 });
          break;
        }
        case 'cashLand': audio.play('plop', { vol: 0.25, pitch: 0.9 + Math.random() * 0.4 }); break;
        case 'collect': {
          const L = world.lines[e.line];
          const agg = collectAgg.get(e.line) || { amount: 0, t: 0 };
          agg.amount += e.amount; agg.t = 0.35; collectAgg.set(e.line, agg);
          const n = Math.min(4, Math.ceil(e.amount / 3));
          for (let i = 0; i < n; i++) flights.push({ kind: 'bill', from: [X.cash + (Math.random() - 0.5) * 2, 0.5, L.z0 + Z.cash + (Math.random() - 0.5) * 1.5], to: () => [pv.x - Math.sin(pv.rot) * 0.55, pv.y + (pv.topY || 1.0), pv.z - Math.cos(pv.rot) * 0.55], t: -i * 0.04, dur: 0.38, arc: 1.2, spin: 11 });
          audio.play('coin', { pitch: 0.85 + Math.min(0.6, (collectAgg.get(e.line).amount % 50) / 70) });
          break;
        }
        case 'padPay': {
          const n = Math.min(3, Math.ceil(e.amount / 6));
          for (let i = 0; i < n; i++) flights.push({ kind: 'bill', from: [pv.x, 1.6, pv.z], to: [e.pad.x + (Math.random() - 0.5), 0.3, e.pad.z + (Math.random() - 0.5)], t: -i * 0.03, dur: 0.3, arc: 1.2, spin: 12 });
          audio.play('tick', { pitch: 0.8 + Math.min(1, e.pad.paid / e.pad.cost) * 0.9, vol: 0.22 });
          break;
        }
        case 'reveal': audio.play('pop', { vol: 0.35, pitch: 1.2 }); break;
        case 'padBroke': {
          const v = padViews.get(e.pad.id); if (v) v.shake = 0.5;
          floatText('Need cash!', e.pad.x, 3.0, e.pad.z, 'locked', 1.1, 0.7); audio.play('nope'); break;
        }
        case 'padDone': {
          const p = e.pad, built = p.type === 'slicer' || p.type === 'winch' ? world.dress(sim.S.levels) : '';
          shockwave(p.x, p.z, 0xfff0a0, 4.5);
          burst(poolAdd, 40, p.x, 0.6, p.z, { speed: 5, up: 7, s0: 0.35, s1: 0.04, c0: COL.yellow, life: 1.0, grav: 6, spread: 1.2 });
          burst(pool, 24, p.x, 0.6, p.z, { speed: 4.5, up: 6, s0: 0.2, s1: 0.1, c0: [...lin(0x6fe0ff), 1], life: 1.1, grav: 7, spread: 1.2 });
          const kind = p.type;
          const road = kind === 'lake' && !p.last;
          const label2 = road ? '+1 PEARL' : { winch: 'WINCH UP!', slicer: 'SLICER UP!', saw: 'SAW UP!', price: 'PRICE UP!', boots: 'FASTER!', magnet: 'MAGNET!', helper: 'NEW HELPER!', line: 'NEW LINE!', lake: 'NEW LAKE!' }[kind] || 'UPGRADE!';
          floatText(built ? `NEW ${built.toUpperCase()}!` : label2, p.x, 3.2, p.z, 'up', built ? 2.2 : 1.6, 1.4);
          audio.play(kind === 'line' || kind === 'lake' || built ? 'fanfare' : 'upgrade');
          if (built && opts.onBuilt) opts.onBuilt();
          if (built) for (const L of world.lines) if (L) {          // the old machine goes up in steam, the new one stands there in a shower of sparks
            const x = built === 'winch' ? X.winch : X.mouth + 1.7, z = L.z0 + (built === 'winch' ? Z.winch : 0);
            shockwave(x, z, 0xffe27a, 6.5);
            burst(pool, 26, x, 0.9, z, { speed: 4.5, up: 3.5, s0: 0.9, s1: 2.4, c0: COL.steam, life: 0.9, grav: -0.6, spread: 2.4 });
            burst(poolAdd, 46, x, 1.6, z, { speed: 6, up: 9, s0: 0.42, s1: 0.04, c0: COL.yellow, life: 1.4, grav: 7, spread: 2.2 });
          }
          if (opts.onToast) {
            const S = sim.S, D = Sim.derived, lv = S.levels;
            const msg = {
              winch: () => `${built ? G.FORM_NAMES[world.winchForm] + ' winch built' : `Winch Lv ${lv.winch}`}: hauls up to ${D.winchCap(S)} lb`,
              slicer: () => `${built ? G.FORM_NAMES[world.form] + ' slicer built' : `Slicer Lv ${lv.slicer}`}: ${D.sliceRate(S).toFixed(1)} steaks per second`,
              saw: () => `Ice saw Lv ${lv.saw}: cuts ${Math.round((D.sawMult(S) - 1) * 100)}% faster`,
              price: () => `Steaks now sell for $${G.compact(D.price(S))} each`,
              boots: () => `Boots Lv ${lv.boots}: you run faster`,
              magnet: () => `Cash magnet reaches ${D.magnet(S).toFixed(1)} m`,
              helper: () => `A cutter joined you! (${S.helpers} on the ice)`,
              line: () => `Line ${S.lines} is open for business!`,
              lake: () => (road ? `Road to ${Sim.nextLake(S)}: ${S.road} of ${Sim.LAKE_ROAD.length} done. +1 pearl` : `Off to ${Sim.WATERS[Sim.waterOf(S)].name}!`),
            }[kind];
            if (msg) opts.onToast(msg(), 'info');
          }
          cam.shake = Math.max(cam.shake, 0.3);
          for (const L of world.lines) if (L && (kind === 'slicer' || kind === 'winch' || kind === 'saw')) L.pulse = 1;
          break;
        }
        case 'lineBuilt': {
          const k = e.k;
          world.buildLine(k); buildLineDyn(k);
          world.setLocked(sim.S.lines);
          world.flashLine(k, time);
          knownLines = sim.S.lines;
          const z = lineZ(k);
          for (let i = 0; i < 4; i++) burst(poolAdd, 24, -8 + i * 6, 0.5, z, { speed: 3, up: 9, s0: 0.5, s1: 0.05, c0: [...lin(0x9fe0ff), 1], life: 1.6, grav: -1, spread: 3 });
          break;
        }
        case 'tooHeavy': { const f = e.fish; floatText('TOO HEAVY!', f.x, 3.2, f.z, 'locked', 1.4, 0.8); audio.play('nope'); if (opts.onToast) opts.onToast('Upgrade the winch to haul this giant!', 'warn'); break; }
        case 'lineBusy': if (opts.onToast) opts.onToast('Lines are full - wait for the belt!', 'info'); break;
        case 'gold': {
          const f = e.fish;
          shockwave(f.x, f.z, 0xffd84a, 6);
          burst(poolAdd, 60, f.x, 0.8, f.z, { speed: 5.5, up: 8, s0: 0.4, s1: 0.04, c0: COL.yellow, life: 1.3, grav: 6, spread: 1.6 });
          floatText(`+$${G.compact(e.pay)}`, f.x, 3.4, f.z, 'up', 1.9, 1.5);
          cam.shake = Math.max(cam.shake, 0.25);
          break;
        }
        case 'offline': if (opts.onOffline) opts.onOffline(e.amount, e.seconds); break;
        default: break;
      }
    }

    // ------------------------------------------------------------- sync passes
    const _v = new T.Vector3(), _v2 = new T.Vector3();
    function fishRestY(f) {
      if (f.state === 'belt' || f.state === 'slicing') return 0.285 + f.len * G.models.fishDepth(f.tier) * 0.94;
      return 0.02 + f.len * 0.04;
    }
    function syncFish(dt) {
      const live = new Set();
      for (const f of sim.fish) {
        live.add(f.id);
        const fv = fishView(f);
        const age = time - (f.bornTime === undefined ? (f.bornTime = opening ? -9 : time) : f.bornTime);
        const grow = f.state === 'frozen' && !f.hand ? clamp(age / 0.9, 0, 1) : 1;
        const s = f.len * Math.max(0.05, easeOutBack(grow));
        const ty = fishRestY(f);
        fv.y += (ty - fv.y) * (1 - Math.exp(-dt * 9));
        // gentle tug wobble while hauled, tilt the nose up
        const hauling = f.state === 'hauling' && (f.towSpeed || 0) > 0.5;
        fv.tilt += ((hauling ? 0.1 : 0) - fv.tilt) * (1 - Math.exp(-dt * 6));
        let shake = 0;                                  // stands still while the game is paused
        if (dt > 0 && f.state === 'frozen' && f.cut > 0 && sim.player.cutId === f.id) shake = 0.012 + 0.02 * f.cut;
        if (f.state === 'frozen' && f.buzz) shake = 0.012;
        fv.group.position.set(f.x + (shake ? (Math.random() - 0.5) * shake * f.len : 0), fv.y + (f.state === 'free' || f.state === 'claimed' ? Math.sin(time * 2.2 + f.id) * 0.04 : 0), f.z + (shake ? (Math.random() - 0.5) * shake * f.len : 0));
        fv.wob += ((hauling ? Math.sin(time * 5 + f.id) * 0.03 : 0) - fv.wob) * (1 - Math.exp(-dt * 7));
        fv.group.rotation.set(0, -f.h + fv.wob, fv.tilt + (f.state === 'free' || f.state === 'claimed' ? Math.sin(time * 1.7 + f.id * 3) * 0.03 : 0));
        fv.group.scale.setScalar(s);
        // clip against the slicer mouth once on the belt
        fv.clip.constant = f.state === 'belt' || f.state === 'slicing' ? X.mouth + 0.12 : clipConstFar;
        // the ice shell: encases frozen fish, cracks as the saw works
        const frozen = f.state === 'frozen';
        fv.shell.visible = frozen; fv.shards.visible = frozen;
        fv.crack.visible = frozen && f.cut > 0.01;
        if (fv.crack.visible) {
          fv.crack.position.set(f.x, 0.05, f.z); fv.crack.rotation.order = 'YXZ'; fv.crack.rotation.set(-Math.PI / 2, -f.h, 0);
          fv.crack.scale.set(f.len * 1.22, f.len * 0.62, 1);
          fv.crack.material.opacity = clamp(f.cut * 1.25, 0, 0.98);
        }
        if (f.gold && f.state !== 'slicing' && (fv.glint = (fv.glint || 0) - dt) <= 0) {
          fv.glint = 0.16;
          const along = (Math.random() - 0.5) * f.len * 0.9;
          burst(poolAdd, 1, f.x + Math.cos(f.h) * along, fv.y + f.len * 0.16, f.z + Math.sin(f.h) * along, { speed: 0.5, up: 1.3, s0: 0.34, s1: 0.03, c0: COL.yellow, life: 0.9, grav: -0.4 });
        }
        // steam while it cooks inside the arch
        if (f.state === 'belt' || f.state === 'slicing') {
          const hx = f.x + Math.cos(f.h) * f.len / 2, tx = f.x - Math.cos(f.h) * f.len / 2;
          const L = world.lines[f.line];
          if (L && hx > X.arch - 1.6 && tx < X.arch + 1.6) fv.inArch = true; else fv.inArch = false;
        } else fv.inArch = false;
      }
      for (const id of Array.from(fishViews.keys())) if (!live.has(id)) dropFishView(id);
    }
    function syncLines(dt) {
      let archActive = false;
      for (let k = 0; k < sim.lines.length; k++) {
        const S = sim.lines[k], L = world.lines[k]; if (!L) continue;
        // winch barrel aims at the fish; rope drawn between muzzle and the fish's head
        const w = S.winch, mesh = ropeFor(k);
        const tip = L.barrel.localToWorld(_v.set(1.65, 0, 0)); ropeA.copy(tip);
        let target = null;
        if (w.fish && (w.state === 'aim' || w.state === 'fire' || w.state === 'haul')) { const h = headOf(w.fish); target = [h[0], 0.9, h[1]]; w.last = target; }
        else if (w.state === 'retract') target = w.last;
        {
          let desired = Math.PI;                       // at rest the barrel faces the lake
          if (target) {
            const dx = target[0] - L.winch.position.x, dz = target[2] - (L.group.position.z + L.winch.position.z);
            desired = -Math.atan2(dz, dx);             // barrel +x → direction (dx, dz)
          }
          L.barrel.rotation.y += angDiff(L.barrel.rotation.y, desired) * (1 - Math.exp(-dt * (target ? 14 : 4)));
        }
        if (target && w.rope > 0.001 && w.state !== 'aim') {
          ropeB.set(target[0], target[1], target[2]);
          ropeB.lerpVectors(ropeA, ropeB, w.state === 'retract' ? w.rope : Math.min(1, w.rope));
          ropeDir.subVectors(ropeB, ropeA);
          const len = ropeDir.length();
          mesh.visible = len > 0.05;
          mesh.position.copy(ropeA).add(ropeB).multiplyScalar(0.5); mesh.scale.set(1, len, 1);
          mesh.quaternion.setFromUnitVectors(ropeUp, ropeDir.normalize());
        } else mesh.visible = false;
        // is any fish inside the arch?
        let inArch = false;
        for (const f of S.belt) { const fv = fishViews.get(f.id); if (fv && fv.inArch) inArch = true; }
        L.inArch = inArch; archActive = archActive || inArch;
        // steak pile (landed) + cash bundles
        const dyn = lineDyn[k]; if (!dyn) continue;
        const cnt = Math.min(PILE_MAX, S.pile.count);
        dyn.tag.visible = cnt >= PILE_MAX; if (dyn.tag.visible) dyn.tag.position.y = 2.7 + Math.sin(time * 5) * 0.12;
        if (cnt !== dyn.shownPile) {
          for (let i = 0; i < cnt; i++) {
            const hp = heap[i];
            dm.position.set(hp.x, hp.y, hp.z); dm.rotation.set(hp.rx, hp.ry, hp.rz); dm.scale.setScalar(1.12); dm.updateMatrix();
            dyn.pile.setMatrixAt(i, dm.matrix);
          }
          dyn.pile.count = cnt; dyn.pile.instanceMatrix.needsUpdate = true; dyn.shownPile = cnt;
        }
        // a bundle per steak sold at first, then ever slower, so the block only grows while money comes in
        const sold = S.cash.amount / Sim.derived.price(sim.S), nb = Math.min(BUNDLE_MAX, Math.ceil(sold <= 48 ? sold : 48 + 30 * Math.log2(sold / 48)));
        if (nb !== dyn.shownCash) {
          for (let i = 0; i < nb; i++) {
            const layer = Math.floor(i / 12), r = i % 12, cx = r % 4, cz = Math.floor(r / 4);
            dm.position.set(X.cash + (cx - 1.5) * 0.7, 0.04 + layer * 0.128, Z.cash + (cz - 1) * 0.37);
            dm.rotation.set(0, (layer % 2 ? 0.05 : -0.03), 0); dm.scale.set(1, 1, 1); dm.updateMatrix();
            dyn.cash.setMatrixAt(i, dm.matrix);
          }
          dyn.cash.count = nb; dyn.cash.instanceMatrix.needsUpdate = true; dyn.shownCash = nb;
        }
        // flying steaks out of the slicer chute
        S.pile.flights.forEach((fl, j) => {
          const u = clamp(fl.t / fl.dur, 0, 1);
          const hp = heap[Math.min(PILE_MAX - 1, S.pile.count + j)];
          const sx = X.mouth + 3.4, sy = 0.9, sz = L.z0;
          const tx = hp.x, ty = hp.y + 0.15, tz = L.z0 + hp.z;
          const x = lerp(sx, tx, u), z = lerp(sz, tz, u), y = lerp(sy, ty, u) + Math.sin(u * Math.PI) * 1.1;
          flights.push({ kind: 'steakOnce', pos: [x, y, z], spin: u * 9 });
        });
        // arch: roaring flames, steam and a hot glow while a fish passes through
        L.fireLevel = (L.fireLevel || 0) + ((inArch ? 1 : 0) - (L.fireLevel || 0)) * (1 - Math.exp(-dt * 7));
        if (!L.fireGlow) {
          L.fireGlow = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: G.col(0xff8a2a), transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0 }));
          L.fireGlow.scale.set(6.5, 4.5, 1); L.fireGlow.position.set(X.arch, 1.3, L.z0); L.fireGlow.renderOrder = 33; scene.add(L.fireGlow);
        }
        L.fireGlow.material.opacity = L.fireLevel * (0.16 + Math.sin(time * 23 + k) * 0.04);
        if (inArch) {
          L.fireT = (L.fireT || 0) + dt;
          while (L.fireT > 0.02) {
            L.fireT -= 0.02;
            const a = Math.random() * TAU;
            const px = X.arch + (Math.random() - 0.5) * 1.2, pz = L.z0 + (Math.random() - 0.5) * 2.7;
            // flame tongues (additive, upright): the texture carries the colour, the tint fades them out
            poolFlame.emit({ x: px, y: 0.45 + Math.random() * 0.9, z: pz, vx: (Math.random() - 0.4) * 1.0, vy: 1.6 + Math.random() * 1.8, vz: (Math.random() - 0.5) * 0.9,
              life: 0.35 + Math.random() * 0.3, s0: 1.0 + Math.random() * 0.7, s1: 0.3, c0: [1, 1, 1, 0.8], c1: [1, 0.55, 0.4, 0], grav: -1.2, drag: 0.5, rot: (Math.random() - 0.5) * 0.5 });
            // steam
            if (Math.random() < 0.5) pool.emit({ x: px, y: 1.4 + Math.random() * 1.0, z: pz, vx: (Math.random() - 0.2) * 1.4, vy: 1.3 + Math.random() * 1.2, vz: (Math.random() - 0.5) * 1.2,
              life: 1.1 + Math.random() * 0.7, s0: 0.7, s1: 2.2, c0: [...lin(0xffffff), 0.26], grav: -0.3, drag: 0.6, spin: (Math.random() - 0.5) * 2 });
            if (Math.random() < 0.14) poolAdd.emit({ x: px, y: 1.2, z: pz, vx: (Math.random() - 0.5) * 3, vy: 3 + Math.random() * 3, vz: (Math.random() - 0.5) * 3, life: 0.8, s0: 0.12, s1: 0.03, c0: COL.spark, grav: 7 });   // embers
          }
        }
        // chimneys: a thin wisp from the first ones, two proud plumes from the big works
        if (S.slicer.fish) for (let i = due(dt, world.form > 1 ? 9 : 4); i > 0; i--) {
          const big = world.form > 1, one = big && Math.random() < 0.45;
          pool.emit({ x: X.mouth + (one ? 2.35 : big ? 2.85 : 2.74), y: big ? (one ? 3.35 : 3.8) : 2.8, z: L.z0 - (one ? 1.05 : big ? 0.95 : 0.8), vx: 0.5 + Math.random() * 0.5, vy: 1.5 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.4,
            life: 1.3 + Math.random() * 0.6, s0: big ? 0.45 : 0.3, s1: big ? 1.7 : 1.0, c0: [...lin(0xffffff), 0.5], grav: -0.2, drag: 0.4, spin: (Math.random() - 0.5) * 2 });
        }
        // jam shake on the slicer
        L.slicer.rotation.z = S.slicer.jam ? Math.sin(time * 40) * 0.01 : 0;
        // sparks at the mouth while slicing
        if (S.slicer.fish && !S.slicer.jam) for (let i = due(dt, 30); i > 0; i--)
          poolAdd.emit({ x: X.mouth - 0.1, y: 0.7 + Math.random() * 0.8, z: L.z0 + (Math.random() - 0.5) * 1.4, vx: -1.5 - Math.random() * 2, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 2, life: 0.3, s0: 0.22, s1: 0.04, c0: COL.spark, grav: 8 });
      }
      audio.set('fire', archActive && dt > 0 ? 1 : 0);
    }
    // coats and hats of the villagers: every person keeps their own pair
    const COATS = [0x3f8fe0, 0xd9534f, 0x3aa876, 0xf0a030, 0x8a63d2, 0x2f6fb5, 0xe0708f, 0x4fb3bf].map(h => new T.Color(h).convertSRGBToLinear()), HATS = [0xffc93c, 0xf4f7fb, 0xe4574c, 0x35b0a0, 0x5a6ee0, 0xff8f3a].map(h => new T.Color(h).convertSRGBToLinear());
    function syncCustomers(dt) {
      let n = 0, nc = 0;
      const live = new Set();
      let bi = 0;
      for (const c of sim.customers) {
        if (n >= MAXC) break;
        live.add(c.id);
        let v = custView.get(c.id);
        if (!v) { v = { rot: Math.PI / 2 - c.heading, bob: Math.random() * 6, scaleIn: opening ? 1 : 0 }; custView.set(c.id, v); }
        const moving = Math.hypot(c.vx || 0, c.vz || 0) > 0.4;
        const target = moving ? Math.PI / 2 - c.heading : -Math.PI / 2;      // idle customers face the counter (west)
        v.rot += angDiff(v.rot, target) * (1 - Math.exp(-dt * 12));
        v.bob += dt * (moving ? 11 : 1.8);
        v.scaleIn = Math.min(1, v.scaleIn + dt * 4);
        const sc = (0.94 + c.seed * 0.14) * easeOutBack(v.scaleIn) * (c.state === 'leaving' ? clamp((X.spawn + 4 - c.x) / 1.6, 0.01, 1) : 1);
        const bobY = moving ? Math.abs(Math.sin(v.bob)) * 0.07 : Math.sin(v.bob) * 0.012;
        dm.position.set(c.x, bobY, c.z);
        dm.rotation.set(0, v.rot, moving ? Math.sin(v.bob) * 0.06 : 0);
        dm.scale.set(sc, sc, sc); dm.updateMatrix();
        custMesh.setMatrixAt(n, dm.matrix);
        custMesh.setColorAt(n, COATS[Math.floor(c.tint * 7.99)]);
        const hc = HATS[Math.floor(c.tint * 7.99 * 6 + c.id) % 6]; custHat.setXYZ(n, hc.r, hc.g, hc.b);
        // steaks they are holding (stack in the arms)
        for (let k = 0; k < Math.min(3, c.got); k++) {
          if (nc >= MAXC * 3) break;
          _v.set(0, 0.64 + k * 0.1, 0.34).applyMatrix4(dm.matrix);
          dm.position.copy(_v);
          dm.scale.set(sc * 0.82, sc * 0.82, sc * 0.82); dm.updateMatrix();
          carryMesh.setMatrixAt(nc++, dm.matrix);
          dm.position.set(c.x, bobY, c.z); dm.rotation.set(0, v.rot, moving ? Math.sin(v.bob) * 0.06 : 0); dm.scale.set(sc, sc, sc); dm.updateMatrix();
        }
        // speech bubble for the front row
        if (c.state === 'queue' && c.bubble && c.got < c.need && Math.hypot(c.vx || 0, c.vz || 0) < 0.5) {
          const s = bubbleSprite(bi++);
          s.visible = true; s.material.map = bubbleFor(c.need - c.got); s.material.needsUpdate = false;
          s.position.set(c.x, 2.05 + Math.sin(time * 3 + c.id) * 0.04, c.z);
        }
        n++;
      }
      for (; bi < bubbles.length; bi++) if (bubbles[bi]) bubbles[bi].visible = false;
      custMesh.count = n; custMesh.instanceMatrix.needsUpdate = true; if (custMesh.instanceColor) custMesh.instanceColor.needsUpdate = true; custHat.needsUpdate = true;
      carryMesh.count = nc; carryMesh.instanceMatrix.needsUpdate = true;
      for (const id of Array.from(custView.keys())) if (!live.has(id)) custView.delete(id);
    }
    function groundHeight(x, z) {
      let h = 0;
      for (const L of sim.lines) {                      // the belt is a step up
        const side = Math.abs(z - L.z0), end = Math.min(x - X.belt0, X.mouth - x);
        if (end > -0.3 && side < 1.6) h = Math.max(h, 0.3 * clamp((1.6 - side) / 0.35, 0, 1) * clamp((end + 0.3) / 0.35, 0, 1));
      }
      for (const f of sim.fish) {
        if (f.state === 'slicing') continue;
        const dx = x - f.x, dz = z - f.z, c = Math.cos(f.h), s = Math.sin(f.h);
        const u = dx * c + dz * s, v = -dx * s + dz * c;
        const a = f.len * 0.4, b = f.len * 0.115, base = f.state === 'belt' ? fishRestY(f) : 0.02 + f.len * 0.04;
        const q = 1 - (u / a) * (u / a) - (v / b) * (v / b);
        if (q > 0) h = Math.max(h, base + f.len * 0.135 * Math.sqrt(q) - 0.18);
      }
      return Math.max(0, h);
    }
    function syncPlayer(dt) {
      const p = sim.player;
      pv.x = p.x; pv.z = p.z;
      const gy = groundHeight(p.x, p.z);
      pv.y += (gy - pv.y) * (1 - Math.exp(-dt * 14));
      const speed = p.speed;
      let want = Math.PI / 2 - p.heading;
      if (p.sawing && p.cutId) { const f = sim.fish.find(g => g.id === p.cutId); if (f) want = Math.atan2(f.x - p.x, f.z - p.z); }
      pv.rot += angDiff(pv.rot, want) * (1 - Math.exp(-dt * (p.sawing ? 10 : 14)));
      pv.walk += dt * (2 + speed * 1.8);
      // little puffs of snow / ice dust kicked up by running feet
      pv.stepT = (pv.stepT || 0) + dt * speed;
      if (pv.stepT > 1.35 && speed > 2.5 && pv.y < 0.2) {
        pv.stepT = 0;
        const onIce = p.x < Sim.X.west + 0.4;
        for (let k = 0; k < 2; k++) pool.emit({ x: p.x - Math.cos(p.heading) * 0.35 + (Math.random() - 0.5) * 0.3, y: 0.12, z: p.z - Math.sin(p.heading) * 0.35 + (Math.random() - 0.5) * 0.3,
          vx: (Math.random() - 0.5) * 0.9 - p.vx * 0.08, vy: 0.5 + Math.random() * 0.7, vz: (Math.random() - 0.5) * 0.9 - p.vz * 0.08,
          life: 0.45 + Math.random() * 0.25, s0: 0.14, s1: 0.4, c0: onIce ? [...lin(0xdff4ff), 0.5] : [...lin(0xffffff), 0.4], grav: 0.4, drag: 1.2, spin: (Math.random() - 0.5) * 2 });
      }
      const swing = Math.min(1, speed / 3);
      pv.sawT += dt * (p.sawing ? 1 : 0);
      playerMesh.position.set(p.x, pv.y, p.z);
      playerMesh.rotation.y = pv.rot;
      const bob = Math.abs(Math.sin(pv.walk * 2.4)) * 0.08 * swing + (p.sawing ? Math.sin(time * 40) * 0.012 : 0);
      pBody.position.y = bob;
      legL.rotation.x = Math.sin(pv.walk * 2.4) * 0.8 * swing; legR.rotation.x = -legL.rotation.x;
      if (p.sawing) {
        armL.rotation.x = -1.2 + Math.sin(time * 38) * 0.08; armR.rotation.x = -1.2 - Math.sin(time * 38) * 0.08;
        armL.rotation.z = -0.25; armR.rotation.z = 0.25;
        pSaw.visible = true; pSaw.position.y = 0.1 + Math.abs(Math.sin(time * 36)) * 0.025; pDisc.rotation.y += dt * 38;
        pv.lean += (0.28 - pv.lean) * (1 - Math.exp(-dt * 10));
      } else {
        armL.rotation.x = -Math.sin(pv.walk * 2.4) * 0.7 * swing; armR.rotation.x = -armL.rotation.x;
        armL.rotation.z = -0.18; armR.rotation.z = 0.18;
        pSaw.visible = false;
        pv.lean += ((swing * 0.12) - pv.lean) * (1 - Math.exp(-dt * 10));
      }
      pBody.rotation.x = pv.lean;
      // cash stack on the back: one layer per dollar (capped), swaying with movement
      const cash = sim.S.cash;
      const n = cash <= 45 ? cash : Math.min(96, 45 + Math.round(12 * Math.log2(cash / 45)));
      if (n !== pv.shown) {
        const th = Math.min(0.075, 3.0 / Math.max(1, n));
        for (let i = 0; i < n; i++) {
          dm.position.set((Math.sin(i * 12.9) * 0.012), 0.35 + i * th, (Math.cos(i * 7.3) * 0.012)); dm.rotation.set(0, Math.sin(i * 3.1) * 0.06, 0);
          dm.scale.set(1, th / 0.045, 1); dm.updateMatrix(); stackMesh.setMatrixAt(i, dm.matrix);
        }
        stackMesh.count = n; stackMesh.instanceMatrix.needsUpdate = true; pv.shown = n;
        pv.topY = (0.35 + n * th + 0.15) * PS;          // where incoming bills should land
        pv.pop = 1;
      }
      pv.pop = Math.max(0, (pv.pop || 0) - dt * 5);
      // the stack leans against the way the player is thrown, seen from the player's own side and back
      const ps = Math.sin(pv.rot), pc = Math.cos(pv.rot), goSide = p.vx * pc - p.vz * ps, goAhead = p.vx * ps + p.vz * pc;
      stackGroup.rotation.z = clamp(Sim.spring(stackSpring.side, goSide * 0.05, dt), -0.3, 0.3);
      stackGroup.rotation.x = clamp(Sim.spring(stackSpring.back, -goAhead * 0.018, dt), -0.24, 0.12);
      const sp = 1 + Math.sin(pv.pop * Math.PI) * 0.08;
      stackGroup.scale.set(sp, 1, sp);
      // helpers
      const seen = new Set();
      for (const h of sim.helpers) {
        seen.add(h.id);
        const v = helperView(h);
        v.walk += dt * (2 + Math.hypot(h.vx, h.vz) * 1.8);
        const sw = Math.min(1, Math.hypot(h.vx, h.vz) / 3);
        v.rot += angDiff(v.rot, Math.PI / 2 - h.heading) * (1 - Math.exp(-dt * 10));
        v.y += (groundHeight(h.x, h.z) - v.y) * (1 - Math.exp(-dt * 14));
        v.m.position.set(h.x, v.y, h.z); v.m.rotation.y = v.rot;
        v.legL.rotation.x = Math.sin(v.walk * 2.4) * 0.8 * sw; v.legR.rotation.x = -v.legL.rotation.x;
        if (h.sawing) { v.armL.rotation.x = v.armR.rotation.x = -1.2 + Math.sin(time * 36 + h.id) * 0.1; v.saw.visible = true; v.saw.position.y = 0.1 + Math.abs(Math.sin(time * 34 + h.id)) * 0.025; v.disc.rotation.y += dt * 38; }
        else { v.armL.rotation.x = -Math.sin(v.walk * 2.4) * 0.7 * sw; v.armR.rotation.x = -v.armL.rotation.x; v.saw.visible = false; }
        if (h.sawing) for (let i = due(dt, 24); i > 0; i--) poolAdd.emit({ x: h.x + Math.sin(v.rot) * 1.0, y: v.y + 0.4, z: h.z + Math.cos(v.rot) * 1.0, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 2, vz: (Math.random() - 0.5) * 3, life: 0.4, s0: 0.14, s1: 0.03, c0: COL.ice, grav: 9 });
      }
      for (const id of Array.from(helperViews.keys())) if (!seen.has(id)) { scene.remove(helperViews.get(id).m); helperViews.delete(id); }
      // sawing sparkles for the player
      if (p.sawing) {
        const sx = p.x + Math.sin(pv.rot) * 1.05 * PS, sz = p.z + Math.cos(pv.rot) * 1.05 * PS;
        for (let i = due(dt, 54); i > 0; i--) pool.emit({ x: sx, y: pv.y + 0.4, z: sz, vx: (Math.random() - 0.5) * 3.5, vy: 2.4 + Math.random() * 3, vz: (Math.random() - 0.5) * 3.5, life: 0.5, s0: 0.17, s1: 0.04, c0: COL.ice, grav: 10, drag: 0.4 });
        for (let i = due(dt, 21); i > 0; i--) poolAdd.emit({ x: sx, y: pv.y + 0.5, z: sz, vx: (Math.random() - 0.5) * 2, vy: 1.5 + Math.random() * 1.5, vz: (Math.random() - 0.5) * 2, life: 0.22, s0: 0.26, s1: 0.04, c0: COL.white, grav: 6 });
      }
      audio.set('saw', p.sawing && dt > 0 ? 1 : 0);
    }
    function syncPads(dt) {
      const live = new Set();
      for (const p of sim.pads) {
        live.add(p.id);
        const v = padView(p);
        const remaining = p.cost - p.paid;
        const afford = sim.S.cash >= remaining && remaining > 0;
        const key = `${p.type}|${remaining}|${afford ? 1 : 0}|${Math.round(p.paid / p.cost * 24)}|${G.picsReady}`;
        if (key !== v.key) {
          v.key = key;
          G.drawPad(v.canvas, p.type, remaining, { afford, progress: p.paid / p.cost });
          v.texture.needsUpdate = true;
        }
        const age = sim.t - v.born;
        const grow = easeOutBack(clamp(age / 0.45, 0, 1));
        const press = p.active ? 0.94 : 1;
        if (v.shake > 0) { v.shake = Math.max(0, v.shake - dt); v.mesh.rotation.z = Math.sin(v.shake * 60) * 0.12 * v.shake; } else v.mesh.rotation.z = 0;
        v.scale += ((grow * press) - v.scale) * (1 - Math.exp(-dt * 20));
        v.mesh.scale.setScalar(Math.max(0.001, v.scale));
        const pulsing = afford && view.objective && view.objective.pad === p;      // one gentle pulse: the pad to step on next
        v.pulse.visible = pulsing;
        if (pulsing) {
          const s = 1 + ((time * 1.4) % 1) * 0.35;
          v.pulse.scale.set(s, s, s); v.pulse.material.opacity = (1 - ((time * 1.4) % 1)) * 0.55;
          v.pulse.rotation.z = 0;
        }
      }
      for (const id of Array.from(padViews.keys())) if (!live.has(id)) dropPadView(id);
    }
    const flyDm = new T.Object3D();
    function syncFlights(dt) {
      const sCount = { steaks: 0, bills: 0 };
      const pushMat = (kind, pos, rot, sc) => {
        const mesh = kind === 'steak' ? fly.steaks : fly.bills;
        const i = sCount[kind === 'steak' ? 'steaks' : 'bills'];
        if (i >= mesh.instanceMatrix.count) return;
        flyDm.position.set(pos[0], pos[1], pos[2]); flyDm.rotation.set(rot[0], rot[1], rot[2]); flyDm.scale.set(sc, sc, sc); flyDm.updateMatrix();
        mesh.setMatrixAt(i, flyDm.matrix); sCount[kind === 'steak' ? 'steaks' : 'bills']++;
      };
      for (let i = flights.length - 1; i >= 0; i--) {
        const f = flights[i];
        if (f.kind === 'steakOnce') { pushMat('steak', f.pos, [f.spin * 0.6, f.spin, 0], 1); flights.splice(i, 1); continue; }
        f.t += dt;
        if (f.t < 0) continue;
        const u = clamp(f.t / f.dur, 0, 1);
        const to = typeof f.to === 'function' ? f.to() : f.to;
        const x = lerp(f.from[0], to[0], u), z = lerp(f.from[2], to[2], u), y = lerp(f.from[1], to[1], u) + Math.sin(u * Math.PI) * f.arc;
        pushMat(f.kind, [x, y, z], [u * f.spin, u * f.spin * 0.7, 0], f.kind === 'steak' ? 0.82 : 1);
        if (f.t >= f.dur) {
          if (f.kind === 'bill' && typeof f.to === 'function') pv.pop = 1;
          flights.splice(i, 1);
        }
      }
      fly.steaks.count = sCount.steaks; fly.bills.count = sCount.bills;
      fly.steaks.instanceMatrix.needsUpdate = true; fly.bills.instanceMatrix.needsUpdate = true;
    }
    function syncObjective(dt) {
      const o = sim.objective();
      if (opts.showObjective && opts.showObjective() && o.type !== 'none') {
        // it points the way; once the player is there it would only cover the card, the weight or the player
        const there = Math.hypot(o.x - sim.player.x, o.z - sim.player.z) < (o.type === 'cash' ? 2.2 : 1.7) || (o.fish && sim.player.cutId === o.fish.id);
        arrow.visible = !there; arrowRing.visible = !(o.fish && there);
        const bob = Math.abs(Math.sin(time * 4.5)) * 0.35;
        const y = (o.type === 'fish' ? 1.9 + (o.fish ? o.fish.len * 0.16 : 0) : 1.7) + bob;
        arrow.position.set(o.x, y, o.z);
        const rs = 1.2 + (o.type === 'pad' ? 0.5 : 0) + ((time * 1.2) % 1) * 0.6;
        arrowRing.position.set(o.x, 0.09, o.z); arrowRing.scale.set(rs, rs, rs);
        arrowRing.material.opacity = 0.8 * (1 - ((time * 1.2) % 1));
        view.objective = o;
      } else { arrow.visible = false; arrowRing.visible = false; view.objective = null; }
    }
    const camRight = new T.Vector3(0.7071, 0, 0.7071);
    function syncLabel() {
      camRight.set(Math.cos(CAM.yaw), 0, Math.sin(CAM.yaw));
      const p = sim.player;
      let f = null, best = 1e9;
      for (const g of sim.fish) {
        if (g.state !== 'frozen') continue;
        const d = p.cutId === g.id ? -1 : Math.hypot(g.x - p.x, g.z - p.z) - g.len * 0.4;
        if (d < best && d < 4.2) { best = d; f = g; }
      }
      if (!f) { label.visible = false; barBg.visible = false; barFill.visible = false; return; }
      const text = `${f.weight} lb`;
      const style = f.locked ? 'locked' : 'weight';
      const e = textTexture(text, style);
      if (label.material.map !== e.texture) { label.material.map = e.texture; label.material.needsUpdate = true; }
      const active = p.cutId === f.id;
      const h = active ? 1.25 : 0.95;
      label.scale.set(h * e.aspect, h, 1);
      label.position.set(f.x, 2.3 + f.len * 0.12 + (active ? 0.2 : 0), f.z);
      label.visible = true;
      const showBar = f.cut > 0.005 && !f.locked;
      barBg.visible = barFill.visible = showBar;
      if (showBar) {
        const by = label.position.y - h * 0.75;
        barBg.position.set(f.x, by, f.z);
        barFill.position.set(f.x - 0.93 * camRight.x, by, f.z - 0.93 * camRight.z);
        barFill.scale.set(1.86 * clamp(f.cut, 0.02, 1), 0.34, 1);
      }
    }
    function syncFx(dt) {
      for (let i = floaters.length - 1; i >= 0; i--) {
        const f = floaters[i]; f.t += dt;
        const u = f.t / f.life;
        f.spr.position.y = f.y0 + f.rise * (1 - Math.pow(1 - clamp(u, 0, 1), 2));
        f.spr.material.opacity = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
        const pop = Math.max(0.01, u < 0.15 ? easeOutBack(u / 0.15) : 1);
        f.spr.scale.set(f.sx * pop, f.sy * pop, 1);
        if (u >= 1) { scene.remove(f.spr); f.spr.material.dispose(); floaters.splice(i, 1); }
      }
      for (let i = holes.length - 1; i >= 0; i--) {
        const h = holes[i]; h.t += dt;
        const u = h.t / h.life;
        h.m.material.opacity = u < 0.55 ? 0.96 : 0.96 * (1 - (u - 0.55) / 0.45);
        if (u >= 1) { scene.remove(h.m); h.m.material.dispose(); h.m.geometry.dispose(); holes.splice(i, 1); }
      }
      for (let i = shock.length - 1; i >= 0; i--) {
        const s = shock[i]; s.t += dt;
        const u = s.t / 0.7;
        s.m.scale.setScalar(0.3 + u * s.size); s.m.material.opacity = 0.8 * (1 - u);
        if (u >= 1) { scene.remove(s.m); s.m.material.dispose(); s.m.geometry.dispose(); shock.splice(i, 1); }
      }
      // aggregate "+$N" floating text above the player as cash flows in
      for (const [k, agg] of collectAgg) {
        agg.t -= dt;
        if (agg.t <= 0) { if (agg.amount > 0) floatText('+$' + G.compact(agg.amount), pv.x, 3.3, pv.z, 'cash', 1.1, 1.3); collectAgg.delete(k); }
      }
    }

    // ------------------------------------------------------------------ frame
    const view = {
      renderer, scene, camera, world, mats, sim, pool, poolAdd, cam, objective: null,
      resize,
      update(dt) {
        dt = Math.min(dt, 0.1);
        time += dt;
        if (sim.S.lines !== knownLines) {          // e.g. a save loaded with more lines
          for (let k = knownLines; k < sim.S.lines; k++) { if (!world.lines[k]) { world.buildLine(k); buildLineDyn(k); } }
          world.setLocked(sim.S.lines); knownLines = sim.S.lines;
        }
        handleEvents();
        syncFish(dt); syncLines(dt); syncCustomers(dt); syncPlayer(dt); syncPet(dt); syncPads(dt); syncPadLabel(); syncFlights(dt); syncObjective(dt); syncLabel(); syncFx(dt);
        world.update(dt, time, sim, view);
        pool.update(dt); poolAdd.update(dt); poolFlame.update(dt);
        placeCamera(dt);
        snowfall.update(time, _v.set(cam.tx || 0, 0, cam.tz || 0));
        // ambient frost sparkle on the lake near the camera
        for (let i = due(dt, 13); i > 0; i--) poolAdd.emit({ x: (cam.tx || 0) + (Math.random() - 0.5) * 24 - 10, y: 0.1, z: (cam.tz || 0) + (Math.random() - 0.5) * 18, vy: 0.3, life: 0.9, s0: 0.0, s1: 0.28, c0: [...lin(0xe8f8ff), 0.85], c1: [...lin(0xe8f8ff), 0] });
      },
      render() { renderer.render(scene, camera); },
      project(x, y, z) {
        _v2.set(x, y, z).project(camera);
        return { x: (_v2.x * 0.5 + 0.5) * renderer.domElement.clientWidth, y: (-_v2.y * 0.5 + 0.5) * renderer.domElement.clientHeight, visible: _v2.z < 1 && Math.abs(_v2.x) < 1.05 && Math.abs(_v2.y) < 1.05 };
      },
      shake(a) { cam.shake = Math.max(cam.shake, a); },
      /** Last-resort speed-up for weak GPUs: drop the shadow pass entirely. */
      setShadows(on) { renderer.shadowMap.enabled = !!on; sun.castShadow = !!on; },
      shockwave, burst: (n, x, y, z, o) => burst(pool, n, x, y, z, o),
      dispose() {
        renderer.dispose();
      },
      debug: { fishViews, padViews, flights },
      lights: { hemi, sun },
    };
    resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
    view.update(0.016);
    opening = false;
    return view;
  }

  root.EmberholdFisheryView = { create, CAM };
})(typeof window !== 'undefined' ? window : globalThis);
