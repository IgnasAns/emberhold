/* Emberhold Fishery — the static world: snow, cracked ice lake, the log-fenced
 * yard, trees, and the production lines (conveyor, grill arch, slicer, winch).
 * Builds Three.js objects only; the dynamic state is applied by fishery-view.js. */
(function (root) {
  'use strict';
  const T = root.THREE, G = root.EmberholdGfx, Sim = root.EmberholdFisherySim;
  if (!T || !G || !Sim) return;
  const { X, Z, MAX_LINES, lineZ, LAKE } = Sim;
  const TAU = Math.PI * 2;
  const ZNORTH_MAX = lineZ(MAX_LINES - 1) - Z.plotHalf;
  const BELT_LEN = X.mouth - X.belt0 + 0.2;

  const shoreX = z => X.west + 0.42 * Math.sin(z * 0.85) + 0.28 * Math.sin(z * 2.1 + 1.3) + 0.14 * Math.sin(z * 5.3);

  function create(ctx) {
    const { scene, mats, quality } = ctx;
    const rnd = G.rngOf(2024);
    const W = { group: new T.Group(), lines: [], lockedCount: -1, shoreX };
    scene.add(W.group);

    // ----------------------------------------------------------- snow ground
    const snowTex = G.snowTexture();
    snowTex.repeat.set(70, 70);
    const snow = new T.Mesh(new T.PlaneGeometry(460, 460), new T.MeshLambertMaterial({ map: snowTex, color: 0xffffff }));
    snow.rotation.x = -Math.PI / 2; snow.receiveShadow = true;
    W.group.add(snow);

    // ------------------------------------------------------------------ ice
    function iceShape(extra) {
      const a = LAKE.z0 - 6, b = LAKE.z1 + 6, x0 = LAKE.x0 - 6;
      const pts = [];
      for (let z = a; z <= b; z += 1) pts.push([shoreX(z) + extra, z]);
      const r = 9;
      pts.push([x0 + r, b]);
      for (let i = 1; i <= 8; i++) { const t = i / 8 * Math.PI / 2; pts.push([x0 + r - Math.sin(t) * r, b - r + Math.cos(t) * r]); }
      pts.push([x0, a + r]);
      for (let i = 1; i <= 8; i++) { const t = i / 8 * Math.PI / 2; pts.push([x0 + r - Math.cos(t) * r, a + r - Math.sin(t) * r]); }
      const sh = new T.Shape();
      pts.forEach((p, i) => { if (i) sh.lineTo(p[0], -p[1]); else sh.moveTo(p[0], -p[1]); });
      return sh;
    }
    const LX0 = LAKE.x0 - 6, LX1 = X.west + 1.2, LZ0 = LAKE.z0 - 6, LZ1 = LAKE.z1 + 6;
    function planarUV(geo, fn) {
      const pos = geo.attributes.position, uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) { const u = fn(pos.getX(i), pos.getZ(i)); uv[i * 2] = u[0]; uv[i * 2 + 1] = u[1]; }
      geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    }
    const iceGeo = new T.ShapeGeometry(iceShape(0), 6);
    iceGeo.rotateX(-Math.PI / 2);
    planarUV(iceGeo, (x, z) => [(x - LX0) / (LX1 - LX0), 1 - (z - LZ0) / (LZ1 - LZ0)]);
    const iceTex = G.lakeTexture(quality.lowTex ? 512 : 1024, quality.lowTex ? 1024 : 2048);
    const iceMat = new T.MeshStandardMaterial({ map: iceTex, roughness: 0.16, metalness: 0.0, envMap: ctx.env, envMapIntensity: 0.4 });
    const ice = new T.Mesh(iceGeo, iceMat);
    ice.position.y = 0.022; ice.receiveShadow = true;
    W.group.add(ice);
    const rimGeo = new T.ShapeGeometry(iceShape(0.55), 6); rimGeo.rotateX(-Math.PI / 2);
    const rim = new T.Mesh(rimGeo, new T.MeshLambertMaterial({ color: G.col(0xe9f8ff) }));
    rim.position.y = 0.012; rim.receiveShadow = true;
    W.group.add(rim);
    W.ice = ice;

    // ------------------------------------------------------------ yard floor
    const yardTex = G.yardTexture(); yardTex.repeat.set(1, 1);
    const yardMat = new T.MeshLambertMaterial({ map: yardTex, color: 0xffffff });
    let yard = null;
    function rebuildYard(lines) {
      if (yard) { W.group.remove(yard); yard.geometry.dispose(); }
      const x0 = -8.5, x1 = X.fence + 0.2, zN = lineZ(lines - 1) - Z.plotHalf, zS = Z.south + 0.2, r = 1.1;
      const sh = new T.Shape();
      sh.moveTo(x0 + r, -zN);
      sh.lineTo(x1 - r, -zN); sh.quadraticCurveTo(x1, -zN, x1, -zN + r);
      sh.lineTo(x1, -zS + r); sh.quadraticCurveTo(x1, -zS, x1 - r, -zS);
      sh.lineTo(x0 + r, -zS); sh.quadraticCurveTo(x0, -zS, x0, -zS + r);
      sh.lineTo(x0, -zN - r); sh.quadraticCurveTo(x0, -zN, x0 + r, -zN);
      const g = new T.ShapeGeometry(sh, 8);
      g.rotateX(-Math.PI / 2);
      planarUV(g, (x, z) => [x / 9, z / 9]);
      yard = new T.Mesh(g, yardMat);
      yard.position.y = 0.014; yard.receiveShadow = true;
      W.group.add(yard);
    }

    // ----------------------------------------------------------------- fence
    const logGeo = G.models.log();
    const logs = [];
    for (let z = Z.south; z >= ZNORTH_MAX; z -= 0.42) logs.push([X.fence, z]);
    for (let x = X.fence - 0.42; x >= -9.7; x -= 0.42) logs.push([x, Z.south]);
    const fence = new T.InstancedMesh(logGeo, mats.matte, logs.length);
    const dm = new T.Object3D();
    logs.forEach((p, i) => {
      dm.position.set(p[0], 0, p[1]);
      dm.rotation.set((rnd() - 0.5) * 0.05, rnd() * TAU, (rnd() - 0.5) * 0.05);
      dm.scale.set(1, 0.92 + rnd() * 0.14, 1);
      dm.updateMatrix(); fence.setMatrixAt(i, dm.matrix);
    });
    fence.castShadow = true; fence.receiveShadow = true;
    W.group.add(fence);

    // trees, boulders and snow mounds scattered around the play area
    function scatter(geo, count, region, scaleRange, matt, avoid) {
      const m = new T.InstancedMesh(geo, matt, count);
      let n = 0;
      for (let tries = 0; n < count && tries < count * 30; tries++) {
        const reg = region[Math.floor(rnd() * region.length)];
        const x = reg[0] + rnd() * (reg[1] - reg[0]), z = reg[2] + rnd() * (reg[3] - reg[2]);
        if (avoid && avoid(x, z)) continue;
        const s = scaleRange[0] + rnd() * (scaleRange[1] - scaleRange[0]);
        dm.position.set(x, 0, z); dm.rotation.set(0, rnd() * TAU, 0); dm.scale.set(s, s * (0.9 + rnd() * 0.25), s);
        dm.updateMatrix(); m.setMatrixAt(n++, dm.matrix);
      }
      m.count = n; m.castShadow = true; m.receiveShadow = true;
      W.group.add(m);
      return m;
    }
    const treeRegions = [[33, 54, -48, 24], [-8, 32, 13, 30], [-8, 32, -62, -33], [-70, -50, -50, 30], [-46, -9, 22, 40], [-46, -9, -70, -48]];
    for (let v = 0; v < 2; v++) scatter(G.models.pine(v), 26, treeRegions, [0.9, 1.7], mats.matte);
    // wind-blown drifts: a long crest, a smaller one leaning on it, and a bluish skirt where they sink into the snow
    const dome = (hex, o) => G.part(new T.SphereGeometry(1, 18, 6, 0, TAU, 0, Math.PI / 2), hex, o);
    const moundGeo = G.merge([dome(0xe3edf9, { sx: 1.42, sy: 0.05, sz: 0.78, ry: 0.15 }), dome(0xf4f9ff, { sx: 1.2, sy: 0.27, sz: 0.56, ry: 0.2 }),
      dome(0xffffff, { x: 0.52, z: 0.3, sx: 0.72, sy: 0.19, sz: 0.36, ry: 0.02 }), dome(0xfafdff, { x: -0.62, z: -0.16, sx: 0.66, sy: 0.15, sz: 0.36, ry: 0.36 })]);
    const mounds = scatter(moundGeo, 64, [[-8, 30, 11, 22], [11.5, 30, -34, 16], [-8, 10, -40, -31], [-48, -9, 21, 28]], [0.6, 1.5], mats.matte, (x, z) => (x > 10.5 && x < 29 && z > -31 && z < 9));
    void mounds;
    scatter(G.models.rock(), 18, [[-8, 32, 11, 24], [31, 44, -40, 18], [-8, 30, -40, -31]], [0.7, 1.7], mats.matte);

    // ----------------------------------------------------------- locked plots
    const rope = new T.Group(); W.group.add(rope);
    const postGeo = G.models.post();
        const ghost = new T.Group(); W.group.add(ghost);
    // crisp dashed outline of the next plot (a canvas sized to the plot so dashes keep their proportions)
    const PLOT_W = X.fence - X.west + 0.2, PLOT_D = Z.plotHalf * 2 - 0.2;
    const dash = G.canvas(1024, Math.round(1024 * PLOT_D / PLOT_W));
    {
      const g = dash.getContext('2d'), pxm = dash.width / PLOT_W;
      g.lineWidth = 0.16 * pxm; g.setLineDash([0.7 * pxm, 0.5 * pxm]); g.lineCap = 'round'; g.strokeStyle = 'rgba(88,150,215,.85)';
      G.roundRect(g, 0.25 * pxm, 0.25 * pxm, dash.width - 0.5 * pxm, dash.height - 0.5 * pxm, 1.4 * pxm); g.stroke();
    }
    const dashTex = G.tex(dash);
    const outline = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: dashTex, transparent: true, depthWrite: false }));
    outline.rotation.x = -Math.PI / 2; outline.position.y = 0.04; outline.renderOrder = 3;
    ghost.add(outline);
    W.setLocked = function (lines) {
      if (lines === W.lockedCount) return;
      W.lockedCount = lines;
      rebuildYard(lines);
      for (const c of rope.children.slice()) {
        rope.remove(c);
        if (c.isInstancedMesh) c.dispose(); else c.geometry.dispose();     // postGeo is shared: never dispose it
      }
      const zN = lineZ(lines - 1) - Z.plotHalf;
      ghost.visible = lines < MAX_LINES;
      if (!ghost.visible) return;
      ghost.position.set(0, 0, lineZ(lines));
      outline.scale.set(PLOT_W, PLOT_D, 1);
      outline.position.set((X.fence + X.west) / 2, 0.04, 0);
      // rope fence along the boundary of the roped-off region
      const posts = [];
      for (let x = X.west; x <= X.fence - 0.01; x += 2.7) posts.push([x, zN]);
      posts.push([X.fence - 0.3, zN]);
      for (let z = zN - 2.7; z >= ZNORTH_MAX + 0.01; z -= 2.7) posts.push([X.west, z]);
      const pm = new T.InstancedMesh(postGeo, mats.matte, posts.length);
      posts.forEach((p, i) => { dm.position.set(p[0], 0, p[1]); dm.rotation.set(0, 0, 0); dm.scale.set(1, 1, 1); dm.updateMatrix(); pm.setMatrixAt(i, dm.matrix); });
      pm.castShadow = true; pm.receiveShadow = true;
      rope.add(pm);
      const ropeParts = [];
      for (let i = 0; i < posts.length - 1; i++) {
        const a = posts[i], b = posts[i + 1];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 3.2) continue;
        for (const h of [0.55, 0.88]) {
          const mid = [(a[0] + b[0]) / 2, h - 0.1, (a[1] + b[1]) / 2];
          ropeParts.push(G.cyl([a[0], h, a[1]], mid, 0.035, 0xe8dcc0, 4), G.cyl(mid, [b[0], h, b[1]], 0.035, 0xe8dcc0, 4));
        }
      }
      const rm = new T.Mesh(G.merge(ropeParts), mats.matte);
      rm.castShadow = true;
      rope.add(rm);
    };

    // -------------------------------------------------------------- the lines
    const beltTex = G.beltTexture();
    beltTex.repeat.set(BELT_LEN / 1.28, 1.9 / 1.28);
    const beltMat = new T.MeshLambertMaterial({ map: beltTex });
    const glowTex = G.streakTexture();
    const geoArch = G.models.arch(), geoBase = G.models.archBase(), geoSlicer = G.models.slicerBody();
    const geoBlade = G.models.sawBlade(), geoFrame = G.models.conveyorFrame(BELT_LEN), geoSteak = G.models.steak();
    const plateTex = G.canvas(256, 256);
    {
      const g = plateTex.getContext('2d');
      G.roundRect(g, 8, 8, 240, 240, 28);
      g.fillStyle = 'rgba(150,110,98,.52)'; g.fill();
      g.lineWidth = 6; g.strokeStyle = 'rgba(255,230,215,.5)'; g.stroke();
    }
    const plateMap = G.tex(plateTex);
    const cashTex = G.canvas(256, 256);
    {
      const g = cashTex.getContext('2d');
      G.roundRect(g, 10, 10, 236, 236, 30);
      g.fillStyle = 'rgba(120,230,110,.16)'; g.fill();
      g.setLineDash([20, 16]); g.lineWidth = 7; g.strokeStyle = 'rgba(170,255,150,.75)'; g.stroke();
    }
    const cashMap = G.tex(cashTex);

    function mesh(geo, mat, parent, x, y, z, cast) {
      const m = new T.Mesh(geo, mat);
      m.position.set(x || 0, y || 0, z || 0);
      m.castShadow = cast !== false; m.receiveShadow = true;
      parent.add(m);
      return m;
    }
    W.buildLine = function (k) {
      if (W.lines[k]) return W.lines[k];                  // idempotent: a line is only ever built once
      const z0 = lineZ(k);
      const grp = new T.Group(); grp.position.set(0, 0, z0);
      W.group.add(grp);
      const L = { k, z0, group: grp };
      mesh(geoFrame, mats.lit, grp, X.belt0, 0, 0);
      const belt = new T.Mesh(new T.PlaneGeometry(BELT_LEN, 1.92), beltMat.clone());
      belt.material.map = beltTex.clone(); belt.material.map.needsUpdate = true;
      belt.material.map.repeat.copy(beltTex.repeat);
      belt.rotation.x = -Math.PI / 2; belt.position.set(X.belt0 + BELT_LEN / 2, 0.275, 0); belt.receiveShadow = true;
      grp.add(belt); L.belt = belt;
      // grill arch with two dark base slabs; flame glow lives inside it
      L.arch = mesh(geoArch.arch, mats.metal, grp, X.arch, 0, 0);
      for (const sgn of [-1, 1]) mesh(geoBase, mats.lit, grp, X.arch, 0, sgn * geoArch.R);
      // slicer: body + two spinning saw blades + a window blade
      L.slicer = new T.Group(); L.slicer.position.set(X.mouth, 0, 0); grp.add(L.slicer);
      mesh(geoSlicer, mats.gloss, L.slicer, 0, 0, 0);
      L.blades = [];
      for (const [bx, by, bz] of [[0.4, 2.14, -0.95], [0.4, 2.14, 0.95]]) {
        const b = mesh(geoBlade, mats.metal, L.slicer, bx, by, bz);
        L.blades.push(b);
      }
      L.windowBlade = mesh(G.merge([G.part(G.sawBlade(0.4, 16, 0.06), 0x9aa3b0, { rx: Math.PI / 2 })]), mats.metal, L.slicer, 1.7, 1.15, 1.35, false);
      // winch (rotating barrel)
      L.winch = G.models.winch(mats);
      L.winch.position.set(X.winch, 0, Z.winch); grp.add(L.winch);
      L.barrel = L.winch.getObjectByName('barrel');
      // translucent serving plate and cash pad hints
      const plate = new T.Mesh(new T.PlaneGeometry(2.8, 3.1), new T.MeshBasicMaterial({ map: plateMap, transparent: true, depthWrite: false }));
      plate.rotation.x = -Math.PI / 2; plate.position.set(X.pile, 0.03, 0); plate.renderOrder = 2; grp.add(plate);
      const cashPad = new T.Mesh(new T.PlaneGeometry(2.8, 2.5), new T.MeshBasicMaterial({ map: cashMap, transparent: true, depthWrite: false }));
      cashPad.rotation.x = -Math.PI / 2; cashPad.position.set(X.cash, 0.03, Z.cash); cashPad.renderOrder = 2; grp.add(cashPad);
      L.cashPad = cashPad;
      // build-glow: a frosty light box that fades after construction
      const glow = new T.Mesh(new T.BoxGeometry(X.slicer1 - X.belt0 + 1.0, 3.4, 4.6), new T.MeshBasicMaterial({
        map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
      glow.position.set((X.slicer1 + X.belt0) / 2, 1.7, 0); glow.visible = false; glow.renderOrder = 5; grp.add(glow);
      L.glow = glow;
      L.pulse = 0;
      W.lines[k] = L;
      return L;
    };

    W.update = function (dt, time, state, view) {
      const speed = Sim.derived.beltSpeed(state.S);
      for (const L of W.lines) {
        if (!L) continue;
        L.belt.material.map.offset.x -= speed * dt / 1.28;
        const sim = state.lines[L.k];
        const spin = sim ? sim.slicer.spin : 0;
        const rate = (0.5 + spin * 7.5) * dt;
        L.blades[0].rotation.y += rate; L.blades[1].rotation.y -= rate * 1.1;
        L.windowBlade.rotation.y += rate * 1.3;
        L.pulse = Math.max(0, L.pulse - dt * 1.6);
        const pu = 1 + Math.sin(Math.min(1, L.pulse) * Math.PI) * 0.06;
        L.slicer.scale.set(pu, pu, pu);
        if (L.glow.visible) {
          const age = time - L.glowStart;
          const a = age < 0.4 ? age / 0.4 : Math.max(0, 1 - (age - 0.4) / 2.6);
          L.glow.material.opacity = a * 0.95;
          L.glow.material.map.offset.y = age * 0.18;
          if (age > 3.0) L.glow.visible = false;
        }
      }
    };
    W.flashLine = function (k, time) {
      const L = W.lines[k]; if (!L) return;
      L.glow.visible = true; L.glowStart = time; L.pulse = 1;
    };
    W.pulseLine = function (k) { const L = W.lines[k]; if (L) L.pulse = 1; };
    return W;
  }

  root.EmberholdWorld = { create, shoreX, BELT_LEN };
})(typeof window !== 'undefined' ? window : globalThis);
