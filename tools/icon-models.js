/* The little 3D props behind the menu icons. Each entry builds a group about 2 units big;
   icon-studio.js photographs it with the same light and outline as the fish. */
(function () {
  'use strict';
  const T = THREE, G = EmberholdGfx, TAU = Math.PI * 2, V = (x, y, z) => new T.Vector3(x, y, z);
  const C = { ink: 0x24304f, wood: 0xb06a35, woodDark: 0x7e4522, steel: 0xc9d6e6, steelDark: 0x7f90aa, gold: 0xffbe28, goldDark: 0xe58a10, red: 0xe8412f, redDark: 0xa8231c, blue: 0x2f86e0, teal: 0x12a5b8,
    green: 0x43c63e, cream: 0xfbeccb, snow: 0xc9d9ec, ice: 0x8fdcff, skin: 0xf6bd92, orange: 0xff8a24, violet: 0x8d5bea, pink: 0xff7fa8 };

  /** A builder: put(geometry, colour, {at, rot, size, rough, metal, glow, flat}) */
  function kit() {
    const g = new T.Group();
    const put = (geo, hex, o) => {
      o = o || {};
      if (o.flat) { geo = geo.index ? geo.toNonIndexed() : geo; geo.computeVertexNormals(); }
      const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: G.col(hex), roughness: o.rough === undefined ? 0.38 : o.rough, metalness: o.metal || 0, envMapIntensity: o.env || (hex === C.snow ? 0.3 : 0.8), emissive: G.col(o.glow || 0), map: o.map || null, side: o.both ? T.DoubleSide : T.FrontSide }));
      m.position.set(...(o.at || [0, 0, 0])); m.rotation.set(...(o.rot || [0, 0, 0])); if (o.size) m.scale.set(...(Array.isArray(o.size) ? o.size : [o.size, o.size, o.size]));
      (o.in || g).add(m); return m;
    };
    return [g, put];
  }
  const ball = (r, w) => new T.SphereGeometry(r, w || 40, (w || 40) * 0.7 | 0), box = (w, h, d, r) => G.roundedBox(w, h, d, r === undefined ? 0.08 : r, 6);
  const rod = (a, b, r0, r1) => { const d = b.clone().sub(a), g = new T.CylinderGeometry(r1 === undefined ? r0 : r1, r0, d.length(), 28); g.translate(0, d.length() / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); return g; };
  const tube = (pts, r, closed) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => V(...p)), !!closed), 80, r, 18, !!closed);
  const turned = (pts, soft) => new T.LatheGeometry(soft ? new T.SplineCurve(pts.map(p => new T.Vector2(p[0], p[1]))).getPoints(70).map(p => new T.Vector2(Math.max(0, p.x), p.y)) : pts.map(p => new T.Vector2(p[0], p[1])), 72);
  function plate(draw, depth, bevel) { const s = new T.Shape(); draw(s); const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: bevel !== 0, bevelSize: bevel === undefined ? 0.05 : bevel, bevelThickness: bevel === undefined ? 0.05 : bevel, bevelSegments: 5, curveSegments: 32 }); g.translate(0, 0, -depth / 2); return g; }
  const poly = pts => s => { pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath(); };
  function starShape(R, r, round) { return s => { const p = i => { const a = Math.PI / 2 + i * TAU / 10, k = i % 2 ? r : R; return [Math.cos(a) * k, Math.sin(a) * k]; }; for (let i = 0; i < 10; i++) { const [x, y] = p(i), [a, b] = p((i + 9) % 10), [c, d] = p((i + 1) % 10), k = i % 2 ? 0.08 : round; const ax = x + (a - x) * k, ay = y + (b - y) * k, bx = x + (c - x) * k, by = y + (d - y) * k; if (i) s.lineTo(ax, ay); else s.moveTo(ax, ay); s.quadraticCurveTo(x, y, bx, by); } s.closePath(); }; }
  const fishShape = s => { s.moveTo(0.52, 0.02); s.quadraticCurveTo(0.2, 0.38, -0.24, 0.07); s.lineTo(-0.56, 0.3); s.quadraticCurveTo(-0.44, 0, -0.56, -0.3); s.lineTo(-0.24, -0.07); s.quadraticCurveTo(0.2, -0.36, 0.52, 0.02); };
  const flame = (k) => turned([[0, -0.62], [0.24, -0.58], [0.42, -0.4], [0.47, -0.14], [0.4, 0.12], [0.25, 0.4], [0.1, 0.72], [0, 0.92]].map(p => [p[0] * k, p[1] * k]));
  function dollar(hex, back) { const c = G.canvas(256, 256), g = c.getContext('2d'); g.fillStyle = back; g.fillRect(0, 0, 256, 256); g.fillStyle = hex; g.font = '900 210px Arial Black, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 128, 138); return G.tex(c); }
  function blade(put, R, o) {
    const disc = G.sawBlade(R, 14, 0.1); disc.rotateX(Math.PI / 2); put(disc, C.steel, Object.assign({ metal: 0.45, rough: 0.28, env: 1 }, o)); put(new T.TorusGeometry(R * 0.68, 0.02, 10, 70), C.steelDark, { at: [((o && o.at) || [0])[0], ((o && o.at) || [0, 0])[1], ((o && o.at) || [0, 0, 0])[2] + 0.05] });
    const at = (o && o.at) || [0, 0, 0];
    put(new T.CylinderGeometry(R * 0.46, R * 0.46, 0.17, 48), C.red, { rot: [Math.PI / 2, 0, 0], at }); put(new T.TorusGeometry(R * 0.46, 0.035, 14, 60), C.redDark, { at: [at[0], at[1], at[2] + 0.07] });
    put(new T.CylinderGeometry(R * 0.16, R * 0.16, 0.26, 6), C.gold, { rot: [Math.PI / 2, 0, 0], at, metal: 0.3, rough: 0.25 });
    for (let i = 0; i < 4; i++) put(ball(R * 0.045, 16), C.cream, { at: [at[0] + Math.cos(i * TAU / 4 + 0.5) * R * 0.31, at[1] + Math.sin(i * TAU / 4 + 0.5) * R * 0.31, at[2] + 0.09] });
  }

  function pearl(put, r, at) {
    const c = G.canvas(256, 256), x = c.getContext('2d'), l = x.createRadialGradient(92, 78, 8, 128, 128, 132);
    [[0, '#ffffff'], [0.3, '#fdeef8'], [0.55, '#dcc4f0'], [0.8, '#a98bd6'], [0.93, '#c9a6e6'], [1, '#e6c8f2']].forEach(k => l.addColorStop(...k)); x.fillStyle = l; x.fillRect(0, 0, 256, 256);
    x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.ellipse(88, 74, 30, 19, -0.6, 0, TAU); x.fill(); x.beginPath(); x.arc(62, 108, 7, 0, TAU); x.fill();
    const b = ball(r, 72), p = b.attributes.position, uv = b.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / r / 2 + 0.5, p.getY(i) / r / 2 + 0.5);
    const m = put(b, 0xffffff, { at }); m.material.dispose(); m.material = new T.MeshBasicMaterial({ map: G.tex(c) });      // painted light: a pearl shines the same from everywhere
  }

  const ICON = {
    // ---- perks
    saw() { const [g, put] = kit(); blade(put, 0.96); return [g, { yaw: 0.42, pitch: 0.16 }]; },
    sauce() {
      const [g, put] = kit();
      put(turned([[0, -0.95], [0.4, -0.95], [0.46, -0.88], [0.46, 0.1], [0.42, 0.26], [0.2, 0.48], [0.17, 0.7], [0, 0.7]]), 0xd4261a, { rough: 0.16, env: 1.3 });
      put(new T.CylinderGeometry(0.475, 0.475, 0.62, 56), C.cream, { at: [0, -0.4, 0], rough: 0.6 }); for (const y of [-0.72, -0.08]) put(new T.TorusGeometry(0.472, 0.026, 12, 60), C.gold, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
      put(new T.CylinderGeometry(0.2, 0.2, 0.12, 40), C.gold, { at: [0, 0.68, 0], metal: 0.3, rough: 0.25 }); put(new T.CylinderGeometry(0.13, 0.15, 0.24, 32), C.wood, { at: [0, 0.84, 0], rough: 0.7 });
      const f = plate(s => { s.moveTo(0, 0.28); s.bezierCurveTo(0.08, 0.1, 0.24, 0.04, 0.2, -0.14); s.bezierCurveTo(0.16, -0.3, -0.16, -0.3, -0.2, -0.14); s.bezierCurveTo(-0.22, 0, -0.1, 0.04, -0.12, 0.16); s.quadraticCurveTo(-0.02, 0.12, 0, 0.28); }, 0.05, 0.02);
      put(f, C.orange, { at: [0, -0.38, 0.49] }); put(f, C.gold, { at: [0.005, -0.45, 0.53], size: 0.52 });
      return [g, { yaw: 0.25, pitch: 0.18, roll: -0.12 }];
    },
    crew() {
      const [g, put] = kit();
      put(ball(0.7), C.skin, { size: [1, 0.98, 0.94] }); put(ball(0.14), 0xf09a72, { at: [0, -0.05, 0.7], size: [1, 0.9, 0.9] });
      for (const s of [-1, 1]) {
        put(ball(0.115), C.ink, { at: [s * 0.25, 0.1, 0.61], size: [0.85, 1.15, 0.5], rough: 0.15 }); put(ball(0.036, 16), 0xffffff, { at: [s * 0.25 + 0.035, 0.16, 0.672] });
        put(box(0.24, 0.07, 0.08, 0.034), 0x8a4a22, { at: [s * 0.26, 0.29, 0.62], rot: [0, 0, -s * 0.14] }); put(ball(0.12), 0xf58d78, { at: [s * 0.43, -0.12, 0.52], size: [1, 0.7, 0.4] });
        put(box(0.3, 0.62, 0.46, 0.14), C.red, { at: [s * 0.67, -0.1, 0.02], rot: [0, 0, s * 0.06] }); put(box(0.2, 0.34, 0.5, 0.1), C.cream, { at: [s * 0.74, -0.22, 0.03], rough: 0.85 });
      }
      for (let i = 0; i < 11; i++) { const a = Math.PI * (0.06 + 0.88 * i / 10); put(ball(0.21, 20), i % 2 ? 0xa2592a : 0x8d4a20, { at: [Math.cos(a) * 0.56, -0.3 - Math.sin(a) * 0.36, 0.34 + Math.sin(a) * 0.12], rough: 0.8 }); }
      put(tube([[-0.17, -0.27, 0.69], [0, -0.35, 0.73], [0.17, -0.27, 0.69]], 0.035), 0x7c2a22);
      put(new T.SphereGeometry(0.76, 48, 24, 0, TAU, 0, Math.PI * 0.5), C.red, { at: [0, 0.3, -0.02], size: [1, 0.92, 1], rough: 0.7 });
      for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; put(ball(0.2, 20), i % 2 ? 0xdde6f2 : C.snow, { env: 0.3, at: [Math.cos(a) * 0.72, 0.4 + (Math.sin(a) > 0 ? 0.04 : 0), Math.sin(a) * 0.7], rough: 0.9 }); }
      put(ball(0.2, 24), C.snow, { at: [0, 1.05, -0.02], rough: 0.9 });
      return [g, { yaw: 0.3, pitch: 0.12 }];
    },
    sled() {
      const [g, put] = kit();
      for (const s of [-1, 1]) { put(tube([[-0.95, -0.55, s * 0.42], [0.1, -0.57, s * 0.42], [0.72, -0.53, s * 0.42], [1.02, -0.3, s * 0.42], [0.9, -0.05, s * 0.42], [0.72, -0.12, s * 0.42]], 0.06), C.red, { rough: 0.25 }); for (const x of [-0.6, 0, 0.55]) put(rod(V(x, -0.55, s * 0.42), V(x, -0.26, s * 0.38), 0.05), C.steelDark, { metal: 0.4 }); }
      for (let i = 0; i < 4; i++) put(box(1.75, 0.1, 0.23, 0.04), i % 2 ? C.wood : 0xc47c42, { at: [-0.08, -0.22, -0.375 + i * 0.25], rough: 0.7 });
      const crate = (x, y, z, w, h, d, r) => { put(box(w, h, d, 0.04), 0xd59a55, { at: [x, y, z], rot: [0, r, 0], rough: 0.7 }); const o = new T.Group(); o.position.set(x, y, z); o.rotation.y = r; g.add(o); for (const sy of [-1, 1]) put(box(w + 0.05, 0.1, d + 0.05, 0.03), C.woodDark, { at: [0, sy * (h / 2 - 0.05), 0], in: o, rough: 0.7 }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(box(0.1, h, 0.1, 0.03), C.woodDark, { at: [sx * (w / 2 - 0.02), 0, sz * (d / 2 - 0.02)], in: o, rough: 0.7 }); };
      crate(-0.48, 0.17, 0, 0.68, 0.66, 0.74, 0.05);
      put(turned([[0, -0.38], [0.3, -0.36], [0.38, -0.12], [0.33, 0.12], [0.14, 0.26], [0.13, 0.32], [0.22, 0.42], [0, 0.42]]), 0x4f9be8, { at: [0.3, 0.2, 0.12], rough: 0.85 }); put(new T.TorusGeometry(0.14, 0.04, 12, 40), C.gold, { at: [0.3, 0.48, 0.12], rot: [Math.PI / 2, 0, 0] });
      put(box(0.42, 0.4, 0.4, 0.05), C.green, { at: [-0.46, 0.7, 0.02], rot: [0, 0.4, 0] }); put(box(0.44, 0.42, 0.1, 0.03), C.gold, { at: [-0.46, 0.7, 0.02], rot: [0, 0.4, 0] });
      return [g, { yaw: -0.55, pitch: 0.28 }];
    },
    night() {
      const [g, put] = kit();
      put(plate(s => { s.absarc(0, 0, 0.92, Math.PI * 0.36, Math.PI * 1.88, false); s.absarc(0.36, 0.2, 0.68, Math.PI * 1.73, Math.PI * 0.51, true); }, 0.2, 0.09), 0xffd95a, { rough: 0.3, glow: 0x3a2400 });
      put(plate(starShape(0.34, 0.17, 0.3), 0.1), C.cream, { at: [0.46, 0.42, 0.1], rot: [0, 0, 0.2], glow: 0x332a10 }); put(plate(starShape(0.2, 0.1, 0.3), 0.08, 0.03), C.cream, { at: [0.78, -0.12, 0.1], rot: [0, 0, -0.2], glow: 0x332a10 });
      for (const [x, y, r] of [[-0.62, -0.72, 0.24], [-0.26, -0.62, 0.32], [0.14, -0.7, 0.27], [0.46, -0.78, 0.2]]) put(ball(r), C.snow, { at: [x, y, 0.32], rough: 0.8 });
      return [g, { yaw: 0.3, pitch: 0.1 }];
    },
    hook() {
      const [g, put] = kit(), gold = { metal: 0.35, rough: 0.2, env: 1.3 };
      put(tube([[0.34, 0.78, 0], [0.34, 0.2, 0], [0.34, -0.3, 0], [0.14, -0.72, 0], [-0.26, -0.78, 0], [-0.56, -0.48, 0], [-0.58, -0.1, 0]], 0.115), C.gold, gold); put(new T.ConeGeometry(0.17, 0.46, 32), C.gold, { at: [-0.585, 0.1, 0], ...gold }); put(new T.ConeGeometry(0.09, 0.32, 24), C.gold, { at: [-0.44, -0.12, 0], rot: [0, 0, -0.75], ...gold });
      put(new T.TorusGeometry(0.17, 0.075, 18, 48), C.gold, { at: [0.34, 0.92, 0], ...gold }); for (let i = 0; i < 4; i++) put(new T.TorusGeometry(0.14, 0.045, 14, 40), C.red, { at: [0.34, 0.6 - i * 0.085, 0], rot: [Math.PI / 2, 0, 0] });
      const leaf = plate(s => { s.moveTo(0, 0); s.bezierCurveTo(-0.34, 0.12, -0.26, 0.42, 0, 0.32); s.bezierCurveTo(0.26, 0.42, 0.34, 0.12, 0, 0); }, 0.05, 0.03);
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.4; put(leaf, i % 2 ? 0x2fae35 : C.green, { at: [0.42 - Math.sin(a) * 0.07, -0.06 + Math.cos(a) * 0.07, 0.22 + (i % 2) * 0.03], rot: [0, 0, a], size: [1.0, 1.15, 1] }); } put(tube([[0.42, -0.1, 0.2], [0.5, -0.36, 0.22], [0.68, -0.5, 0.2]], 0.04), 0x2fae35); put(ball(0.05), 0xb8f08a, { at: [0.42, -0.06, 0.32] });
      return [g, { yaw: 0.3, pitch: 0.12, roll: -0.06 }];
    },
    rosette() {
      const [g, put] = kit();
      for (const s of [-1, 1]) put(plate(poly([[-0.2, 0], [0.2, 0], [0.2, -0.95], [0, -0.78], [-0.2, -0.95]]), 0.05, 0.02), s < 0 ? 0x1f63bd : C.blue, { at: [s * 0.22, -0.18, -0.12], rot: [0, 0, s * 0.3] });
      for (let i = 0; i < 16; i++) put(box(0.32, 0.8, 0.12, 0.05), i % 2 ? C.blue : 0x57a7f2, { rot: [i % 2 ? 0.16 : -0.1, 0, i / 16 * Math.PI], at: [0, 0.22, i % 2 ? 0 : 0.03], size: [1, 1.9, 1] });
      put(new T.CylinderGeometry(0.53, 0.53, 0.2, 56), C.cream, { at: [0, 0.22, 0.1], rot: [Math.PI / 2, 0, 0] }); put(new T.TorusGeometry(0.53, 0.06, 16, 60), C.gold, { at: [0, 0.22, 0.18], metal: 0.3, rough: 0.25 }); put(plate(starShape(0.42, 0.21, 0.25), 0.1), C.gold, { at: [0, 0.22, 0.26], metal: 0.25, rough: 0.25 });
      return [g, { yaw: 0.28, pitch: 0.1 }];
    },
    // ---- floor pads
    winch() {
      const [g, put] = kit(), along = [0, 0, Math.PI / 2];
      put(box(1.5, 0.22, 1.0, 0.08), 0x3a4a6c, { at: [0.12, -0.72, 0] }); for (const s of [-1, 1]) put(box(0.24, 0.72, 0.82, 0.1), 0x4d6089, { at: [0.12 + s * 0.5, -0.36, 0] });
      put(new T.CylinderGeometry(0.42, 0.42, 1.5, 48), C.blue, { at: [0.1, 0.12, 0], rot: along, rough: 0.28 }); for (const x of [-0.6, -0.1, 0.4, 0.82]) put(new T.CylinderGeometry(0.46, 0.46, 0.13, 48), 0xf4f8ff, { at: [x, 0.12, 0], rot: along, rough: 0.5 });
      put(rod(V(-1.3, 0.12, 0), V(-0.6, 0.12, 0), 0.07), C.steel, { metal: 0.4, rough: 0.25 }); put(new T.ConeGeometry(0.2, 0.46, 4), C.steel, { at: [-1.42, 0.12, 0], rot: along, metal: 0.4, rough: 0.25, flat: true });
      for (const s of [-1, 1]) put(new T.ConeGeometry(0.075, 0.3, 16), C.steelDark, { at: [-1.12, 0.12 + s * 0.13, 0], rot: [0, 0, -Math.PI / 2 - s * 0.7], metal: 0.4 });
      put(new T.CylinderGeometry(0.17, 0.17, 0.2, 32), C.gold, { at: [0.96, 0.12, 0], rot: along, metal: 0.3, rough: 0.25 }); put(rod(V(1.02, 0.12, 0), V(1.02, 0.72, 0), 0.07), C.gold, { metal: 0.3, rough: 0.25 }); put(ball(0.15, 28), C.red, { at: [1.02, 0.78, 0] });
      return [g, { yaw: 0.45, pitch: 0.22, roll: -0.1 }];
    },
    slicer() {
      const [g, put] = kit();
      put(box(1.7, 0.56, 1.05, 0.12), C.blue, { at: [0, -0.56, 0], rough: 0.3 }); put(box(1.78, 0.12, 1.12, 0.05), 0xf4f8ff, { at: [0, -0.25, 0], rough: 0.5 }); put(box(1.5, 0.2, 0.05, 0.02), 0x1c57a3, { at: [0, -0.62, 0.53] });
      for (const x of [-0.5, 0, 0.5]) put(ball(0.07, 20), x ? C.gold : C.green, { at: [x, -0.62, 0.56], metal: 0.2, rough: 0.25 });
      blade(put, 0.78, { at: [0.1, 0.2, -0.12] });
      const cut = plate(s => { s.moveTo(0, -0.34); s.bezierCurveTo(0.5, -0.36, 0.56, 0.16, 0.26, 0.28); s.bezierCurveTo(0.1, 0.32, 0.06, 0.18, 0, 0.18); s.bezierCurveTo(-0.06, 0.18, -0.1, 0.32, -0.26, 0.28); s.bezierCurveTo(-0.56, 0.16, -0.5, -0.36, 0, -0.34); }, 0.12, 0.04);
      put(cut, 0xffd3a8, { at: [-0.42, 0.02, 0.36], size: [1.12, 1.12, 0.9], rot: [-0.25, 0.1, 0.1] }); put(cut, 0xff7a3c, { at: [-0.42, 0.02, 0.42], size: [0.92, 0.92, 0.9], rot: [-0.25, 0.1, 0.1] }); put(ball(0.07, 20), C.cream, { at: [-0.42, 0.1, 0.58], size: [1, 1, 0.5] });
      return [g, { yaw: 0.45, pitch: 0.24 }];
    },
    icesaw() {
      const [g, put] = kit(), pts = [[0.42, 0.36], [0.42, -0.36]];
      for (let i = 0; i < 9; i++) { pts.push([0.42 - i * 0.18 - 0.09, -0.54 + i * 0.012], [0.42 - (i + 1) * 0.18, -0.36 + i * 0.022]); } pts.push([-1.24, 0.06]);
      put(plate(poly(pts), 0.06, 0.02), C.steel, { metal: 0.45, rough: 0.25, env: 1 }); put(plate(poly([[0.4, 0.3], [0.4, 0.12], [-1.05, -0.02], [-1.1, 0.06]]), 0.08, 0.01), 0xeef5ff, { at: [0, 0, 0.01], metal: 0.2, rough: 0.2 });
      put(plate(s => { s.moveTo(0.34, 0.44); s.quadraticCurveTo(0.8, 0.62, 1.1, 0.4); s.quadraticCurveTo(1.3, 0.1, 1.06, -0.36); s.quadraticCurveTo(0.8, -0.62, 0.34, -0.46); s.closePath(); const h = new T.Path(); h.moveTo(0.66, 0.2); h.quadraticCurveTo(0.96, 0.24, 0.94, 0); h.quadraticCurveTo(0.92, -0.24, 0.64, -0.24); h.closePath(); s.holes.push(h); }, 0.24, 0.07), C.orange, { rough: 0.35 });
      for (const y of [0.24, -0.26]) put(ball(0.07, 20), C.gold, { at: [0.46, y, 0.2], metal: 0.3, rough: 0.2 });
      for (const [x, y, s] of [[-0.98, -0.56, 0.14], [-0.6, -0.76, 0.1], [-1.16, -0.32, 0.09]]) put(new T.IcosahedronGeometry(s, 0), 0xaee6ff, { at: [x, y, 0.16], flat: true, rough: 0.15 });
      return [g, { yaw: 0.28, pitch: 0.12, roll: 0.42 }];
    },
    price() {
      const [g, put] = kit(), tag = k => s => { s.moveTo(-0.46 * k, -0.86 * k); s.lineTo(0.46 * k, -0.86 * k); s.quadraticCurveTo(0.6 * k, -0.86 * k, 0.6 * k, -0.72 * k); s.lineTo(0.6 * k, 0.34 * k); s.lineTo(0.26 * k, 0.78 * k); s.lineTo(-0.26 * k, 0.78 * k); s.lineTo(-0.6 * k, 0.34 * k); s.lineTo(-0.6 * k, -0.72 * k); s.quadraticCurveTo(-0.6 * k, -0.86 * k, -0.46 * k, -0.86 * k); };
      put(plate(tag(1.06), 0.14, 0.05), C.red, { rough: 0.35 }); put(plate(tag(0.9), 0.2, 0.03), C.cream, { rough: 0.5 }); put(new T.TorusGeometry(0.13, 0.05, 14, 40), C.gold, { at: [0, 0.5, 0.22], metal: 0.3, rough: 0.2 }); put(ball(0.09, 24), C.ink, { at: [0, 0.5, 0.18], size: [1, 1, 0.3] });
      put(tube([[0, 0.5, 0.24], [0.1, 0.84, 0.22], [0.42, 1.06, 0.02], [0.72, 0.92, -0.14]], 0.04), C.wood, { rough: 0.7 });
      put(new T.CylinderGeometry(0.4, 0.4, 0.12, 56), C.gold, { at: [0, -0.2, 0.26], rot: [Math.PI / 2, 0, 0], metal: 0.3, rough: 0.22 }); put(new T.CircleGeometry(0.34, 48), 0xffffff, { at: [0, -0.2, 0.33], map: dollar('#b35a00', '#ffc83c'), rough: 0.3 });
      put(plate(poly([[0, 0.5], [0.4, 0.08], [0.18, 0.08], [0.18, -0.34], [-0.18, -0.34], [-0.18, 0.08], [-0.4, 0.08]]), 0.14, 0.06), 0x4fd63f, { at: [0.66, -0.52, 0.42], rough: 0.24, env: 1 });
      return [g, { yaw: 0.3, pitch: 0.12, roll: 0.14 }];
    },
    boots() {
      const [g, put] = kit();
      const boot = (x, z, r) => { const o = new T.Group(); o.position.set(x, 0, z); o.rotation.y = r; g.add(o); const p = (geo, hex, k) => put(geo, hex, Object.assign({ in: o }, k));
        p(box(0.62, 0.92, 0.6, 0.2), 0xc4592a, { at: [-0.12, 0.12, 0], rough: 0.5 }); p(ball(0.42), 0xc4592a, { at: [0.28, -0.4, 0], size: [1.18, 0.8, 0.82], rough: 0.5 }); p(ball(0.3), 0xe88342, { at: [0.5, -0.42, 0], size: [0.96, 0.78, 1.02], rough: 0.4 });
        p(box(1.22, 0.2, 0.7, 0.09), 0x3a4a6c, { at: [0.14, -0.74, 0], rough: 0.7 }); p(box(0.36, 0.16, 0.7, 0.05), 0x2a3756, { at: [-0.26, -0.88, 0], rough: 0.7 });
        for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; p(ball(0.15, 18), i % 2 ? 0xdde6f2 : C.snow, { at: [-0.12 + Math.cos(a) * 0.3, 0.62, Math.sin(a) * 0.28], rough: 0.9, env: 0.3 }); }
        for (let i = 0; i < 3; i++) p(box(0.12, 0.07, 0.42, 0.03), C.gold, { at: [0.2 + i * 0.04, 0.26 - i * 0.22, 0], rough: 0.3 }); };
      boot(-0.3, -0.5, 0.1); boot(0.06, 0.34, -0.05);
      return [g, { yaw: -0.5, pitch: 0.22 }];
    },
    magnet() {
      const [g, put] = kit(), bend = (a, b) => s => { s.absarc(0, 0, 0.86, a, b, false); s.absarc(0, 0, 0.4, b, a, true); s.closePath(); };
      put(plate(bend(0, Math.PI), 0.4, 0.05), C.red, { at: [0, 0.14, 0], rough: 0.25 }); for (const s of [-1, 1]) { put(box(0.54, 0.5, 0.5, 0.05), C.red, { at: [s * 0.63, -0.08, 0], rough: 0.25 }); put(box(0.56, 0.36, 0.52, 0.06), 0xeaf1fb, { at: [s * 0.63, -0.48, 0], metal: 0.35, rough: 0.25 }); }
      const bolt = plate(poly([[0.05, 0.34], [-0.16, -0.02], [-0.02, -0.02], [-0.06, -0.34], [0.17, 0.06], [0.03, 0.06]]), 0.08, 0.03); put(bolt, C.gold, { at: [-0.62, -1.0, 0.1], rot: [0, 0, 0.3], glow: 0x332000 }); put(bolt, C.gold, { at: [0.62, -1.0, 0.1], rot: [0, 0, -0.3], glow: 0x332000 });
      return [g, { yaw: 0.35, pitch: 0.12, roll: -0.24 }];
    },
    helper() {
      const [g, look] = ICON.crew(), [h, put] = kit(), arm = box(0.72, 0.26, 0.24, 0.07);
      put(arm, 0x4fd63f, { rough: 0.24, env: 1 }); put(arm, 0x4fd63f, { rot: [0, 0, Math.PI / 2], rough: 0.24, env: 1 }); h.position.set(0.72, -0.72, 0.8); g.add(h);
      return [g, look];
    },
    newlake() {
      const [g, put] = kit();
      put(ball(0.8), C.snow, { at: [0, -1.12, 0], size: [1.25, 0.6, 0.9], rough: 0.8 }); put(rod(V(0, -0.95, 0), V(0, 0.92, 0), 0.11), C.wood, { rough: 0.7 }); put(ball(0.2), C.snow, { at: [0, 0.96, 0], size: [1.1, 0.7, 1.1], rough: 0.9 });
      const sign = plate(poly([[-0.72, -0.24], [0.62, -0.24], [0.98, 0.02], [0.62, 0.28], [-0.72, 0.28]]), 0.12, 0.05); put(sign, 0xd59a55, { at: [0.06, 0.5, 0.14], rough: 0.65, rot: [0, 0, 0.05] }); put(sign, C.blue, { at: [-0.06, -0.12, 0.14], rot: [0, Math.PI, -0.04], size: [0.94, 0.92, 1], rough: 0.4 });
      put(plate(fishShape, 0.05, 0.02), C.cream, { at: [0.02, 0.52, 0.32], rot: [0, 0, 0.05], size: [0.86, 0.72, 1] });
      for (let i = 0; i < 3; i++) put(box(0.38, 0.055, 0.05, 0.02), 0xffffff, { at: [-0.08, -0.13, 0.2], rot: [0, 0, i * Math.PI / 3], glow: 0x222222 });
      return [g, { yaw: 0.35, pitch: 0.14 }];
    },
    line() {
      const [g, put] = kit();
      put(box(2.0, 0.24, 0.9, 0.08), 0x545d76, { at: [0, -0.16, 0], rough: 0.7 }); for (let i = 0; i < 6; i++) put(box(0.09, 0.05, 0.86, 0.02), 0x3a4260, { at: [-0.82 + i * 0.33, -0.02, 0], rough: 0.7 });
      for (const s of [-1, 1]) { put(box(2.1, 0.24, 0.13, 0.05), C.wood, { at: [0, -0.08, s * 0.5], rough: 0.6 }); for (const x of [-0.8, 0.8]) put(box(0.17, 0.62, 0.17, 0.05), C.steelDark, { at: [x, -0.56, s * 0.42], metal: 0.3 }); }
      put(plate(fishShape, 0.16, 0.07), 0x3f9be8, { at: [-0.18, 0.2, 0.0], rot: [-0.5, 0.1, 0.05], size: [1.45, 1.35, 1.1], rough: 0.25 }); put(ball(0.06, 20), C.ink, { at: [0.36, 0.3, 0.2] });
      const arm = box(0.72, 0.26, 0.24, 0.07); put(arm, 0x4fd63f, { at: [0.86, 0.56, 0.4], rough: 0.24, env: 1 }); put(arm, 0x4fd63f, { at: [0.86, 0.56, 0.4], rot: [0, 0, Math.PI / 2], rough: 0.24, env: 1 });
      return [g, { yaw: 0.45, pitch: 0.3 }];
    },
    // ---- tasks
    ice() {
      const [g, put] = kit();
      put(box(1.5, 1.0, 1.0, 0.13), 0x7fd2f8, { at: [0, -0.32, 0], rough: 0.12, env: 1.3 }); for (const [x, y, s] of [[-0.5, -0.1, 0.24], [-0.3, -0.55, 0.13], [0.52, -0.6, 0.17]]) put(box(s, s * 1.5, 0.02, 0.01), 0xd7f4ff, { at: [x, y, 0.5], rot: [0, 0, 0.5], rough: 0.2 });
      put(box(1.54, 0.16, 1.04, 0.07), 0xf0fbff, { at: [0, 0.2, 0], rough: 0.5 });
      blade(put, 0.66, { at: [0.16, 0.42, 0.12] }); for (const [x, y, s] of [[-0.66, 0.62, 0.13], [0.94, 0.72, 0.1], [-0.42, 0.86, 0.09]]) put(new T.IcosahedronGeometry(s, 0), 0xc9f0ff, { at: [x, y, 0.3], flat: true, rough: 0.15 });
      return [g, { yaw: 0.45, pitch: 0.24 }];
    },
    steak() {
      const [g, put] = kit(), edge = k => s => { s.moveTo(0, -0.74 * k); s.bezierCurveTo(0.62 * k, -0.86 * k, 1.12 * k, -0.42 * k, 1.0 * k, 0.12 * k); s.bezierCurveTo(0.88 * k, 0.62 * k, 0.4 * k, 0.76 * k, 0, 0.5 * k); s.bezierCurveTo(-0.4 * k, 0.76 * k, -0.88 * k, 0.62 * k, -1.0 * k, 0.12 * k); s.bezierCurveTo(-1.12 * k, -0.42 * k, -0.62 * k, -0.86 * k, 0, -0.74 * k); };
      put(plate(edge(0.97), 0.34, 0.06), 0x7d8fa8, { rough: 0.35 }); put(plate(edge(0.9), 0.44, 0.04), 0xffd3a8, { rough: 0.5 }); put(plate(edge(0.8), 0.5, 0.03), 0xff7a3c, { rough: 0.35 });
      for (const s of [-1, 1]) [[0.17, 0.34, 0.24], [0.36, 0.42, 0.42], [0.55, 0.36, 0.5]].forEach(([x, y, h]) => put(tube([[s * x, y - 0.02, 0.27], [s * (x + 0.1), y - h * 0.62, 0.27], [s * (x + 0.02), y - h * 1.5, 0.27], [s * (x - 0.1), y - h * 1.9, 0.27]], 0.035), 0xffcfa0, { rough: 0.5 }));
      put(ball(0.12), C.cream, { at: [0, 0.2, 0.27], size: [1, 1.15, 0.5] }); put(box(0.055, 0.62, 0.06, 0.02), C.cream, { at: [0, -0.18, 0.27] });
      put(new T.CylinderGeometry(0.34, 0.34, 0.12, 48), 0xffd92e, { at: [0.72, -0.6, 0.42], rot: [Math.PI / 2 - 0.15, 0, 0] }); put(new T.CylinderGeometry(0.28, 0.28, 0.14, 48), 0xfff3a0, { at: [0.72, -0.6, 0.42], rot: [Math.PI / 2 - 0.15, 0, 0] });
      for (let i = 0; i < 6; i++) { const w = new T.CylinderGeometry(0.2, 0.2, 0.16, 12, 1, false, i / 6 * TAU + 0.12, TAU / 6 - 0.24); put(w, 0xffd92e, { at: [0.72, -0.6, 0.42], rot: [Math.PI / 2 - 0.15, 0, 0], both: true, size: [1.15, 1, 1.15] }); }
      return [g, { yaw: 0.35, pitch: 0.2, roll: 0.06 }];
    },
    upgrade() {
      const [g, put] = kit(), arrow = poly([[0, 0.92], [0.8, 0.12], [0.36, 0.12], [0.36, -0.5], [-0.36, -0.5], [-0.36, 0.12], [-0.8, 0.12]]);
      put(plate(arrow, 0.24, 0.09), 0x4fd63f, { rough: 0.24, env: 1 }); put(plate(poly([[0, 0.66], [0.42, 0.24], [0.2, 0.24], [0.2, -0.36], [-0.2, -0.36], [-0.2, 0.24], [-0.42, 0.24]]), 0.1, 0.02), 0xa6f58d, { at: [0, 0, 0.17] }); put(box(0.9, 0.2, 0.42, 0.08), C.gold, { at: [0, -0.82, 0], metal: 0.2, rough: 0.25 });
      return [g, { yaw: 0.42, pitch: 0.12 }];
    },
    flag() {
      const [g, put] = kit();
      put(ball(0.8), C.snow, { at: [0, -1.12, 0], size: [1.15, 0.68, 0.9], rough: 0.8 }); put(ball(0.4), 0xe2eefb, { at: [0.6, -0.95, 0.3], size: [1, 0.7, 0.9], rough: 0.8 });
      put(rod(V(-0.42, -0.8, 0), V(-0.42, 0.98, 0), 0.062), C.wood, { rough: 0.6 }); put(ball(0.12), C.gold, { at: [-0.42, 1.03, 0], metal: 0.3, rough: 0.2 });
      const w = new T.BoxGeometry(1.25, 0.86, 0.05, 40, 8, 1), p = w.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 1.25 + 0.5; p.setZ(i, p.getZ(i) + Math.sin(u * 5.2) * 0.13 * u); p.setY(i, p.getY(i) * (1 - 0.12 * u) - 0.1 * u * u); } w.computeVertexNormals();
      put(w, C.red, { at: [0.23, 0.46, 0], rough: 0.55 }); put(plate(starShape(0.26, 0.13, 0.25), 0.06, 0.02), C.gold, { at: [0.2, 0.44, 0.12], rot: [0, -0.1, 0] });
      return [g, { yaw: 0.25, pitch: 0.12 }];
    },
    // ---- tabs and buttons
    calendar() {
      const [g, put] = kit();
      put(box(1.5, 1.5, 0.26, 0.13), C.snow, { at: [0, -0.1, 0], rough: 0.55 }); put(box(1.56, 0.5, 0.32, 0.13), C.red, { at: [0, 0.52, 0] });
      for (const x of [-0.4, 0.4]) { put(new T.TorusGeometry(0.13, 0.05, 14, 40), C.steelDark, { at: [x, 0.8, 0], rot: [0, Math.PI / 2, 0], metal: 0.4 }); }
      put(plate(poly([[-0.46, -0.24], [-0.3, -0.08], [-0.1, -0.28], [0.36, 0.2], [0.52, 0.04], [-0.1, -0.6]]), 0.12, 0.05), C.green, { at: [0, -0.1, 0.2], rough: 0.25 });
      return [g, { yaw: 0.38, pitch: 0.14, roll: -0.04 }];
    },
    pearl() { const [g, put] = kit(); pearl(put, 0.9, [0, 0, 0]); return [g, { yaw: 0, pitch: 0.05, outline: 0.045 }]; },
    shell() {
      const [g, put] = kit();
      const half = (up) => { const s = new T.SphereGeometry(0.98, 88, 30, 0, TAU, 0, Math.PI * 0.5), p = s.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i) + 0.86, a = Math.atan2(x, z), rib = 1 + 0.12 * Math.abs(Math.sin(a * 7)), d = Math.hypot(x, z); p.setXYZ(i, x * (0.9 + 0.1 * rib) * (0.55 + 0.45 * Math.min(1, d)), y * 0.42 * rib, z - 0.86); } s.computeVertexNormals(); if (!up) s.rotateZ(Math.PI); return s; };
      put(half(true), C.pink, { at: [0, 0.18, -0.36], rot: [-0.98, 0, 0], both: true, rough: 0.35 }); put(half(false), C.pink, { at: [0, -0.3, 0.1], both: true, rough: 0.35 }); put(new T.CylinderGeometry(0.9, 0.86, 0.05, 60), 0xf7b3c9, { env: 0.3, at: [0, -0.31, 0.1], size: [0.99, 1, 0.99] });
      pearl(put, 0.42, [0, 0.03, 0.3]);
      return [g, { yaw: 0.25, pitch: 0.24 }];
    },
    book() {
      const [g, put] = kit();
      put(box(1.36, 1.72, 0.1, 0.05), 0x0f7f96, { at: [0, 0, -0.2] }); put(box(1.36, 1.72, 0.1, 0.05), C.teal, { at: [0, 0, 0.2], rough: 0.3 }); put(box(0.14, 1.72, 0.48, 0.06), 0x0f7f96, { at: [-0.66, 0, 0] }); put(box(1.24, 1.6, 0.34, 0.03), C.cream, { at: [0, 0, 0], rough: 0.8 });
      for (let i = 0; i < 4; i++) put(box(1.25, 1.61, 0.012, 0.004), 0xe2cc9f, { at: [0, 0, -0.12 + i * 0.075], rough: 0.8 });
      put(plate(fishShape, 0.06, 0.03), C.gold, { at: [0.06, 0.12, 0.28], size: 0.98, metal: 0.3, rough: 0.22 }); put(ball(0.045, 20), 0x0d5c70, { at: [0.36, 0.16, 0.35] }); put(box(0.7, 0.07, 0.05, 0.02), C.gold, { at: [0.05, -0.42, 0.26], metal: 0.3, rough: 0.22 }); put(box(0.46, 0.07, 0.05, 0.02), C.gold, { at: [0.05, -0.56, 0.26], metal: 0.3, rough: 0.22 });
      for (const y of [-1, 1]) put(box(0.24, 0.24, 0.15, 0.04), C.gold, { at: [0.58, y * 0.76, 0.2], metal: 0.3, rough: 0.22 }); put(box(0.14, 0.62, 0.03, 0.01), C.red, { at: [0.3, -0.94, 0.05] });
      return [g, { yaw: 0.45, pitch: 0.14, roll: -0.05 }];
    },
    cash() {
      const [g, put] = kit();
      for (let i = 0; i < 3; i++) { const o = new T.Group(); o.position.set((i - 1) * 0.05, -0.62 + i * 0.33, 0); o.rotation.y = [0.12, -0.1, 0.05][i]; g.add(o); put(box(1.9, 0.3, 1.0, 0.05), [0x1f9e35, 0x2bb544, 0x3ccc53][i], { in: o, rough: 0.5 }); for (let k = 0; k < 3; k++) put(box(1.915, 0.02, 1.015, 0.006), 0xc7f5b9, { in: o, at: [0, -0.08 + k * 0.08, 0] }); put(box(0.44, 0.32, 1.03, 0.04), C.cream, { in: o, rough: 0.6 }); if (i === 2) for (const x of [-0.6, 0.6]) put(new T.CylinderGeometry(0.22, 0.22, 0.02, 40), 0xa8f59a, { in: o, at: [x, 0.155, 0] }); }
      put(new T.CylinderGeometry(0.52, 0.52, 0.15, 64), C.gold, { at: [0.46, -0.32, 0.72], rot: [Math.PI / 2 - 0.12, 0, 0], metal: 0.3, rough: 0.22 }); put(new T.TorusGeometry(0.47, 0.055, 16, 64), 0xffdc6a, { at: [0.46, -0.31, 0.8], rot: [-0.12, 0, 0], metal: 0.3, rough: 0.2 }); put(new T.CircleGeometry(0.42, 48), 0xffffff, { at: [0.46, -0.31, 0.806], rot: [-0.12, 0, 0], map: dollar('#b35a00', '#ffc83c'), rough: 0.3 });
      return [g, { yaw: 0.35, pitch: 0.38 }];
    },
    star() { const [g, put] = kit(); put(plate(starShape(1, 0.52, 0.28), 0.2, 0.13), 0xffc21f, { metal: 0.15, rough: 0.2, env: 1.1 }); put(plate(starShape(0.66, 0.35, 0.28), 0.1, 0.05), 0xffe27a, { at: [0, 0, 0.21] }); return [g, { yaw: 0.2, pitch: 0.08, outline: 0.045 }]; },
    starOff() { const [g, put] = kit(); put(plate(starShape(1, 0.52, 0.28), 0.12, 0.08), 0x9fb1cb, { rough: 0.6 }); put(plate(starShape(0.7, 0.37, 0.28), 0.04, 0.02), 0x7f92b0, { at: [0, 0, 0.14], rough: 0.7 }); return [g, { yaw: 0.2, pitch: 0.08, outline: 0.03, ink: '#51648a', rim: 0.15 }]; },
    gift() {
      const [g, put] = kit();
      put(box(1.3, 0.95, 1.3, 0.09), C.red, { at: [0, -0.42, 0] }); put(box(1.46, 0.34, 1.46, 0.09), 0xf4553f, { at: [0, 0.16, 0] }); for (const [w, d] of [[0.32, 1.5], [1.5, 0.32]]) { put(box(w, 0.37, d === 1.5 ? 1.49 : d, 0.05), C.gold, { at: [0, 0.165, 0] }); put(box(w === 0.32 ? 0.3 : 1.335, 0.96, d === 0.32 ? 0.3 : 1.335, 0.05), C.gold, { at: [0, -0.415, 0] }); }
      for (const s of [-1, 1]) { put(new T.TorusGeometry(0.27, 0.1, 18, 48), C.gold, { at: [s * 0.32, 0.56, 0], rot: [0, 0.35 * s, s * 0.35], size: [1.15, 0.85, 1.4] }); put(plate(poly([[-0.1, 0], [0.1, 0], [0.16, -0.5], [0.02, -0.4], [-0.12, -0.5]]), 0.05, 0.02), C.goldDark, { at: [s * 0.14, 0.42, 0.3], rot: [-1.1, 0, s * 0.7] }); }
      put(ball(0.15), 0xffd95a, { at: [0, 0.46, 0.04] });
      return [g, { yaw: 0.6, pitch: 0.26 }];
    },
    bell() {
      const [g, put] = kit(), gold = { metal: 0.25, rough: 0.2, env: 1.2 };
      put(turned([[0, 0.72], [0.2, 0.68], [0.38, 0.5], [0.46, 0.14], [0.54, -0.2], [0.68, -0.42], [0.8, -0.56]], true), C.gold, { ...gold, both: true }); put(new T.TorusGeometry(0.77, 0.065, 16, 64), 0xffdc6a, { at: [0, -0.54, 0], rot: [Math.PI / 2, 0, 0], ...gold }); put(ball(0.2), C.goldDark, { at: [0, -0.68, 0] }); put(new T.TorusGeometry(0.14, 0.055, 16, 40), C.goldDark, { at: [0, 0.82, 0] });
      put(ball(0.24), C.red, { at: [0.5, 0.52, 0.45] });
      return [g, { yaw: 0.3, pitch: 0.12, roll: 0.16 }];
    },
    speaker() {
      const [g, put] = kit();
      put(box(0.5, 0.62, 0.62, 0.1), C.steelDark, { at: [-0.62, 0, 0] }); const horn = turned([[0.26, 0], [0.3, 0.16], [0.42, 0.42], [0.66, 0.66], [0.9, 0.82]], true); horn.rotateZ(-Math.PI / 2); put(horn, C.orange, { at: [-0.42, 0, 0], both: true }); put(new T.TorusGeometry(0.88, 0.055, 14, 60), C.cream, { at: [0.38, 0, 0], rot: [0, Math.PI / 2, 0] }); put(ball(0.22), C.ink, { at: [-0.06, 0, 0] });
      for (let i = 0; i < 2; i++) put(new T.TorusGeometry(0.5 + i * 0.34, 0.08, 14, 40, 1.3), C.blue, { at: [0.42, 0, 0], rot: [0, 0, -0.65] });
      return [g, { yaw: -0.45, pitch: 0.12 }];
    },
    buzz() {
      const [g, put] = kit(), all = new T.Group(); all.add(g); g.rotation.z = -0.2;
      put(box(1.06, 1.86, 0.3, 0.13), 0x2c4a86, { rough: 0.3 }); put(box(0.84, 1.42, 0.08, 0.04), 0x7fd4ff, { at: [0, 0.06, 0.15], rough: 0.15, env: 1.1 }); put(ball(0.075), 0xdfe9f7, { at: [0, -0.78, 0.15] });
      put(plate(starShape(0.34, 0.17, 0.28), 0.06, 0.04), 0xffc21f, { at: [0, 0.08, 0.2], metal: 0.15, rough: 0.2 });
      for (const s of [-1, 1]) for (const [r, w] of [[0.98, 0.1], [1.3, 0.085]]) put(new T.TorusGeometry(r, w, 16, 40, 0.8), 0xffb52e, { at: [s * -0.12, 0, 0], rot: [0, 0, s > 0 ? -0.4 : Math.PI - 0.4], metal: 0.1, rough: 0.25 });
      return [all, { yaw: 0.28, pitch: 0.1 }];
    },
    music() {
      const [g, put] = kit(), c = C.violet;
      for (const [x, y] of [[-0.5, -0.62], [0.52, -0.42]]) { put(ball(0.33), c, { at: [x, y, 0], size: [1.15, 0.84, 0.8], rot: [0, 0, 0.35] }); put(rod(V(x + 0.3, y + 0.06, 0), V(x + 0.3, y + 1.32, 0), 0.075), c); }
      put(plate(poly([[-0.26, 0.42], [0.88, 0.64], [0.88, 0.98], [-0.26, 0.76]]), 0.16, 0.05), 0xa67cf5); return [g, { yaw: 0.3, pitch: 0.12 }];
    },
    screen() {
      const [g, put] = kit(), c = G.canvas(320, 220), x = c.getContext('2d'); const sky = x.createLinearGradient(0, 0, 0, 220); sky.addColorStop(0, '#2f8ee6'); sky.addColorStop(1, '#bfeaff'); x.fillStyle = sky; x.fillRect(0, 0, 320, 220); x.fillStyle = '#ffe27a'; x.beginPath(); x.arc(70, 62, 27, 0, TAU); x.fill();
      for (const [a, b, h, f] of [[90, 330, 70, '#4b76b8'], [-30, 210, 96, '#6d97d2']]) { const m = (a + b) / 2; x.fillStyle = f; x.beginPath(); x.moveTo(a, 220); x.lineTo(m, h); x.lineTo(b, 220); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(m, h); x.lineTo(m + 34, h + 44); x.lineTo(m + 12, h + 34); x.lineTo(m - 6, h + 50); x.lineTo(m - 34, h + 44); x.fill(); } x.fillStyle = '#f3faff'; x.fillRect(0, 190, 320, 30);
      put(box(1.9, 1.34, 0.18, 0.1), C.ink, { at: [0, 0.16, 0] }); put(new T.PlaneGeometry(1.66, 1.1), 0xffffff, { at: [0, 0.16, 0.095], map: G.tex(c), rough: 0.25 }); put(box(0.3, 0.3, 0.14, 0.04), C.steelDark, { at: [0, -0.62, -0.02] }); put(box(0.94, 0.13, 0.48, 0.05), C.steel, { at: [0, -0.82, 0] });
      return [g, { yaw: 0.42, pitch: 0.14 }];
    },
    chart() { const [g, put] = kit(); put(box(1.9, 0.16, 0.7, 0.06), C.ink, { at: [0, -0.82, 0] }); [[0.55, C.blue], [0.95, C.gold], [1.5, C.green]].forEach(([h, c], i) => put(box(0.46, h, 0.46, 0.08), c, { at: [-0.6 + i * 0.6, -0.76 + h / 2, 0], rough: 0.28 })); return [g, { yaw: 0.45, pitch: 0.2 }]; },
    restart() {
      const [g, put] = kit(), arc = new T.TorusGeometry(0.68, 0.17, 22, 80, TAU * 0.76); put(arc, C.red, { rot: [0, 0, 0.9], rough: 0.25 }); const a = 0.9; put(new T.ConeGeometry(0.4, 0.6, 40), C.red, { at: [Math.cos(a) * 0.68 + 0.14, Math.sin(a) * 0.68 - 0.12, 0], rot: [0, 0, a + Math.PI], rough: 0.25 }); return [g, { yaw: 0.3, pitch: 0.12 }];
    },
    // ---- the three modes
    city() {
      const [g, put] = kit();
      put(ball(1), C.snow, { at: [0, -0.82, 0], size: [1.12, 0.22, 0.95], rough: 0.85 });
      put(box(1.24, 0.86, 1.0, 0.05), C.wood, { at: [0, -0.32, 0], rough: 0.7 }); for (let i = 0; i < 4; i++) put(box(1.3, 0.05, 1.05, 0.02), C.woodDark, { at: [0, -0.6 + i * 0.2, 0], rough: 0.8 });
      const gable = plate(poly([[-0.62, 0], [0.62, 0], [0, 0.62]]), 0.94, 0.02); put(gable, C.wood, { at: [0, 0.1, 0], rough: 0.7 });
      for (const s of [-1, 1]) { put(box(1.02, 0.12, 1.3, 0.05), 0x8d3a22, { at: [s * 0.38, 0.44, 0], rot: [0, 0, -s * 0.785], rough: 0.7 }); put(box(1.0, 0.18, 1.34, 0.08), C.snow, { at: [s * 0.4, 0.54, 0], rot: [0, 0, -s * 0.785], rough: 0.85 }); }
      put(box(0.32, 0.72, 0.32, 0.05), 0x8c95a8, { at: [0.42, 0.72, -0.2], rough: 0.8 }); put(box(0.4, 0.13, 0.4, 0.05), C.snow, { at: [0.42, 1.1, -0.2], rough: 0.85 });
      put(box(0.4, 0.56, 0.06, 0.03), C.woodDark, { at: [-0.26, -0.46, 0.52] }); put(ball(0.04, 16), C.gold, { at: [-0.13, -0.46, 0.57] }); put(box(0.38, 0.34, 0.06, 0.03), 0xffd75a, { at: [0.3, -0.3, 0.52], glow: 0xff9a14, rough: 0.4 }); put(box(0.4, 0.045, 0.09, 0.01), C.woodDark, { at: [0.3, -0.3, 0.53] }); put(box(0.045, 0.36, 0.09, 0.01), C.woodDark, { at: [0.3, -0.3, 0.53] }); put(ball(0.15), 0xffd75a, { at: [0, 0.32, 0.46], size: [1, 1, 0.4], glow: 0xff9a14 });
      return [g, { yaw: 0.5, pitch: 0.2 }];
    },
    clash() {
      const [g, put] = kit();
      for (const s of [-1, 1]) { const o = new T.Group(); o.rotation.z = s * 0.78; o.position.set(0, 0.04, -0.28 + s * 0.06); g.add(o); put(plate(poly([[-0.1, -0.5], [0.1, -0.5], [0.1, 1.02], [0, 1.28], [-0.1, 1.02]]), 0.03, 0.045), C.steel, { in: o, metal: 0.4, rough: 0.22, env: 1.1 }); put(box(0.045, 1.4, 0.13, 0.02), 0xf2f8ff, { in: o, at: [0, 0.3, 0] }); put(box(0.6, 0.15, 0.2, 0.06), C.gold, { in: o, at: [0, -0.55, 0], metal: 0.25, rough: 0.22 }); put(rod(V(0, -0.6, 0), V(0, -0.98, 0), 0.075), C.woodDark, { in: o }); put(ball(0.13), C.gold, { in: o, at: [0, -1.04, 0], metal: 0.25, rough: 0.22 }); }
      const sh = k => s => { s.moveTo(0, 0.62 * k); s.quadraticCurveTo(0.3 * k, 0.5 * k, 0.58 * k, 0.54 * k); s.bezierCurveTo(0.62 * k, -0.1 * k, 0.4 * k, -0.52 * k, 0, -0.78 * k); s.bezierCurveTo(-0.4 * k, -0.52 * k, -0.62 * k, -0.1 * k, -0.58 * k, 0.54 * k); s.quadraticCurveTo(-0.3 * k, 0.5 * k, 0, 0.62 * k); };
      put(plate(sh(1.02), 0.16, 0.06), C.gold, { metal: 0.25, rough: 0.25 }); put(plate(sh(0.84), 0.24, 0.05), C.blue, { rough: 0.3 }); put(plate(starShape(0.3, 0.15, 0.25), 0.08, 0.03), C.cream, { at: [0, 0.02, 0.24] });
      return [g, { yaw: 0.25, pitch: 0.1 }];
    },
    play() { const [g, put] = kit(); put(plate(s => { s.moveTo(-0.5, 0.7); s.quadraticCurveTo(-0.5, 0.86, -0.34, 0.78); s.lineTo(0.76, 0.12); s.quadraticCurveTo(0.9, 0, 0.76, -0.12); s.lineTo(-0.34, -0.78); s.quadraticCurveTo(-0.5, -0.86, -0.5, -0.7); s.closePath(); }, 0.24, 0.1), C.cream, { rough: 0.25 }); return [g, { yaw: 0.35, pitch: 0.12 }]; },
  };
  window.IconKit = { T, G, TAU, V, C, kit, ball, box, rod, tube, turned, plate, poly, starShape, fishShape, flame, blade, pearl };
  // what the game calls them → which picture
  window.IconModels = {
    'perk-saw': ICON.saw, 'perk-grill': ICON.sauce, 'perk-crew': ICON.crew, 'perk-start': ICON.sled, 'perk-night': ICON.night, 'perk-luck': ICON.hook, 'perk-fame': ICON.rosette,
    'task-cut': ICON.ice, 'task-sold': ICON.steak, 'task-pads': ICON.upgrade, 'task-goals': ICON.flag,
    today: ICON.calendar, perks: ICON.shell, book: ICON.book, cash: ICON.cash, pearl: ICON.pearl, star: ICON.star, 'star-off': ICON.starOff, gift: ICON.gift, bell: ICON.bell,
    sound: ICON.speaker, music: ICON.music, buzz: ICON.buzz, graphics: ICON.screen, statistics: ICON.chart, reset: ICON.restart, play: ICON.play, city: ICON.city, clash: ICON.clash,
    'pad-winch': ICON.winch, 'pad-slicer': ICON.slicer, 'pad-saw': ICON.icesaw, 'pad-price': ICON.price, 'pad-boots': ICON.boots, 'pad-magnet': ICON.magnet, 'pad-helper': ICON.helper, 'pad-lake': ICON.newlake, 'pad-line': ICON.line,
  };
  window.Studio.icon = (name, size) => { const [group, look] = (window.IconModels[name] || window.CityModels[name] || window.ShopModels[name])(); return window.Studio.shoot(group, size, size, Object.assign({ outline: 0.032 }, look)); };
})();
