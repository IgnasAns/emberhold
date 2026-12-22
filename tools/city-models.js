/* The 3D props behind the City's icons: same kit, light and outline as icon-models.js. */
(function () {
  'use strict';
  const { T, G, TAU, V, C, kit, ball, box, rod, tube, turned, plate, poly, starShape, flame } = window.IconKit;
  const cyl = (r0, r1, h, n) => new T.CylinderGeometry(r0, r1, h, n || 40), cone = (r, h, n) => new T.ConeGeometry(r, h, n || 40), ring = (R, r, arc) => new T.TorusGeometry(R, r, 18, 64, arc || TAU);
  const X = [0, 0, Math.PI / 2], Z = [Math.PI / 2, 0, 0];                                        // lay a cylinder along x, or along z
  const inside = (g, o) => { const n = new T.Group(); n.position.set(...(o.at || [0, 0, 0])); n.rotation.set(...(o.rot || [0, 0, 0])); if (o.size) n.scale.setScalar(o.size); g.add(n); return n; };
  const drift = (put, w, y, d) => put(ball(1, 48), C.snow, { at: [0, y, 0], size: [w, 0.2, d || w * 0.8], rough: 0.9 });
  const tick = s => { s.moveTo(-0.62, 0.02); s.lineTo(-0.4, 0.26); s.lineTo(-0.14, -0.02); s.lineTo(0.44, 0.62); s.lineTo(0.68, 0.38); s.lineTo(-0.14, -0.5); s.closePath(); };
  const cross = (r, w) => poly([[-w, r], [w, r], [w, w], [r, w], [r, -w], [w, -w], [w, -r], [-w, -r], [-w, -w], [-r, -w], [-r, w], [-w, w]]);
  const shield = k => s => { s.moveTo(0, 0.86 * k); s.quadraticCurveTo(0.36 * k, 0.7 * k, 0.72 * k, 0.72 * k); s.bezierCurveTo(0.78 * k, -0.1 * k, 0.5 * k, -0.62 * k, 0, -0.94 * k); s.bezierCurveTo(-0.5 * k, -0.62 * k, -0.78 * k, -0.1 * k, -0.72 * k, 0.72 * k); s.quadraticCurveTo(-0.36 * k, 0.7 * k, 0, 0.86 * k); };
  function snowflake(put, r, t, hex, o) {
    for (let i = 0; i < 6; i++) {
      const n = inside(o.in, { rot: [0, 0, i * TAU / 6] });
      put(rod(V(0, 0, 0), V(0, r, 0), t), hex, { in: n, rough: 0.2 }); put(ball(t * 1.25, 20), hex, { in: n, at: [0, r, 0], rough: 0.2 });
      for (const s of [-1, 1]) for (const [y, l] of [[0.45, 0.3], [0.72, 0.2]]) put(rod(V(0, y * r, 0), V(s * l * r, (y + l * 0.75) * r, 0), t * 0.8), hex, { in: n, rough: 0.2 });
    }
  }
  function sword(put, o) {
    put(plate(poly([[-0.12, -0.42], [0.12, -0.42], [0.12, 0.98], [0, 1.26], [-0.12, 0.98]]), 0.03, 0.05), C.steel, { in: o, metal: 0.4, rough: 0.2, env: 1.1 }); put(box(0.04, 1.3, 0.16, 0.015), 0xffffff, { in: o, at: [0, 0.24, 0] });
    put(box(0.62, 0.15, 0.24, 0.06), C.gold, { in: o, at: [0, -0.5, 0], metal: 0.3, rough: 0.25 }); put(cyl(0.085, 0.085, 0.4), C.woodDark, { in: o, at: [0, -0.74, 0], rough: 0.7 }); put(ball(0.14), C.gold, { in: o, at: [0, -1, 0], metal: 0.3, rough: 0.25 });
  }
  const handle = (put, o, len) => { put(cyl(0.095, 0.11, len || 1.9), C.wood, { in: o, rough: 0.6 }); put(cyl(0.125, 0.125, 0.34), C.redDark, { in: o, at: [0, -(len || 1.9) / 2 + 0.2, 0], rough: 0.7 }); };
  const window4 = (put, x, y, z, w, h, o) => { put(box(w, h, 0.07, 0.03), 0xffd75a, Object.assign({ at: [x, y, z], glow: 0xff9a14 }, o)); put(box(0.04, h, 0.1, 0.01), C.woodDark, Object.assign({ at: [x, y, z + 0.01] }, o)); put(box(w, 0.04, 0.1, 0.01), C.woodDark, Object.assign({ at: [x, y, z + 0.01] }, o)); };

  const M = {
    // ---- what the city lives on
    wood() {
      const [g, put] = kit();
      for (const [x, y] of [[-0.46, -0.42], [0.46, -0.42], [0, 0.36]]) {
        put(cyl(0.44, 0.44, 1.7), C.wood, { at: [x, y, 0], rot: Z, rough: 0.75 }); for (const a of [0.4, 1.7, 2.9, 4.1, 5.3]) put(box(0.07, 0.05, 1.5, 0.02), C.woodDark, { at: [x + Math.cos(a) * 0.43, y + Math.sin(a) * 0.43, 0], rot: [0, 0, a], rough: 0.8 });
        put(cyl(0.38, 0.38, 0.06), 0xf2c78a, { at: [x, y, 0.85], rot: Z, rough: 0.7 }); for (const r of [0.13, 0.25]) put(ring(r, 0.022), 0xc98a4a, { at: [x, y, 0.885] });
      }
      return [g, { yaw: 0.6, pitch: 0.22 }];
    },
    coal() {
      const [g, put] = kit(), lump = (r, x, y, z, a, hex) => put(new T.DodecahedronGeometry(r, 0), hex || 0x3a4460, { at: [x, y, z], rot: [a, a * 1.7, a * 0.6], flat: true, rough: 0.28, env: 1.2 });
      lump(0.58, -0.42, -0.28, 0, 0.3); lump(0.54, 0.46, -0.32, 0.06, 1.1, 0x333c56); lump(0.52, 0.02, 0.32, -0.12, 2.1, 0x465072); lump(0.3, 0, -0.5, 0.56, 0.8, 0x4b5678); lump(0.2, 0.86, -0.62, 0.4, 0.2);
      for (const [x, y, z, s] of [[-0.1, -0.12, 0.42, 0.2], [0.4, 0.02, 0.36, 0.14]]) put(flame(s * 1.3), C.orange, { at: [x, y, z], glow: 0xff5a00 });
      return [g, { yaw: 0.3, pitch: 0.25 }];
    },
    food() {
      const [g, put] = kit(), o = inside(g, { rot: [0, 0, 0.75] });
      put(turned([[0, -0.62], [0.36, -0.58], [0.58, -0.28], [0.6, 0.1], [0.44, 0.44], [0.24, 0.7], [0.15, 0.86], [0, 0.88]], true), 0xb04a1e, { in: o, rough: 0.24, env: 1.1 });
      put(cyl(0.12, 0.13, 0.62), C.cream, { in: o, at: [0, 1.06, 0], rough: 0.5 }); for (const s of [-1, 1]) put(ball(0.18), C.cream, { in: o, at: [s * 0.13, 1.4, 0], rough: 0.5 });
      for (const [x, y] of [[-0.24, 0.12], [0.06, -0.08], [0.3, -0.28]]) put(box(0.1, 0.34, 0.08, 0.03), 0x7a2c0e, { in: o, at: [x, y, 0.53 - Math.abs(x) * 0.3], rot: [0.1, x * 0.8, -0.6] });
      return [g, { yaw: 0.2, pitch: 0.12 }];
    },
    steel() {
      const [g, put] = kit(), bar = () => { const e = plate(poly([[-0.42, -0.2], [0.42, -0.2], [0.3, 0.2], [-0.3, 0.2]]), 1.25, 0.05); return e; };
      for (const [x, y, z, c] of [[-0.5, -0.4, 0, 0xa9bbd2], [0.5, -0.4, 0, 0xb6c7dc], [0, 0.12, 0.04, C.steel]]) { put(bar(), c, { at: [x, y, z], metal: 0.45, rough: 0.22, env: 1.15 }); put(box(0.34, 0.03, 0.8, 0.012), 0x8296b4, { at: [x, y + 0.25, z], metal: 0.3 }); }
      return [g, { yaw: 0.62, pitch: 0.32 }];
    },
    sick() {
      const [g, put] = kit();
      put(ball(0.86, 64), 0x9fdc7a, { size: [1, 0.96, 0.95] }); put(box(1.5, 0.3, 1.5, 0.12), 0xffffff, { at: [0, 0.52, 0], rough: 0.8, env: 0.3 }); put(plate(cross(0.13, 0.045), 0.05, 0.015), C.red, { at: [0, 0.52, 0.78] });
      for (const s of [-1, 1]) { put(tube([[s * 0.44, 0.17, 0.72], [s * 0.3, 0.08, 0.8], [s * 0.15, 0.16, 0.83]], 0.045), C.ink); put(ball(0.13), 0x7cc25a, { at: [s * 0.5, -0.12, 0.62], size: [1, 0.7, 0.4] }); }
      put(tube([[-0.28, -0.42, 0.72], [-0.1, -0.33, 0.79], [0.08, -0.4, 0.77], [0.24, -0.34, 0.74]], 0.045), C.ink);
      const o = inside(g, { at: [0.2, -0.36, 0.78], rot: [0.5, 0.4, -1.05] }); put(cyl(0.07, 0.07, 0.86), 0xf4f8ff, { in: o, at: [0, 0.4, 0], rough: 0.15 }); put(cyl(0.035, 0.035, 0.5), C.red, { in: o, at: [0, 0.26, 0.05] }); put(ball(0.1), C.red, { in: o, at: [0, 0.86, 0] });
      return [g, { yaw: 0.25, pitch: 0.1 }];
    },
    // ---- buildings
    tent() {
      const [g, put] = kit(); drift(put, 1.2, -0.66);
      put(plate(poly([[-0.92, -0.6], [0.92, -0.6], [0, 0.72]]), 1.3, 0.04), 0xf08a2c, { rough: 0.7 }); put(plate(poly([[-0.34, -0.6], [0.34, -0.6], [0, 0.34]]), 0.04, 0.02), 0x5a2a16, { at: [0, 0, 0.7], rough: 0.9 });
      for (const s of [-1, 1]) put(plate(poly([[0, 0.36], [s * 0.36, -0.6], [s * 0.6, -0.6]]), 0.05, 0.02), C.cream, { at: [0, 0, 0.74], rough: 0.7 });
      for (const s of [-1, 1]) put(rod(V(-s * 0.12, 0.92, 0.68), V(s * 0.98, -0.66, 0.68), 0.05), C.woodDark); put(box(0.2, 0.1, 1.42, 0.05), C.snow, { at: [0, 0.76, 0], rough: 0.9 });
      return [g, { yaw: 0.55, pitch: 0.2 }];
    },
    sawmill() {
      const [g, put] = kit(), o = inside(g, { rot: [0, 0, -0.55] }); handle(put, o, 2);
      put(plate(s => { s.moveTo(-0.12, 0.98); s.lineTo(-0.12, 0.42); s.lineTo(0.2, 0.44); s.quadraticCurveTo(0.5, 0.4, 0.72, 0.14); s.quadraticCurveTo(0.96, 0.7, 0.72, 1.24); s.quadraticCurveTo(0.5, 0.98, 0.2, 0.96); s.closePath(); }, 0.16, 0.05), C.red, { in: o, rough: 0.25 });
      put(plate(s => { s.moveTo(0.72, 0.14); s.quadraticCurveTo(0.96, 0.7, 0.72, 1.24); s.lineTo(0.6, 1.1); s.quadraticCurveTo(0.76, 0.7, 0.6, 0.28); s.closePath(); }, 0.18, 0.05), C.steel, { in: o, metal: 0.4, rough: 0.2, env: 1.1 }); put(box(0.3, 0.16, 0.3, 0.05), C.steelDark, { in: o, at: [0, 1.02, 0], metal: 0.4 });
      return [g, { yaw: 0.25, pitch: 0.1 }];
    },
    coalmine() {
      const [g, put] = kit(), o = inside(g, { rot: [0, 0, -0.6] }); handle(put, o, 2);
      put(plate(s => { s.moveTo(-1.02, 0.36); s.quadraticCurveTo(-0.55, 0.98, 0, 1.02); s.quadraticCurveTo(0.55, 0.98, 1.02, 0.36); s.quadraticCurveTo(0.5, 0.72, 0, 0.72); s.quadraticCurveTo(-0.5, 0.72, -1.02, 0.36); }, 0.13, 0.05), C.steel, { in: o, metal: 0.45, rough: 0.2, env: 1.15 });
      put(box(0.34, 0.42, 0.34, 0.07), C.gold, { in: o, at: [0, 0.86, 0], metal: 0.3, rough: 0.25 });
      return [g, { yaw: 0.25, pitch: 0.1 }];
    },
    hunter() {
      const [g, put] = kit(), o = inside(g, { rot: [0, 0, -0.75] });
      put(tube([[-0.18, 1.06, 0], [0.02, 0.98, 0], [0.42, 0.62, 0], [0.56, 0, 0], [0.42, -0.62, 0], [0.02, -0.98, 0], [-0.18, -1.06, 0]], 0.085), C.wood, { in: o, rough: 0.5 }); put(cyl(0.125, 0.125, 0.44), C.redDark, { in: o, at: [0.56, 0, 0] });
      put(rod(V(-0.08, 1, 0), V(-0.36, 0, 0), 0.022), C.cream, { in: o }); put(rod(V(-0.08, -1, 0), V(-0.36, 0, 0), 0.022), C.cream, { in: o });
      put(rod(V(-0.4, 0, 0.02), V(1.02, 0, 0.02), 0.045), 0xe0a860, { in: o }); put(cone(0.16, 0.34, 4), C.steel, { in: o, at: [1.12, 0, 0.02], rot: [0, 0, -Math.PI / 2], flat: true, metal: 0.4, rough: 0.2 });
      for (const s of [-1, 1]) put(plate(poly([[-0.62, s * 0.2], [-0.34, s * 0.2], [-0.12, 0], [-0.4, 0]]), 0.04, 0.02), C.green, { in: o, at: [0, 0, 0.02] });
      return [g, { yaw: 0.2, pitch: 0.1 }];
    },
    fishing() {
      const [g, put] = kit();
      put(rod(V(-0.9, -0.86, 0), V(0.5, 0.98, 0), 0.085, 0.03), C.wood, { rough: 0.4 }); put(rod(V(-0.95, -0.93, 0), V(-0.62, -0.49, 0), 0.12), C.redDark, { rough: 0.6 }); put(cyl(0.2, 0.2, 0.18), C.steelDark, { at: [-0.34, -0.36, 0.12], rot: Z, metal: 0.4 }); put(cyl(0.09, 0.09, 0.26), C.gold, { at: [-0.34, -0.36, 0.14], rot: Z });
      put(tube([[0.5, 0.98, 0], [0.62, 0.8, 0], [0.64, 0.4, 0], [0.64, 0.12, 0]], 0.018), 0xffffff); 
      const f = inside(g, { at: [0.62, -0.42, 0.05], rot: [0, 0, 1.45], size: 0.95 }); put(ball(0.36), 0x3f9fea, { in: f, size: [1.45, 0.82, 0.62], rough: 0.2 }); put(ball(0.3), 0xe9f6ff, { in: f, at: [0.02, -0.09, 0.02], size: [1.4, 0.62, 0.66] });
      put(plate(poly([[-0.42, 0], [-0.86, 0.3], [-0.74, 0], [-0.86, -0.3]]), 0.05, 0.03), C.orange, { in: f }); put(ball(0.075, 20), 0xffffff, { in: f, at: [0.3, 0.07, 0.19] }); put(ball(0.045, 16), C.ink, { in: f, at: [0.32, 0.07, 0.245] }); put(plate(poly([[-0.1, 0.2], [0.18, 0.24], [-0.14, 0.46]]), 0.04, 0.02), C.orange, { in: f });
      return [g, { yaw: 0.12, pitch: 0.08 }];
    },
    clinic() {
      const [g, put] = kit();
      put(box(1.8, 1.2, 0.72, 0.16), 0xf1f6fd, { at: [0, -0.16, 0], rough: 0.45, env: 0.5 }); put(box(1.86, 0.14, 0.78, 0.05), C.steelDark, { at: [0, 0.18, 0] }); put(tube([[-0.36, 0.42, 0], [-0.34, 0.76, 0], [0, 0.82, 0], [0.34, 0.76, 0], [0.36, 0.42, 0]], 0.08), C.red);
      put(cyl(0.44, 0.44, 0.08), C.red, { at: [0, -0.18, 0.37], rot: Z }); put(plate(cross(0.29, 0.1), 0.05, 0.02), 0xffffff, { at: [0, -0.18, 0.44], env: 0.4 });
      return [g, { yaw: 0.42, pitch: 0.2 }];
    },
    steelworks() {
      const [g, put] = kit(); drift(put, 1.25, -0.72);
      put(box(1.8, 0.8, 1, 0.05), 0xc9573a, { at: [0, -0.32, 0], rough: 0.7 }); for (const x of [-0.6, 0, 0.6]) put(plate(poly([[-0.3, 0], [0.3, 0], [-0.3, 0.42]]), 0.94, 0.02), 0x7f90aa, { at: [x, 0.09, 0] });
      for (const [x, h] of [[-0.62, 1.1], [-0.12, 0.84]]) { put(cyl(0.14, 0.2, h), 0x8c95a8, { at: [x, 0.05 + h / 2, -0.3] }); put(cyl(0.17, 0.17, 0.12), C.red, { at: [x, 0.05 + h * 0.92, -0.3] }); [[0, 0.16, 0.15], [0.14, 0.36, 0.2], [0.36, 0.56, 0.24]].forEach(([a, b, r]) => put(ball(r, 24), 0xc4cfe0, { at: [x + a, 0.05 + h + b, -0.3], rough: 0.9, env: 0.3 })); }
      for (const x of [-0.56, 0, 0.56]) put(box(0.36, 0.3, 0.06, 0.03), 0xffd75a, { at: [x, -0.24, 0.5], glow: 0xff9a14 });
      return [g, { yaw: 0.45, pitch: 0.2 }];
    },
    workshop() {
      const [g, put] = kit(), o = inside(g, { rot: [0, 0, -0.75] });
      put(plate(s => { s.absarc(0, 0.72, 0.5, 2.2, 0.94, false); s.lineTo(0.2, 0.78); s.lineTo(0, 0.62); s.lineTo(-0.2, 0.78); s.closePath(); }, 0.18, 0.05), C.steel, { in: o, metal: 0.45, rough: 0.2, env: 1.15 });
      put(box(0.32, 1.3, 0.22, 0.09), C.red, { in: o, at: [0, -0.32, 0], rough: 0.3 }); put(box(0.13, 0.9, 0.27, 0.05), C.redDark, { in: o, at: [0, -0.32, 0] }); put(ring(0.2, 0.11), C.steel, { in: o, at: [0, -1.08, 0], metal: 0.45, rough: 0.2, env: 1.15 });
      return [g, { yaw: 0.25, pitch: 0.1 }];
    },
    barracks() { const [g, put] = kit(); for (const s of [-1, 1]) sword(put, inside(g, { at: [0, 0, s * 0.09], rot: [0, 0, s * 0.72] })); return [g, { yaw: 0.2, pitch: 0.08 }]; },
    watchtower() {
      const [g, put] = kit(); drift(put, 0.95, -1.04);
      for (const x of [-1, 1]) for (const z of [-1, 1]) put(rod(V(x * 0.52, -1.02, z * 0.52), V(x * 0.34, 0.1, z * 0.34), 0.075), C.wood, { rough: 0.7 });
      for (const y of [-0.72, -0.3]) for (const s of [-1, 1]) { put(box(1, 0.08, 0.08, 0.03), C.woodDark, { at: [0, y, s * 0.46] }); put(box(0.08, 0.08, 1, 0.03), C.woodDark, { at: [s * 0.46, y, 0] }); }
      put(box(1.16, 0.14, 1.16, 0.04), C.woodDark, { at: [0, 0.14, 0] }); put(box(0.98, 0.6, 0.98, 0.05), C.wood, { at: [0, 0.48, 0], rough: 0.7 }); window4(put, 0, 0.5, 0.5, 0.4, 0.34); put(box(0.07, 0.34, 0.4, 0.03), 0xffd75a, { at: [0.5, 0.5, 0], glow: 0xff9a14 });
      put(cone(0.98, 0.62, 4), C.red, { at: [0, 1.08, 0], rot: [0, Math.PI / 4, 0], flat: true, rough: 0.6 }); put(cone(0.52, 0.34, 4), C.snow, { at: [0, 1.27, 0], rot: [0, Math.PI / 4, 0], flat: true, rough: 0.9 }); put(ball(0.09), C.gold, { at: [0, 1.48, 0] });
      return [g, { yaw: 0.5, pitch: 0.16 }];
    },
    furnace() {
      const [g, put] = kit(); put(cyl(0.86, 0.96, 0.24), 0x59657f, { at: [0, -0.96, 0], rough: 0.8 });
      put(cyl(0.6, 0.78, 0.9), C.orange, { at: [0, -0.4, 0], rough: 0.35 }); put(cyl(0.42, 0.6, 0.6), 0xf57a1c, { at: [0, 0.34, 0], rough: 0.35 }); for (const [y, r] of [[-0.8, 0.79], [0.04, 0.62], [0.64, 0.46]]) put(ring(r, 0.075), 0x59657f, { at: [0, y, 0], rot: Z });
      put(box(0.62, 0.66, 0.2, 0.08), 0x44506b, { at: [0, -0.44, 0.68] }); put(box(0.44, 0.48, 0.1, 0.06), 0xffd75a, { at: [0, -0.44, 0.77], glow: 0xff8a10 }); for (const x of [-0.1, 0.1]) put(box(0.05, 0.5, 0.08, 0.02), 0x44506b, { at: [x, -0.44, 0.83] });
      put(flame(0.62), C.orange, { at: [0, 0.98, 0], glow: 0xd03a00 }); put(flame(0.36), 0xffe15a, { at: [0, 0.84, 0.26], glow: 0xff9a00 });
      return [g, { yaw: 0.35, pitch: 0.14 }];
    },
    // ---- trips, gifts and dangers
    pine() {
      const [g, put] = kit(); drift(put, 0.8, -1.02); put(cyl(0.15, 0.19, 0.5), C.woodDark, { at: [0, -0.82, 0] });
      for (const [y, r, h] of [[-0.36, 0.86, 0.8], [0.14, 0.68, 0.72], [0.62, 0.48, 0.68]]) { put(cone(r, h, 9), 0x2fae6d, { at: [0, y, 0], flat: true, rough: 0.6 }); put(cone(r * 0.62, h * 0.5, 9), C.snow, { at: [0, y + h * 0.27, 0], flat: true, rough: 0.9 }); }
      return [g, { yaw: 0.3, pitch: 0.12 }];
    },
    ice() { const [g, put] = kit(); put(box(1.5, 1.5, 1.5, 0.22), 0x6fcdf8, { rough: 0.1, env: 1.2 }); for (const [x, y, w, h] of [[-0.34, 0.34, 0.16, 0.6], [-0.08, 0.44, 0.09, 0.36]]) put(box(w, h, 0.03, 0.014), 0xffffff, { at: [x, y, 0.75], rot: [0, 0, -0.6], glow: 0x9fdcff }); put(box(1.2, 0.2, 1.2, 0.1), C.snow, { at: [-0.06, 0.76, -0.06], rough: 0.9 }); return [g, { yaw: 0.62, pitch: 0.4 }]; },
    golden() { const [g, put] = kit(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, r = i % 2 ? 0.92 : 1.12; put(cone(0.17, 0.5, 24), i % 2 ? C.orange : C.gold, { at: [Math.cos(a) * r, Math.sin(a) * r, -0.05], rot: [0, 0, a - Math.PI / 2] }); } put(ball(0.8, 56), C.gold, { size: [1, 1, 0.45], rough: 0.25 }); put(plate(starShape(0.52, 0.27, 0.3), 0.1, 0.05), 0xfff0a0, { at: [0, 0, 0.36], glow: 0x5a3a00 }); return [g, { yaw: 0.2, pitch: 0.08 }]; },
    aurora() {
      const [g, put] = kit(); [[0x35e0a0, 0.3, 0.98], [0x3fb8f0, 0.02, 0.86], [0xa06af0, -0.24, 0.72]].forEach(([hex, y, h], i) => { const s = new T.Shape(), n = 40, f = x => Math.sin(x * 4.2 + i * 1.3) * 0.14; for (let k = 0; k <= n; k++) { const x = -1 + 2 * k / n; k ? s.lineTo(x, y + f(x)) : s.moveTo(x, y + f(x)); } for (let k = n; k >= 0; k--) { const x = -1 + 2 * k / n; s.lineTo(x, y + f(x) + h * (0.55 + 0.2 * Math.sin(x * 9 + i))); } put(new T.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03 }), hex, { at: [0, 0, i * 0.16 - 0.3], glow: hex & 0x3f3f3f }); });
      for (const [x, y, s] of [[-0.5, -0.62, 0.62], [0.42, -0.56, 0.78]]) { put(cone(s, s * 1.2, 5), 0x4f6fae, { at: [x, y, 0.3], flat: true, rough: 0.7 }); put(cone(s * 0.46, s * 0.55, 5), C.snow, { at: [x, y + s * 0.34, 0.3], flat: true, rough: 0.9 }); }
      return [g, { yaw: 0.15, pitch: 0.06 }];
    },
    crate() {
      const [g, put] = kit(); put(box(1.36, 1.2, 1.36, 0.05), 0xd8924c, { rough: 0.7 });
      for (const y of [-0.54, 0.54]) for (const s of [-1, 1]) { put(box(1.5, 0.2, 0.12, 0.04), C.wood, { at: [0, y, s * 0.69], rough: 0.7 }); put(box(0.12, 0.2, 1.5, 0.04), C.wood, { at: [s * 0.69, y, 0], rough: 0.7 }); }
      for (const s of [-1, 1]) { put(box(0.2, 1.2, 0.12, 0.04), C.wood, { at: [s * 0.62, 0, 0.7], rough: 0.7 }); put(box(0.12, 1.2, 0.2, 0.04), C.wood, { at: [0.7, 0, s * 0.62], rough: 0.7 }); } put(box(0.18, 1.35, 0.1, 0.03), C.wood, { at: [0, 0, 0.69], rot: [0, 0, 0.84], rough: 0.7 }); put(box(0.1, 1.35, 0.18, 0.03), C.wood, { at: [0.69, 0, 0], rot: [0.84, 0, 0], rough: 0.7 });
      put(box(1.3, 0.16, 1.3, 0.08), C.snow, { at: [0, 0.68, 0], rough: 0.9 });
      return [g, { yaw: 0.6, pitch: 0.3 }];
    },
    ruins() {
      const [g, put] = kit(); drift(put, 1.2, -0.68); put(plate(poly([[-0.82, -0.66], [0.82, -0.66], [0.82, -0.06], [0.5, 0.12], [0.36, -0.1], [0.12, 0.5], [-0.1, 0.3], [-0.3, 0.72], [-0.82, 0.2]]), 0.16, 0.03), 0x8f7a6a, { at: [0, 0, 0.3], rough: 0.85 });
      put(plate(poly([[-0.82, -0.66], [0.82, -0.66], [0.82, 0.3], [0.4, 0.62], [0.1, 0.2], [-0.4, 0.9], [-0.82, 0.4]]), 0.16, 0.03), 0x6f5d52, { at: [0, 0, -0.36], rough: 0.85 }); put(box(0.42, 0.7, 0.1, 0.03), 0x2c2436, { at: [-0.42, -0.36, 0.38] }); put(box(0.34, 0.32, 0.1, 0.03), 0x2c2436, { at: [0.36, -0.28, 0.38] });
      put(rod(V(-0.9, 0.34, 0), V(0.5, 0.74, -0.1), 0.07), C.woodDark); put(rod(V(0.95, -0.7, 0.5), V(0.2, 0.32, 0.46), 0.075), C.wood); put(box(0.5, 0.1, 0.24, 0.05), C.snow, { at: [-0.56, 0.36, 0.3], rot: [0, 0, 0.72], rough: 0.9 }); put(box(0.42, 0.09, 0.24, 0.04), C.snow, { at: [0.66, 0.06, 0.3], rot: [0, 0, -0.5], rough: 0.9 });
      return [g, { yaw: 0.42, pitch: 0.18 }];
    },
    wolf() {
      const [g, put] = kit(), F = 0x7d8fae, D = 0x56678a;
      put(ball(0.72, 56), F, { size: [1.04, 0.94, 0.88], rough: 0.7 }); for (const s of [-1, 1]) {
        put(cone(0.27, 0.62, 4), D, { at: [s * 0.44, 0.72, -0.06], rot: [0, Math.PI / 4, -s * 0.18], rough: 0.7 }); put(cone(0.15, 0.4, 4), 0xf0a9b0, { at: [s * 0.43, 0.68, 0.08], rot: [0, Math.PI / 4, -s * 0.18] });
        for (const [y, k] of [[0.02, 0.4], [-0.24, 0.34], [-0.46, 0.26]]) put(cone(0.18, k * 1.4, 12), F, { at: [s * (0.74 - (0.02 - y) * 0.3), y - 0.06, 0], rot: [0, 0, s * (-2.0 - (0.02 - y) * 0.5)], rough: 0.8 });
        put(plate(poly([[s * 0.1, 0.05], [s * 0.42, 0.24], [s * 0.4, 0.06]]), 0.04, 0.02), 0xffd23a, { at: [0, 0, 0.66], glow: 0x7a4a00 }); put(ball(0.05, 16), C.ink, { at: [s * 0.29, 0.11, 0.71] }); put(box(0.42, 0.1, 0.12, 0.045), D, { at: [s * 0.28, 0.27, 0.66], rot: [0, 0, s * 0.5] });
      }
      put(ball(0.36), 0xe4ecf7, { at: [0, -0.24, 0.6], size: [1, 0.76, 1.16], rough: 0.7, env: 0.4 }); put(ball(0.13), C.ink, { at: [0, -0.06, 1.0], size: [1.2, 0.85, 0.8], rough: 0.12 }); put(box(0.42, 0.05, 0.2, 0.02), 0x5a2430, { at: [0, -0.36, 0.88] }); for (const s of [-1, 1]) put(cone(0.055, 0.17, 12), 0xffffff, { at: [s * 0.15, -0.43, 0.94], rot: [Math.PI, 0, 0] });
      return [g, { yaw: 0.32, pitch: 0.06 }];
    },
    map() {
      const [g, put] = kit(), c = G.canvas(512, 384), x = c.getContext('2d'); x.fillStyle = '#f6dfae'; x.fillRect(0, 0, 512, 384); x.fillStyle = '#8fd0ee'; x.beginPath(); x.ellipse(120, 300, 170, 90, 0.4, 0, TAU); x.fill(); x.fillStyle = '#8bc77a'; x.beginPath(); x.ellipse(400, 90, 130, 80, -0.3, 0, TAU); x.fill();
      x.strokeStyle = '#b5382c'; x.lineWidth = 15; x.setLineDash([34, 24]); x.lineCap = 'round'; x.beginPath(); x.moveTo(70, 90); x.bezierCurveTo(190, 40, 190, 220, 300, 200); x.stroke(); x.setLineDash([]); x.lineWidth = 20; x.beginPath(); x.moveTo(345, 170); x.lineTo(415, 240); x.moveTo(415, 170); x.lineTo(345, 240); x.stroke();
      const tex = G.tex(c); for (let i = 0; i < 3; i++) { const b = new T.BoxGeometry(0.66, 1.3, 0.05), p = b.attributes.position, uv = b.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, (p.getX(k) / 0.66 + 0.5 + i) / 3, p.getY(k) / 1.3 + 0.5); put(b, 0xffffff, { map: tex, at: [(i - 1) * 0.6, i === 1 ? -0.05 : 0.05, 0], rot: [0, i % 2 ? -0.42 : 0.42, 0], rough: 0.8, env: 0.4 }); }
      const pin = inside(g, { at: [0.42, 0.42, 0.42] }); put(cone(0.2, 0.5, 30), C.red, { in: pin, rot: [Math.PI, 0, 0] }); put(ball(0.27), C.red, { in: pin, at: [0, 0.32, 0], rough: 0.2 }); put(ball(0.11), 0xffffff, { in: pin, at: [0, 0.34, 0.21] });
      return [g, { yaw: 0.2, pitch: 0.22 }];
    },
    storm() {
      const [g, put] = kit(); for (const [x, y, r, z] of [[-0.62, 0.2, 0.42, 0], [-0.12, 0.42, 0.56, 0], [0.46, 0.3, 0.46, 0], [0.84, 0.1, 0.3, 0], [0.1, 0.1, 0.48, 0.2], [-0.36, 0.06, 0.38, 0.22]]) put(ball(r), z ? 0xb9cae6 : 0x9db3d6, { at: [x, y, z], rough: 0.9, env: 0.3 });
      for (const [x, y, s] of [[-0.6, -0.56, 0.24], [0.02, -0.74, 0.3], [0.62, -0.52, 0.24]]) snowflake(put, s, s * 0.17, 0x7fd4ff, { in: inside(g, { at: [x, y, 0.25] }) });
      return [g, { yaw: 0.15, pitch: 0.06 }];
    },
    snowflake() { const [g, put] = kit(); snowflake(put, 1, 0.1, 0x7fd4ff, { in: g }); put(cyl(0.24, 0.24, 0.18, 6), 0xd8f2ff, { rot: Z }); return [g, { yaw: 0.25, pitch: 0.1 }]; },
    raid() { const [g, put] = kit(); sword(put, inside(g, { rot: [0, 0, -0.7] })); return [g, { yaw: 0.25, pitch: 0.1 }]; },
    shield() { const [g, put] = kit(); put(plate(shield(1.04), 0.16, 0.06), C.steel, { metal: 0.4, rough: 0.22, env: 1.1 }); put(plate(shield(0.84), 0.26, 0.05), 0x2f7fe0, { rough: 0.3 }); put(plate(poly([[0, 0.7], [0, -0.74], [0.4, -0.38], [0.58, 0.1], [0.58, 0.58]]), 0.29, 0.03), 0x59aaf5, { at: [0.01, 0, 0.01] }); put(ball(0.17), C.gold, { at: [0, 0.04, 0.2], metal: 0.3, rough: 0.2 }); return [g, { yaw: 0.28, pitch: 0.1 }]; },
    flame() { const [g, put] = kit(); put(flame(1.15), 0xf4511e, { glow: 0x8a1c00, size: [1, 1, 0.8] }); put(flame(0.6), C.orange, { at: [0.52, -0.18, 0.02], rot: [0, 0, -0.3], glow: 0xa03c00 }); put(flame(0.8), 0xffb01f, { at: [-0.04, -0.17, 0.26], glow: 0xb05a00, size: [1, 1, 0.8] }); put(flame(0.45), 0xfff09a, { at: [-0.02, -0.36, 0.52], glow: 0xc08a00, size: [1, 1, 0.8] }); return [g, { yaw: 0.1, pitch: 0.05 }]; },
    ember() { const [g, put] = kit(); put(new T.OctahedronGeometry(1, 0), 0xff7a1c, { size: [0.72, 1.08, 0.72], flat: true, glow: 0x9a2a00, rough: 0.12, env: 1.3 }); put(new T.OctahedronGeometry(0.5, 0), 0xffc23a, { at: [0.72, -0.46, 0.24], size: [0.7, 1.1, 0.7], flat: true, glow: 0x8a4a00, rough: 0.12 }); put(new T.OctahedronGeometry(0.4, 0), 0xffd86a, { at: [-0.66, -0.56, 0.3], size: [0.7, 1.1, 0.7], flat: true, glow: 0x8a4a00, rough: 0.12 }); return [g, { yaw: 0.35, pitch: 0.15 }]; },
    // ---- research, orders and signs
    tools() { const [g, put] = kit(), a = inside(g, { rot: [0, 0, -0.75], at: [0, 0, 0.1] }), b = inside(g, { rot: [0, 0, 0.75], at: [0, 0, -0.12] }); handle(put, a, 2); put(box(1.02, 0.46, 0.46, 0.1), C.steelDark, { in: a, at: [0, 0.9, 0], metal: 0.45, rough: 0.25 }); put(box(0.2, 0.52, 0.52, 0.08), C.gold, { in: a, at: [0, 0.9, 0] }); put(plate(s => { s.absarc(0, 0.72, 0.46, 2.2, 0.94, false); s.lineTo(0.18, 0.78); s.lineTo(0, 0.62); s.lineTo(-0.18, 0.78); s.closePath(); }, 0.16, 0.05), C.steel, { in: b, metal: 0.45, rough: 0.2, env: 1.15 }); put(box(0.26, 1.4, 0.2, 0.08), C.steel, { in: b, at: [0, -0.3, 0], metal: 0.45, rough: 0.2 }); return [g, { yaw: 0.2, pitch: 0.1 }]; },
    hammer() { const [g, put] = kit(), o = inside(g, { rot: [0, 0, -0.65] }); handle(put, o, 2); put(box(1.2, 0.52, 0.52, 0.12), C.steel, { in: o, at: [0, 0.86, 0], metal: 0.4, rough: 0.22, env: 1.1 }); for (const s of [-1, 1]) put(box(0.2, 0.62, 0.62, 0.1), C.steelDark, { in: o, at: [s * 0.54, 0.86, 0], metal: 0.4, rough: 0.25 }); put(box(0.28, 0.6, 0.6, 0.08), C.gold, { in: o, at: [0, 0.86, 0], metal: 0.3, rough: 0.25 }); return [g, { yaw: 0.35, pitch: 0.14 }]; },
    bricks() { const [g, put] = kit(); [[-0.52, 1.5], [0, 0], [0.52, 1.5]].forEach(([y, k], r) => { const xs = k ? [-0.52, 0.52] : [-0.78, 0, 0.78]; xs.forEach((x, i) => { const w = k ? 0.98 : (x ? 0.46 : 0.98); put(box(w, 0.46, 0.6, 0.07), [0xd8553a, 0xc4462e, 0xe56a48][(r + i) % 3], { at: [x, y, 0], rough: 0.7 }); }); }); put(box(1.96, 1.44, 0.44, 0.03), 0xd9c9b8, { rough: 0.9 }); put(box(2.0, 0.16, 0.62, 0.08), C.snow, { at: [0, 0.8, 0], rough: 0.9 }); return [g, { yaw: 0.5, pitch: 0.22 }]; },
    potion() { const [g, put] = kit(), o = inside(g, { rot: [0, 0, -0.16] }); put(ball(0.74, 60), 0xec4f7d, { in: o, at: [0, -0.3, 0], rough: 0.1, env: 1.2 }); put(cyl(0.24, 0.32, 0.6), 0xf9b3c8, { in: o, at: [0, 0.54, 0], rough: 0.12 }); put(ring(0.27, 0.075), C.gold, { in: o, at: [0, 0.8, 0], rot: Z }); put(cyl(0.21, 0.18, 0.32), C.wood, { in: o, at: [0, 0.98, 0], rough: 0.7 }); put(plate(cross(0.3, 0.1), 0.06, 0.03), 0xffffff, { in: o, at: [0, -0.28, 0.75], env: 0.4 }); return [g, { yaw: 0.2, pitch: 0.12 }]; },
    lantern() { const [g, put] = kit(); put(cyl(0.52, 0.6, 0.2), C.goldDark, { at: [0, -0.86, 0], metal: 0.3, rough: 0.3 }); put(cyl(0.44, 0.44, 1), 0xffe58a, { at: [0, -0.26, 0], glow: 0xd07a00, rough: 0.2 }); put(flame(0.42), 0xff7a1c, { at: [0, -0.3, 0.38], glow: 0x9a3000 }); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.78; put(cyl(0.05, 0.05, 1.04), C.goldDark, { at: [Math.cos(a) * 0.5, -0.26, Math.sin(a) * 0.5], metal: 0.3 }); } put(cone(0.68, 0.46), C.gold, { at: [0, 0.48, 0], metal: 0.3, rough: 0.25 }); put(cyl(0.18, 0.2, 0.16), C.goldDark, { at: [0, 0.74, 0] }); put(ring(0.26, 0.06), C.goldDark, { at: [0, 1.02, 0], metal: 0.3 }); return [g, { yaw: 0.35, pitch: 0.14 }]; },
    flask() { const [g, put] = kit(); put(turned([[0, -0.86], [0.72, -0.86], [0.82, -0.74], [0.76, -0.58], [0.24, 0.24], [0.22, 0.74], [0.3, 0.8], [0.3, 0.88], [0, 0.88]]), 0xcfeaf8, { rough: 0.1, env: 1 }); put(turned([[0, -0.9], [0.74, -0.9], [0.85, -0.76], [0.79, -0.58], [0.5, -0.14], [0, -0.14]]), 0x9a5cf0, { rough: 0.12, env: 1.1 }); for (const [x, y, r] of [[-0.18, -0.42, 0.1], [0.2, -0.6, 0.13], [0.04, 0.02, 0.07]]) put(ball(r, 20), 0xe6d2ff, { at: [x, y, 0.62 - (y + 0.6) * 0.6], glow: 0x40206a }); put(ball(0.12), 0xc79bff, { at: [0.1, 1.06, 0] }); put(ball(0.08), 0xc79bff, { at: [-0.12, 1.24, 0] }); return [g, { yaw: 0.2, pitch: 0.12 }]; },
    scroll() { const [g, put] = kit(); put(box(1.16, 1.4, 0.07, 0.02), 0xf8e4b6, { rough: 0.8, env: 0.4 }); for (const s of [-1, 1]) { put(cyl(0.17, 0.17, 1.24), 0xeecb8a, { at: [0, s * 0.74, 0.02], rot: X, rough: 0.7 }); for (const e of [-1, 1]) put(cyl(0.1, 0.1, 0.18), C.red, { at: [e * 0.7, s * 0.74, 0.02], rot: X }); } for (const [y, w] of [[0.36, 0.8], [0.1, 0.62], [-0.16, 0.74]]) put(box(w, 0.085, 0.04, 0.018), 0xa87440, { at: [(w - 0.8) / 2, y, 0.05] }); put(cyl(0.2, 0.2, 0.08), C.red, { at: [0.34, -0.4, 0.07], rot: Z }); put(plate(starShape(0.12, 0.06, 0.25), 0.03, 0.01), C.gold, { at: [0.34, -0.4, 0.13] }); return [g, { yaw: 0.3, pitch: 0.12, roll: -0.08 }]; },
    clipboard() { const [g, put] = kit(); put(box(1.3, 1.7, 0.12, 0.1), C.wood, { rough: 0.6 }); put(box(1.06, 1.36, 0.06, 0.03), 0xf4f8ff, { at: [0, -0.06, 0.07], rough: 0.8, env: 0.3 }); put(box(0.6, 0.24, 0.16, 0.07), C.steelDark, { at: [0, 0.74, 0.08], metal: 0.4 }); put(ring(0.11, 0.045), C.steel, { at: [0, 0.92, 0.08], metal: 0.4 }); for (const y of [0.34, -0.06, -0.46]) { put(plate(tick, 0.03, 0.02), C.green, { at: [-0.32, y, 0.12], size: 0.22 }); put(box(0.52, 0.09, 0.03, 0.014), 0x8ea6c9, { at: [0.16, y, 0.11] }); } return [g, { yaw: 0.3, pitch: 0.1, roll: -0.06 }]; },
    thermometer() { const [g, put] = kit(), o = inside(g, { rot: [0, 0, -0.35] }); put(cyl(0.2, 0.2, 1.5), 0xf4f8ff, { in: o, at: [0, 0.24, 0], rough: 0.12, env: 0.6 }); put(ball(0.2), 0xf4f8ff, { in: o, at: [0, 0.99, 0], rough: 0.12, env: 0.6 }); put(ball(0.4, 48), C.red, { in: o, at: [0, -0.68, 0], rough: 0.12 }); put(cyl(0.09, 0.09, 0.9), C.red, { in: o, at: [0, -0.05, 0.14] }); for (const y of [0.1, 0.36, 0.62, 0.88]) put(box(0.16, 0.05, 0.05, 0.02), C.ink, { in: o, at: [0.11, y, 0.19], rot: [0, 0.4, 0] }); return [g, { yaw: 0.15, pitch: 0.1 }]; },
    sun() { const [g, put] = kit(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; put(cone(0.2, 0.44, 24), C.orange, { at: [Math.cos(a), Math.sin(a), 0], rot: [0, 0, a - Math.PI / 2] }); } put(ball(0.74, 56), 0xffcf33, { rough: 0.3 }); for (const s of [-1, 1]) { put(ball(0.075, 20), C.ink, { at: [s * 0.24, 0.1, 0.69], size: [0.9, 1.3, 0.6] }); put(ball(0.12), 0xff9a4a, { at: [s * 0.42, -0.12, 0.58], size: [1, 0.7, 0.5] }); } put(tube([[-0.19, -0.13, 0.7], [0, -0.24, 0.71], [0.19, -0.13, 0.7]], 0.036), C.ink); return [g, { yaw: 0.15, pitch: 0.05 }]; },
    bed() { const [g, put] = kit(); put(box(0.95, 0.2, 1.9, 0.06), C.wood, { at: [0, -0.4, 0] }); for (const [z, h] of [[-0.95, 1.1], [0.95, 0.66]]) put(box(1.08, h, 0.14, 0.06), C.woodDark, { at: [0, -0.62 + h / 2, z] }); put(box(0.92, 0.3, 1.74, 0.12), 0xf4f8ff, { at: [0, -0.2, 0], env: 0.4, rough: 0.8 }); put(box(0.98, 0.34, 1.12, 0.14), 0x2f86e0, { at: [0, -0.15, 0.32], rough: 0.8 }); put(box(1.0, 0.36, 0.24, 0.1), 0x8cc6ff, { at: [0, -0.14, -0.24], rough: 0.8 }); put(box(0.66, 0.24, 0.4, 0.12), 0xffffff, { at: [0, 0.04, -0.62], rot: [0.25, 0, 0], env: 0.3, rough: 0.8 }); return [g, { yaw: 0.85, pitch: 0.42 }]; },
    hourglass() { const [g, put] = kit(); for (const s of [-1, 1]) { put(cyl(0.7, 0.7, 0.18), C.wood, { at: [0, s * 0.94, 0], rough: 0.5 }); put(cyl(0.6, 0.6, 0.08), C.gold, { at: [0, s * 0.82, 0] }); } put(turned([[0, -0.78], [0.5, -0.76], [0.52, -0.5], [0.12, 0], [0.52, 0.5], [0.5, 0.76], [0, 0.78]], true), 0xc8ecff, { rough: 0.08, env: 1.1 }); put(turned([[0, -0.78], [0.53, -0.76], [0.54, -0.52], [0.36, -0.3], [0, -0.22]], true), 0xffb83a, { rough: 0.7 }); put(turned([[0, 0.06], [0.17, 0.08], [0.42, 0.34], [0, 0.36]]), 0xffb83a, { rough: 0.7 }); for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.4; put(cyl(0.05, 0.05, 1.8), C.woodDark, { at: [Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62] }); } return [g, { yaw: 0.2, pitch: 0.12, roll: -0.12 }]; },
    lock() { const [g, put] = kit(); put(tube([[-0.42, 0, 0], [-0.42, 0.5, 0], [-0.28, 0.86, 0], [0, 0.98, 0], [0.28, 0.86, 0], [0.42, 0.5, 0], [0.42, 0, 0]], 0.13), C.steel, { metal: 0.45, rough: 0.2, env: 1.1 }); put(box(1.4, 1.1, 0.6, 0.2), C.gold, { at: [0, -0.38, 0], metal: 0.2, rough: 0.25 }); put(cyl(0.17, 0.17, 0.08), C.ink, { at: [0, -0.28, 0.31], rot: Z }); put(plate(poly([[-0.07, 0], [0.07, 0], [0.12, -0.42], [-0.12, -0.42]]), 0.06, 0.01), C.ink, { at: [0, -0.3, 0.31] }); return [g, { yaw: 0.35, pitch: 0.14 }]; },
    check() { const [g, put] = kit(); put(cyl(0.98, 0.98, 0.22, 64), C.green, { rot: Z, rough: 0.3 }); put(ring(0.94, 0.09), 0x2a9a34, { at: [0, 0, 0.06] }); put(plate(tick, 0.12, 0.06), 0xffffff, { at: [-0.02, -0.04, 0.16], env: 0.5 }); return [g, { yaw: 0.22, pitch: 0.1 }]; },
    todo() { const [g, put] = kit(); put(cyl(0.98, 0.98, 0.2, 64), 0xa9bbd4, { rot: Z, rough: 0.5 }); put(cyl(0.76, 0.76, 0.26, 64), 0x8198bb, { rot: Z, rough: 0.6 }); return [g, { yaw: 0.22, pitch: 0.1, ink: '#56678c' }]; },
    alert() { const [g, put] = kit(); put(ball(1, 64), C.red, { size: [1, 1, 0.3], rough: 0.22 }); put(plate(poly([[-0.17, 0.6], [0.17, 0.6], [0.1, -0.16], [-0.1, -0.16]]), 0.1, 0.05), 0xffffff, { at: [0, 0, 0.32], env: 0.5 }); put(ball(0.17), 0xffffff, { at: [0, -0.46, 0.32], size: [1, 1, 0.6], env: 0.5 }); return [g, { yaw: 0.2, pitch: 0.08 }]; },
    warning() { const [g, put] = kit(), tri = k => s => { const p = [[0, 0.95 * k], [0.98 * k, -0.72 * k], [-0.98 * k, -0.72 * k]], q = 0.14; p.forEach(([x, y], i) => { const [a, b] = p[(i + 2) % 3], [c, d] = p[(i + 1) % 3], P = [x + (a - x) * q, y + (b - y) * q]; i ? s.lineTo(...P) : s.moveTo(...P); s.quadraticCurveTo(x, y, x + (c - x) * q, y + (d - y) * q); }); s.closePath(); }; put(plate(tri(1.1), 0.16, 0.05), C.ink); put(plate(tri(0.92), 0.26, 0.04), C.gold, { at: [0, -0.02, 0.02] }); put(plate(poly([[-0.12, 0.34], [0.12, 0.34], [0.07, -0.2], [-0.07, -0.2]]), 0.06, 0.03), C.ink, { at: [0, 0, 0.2] }); put(ball(0.12), C.ink, { at: [0, -0.42, 0.2], size: [1, 1, 0.5] }); return [g, { yaw: 0.2, pitch: 0.08 }]; },
    gem() { const [g, put] = kit(); const top = new T.CylinderGeometry(0.56, 0.98, 0.42, 8), low = new T.CylinderGeometry(0.98, 0.02, 1.06, 8); put(top, 0x8fe6ff, { at: [0, 0.42, 0], flat: true, rough: 0.08, env: 1.4 }); put(low, 0x35b4f2, { at: [0, -0.32, 0], flat: true, rough: 0.08, env: 1.4 }); return [g, { yaw: 0.2, pitch: 0.3 }]; },
    glint() { const [g, put] = kit(), spark = k => s => { for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + Math.PI / 2, b = a + TAU / 4, P = [Math.cos(a) * k, Math.sin(a) * k], Q = [Math.cos(b) * k, Math.sin(b) * k]; if (!i) s.moveTo(...P); s.quadraticCurveTo((P[0] + Q[0]) * 0.13, (P[1] + Q[1]) * 0.13, ...Q); } }; put(plate(spark(1), 0.14, 0.07), 0xffd23a, { glow: 0x5a3800 }); put(plate(spark(0.46), 0.1, 0.05), 0xfff0a0, { at: [0.76, 0.66, 0], glow: 0x4a3000 }); put(plate(spark(0.36), 0.1, 0.05), 0xfff0a0, { at: [-0.74, -0.62, 0], glow: 0x4a3000 }); return [g, { yaw: 0.2, pitch: 0.08 }]; },
    truce() { const [g, put] = kit(); put(rod(V(-0.72, -1, 0), V(-0.72, 1.02, 0), 0.075), C.wood); put(ball(0.13), C.gold, { at: [-0.72, 1.08, 0] }); const f = box(1.5, 0.98, 0.06, 0.02), h = new T.BoxGeometry(1.5, 0.98, 0.06, 40, 1, 1), p = h.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.sin((p.getX(i) + 0.75) * 4) * 0.12); h.computeVertexNormals(); f.dispose(); put(h, 0xf2f7ff, { at: [0.08, 0.42, 0], rough: 0.8, env: 0.4 }); put(ring(0.24, 0.05), C.green, { at: [0.06, 0.42, 0.14] }); return [g, { yaw: 0.25, pitch: 0.1 }]; },
    close() { const [g, put] = kit(); for (const s of [-1, 1]) put(box(0.44, 2.1, 0.4, 0.16), C.red, { rot: [0, 0, s * Math.PI / 4], at: [0, 0, s * 0.01], rough: 0.28 }); return [g, { yaw: 0.2, pitch: 0.1 }]; },
    mountain() { const [g, put] = kit(); drift(put, 1.2, -0.76); for (const [x, z, s, h] of [[0.5, -0.2, 0.78, 1.2], [-0.24, 0.1, 0.98, 1.72]]) { put(cone(s, h, 6), 0x5f7fbe, { at: [x, -0.74 + h / 2, z], flat: true, rough: 0.7 }); put(cone(s * 0.46, h * 0.46, 6), C.snow, { at: [x, -0.74 + h * 0.79, z], flat: true, rough: 0.9 }); } return [g, { yaw: 0.35, pitch: 0.12 }]; },
  };
  window.CityModels = M;
})();
