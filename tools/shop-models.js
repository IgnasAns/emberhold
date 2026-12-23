/* The 3D props behind the shop's pictures: same kit, light and outline as icon-models.js.
   The outfits are the explorer himself, wearing them. */
(function () {
  'use strict';
  const { T, G, TAU, V, C, kit, ball, box, rod, tube, turned, plate, poly, starShape, fishShape, flame, pearl } = window.IconKit;
  const GOLD = { metal: 0.3, rough: 0.22, env: 1.2 };
  const M = {};

  // ---- outfits: the game's own explorer
  const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMapIntensity: 0.7 }), steel = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.4 });
  function person(kind) { const g = G.models.player({ lit: cloth, metal: steel }, G.outfits[kind]); g.getObjectByName('armL').rotation.x = -0.35; g.getObjectByName('armR').rotation.x = 0.25; return g; }
  for (const kind of Object.keys(G.outfits)) M['wear-' + kind] = () => [person(kind), { yaw: 0.42, pitch: 0.16, outline: 0.024 }];

  // ---- signs
  function words(text, size, ink, back) {
    const c = G.canvas(512, 256), x = c.getContext('2d'); x.fillStyle = back; x.fillRect(0, 0, 512, 256);
    x.font = `700 ${size}px Fredoka, Arial Black, Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 10; x.strokeStyle = x.fillStyle = ink; x.strokeText(text, 256, 140); x.fillText(text, 256, 140);
    return G.tex(c);
  }
  function badge(put, text, at, r, hex) {
    const base = plate(s => { for (let i = 0; i < 24; i++) { const a = i * TAU / 24, k = r * (i % 2 ? 1.0 : 1.2); if (i) s.lineTo(Math.cos(a) * k, Math.sin(a) * k); else s.moveTo(k, 0); } s.closePath(); }, 0.12, 0.05); put(base, hex || C.red, { at });
    put(new T.CylinderGeometry(r * 0.86, r * 0.86, 0.1, 48), C.cream, { at: [at[0], at[1], at[2] + 0.1], rot: [Math.PI / 2, 0, 0] });
    put(new T.PlaneGeometry(r * 1.6, r * 0.8), 0xffffff, { at: [at[0], at[1], at[2] + 0.158], map: words(text, 250, '#a8231c', '#fbeccb'), rough: 0.6 });
  }

  // ---- pearls, from a handful to a treasure
  const heap = (put, list) => list.forEach(([x, y, z, r]) => pearl(put, r, [x, y, z]));
  M['shop-pearls_small'] = () => {
    const [g, put] = kit(), shell = turned([[0, -0.1], [0.5, -0.02], [0.86, 0.2], [0.98, 0.42], [0.9, 0.44], [0.5, 0.16], [0, 0.08]], true);
    put(shell, 0xf59ac0, { at: [0, -0.62, 0], size: [1, 1, 0.8], both: true, rough: 0.3 }); for (let i = 0; i < 9; i++) { const a = Math.PI * (0.08 + 0.84 * i / 8); put(ball(0.1, 18), 0xffc3da, { at: [Math.cos(a) * 0.95, -0.2, Math.sin(a) * 0.76], size: [1, 0.7, 1] }); }
    heap(put, [[-0.36, -0.12, 0.1, 0.36], [0.4, -0.16, 0.08, 0.33], [0.02, 0.32, -0.02, 0.38]]);
    return [g, { yaw: 0.2, pitch: 0.26 }];
  };
  M['shop-pearls_medium'] = () => {
    const [g, put] = kit(), blue = 0x3f86e6;
    put(turned([[0, -0.95], [0.62, -0.93], [0.92, -0.6], [0.94, -0.2], [0.72, 0.16], [0.5, 0.32], [0.6, 0.52], [0.72, 0.62], [0.62, 0.62], [0.42, 0.42], [0, 0.36]], true), blue, { rough: 0.75, both: true });
    put(new T.TorusGeometry(0.53, 0.07, 14, 50), C.gold, { at: [0, 0.31, 0], rot: [Math.PI / 2, 0, 0], ...GOLD }); for (const s of [-1, 1]) put(tube([[s * 0.1, 0.3, 0.52], [s * 0.3, 0.12, 0.72], [s * 0.26, -0.16, 0.82]], 0.04), C.gold, GOLD);
    put(plate(starShape(0.32, 0.16, 0.3), 0.05, 0.03), C.gold, { at: [0, -0.42, 0.93], rot: [-0.05, 0, 0], ...GOLD });
    heap(put, [[-0.28, 0.66, 0.12, 0.29], [0.3, 0.68, 0.1, 0.27], [0, 0.94, 0, 0.29], [0.02, 0.66, 0.34, 0.24], [0.94, -0.74, 0.42, 0.22]]);
    return [g, { yaw: 0.3, pitch: 0.18 }];
  };
  function planks(put, w, h, d, y, hex) { put(box(w, h, d, 0.05), hex, { at: [0, y, 0], rough: 0.7 }); for (let i = 1; i < 3; i++) put(box(w + 0.03, 0.035, d + 0.03, 0.01), C.woodDark, { at: [0, y - h / 2 + i * h / 3, 0], rough: 0.8 }); }
  M['shop-pearls_large'] = () => {
    const [g, put] = kit();
    put(turned([[0, -0.9], [0.6, -0.9], [0.86, 0.2], [0.78, 0.2], [0.56, -0.2], [0, -0.2]]), C.wood, { rough: 0.7, both: true });
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, o = rod(V(Math.cos(a) * 0.61, -0.9, Math.sin(a) * 0.61), V(Math.cos(a) * 0.87, 0.18, Math.sin(a) * 0.87), 0.022); put(o, C.woodDark, { rough: 0.8 }); }
    for (const [y, r] of [[-0.66, 0.665], [-0.02, 0.825]]) put(new T.TorusGeometry(r, 0.055, 12, 60), C.steelDark, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], metal: 0.4, rough: 0.3 });
    put(tube([[-0.86, 0.1, 0], [-0.8, 0.7, 0], [0, 1.16, 0], [0.8, 0.7, 0], [0.86, 0.1, 0]], 0.045), C.steel, { metal: 0.45, rough: 0.25 });
    heap(put, [[-0.42, 0.24, 0.32, 0.29], [0.1, 0.24, 0.48, 0.28], [0.52, 0.24, 0.14, 0.27], [-0.5, 0.22, -0.2, 0.26], [-0.14, 0.52, 0.12, 0.31], [0.26, 0.5, 0.0, 0.28], [0.06, 0.24, -0.36, 0.28]]);
    return [g, { yaw: 0.35, pitch: 0.24 }];
  };
  M['shop-pearls_huge'] = () => {
    const [g, put] = kit(), lid = new T.Group(); lid.position.set(0, 0.0, -0.5); lid.rotation.x = -1.05; g.add(lid);
    planks(put, 1.9, 0.78, 1.0, -0.5, C.wood); for (const x of [-0.82, 0, 0.82]) put(box(0.2, 0.84, 1.07, 0.03), C.gold, { at: [x, -0.5, 0], ...GOLD }); put(box(1.97, 0.12, 1.07, 0.03), C.gold, { at: [0, -0.12, 0], ...GOLD });
    const half = new T.CylinderGeometry(0.5, 0.5, 1.88, 40, 1, false, -Math.PI / 2, Math.PI); half.rotateZ(Math.PI / 2); half.rotateX(Math.PI); put(half, C.wood, { at: [0, 0.02, 0.5], in: lid, rough: 0.7, both: true });
    for (const x of [-0.82, 0, 0.82]) { const band = new T.TorusGeometry(0.5, 0.05, 10, 40, Math.PI); band.rotateY(Math.PI / 2); put(band, C.gold, { at: [x, 0.02, 0.5], in: lid, ...GOLD }); }
    put(box(0.34, 0.4, 0.1, 0.04), C.goldDark, { at: [0, -0.24, 0.55], ...GOLD }); put(ball(0.07, 20), C.ink, { at: [0, -0.22, 0.61] });
    heap(put, [[-0.66, 0.02, 0.2, 0.25], [-0.22, 0.06, 0.28, 0.28], [0.26, 0.04, 0.28, 0.26], [0.68, 0.02, 0.18, 0.25], [-0.46, 0.3, 0.02, 0.29], [0.06, 0.36, 0.04, 0.32], [0.52, 0.28, 0.0, 0.27], [-0.18, 0.62, -0.12, 0.25], [0.3, 0.58, -0.12, 0.23], [1.06, -0.72, 0.52, 0.21], [-1.08, -0.74, 0.46, 0.18]]);
    for (const [x, y, z, r] of [[-0.42, 0.16, 0.42, 0.3], [0.48, 0.14, 0.42, -0.2], [0.02, 0.2, 0.5, 0.1]]) put(new T.CylinderGeometry(0.15, 0.15, 0.045, 30), C.gold, { at: [x, y, z], rot: [1.1, 0, r], ...GOLD });
    return [g, { yaw: 0.4, pitch: 0.22 }];
  };

  M['shop-pearls_giant'] = () => {                                                       // a sled piled high
    const [g, put] = kit(), red = 0xe8412f;
    for (const s of [-1, 1]) { put(tube([[-1.0, -0.86, s * 0.42], [0.5, -0.86, s * 0.42], [0.98, -0.7, s * 0.42], [1.1, -0.36, s * 0.42], [0.92, -0.2, s * 0.42]], 0.055), C.gold, GOLD); for (const x of [-0.7, 0, 0.6]) put(new T.CylinderGeometry(0.045, 0.045, 0.34, 12), C.gold, { at: [x, -0.68, s * 0.42], ...GOLD }); }
    put(box(2.0, 0.14, 1.06, 0.05), red, { at: [-0.05, -0.48, 0], rough: 0.5 }); for (const s of [-1, 1]) { put(box(1.98, 0.42, 0.09, 0.04), red, { at: [-0.05, -0.24, s * 0.5], rough: 0.5 }); put(box(2.02, 0.07, 0.12, 0.03), C.gold, { at: [-0.05, -0.02, s * 0.5], ...GOLD }); }
    put(box(0.09, 0.42, 1.0, 0.04), red, { at: [-1.02, -0.24, 0], rough: 0.5 }); put(box(0.09, 0.42, 1.0, 0.04), red, { at: [0.92, -0.24, 0], rough: 0.5 });
    heap(put, [[-0.74, 0.02, 0.24, 0.29], [-0.26, 0.05, 0.3, 0.3], [0.24, 0.04, 0.3, 0.29], [0.66, 0.0, 0.2, 0.27], [-0.62, 0.04, -0.24, 0.29], [0.0, 0.05, -0.26, 0.3], [0.56, 0.02, -0.24, 0.28], [-0.5, 0.42, 0.04, 0.32], [0.02, 0.46, 0.08, 0.34], [0.48, 0.4, 0.02, 0.29], [-0.24, 0.84, 0.0, 0.31], [0.24, 0.82, 0.02, 0.28], [0.0, 1.16, 0.0, 0.27]]);
    return [g, { yaw: 0.42, pitch: 0.2 }];
  };
  M['shop-pearls_whale'] = () => {                                                       // a golden whale with its mouth full of pearls
    const [g, put] = kit(), gold = { ...GOLD, both: true };
    put(ball(1, 40), 0x3f86e6, { at: [-0.1, -0.12, 0], size: [1.02, 0.74, 0.78], rough: 0.35 }); put(ball(1, 40), 0xf4f9ff, { at: [0.02, -0.34, 0.02], size: [0.94, 0.56, 0.745], rough: 0.5 });
    put(ball(1, 36), 0x1d3f7a, { at: [0.62, -0.1, 0.3], size: [0.44, 0.3, 0.46], rough: 0.6 });
    put(tube([[0.3, 0.08, 0.72], [0.72, 0.16, 0.66], [1.02, 0.06, 0.32], [1.02, -0.02, -0.1]], 0.06), C.gold, gold); put(tube([[0.3, -0.28, 0.74], [0.7, -0.42, 0.68], [1.02, -0.34, 0.34], [1.04, -0.22, -0.06]], 0.06), C.gold, gold);
    for (const s of [-1, 1]) { const fluke = plate(q => { q.moveTo(0, 0); q.bezierCurveTo(0.1, 0.36, 0.42, 0.5, 0.66, 0.44); q.bezierCurveTo(0.5, 0.22, 0.4, 0.02, 0.1, -0.1); q.closePath(); }, 0.1, 0.04); put(fluke, 0x3f86e6, { at: [-1.02, 0.3, 0], rot: [0, s > 0 ? -0.9 : Math.PI + 0.9, 0.25], rough: 0.35 }); }
    put(ball(0.4, 24), 0x3f86e6, { at: [-0.86, 0.12, 0], size: [0.9, 0.62, 0.6], rough: 0.35 });
    put(ball(0.075, 20), C.ink, { at: [0.42, 0.24, 0.62] }); put(ball(0.026, 12), 0xffffff, { at: [0.45, 0.27, 0.69] });
    const band = new T.TorusGeometry(0.27, 0.07, 12, 40); put(band, C.gold, { at: [0.0, 0.66, 0.02], rot: [Math.PI / 2 - 0.05, 0, 0], ...GOLD }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; put(new T.ConeGeometry(0.085, 0.3, 4), C.gold, { at: [Math.cos(a) * 0.27, 0.84, 0.02 + Math.sin(a) * 0.27], ...GOLD }); put(ball(0.05, 14), C.red, { at: [Math.cos(a) * 0.27, 1.02, 0.02 + Math.sin(a) * 0.27] }); }
    heap(put, [[0.5, -0.14, 0.62, 0.21], [0.78, -0.12, 0.5, 0.21], [0.95, -0.14, 0.22, 0.19], [0.66, 0.02, 0.5, 0.18], [0.5, -0.76, 0.86, 0.25], [0.94, -0.78, 0.66, 0.23], [0.06, -0.8, 0.9, 0.21], [0.74, -0.46, 0.84, 0.21]]);
    return [g, { yaw: 0.5, pitch: 0.16 }];
  };
  M['shop-sled'] = () => {                                                               // supplies for the City: logs, coal and fish on a sled
    const [g, put] = kit();
    for (const s of [-1, 1]) { put(tube([[-1.0, -0.8, s * 0.4], [0.5, -0.8, s * 0.4], [0.98, -0.64, s * 0.4], [1.1, -0.3, s * 0.4], [0.92, -0.14, s * 0.4]], 0.055), C.steelDark, { metal: 0.4, rough: 0.3 }); for (const x of [-0.7, 0, 0.6]) put(new T.CylinderGeometry(0.045, 0.045, 0.32, 12), C.woodDark, { at: [x, -0.62, s * 0.4] }); }
    planks(put, 2.0, 0.14, 1.0, -0.42, C.wood);
    for (const [y, z] of [[-0.18, 0.28], [-0.18, -0.02], [-0.18, -0.32], [0.08, 0.13], [0.08, -0.17]]) { put(new T.CylinderGeometry(0.155, 0.155, 0.86, 20), C.woodDark, { at: [-0.52, y, z], rot: [0, 0, Math.PI / 2], rough: 0.8 }); put(new T.CylinderGeometry(0.125, 0.125, 0.88, 20), 0xf0cf94, { at: [-0.52, y, z], rot: [0, 0, Math.PI / 2], rough: 0.7 }); }
    put(turned([[0, -0.34], [0.3, -0.34], [0.36, -0.05], [0.34, 0.2], [0, 0.16]], true), 0x3f86e6, { at: [0.42, 0.0, 0.1], rough: 0.7, both: true }); put(new T.TorusGeometry(0.345, 0.045, 12, 40), C.gold, { at: [0.42, 0.19, 0.1], rot: [Math.PI / 2, 0, 0], ...GOLD });
    for (const [x, y, z, r] of [[0.26, 0.28, 0.2, 0.17], [0.58, 0.28, 0.18, 0.17], [0.42, 0.29, -0.06, 0.17], [0.42, 0.46, 0.12, 0.16]]) put(new T.DodecahedronGeometry(r, 0), 0x39425a, { at: [x, y, z], rough: 0.35, rot: [x * 5, z * 7, 0] });
    put(tube([[-0.98, 0.22, 0.44], [-0.5, 0.36, 0.2], [-0.5, 0.36, -0.2], [-0.98, 0.1, -0.44]], 0.03), C.red, { rough: 0.6 });
    return [g, { yaw: 0.42, pitch: 0.2 }];
  };

  // ---- pets, straight from the game
  for (const [kind, size, y] of [['penguin', 1.75, -0.95], ['husky', 1.75, -0.95], ['cub', 1.75, -0.95], ['seal', 1.7, -0.98]])
    M['pet-' + kind] = () => { const g = new T.Group(), p = G.models.pet(kind, { lit: cloth }); p.scale.setScalar(size); p.position.y = y; g.add(p); return [g, { yaw: kind === 'penguin' ? 0.35 : 0.62, pitch: 0.16, outline: 0.026 }]; };

  // ---- the packs
  M['shop-starter_pack'] = () => {
    const [g, put] = kit(), man = person('captain'); man.scale.setScalar(1.28); man.position.set(-0.22, -1, -0.2); man.rotation.y = 0.1; g.add(man);
    planks(put, 0.74, 0.5, 0.6, -0.74, C.wood); g.children.slice(-3).forEach(m => { m.position.x += 0.72; m.position.z += 0.4; });
    heap(put, [[0.54, -0.4, 0.5, 0.2], [0.9, -0.4, 0.46, 0.19], [0.72, -0.18, 0.4, 0.2], [0.74, -0.42, 0.68, 0.16]]);
    badge(put, '×2', [-0.86, -0.48, 0.62], 0.36);
    return [g, { yaw: 0.3, pitch: 0.14, outline: 0.026 }];
  };
  const steakShape = s => { s.moveTo(0, -0.34); s.bezierCurveTo(0.5, -0.36, 0.56, 0.16, 0.26, 0.28); s.bezierCurveTo(0.1, 0.32, 0.06, 0.18, 0, 0.18); s.bezierCurveTo(-0.06, 0.18, -0.1, 0.32, -0.26, 0.28); s.bezierCurveTo(-0.56, 0.16, -0.5, -0.36, 0, -0.34); };
  M['shop-golden_grill'] = () => {
    const [g, put] = kit();
    put(turned([[0, -0.52], [0.42, -0.46], [0.78, -0.2], [0.94, 0.14], [0.86, 0.14], [0.7, -0.08], [0, -0.2]], true), C.gold, { ...GOLD, both: true }); put(new T.TorusGeometry(0.91, 0.07, 14, 64), 0xffdc6a, { at: [0, 0.14, 0], rot: [Math.PI / 2, 0, 0], ...GOLD });
    put(new T.CylinderGeometry(0.84, 0.84, 0.04, 48), 0xff7a1f, { at: [0, 0.02, 0], glow: 0xb93a00 }); for (let i = -3; i <= 3; i++) { const l = Math.sqrt(0.82 - (i * 0.24) ** 2) * 1.96; put(new T.CylinderGeometry(0.032, 0.032, l, 12), C.ink, { at: [i * 0.24, 0.17, 0], rot: [Math.PI / 2, 0, 0], metal: 0.4 }); }
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; put(rod(V(Math.cos(a) * 0.42, -0.4, Math.sin(a) * 0.42), V(Math.cos(a) * 0.74, -1.05, Math.sin(a) * 0.74), 0.06, 0.045), C.goldDark, GOLD); }
    const st = plate(steakShape, 0.12, 0.05); for (const [x, z, r] of [[-0.3, 0.1, 0.4], [0.36, -0.14, -0.5]]) { put(st, 0xffc08a, { at: [x, 0.29, z], rot: [-Math.PI / 2, 0, r], size: 0.95 }); put(st, 0xff7a3c, { at: [x, 0.33, z], rot: [-Math.PI / 2, 0, r], size: [0.76, 0.76, 0.95] }); }
    put(flame(0.42), C.orange, { at: [-0.62, 0.34, -0.36], glow: 0x5a1c00 }); put(flame(0.36), C.gold, { at: [0.02, 0.36, -0.56], glow: 0x5a3000 }); put(flame(0.42), C.orange, { at: [0.66, 0.34, -0.34], glow: 0x5a1c00 });
    badge(put, '×2', [0.62, -0.42, 0.78], 0.4);
    return [g, { yaw: 0.28, pitch: 0.36 }];
  };
  const clapper = (put, x, y, k) => {
    put(box(1.5 * k, 0.98 * k, 0.16, 0.08), C.ink, { at: [x, y - 0.18 * k, 0] }); put(box(1.36 * k, 0.8 * k, 0.05, 0.03), 0x3f8ff0, { at: [x, y - 0.2 * k, 0.08] });
    put(plate(poly([[-0.2 * k, -0.26 * k], [0.3 * k, 0], [-0.2 * k, 0.26 * k]]), 0.06, 0.04), C.cream, { at: [x, y - 0.2 * k, 0.14] });
    for (const [yy, r] of [[0.38, 0], [0.62, 0.2]]) for (let i = 0; i < 6; i++) { const u = (-0.625 + i * 0.25) * k; put(box(0.255 * k, 0.2 * k, 0.17, 0.02), i % 2 ? C.cream : C.ink, { at: [x - 0.75 * k + (u + 0.75 * k) * Math.cos(r), y + yy * k + (u + 0.75 * k) * Math.sin(r), 0], rot: [0, 0, r] }); }
  };
  M['shop-video'] = () => { const [g, put] = kit(); clapper(put, 0, -0.06, 1.18); return [g, { yaw: 0.35, pitch: 0.12 }]; };
  M['shop-skip_videos'] = () => {
    const [g, put] = kit(), t = s => { const w = 1.0, h = 0.56, n = 0.15; s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, -n); s.absarc(w, 0, n, -Math.PI / 2, Math.PI / 2, true); s.lineTo(w, h); s.lineTo(-w, h); s.lineTo(-w, n); s.absarc(-w, 0, n, Math.PI / 2, -Math.PI / 2, true); s.lineTo(-w, -h); };
    put(plate(t, 0.08, 0.05), 0xff9c1f, { at: [0.08, -0.22, -0.2], rot: [0, 0, -0.2], ...GOLD }); put(plate(t, 0.08, 0.05), C.gold, { at: [-0.04, 0.1, 0.05], rot: [0, 0, 0.16], ...GOLD });
    const o = new T.Group(); o.position.set(-0.04, 0.1, 0.16); o.rotation.z = 0.16; g.add(o);
    put(box(1.3, 0.8, 0.03, 0.02), C.cream, { in: o }); for (const x of [-0.42, 0.02]) put(plate(poly([[-0.2, -0.27], [0.24, 0], [-0.2, 0.27]]), 0.06, 0.03), C.red, { at: [x, 0, 0.05], in: o }); put(box(0.13, 0.56, 0.1, 0.04), C.red, { at: [0.42, 0, 0.05], in: o });
    return [g, { yaw: 0.3, pitch: 0.14 }];
  };

  // ---- small helpers
  M['shop-rush'] = () => {
    const [g, put] = kit(), st = plate(steakShape, 0.24, 0.07);
    for (const [x, k, c] of [[-0.58, 0.62, C.orange], [0.6, 0.6, C.orange], [0, 0.95, C.red]]) put(flame(k), c, { at: [x, 0.16, -0.42], size: [1, 1, 0.5], glow: 0x501000 }); for (const [x, k] of [[-0.56, 0.36], [0.58, 0.34], [0, 0.6]]) put(flame(k), C.gold, { at: [x, 0.0, -0.2], size: [1, 1, 0.4], glow: 0x553000 });
    put(st, 0xffd3a8, { at: [0, -0.3, 0.05], size: [2.1, 2.1, 1] }); put(st, 0xff7a3c, { at: [0, -0.3, 0.13], size: [1.72, 1.72, 1] }); put(ball(0.13, 24), C.cream, { at: [0, -0.1, 0.33], size: [1.3, 0.9, 0.5] });
    badge(put, '×2', [0.62, -0.7, 0.46], 0.42);
    return [g, { yaw: 0.24, pitch: 0.1 }];
  };
  M['shop-skip'] = () => {
    const [g, put] = kit(), glass = new T.MeshStandardMaterial({ color: G.col(0xbfeaff), roughness: 0.08, transparent: true, opacity: 0.42, envMapIntensity: 1.4 });
    for (const s of [-1, 1]) { put(new T.CylinderGeometry(0.74, 0.74, 0.16, 48), C.wood, { at: [0, s * 0.96, 0], rough: 0.6 }); put(new T.TorusGeometry(0.72, 0.05, 12, 60), C.gold, { at: [0, s * 0.88, 0], rot: [Math.PI / 2, 0, 0], ...GOLD }); }
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.3; put(rod(V(Math.cos(a) * 0.62, -0.9, Math.sin(a) * 0.62), V(Math.cos(a) * 0.62, 0.9, Math.sin(a) * 0.62), 0.055), C.gold, GOLD); }
    const half = [[0.05, 0], [0.12, 0.08], [0.36, 0.3], [0.5, 0.58], [0.48, 0.86]]; const up = put(turned(half, true), 0xffffff, {}), down = put(turned(half.map(p => [p[0], -p[1]]), true), 0xffffff, {}); up.material = down.material = glass; glass.side = T.DoubleSide;
    put(turned([[0, 0.02], [0.1, 0.1], [0.3, 0.3], [0.4, 0.46], [0, 0.5]]), 0xffc861, { rough: 0.8 }); put(turned([[0, -0.36], [0.16, -0.48], [0.38, -0.72], [0.44, -0.86], [0, -0.86]]), 0xffc861, { rough: 0.8 }); put(rod(V(0, -0.4, 0), V(0, 0.05, 0), 0.03), 0xffc861);
    return [g, { yaw: 0.25, pitch: 0.16, roll: -0.14 }];
  };
  M['shop-lure'] = () => {
    const [g, put] = kit(), f = plate(fishShape, 0.2, 0.09);
    put(f, C.gold, { at: [0.02, -0.12, 0], size: [1.55, 1.7, 1.2], rot: [0, 0, 0.12], ...GOLD }); put(ball(0.12), 0xffffff, { at: [0.48, 0.06, 0.2] }); put(ball(0.065, 24), C.ink, { at: [0.52, 0.06, 0.29], rough: 0.15 });
    for (let i = 0; i < 3; i++) put(new T.TorusGeometry(0.2, 0.032, 10, 30, 2), C.goldDark, { at: [0.1 - i * 0.24, -0.1 - i * 0.02, 0.2], rot: [0, 0, 2.2] }); put(plate(poly([[-0.2, 0], [0.26, 0], [-0.12, 0.34]]), 0.08, 0.04), C.red, { at: [0, 0.28, 0] });
    for (const [x, y] of [[0.1, -0.56], [-0.56, -0.44]]) { put(tube([[x, y, 0], [x, y - 0.24, 0], [x + 0.14, y - 0.38, 0], [x + 0.27, y - 0.22, 0]], 0.035), C.steel, { metal: 0.5, rough: 0.2 }); put(tube([[x, y - 0.2, 0], [x - 0.14, y - 0.36, 0], [x - 0.25, y - 0.2, 0]], 0.035), C.steel, { metal: 0.5, rough: 0.2 }); }
    put(new T.TorusGeometry(0.1, 0.035, 12, 30), C.steel, { at: [0.88, 0.12, 0], metal: 0.5, rough: 0.2 }); put(tube([[0.96, 0.18, 0], [1.02, 0.6, 0], [0.86, 1.02, 0]], 0.022), 0xf4f8ff);
    for (const [x, y, r] of [[-0.8, 0.62, 0.2], [-0.42, 0.88, 0.12], [0.5, 0.74, 0.14]]) put(plate(s => { for (let i = 0; i < 8; i++) { const a = i * TAU / 8, k = i % 2 ? r * 0.32 : r; i ? s.lineTo(Math.cos(a) * k, Math.sin(a) * k) : s.moveTo(k, 0); } s.closePath(); }, 0.04, 0.02), 0xfff0b0, { at: [x, y, 0.1], glow: 0x554010 });
    return [g, { yaw: 0.25, pitch: 0.12 }];
  };
  M['shop-derby'] = () => {
    const [g, put] = kit();
    put(turned([[0, -0.42], [0.16, -0.4], [0.5, -0.12], [0.66, 0.3], [0.7, 0.78], [0.62, 0.78], [0.5, 0.36], [0, 0.0]], true), C.gold, { ...GOLD, both: true }); put(new T.TorusGeometry(0.67, 0.06, 14, 60), 0xffdc6a, { at: [0, 0.78, 0], rot: [Math.PI / 2, 0, 0], ...GOLD });
    for (const s of [-1, 1]) put(tube([[s * 0.62, 0.62, 0], [s * 1.04, 0.62, 0], [s * 1.0, 0.16, 0], [s * 0.5, -0.06, 0]], 0.075), C.gold, GOLD);
    put(turned([[0, -0.92], [0.1, -0.86], [0.09, -0.5], [0.16, -0.4], [0, -0.4]]), C.goldDark, GOLD); put(new T.CylinderGeometry(0.4, 0.48, 0.24, 40), 0x8d3a22, { at: [0, -0.88, 0], rough: 0.5 }); put(box(0.4, 0.13, 0.04, 0.02), C.gold, { at: [0, -0.88, 0.45], ...GOLD });
    const f = plate(fishShape, 0.1, 0.05); put(f, 0x2f86e0, { at: [0.02, 0.3, 0.66], size: [0.86, 0.9, 1], rot: [-0.18, 0, 0.1] }); put(ball(0.045, 16), 0xffffff, { at: [0.28, 0.38, 0.75] });
    heap(put, [[-0.26, 0.86, 0.04, 0.2], [0.2, 0.88, 0.0, 0.21], [-0.02, 1.0, -0.06, 0.2]]);
    return [g, { yaw: 0.28, pitch: 0.14 }];
  };
  M.shop = () => {
    const [g, put] = kit();
    planks(put, 1.7, 0.72, 0.8, -0.58, C.wood); put(box(1.86, 0.1, 0.94, 0.04), 0xe0a764, { at: [0, -0.18, 0], rough: 0.6 }); for (const x of [-0.8, 0.8]) put(rod(V(x, -0.2, -0.3), V(x, 0.62, -0.3), 0.055), C.woodDark);
    for (let i = 0; i < 6; i++) { const x = -0.8 + i * 0.32, c = i % 2 ? C.cream : C.red; put(box(0.33, 0.07, 1.12, 0.03), c, { at: [x, 0.72, 0.1], rot: [0.42, 0, 0], rough: 0.6 }); const e = new T.CylinderGeometry(0.163, 0.163, 0.07, 28, 1, false, 0, Math.PI); e.rotateX(Math.PI / 2); e.rotateZ(-Math.PI / 2); put(e, c, { at: [x, 0.47, 0.63], rough: 0.6 }); }
    heap(put, [[-0.5, 0.02, 0.18, 0.17], [-0.2, 0.02, 0.24, 0.16], [-0.36, 0.24, 0.14, 0.16]]); put(plate(fishShape, 0.12, 0.05), C.gold, { at: [0.4, 0.06, 0.2], size: [0.8, 0.9, 1], ...GOLD });
    return [g, { yaw: 0.38, pitch: 0.2 }];
  };
  window.ShopModels = M;
})();
