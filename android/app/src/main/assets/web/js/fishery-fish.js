/* Emberhold Fishery — the fish. Seven bodies (one per size class), a palette and
   a skin drawing for every one of the 42 kinds, and the crests of the big ones.
   Used by the 3D view and by tools/render-icons.mjs for the portraits in the fish book. */
(function (root) {
  'use strict';
  const G = root.EmberholdGfx, T = root.THREE;
  if (!G || !T) return;
  const M = G.models, TAU = Math.PI * 2;
  const smooth = G.smooth, lerp = (a, b, t) => a + (b - a) * t;
  const KINDS = ['char', 'trout', 'tuna', 'jaw', 'leviathan', 'whale', 'abyss'];
  const X0 = -0.36, LEN = 0.86;                 // the body spans x -0.36 … 0.5, the tail reaches about -0.5
  const BODY = 1, FIN = 2, GLOW = 3;            // what a vertex belongs to (0: plain colour, never tinted)

  // ---------------------------------------------------------------- colours
  // [back, belly, markings, fins] for every lake, in the order of KINDS
  const PALETTE = [
    [[0x3a86bd, 0xffb089, 0xffe3ea, 0xff7d4f], [0x7ba843, 0xfff2cc, 0x2d4c26, 0xe39a3c], [0x2a62d6, 0xeef6ff, 0x133682, 0xffc935], [0x8457e0, 0xefe3ff, 0x44238f, 0xff6aa8],
      [0xf05f36, 0xffe3b4, 0x94210f, 0xffae2a], [0x2bafa4, 0xecfff9, 0x137370, 0x23938f], [0x74277f, 0xffb3da, 0xff4bb0, 0x4a1c74]],
    [[0xf78ca8, 0xfff3f5, 0xffffff, 0xff5c84], [0xff9583, 0xfff5e8, 0xd23f64, 0xf9606f], [0xe6427a, 0xffe6ee, 0x861748, 0xffb066], [0xb02c5a, 0xffd5dc, 0x5e0d37, 0x5b9a48],
      [0xd62e66, 0xffdccd, 0xffa6c4, 0xff78a3], [0x9a5689, 0xfbe1ee, 0xf0a6cb, 0x7a3a6c], [0xc01b4a, 0xffdcc0, 0xffc24e, 0x760d36]],
    [[0x7eb449, 0xf8fcd6, 0x3a6726, 0xea8f38], [0x2bac76, 0xecfff3, 0x0c664d, 0xffd156], [0x27785a, 0xe2f7dc, 0x103a34, 0x9ed647], [0x58902c, 0xecf5b6, 0x294d13, 0xd9553f],
      [0x47785a, 0xdeebbf, 0x95d66e, 0x295847], [0x32a48e, 0xe6fff5, 0xa8f0cb, 0x20766d], [0x546938, 0xd4dba6, 0x9ccc4b, 0x3a4928]],
    [[0xa078f2, 0xf8f2ff, 0xffffff, 0xff99de], [0x7b3aa6, 0xffe3f8, 0xffb6ee, 0xbf55d8], [0x373ca0, 0xdee2ff, 0xc4d5ff, 0x7c68ff], [0x582b90, 0xe9cfff, 0xff74d8, 0x331d69],
      [0x6b78da, 0xf5f7ff, 0xffeaa0, 0x474bb4], [0x2c2770, 0xc0bbff, 0xfff2ae, 0x473ca0], [0x281450, 0x9f82ff, 0x86eeff, 0x582db2]],
    [[0xe89a41, 0xfff8e0, 0x9a4f16, 0xff7a2a], [0xc97a2e, 0xfff0c8, 0x71340d, 0xf2b13a], [0xee6427, 0xfff2d4, 0x9c290d, 0xffcf54], [0xc37435, 0xffe9be, 0x683010, 0xe04f27],
      [0xee8420, 0xfff4ca, 0xffe588, 0xc6401a], [0xee9a72, 0xfff5e6, 0xffdca6, 0xcc6a53], [0xb43216, 0xffdc90, 0xffd23c, 0x781b0e]],
    [[0x7891a8, 0xf4f9fc, 0x394e63, 0x49b1da], [0x4b7d9f, 0xe9f4fa, 0xb4e6ff, 0x839fb2], [0x2c4866, 0xdfebf5, 0x7dd5ff, 0x1b3046], [0x43516b, 0xd3dcea, 0xffe354, 0x293448],
      [0x688da6, 0xf2faff, 0xffffff, 0x3a698a], [0x374e68, 0xcedeea, 0xa5cbe3, 0x293b51], [0x1c283d, 0xa6bdd4, 0xffe354, 0x32507c]],
  ];
  const GOLD = [0xf79a0c, 0xffe07a, 0xc85e00, 0xffb01e];
  const COOKED = { back: 0xc84a1c, side: 0xf49b30, belly: 0xffd57a, fin: 0xbc401a };

  // ---------------------------------------------------------------- bodies
  // Profiles from the tail root (0) to the snout (1), in body lengths: height above and below the spine, half width.
  const SHAPE = {
    char: {
      top: [[0, 0.024], [0.06, 0.03], [0.25, 0.066], [0.5, 0.104], [0.68, 0.11], [0.82, 0.098], [0.92, 0.07], [0.98, 0.034], [1, 0.01]],
      bot: [[0, 0.024], [0.06, 0.03], [0.25, 0.064], [0.5, 0.106], [0.68, 0.106], [0.82, 0.084], [0.92, 0.058], [0.98, 0.03], [1, 0.01]],
      w: [[0, 0.013], [0.06, 0.018], [0.25, 0.048], [0.5, 0.078], [0.68, 0.088], [0.82, 0.08], [0.92, 0.058], [0.98, 0.028], [1, 0.01]],
      eye: { t: 0.875, up: 0.42, r: 0.034 },
    },
    trout: {
      top: [[0, 0.032], [0.06, 0.038], [0.25, 0.092], [0.45, 0.146], [0.6, 0.152], [0.75, 0.126], [0.88, 0.084], [0.96, 0.046], [1, 0.012]],
      bot: [[0, 0.032], [0.06, 0.038], [0.25, 0.088], [0.45, 0.138], [0.6, 0.136], [0.75, 0.106], [0.88, 0.076], [0.96, 0.048], [1, 0.012]],
      w: [[0, 0.015], [0.06, 0.021], [0.25, 0.062], [0.45, 0.094], [0.6, 0.1], [0.75, 0.092], [0.88, 0.068], [0.96, 0.04], [1, 0.012]],
      eye: { t: 0.865, up: 0.42, r: 0.03 },
    },
    tuna: {
      top: [[0, 0.013], [0.05, 0.018], [0.2, 0.072], [0.4, 0.138], [0.58, 0.16], [0.75, 0.144], [0.88, 0.1], [0.96, 0.052], [1, 0.01]],
      bot: [[0, 0.013], [0.05, 0.018], [0.2, 0.07], [0.4, 0.132], [0.58, 0.152], [0.75, 0.13], [0.88, 0.088], [0.96, 0.046], [1, 0.01]],
      w: [[0, 0.034], [0.05, 0.03], [0.2, 0.056], [0.4, 0.104], [0.58, 0.124], [0.75, 0.114], [0.88, 0.08], [0.96, 0.04], [1, 0.01]],
      eye: { t: 0.865, up: 0.28, r: 0.029 },
    },
    jaw: {
      top: [[0, 0.022], [0.08, 0.028], [0.25, 0.064], [0.45, 0.11], [0.62, 0.146], [0.76, 0.156], [0.88, 0.128], [0.96, 0.084], [1, 0.044]],
      bot: [[0, 0.022], [0.08, 0.028], [0.25, 0.064], [0.45, 0.112], [0.6, 0.134], [0.68, 0.12], [0.735, 0.034], [0.85, 0.012], [1, 0.012]],
      w: [[0, 0.013], [0.08, 0.018], [0.25, 0.05], [0.45, 0.092], [0.62, 0.124], [0.76, 0.132], [0.88, 0.118], [0.96, 0.088], [1, 0.05]],
      eye: { t: 0.845, up: 0.6, r: 0.036, lid: -0.42 },
      jaw: { t: 0.66, to: 1.05, deep: 0.082, open: 0.3, teeth: 7, tooth: 0.052 },
    },
    leviathan: {
      top: [[0, 0.012], [0.1, 0.032], [0.3, 0.062], [0.5, 0.08], [0.66, 0.078], [0.76, 0.068], [0.86, 0.092], [0.93, 0.074], [0.98, 0.042], [1, 0.02]],
      bot: [[0, 0.012], [0.1, 0.032], [0.3, 0.062], [0.5, 0.08], [0.66, 0.078], [0.78, 0.068], [0.835, 0.056], [0.87, 0.016], [1, 0.008]],
      w: [[0, 0.01], [0.1, 0.026], [0.3, 0.054], [0.5, 0.07], [0.66, 0.068], [0.76, 0.06], [0.86, 0.082], [0.93, 0.066], [0.98, 0.044], [1, 0.024]],
      wave: 0.07, eye: { t: 0.895, up: 0.62, r: 0.027, lid: -0.45 },
      jaw: { t: 0.82, to: 1.01, deep: 0.042, open: 0.26, teeth: 5, tooth: 0.026 },
    },
    whale: {
      top: [[0, 0.02], [0.08, 0.03], [0.25, 0.072], [0.45, 0.12], [0.65, 0.152], [0.82, 0.158], [0.93, 0.134], [0.985, 0.082], [1, 0.034]],
      bot: [[0, 0.02], [0.08, 0.03], [0.25, 0.062], [0.45, 0.112], [0.65, 0.148], [0.82, 0.148], [0.93, 0.114], [0.985, 0.07], [1, 0.034]],
      w: [[0, 0.022], [0.08, 0.03], [0.25, 0.068], [0.45, 0.108], [0.65, 0.134], [0.82, 0.138], [0.93, 0.118], [0.985, 0.072], [1, 0.03]],
      eye: { t: 0.83, up: -0.02, r: 0.024, lid: -0.75 },
    },
    abyss: {
      top: [[0, 0.024], [0.08, 0.034], [0.22, 0.078], [0.4, 0.142], [0.58, 0.17], [0.74, 0.168], [0.88, 0.134], [0.96, 0.092], [1, 0.05]],
      bot: [[0, 0.024], [0.08, 0.034], [0.22, 0.076], [0.4, 0.134], [0.54, 0.15], [0.63, 0.13], [0.69, 0.03], [0.82, 0.004], [1, 0.012]],
      w: [[0, 0.014], [0.08, 0.022], [0.22, 0.06], [0.4, 0.108], [0.58, 0.134], [0.74, 0.138], [0.88, 0.122], [0.96, 0.096], [1, 0.062]],
      eye: { t: 0.83, up: 0.6, r: 0.036, lid: -0.42, glow: true },
      jaw: { t: 0.61, to: 1.04, deep: 0.1, open: 0.3, teeth: 9, tooth: 0.07 },
    },
  };
  /** The point on the skin of a body: t along it, a around it (0: the side, up to the back, down to the belly). */
  function skinAt(sp, t, a, side, out) {
    const sy = Math.sin(a), k = out || 1, bend = sp.wave ? 1 - smooth(0.62, 0.9, t) : 0;
    const y = (sy >= 0 ? G.hermite(sp.top, t) : G.hermite(sp.bot, t)) * sy * k + (sp.wave ? Math.sin(t * 9.4 + 0.6) * sp.wave * 0.62 * bend : 0);
    const z = side * G.hermite(sp.w, t) * Math.cos(a) * k + (sp.wave ? Math.sin(t * 9.4) * sp.wave * bend * (0.4 + 0.6 * t) : 0);
    return [X0 + LEN * t, y, z];
  }

  // ---------------------------------------------------------------- pieces
  const _m = new T.Matrix4(), _p = new T.Vector3(), _q = new T.Quaternion(), _e = new T.Euler(), _s = new T.Vector3();
  /** Give any geometry a colour (raw and cooked) and a place. */
  function piece(geo, hex, o) {
    o = o || {};
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (o.flat) g.computeVertexNormals();
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0, o.order || 'XYZ'); _q.setFromEuler(_e);
    if (o.q) _q.copy(o.q);
    _p.set(...(o.at || [0, 0, 0])); _s.set(...(o.size || [o.s || 1, o.s || 1, o.s || 1]));
    g.applyMatrix4(_m.compose(_p, _q, _s));
    const n = g.attributes.position.count, a = G.lin(hex), b = G.lin(o.cooked === undefined ? hex : o.cooked);
    const col = new Float32Array(n * 3), colB = new Float32Array(n * 3), skin = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { col.set(a, i * 3); colB.set(b, i * 3); skin.set([0.999, 0.999, o.belly || 0.7, o.kind || 0], i * 4); }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setAttribute('colorB', new T.BufferAttribute(colB, 3)); g.setAttribute('aSkin', new T.BufferAttribute(skin, 4));
    return g;
  }
  function join(parts) {
    const out = new T.BufferGeometry(), list = parts.map(g => (g.index ? g.toNonIndexed() : g));
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['colorB', 3], ['aSkin', 4]]) {
      const data = new Float32Array(list.reduce((n, g) => n + g.attributes.position.count, 0) * size);
      let o = 0; for (const g of list) { data.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new T.BufferAttribute(data, size));
    }
    out.computeBoundingSphere(); out.computeBoundingBox();
    return out;
  }
  /** A closed grid of points → geometry; `at(i, j)` returns {p, col, colB, skin}. */
  function grid(ni, nj, at, wrap) {
    const pos = [], col = [], colB = [], skin = [], idx = [], row = wrap ? nj : nj + 1;
    for (let i = 0; i <= ni; i++) for (let j = 0; j < row; j++) { const v = at(i, j); pos.push(...v.p); col.push(...v.col); colB.push(...v.colB); skin.push(...v.skin); }
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
      const a = i * row + j, b = i * row + (j + 1) % row, c = a + row, d = b + row;
      idx.push(a, c, b, b, c, d);
    }
    const g = new T.BufferGeometry();
    for (const [name, data, size] of [['position', pos, 3], ['color', col, 3], ['colorB', colB, 3], ['aSkin', skin, 4]]) g.setAttribute(name, new T.Float32BufferAttribute(data, size));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  const cookedAt = v => { const a = G.lin(COOKED.belly), b = G.lin(COOKED.side), c = G.lin(COOKED.back); return v < 0.5 ? G.mix(a, b, smooth(0, 0.5, v)) : G.mix(b, c, smooth(0.5, 0.95, v)); };
  const MOUTH = G.lin(0x7c1330), THROAT = G.lin(0x3a0618);

  function bodyGeo(kind, fine) {
    const sp = SHAPE[kind], rings = fine ? 110 : 54, segs = fine ? 44 : 20, hinge = sp.jaw ? sp.jaw.t : 9;
    return grid(rings, segs, (i, j) => {
      const t = 1 - Math.pow(1 - i / rings, 1.35), th = j / segs * TAU, a = Math.asin(Math.sin(th)), side = Math.cos(th) >= 0 ? 1 : -1, v = a / Math.PI + 0.5;
      const p = skinAt(sp, t, a, side, t > 0.965 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.965) / 0.035, 2))) : 1);      // rounded off at the snout
      const inMouth = t > hinge + 0.03 && v < 0.3;
      const roast = 0.86 + 0.14 * Math.sin(t * 60);                                     // grill marks once it is cooked
      return { p, col: inMouth ? G.mix(THROAT, MOUTH, smooth(hinge, 1, t)) : [1, 1, 1], colB: inMouth ? THROAT : cookedAt(v).map(c => c * roast), skin: [t, v, v, inMouth ? 0 : BODY] };
    }, true);
  }
  /** The lower jaw: a boat that hinges open, dark red inside, with its teeth. */
  function lowerJaw(sp, parts, fine) {
    const J = sp.jaw, x0 = X0 + LEN * J.t, x1 = X0 + LEN * J.to, n = fine ? 26 : 14, segs = fine ? 28 : 14, w0 = G.hermite(sp.w, J.t) * 0.97;
    const deep = [[0, 0.92], [0.25, 1], [0.7, 0.8], [0.92, 0.56], [1, 0.3]], wide = [[0, 1], [0.35, 0.98], [0.75, 0.84], [0.93, 0.58], [1, 0.28]];
    const turn = (x, y) => { const c = Math.cos(-J.open), s = Math.sin(-J.open); return [x0 + (x - x0) * c - y * s, (x - x0) * s + y * c - 0.012]; };
    const g = grid(n, segs, (i, j) => {
      const u = i / n, th = j / segs * TAU, sy = Math.sin(th), d = J.deep * G.hermite(deep, u), w = w0 * G.hermite(wide, u), inside = sy > 0.02;
      const [x, y] = turn(lerp(x0, x1, u), sy > 0 ? -0.3 * d * sy * (1 - u) : d * sy);
      const v = 0.42 + 0.4 * Math.min(0, sy);
      return { p: [x, y, w * Math.cos(th)], col: inside ? MOUTH : [1, 1, 1], colB: inside ? THROAT : cookedAt(v), skin: [0.93, 0.03, v, inside ? 0 : BODY] };
    }, true);
    parts.push(g);
    const cone = new T.ConeGeometry(0.24, 1, fine ? 10 : 5), ivory = 0xfffbe9;
    for (const side of [1, -1]) for (let i = 0; i < J.teeth; i++) {
      const u = 0.36 + 0.6 * (i + 0.5) / J.teeth, big = J.tooth * (0.62 + 0.55 * Math.abs(Math.sin(i * 2.1 + 0.6)));
      const [x, y] = turn(lerp(x0, x1, u), big * 0.36);
      parts.push(piece(cone, ivory, { cooked: 0xffeec2, at: [x, y, side * w0 * G.hermite(wide, u) * 0.86], size: [big * 0.8, big, big * 0.8], rx: side * 0.16, rz: -J.open - 0.1 }));
      const t = J.t + 0.1 + (0.975 - J.t - 0.1) * (i + 0.5) / J.teeth, low = -G.hermite(sp.bot, t) * 0.9;
      parts.push(piece(cone, ivory, { cooked: 0xffeec2, at: [X0 + LEN * t, low - big * 0.36, side * G.hermite(sp.w, t) * 0.8], size: [big * 0.8, big, big * 0.8], rx: Math.PI + side * 0.12, rz: 0.12 }));
    }
    const tongue = turn(lerp(x0, x1, 0.52), 0.008);
    parts.push(piece(new T.SphereGeometry(1, fine ? 20 : 10, fine ? 14 : 6), 0xf2607a, { cooked: 0x9c2f1c, at: [tongue[0], tongue[1], 0], size: [0.1, J.deep * 0.26, w0 * 0.46], rz: -J.open }));
  }
  /** A webbed fin: `base(a)` and `tip(a)` give its two edges, rays run between them and the web dips between the rays. */
  function fin(base, tip, o) {
    o = Object.assign({ rays: 7, dip: 0.12, thick: 0.007, n: [0, 0, 1], sweep: [0, 0, 0] }, o);
    const na = o.rays * (o.fine ? 6 : 2), nb = o.fine ? 10 : 3, cooked = G.lin(COOKED.fin), done = [];
    for (const side of [1, -1]) {
      done.push(grid(na, nb, (i, j) => {
        const a = i / na, b = j / nb, P = base(a), Q = tip(a), wave = Math.abs(Math.sin(a * o.rays * Math.PI)), reach = b * (1 - o.dip * wave);
        const th = side * o.thick * (1 - 0.75 * b) * (1.25 - 0.6 * wave);
        const p = [0, 1, 2].map(k => lerp(P[k], Q[k], reach) + o.sweep[k] * b * b + o.n[k] * th);
        const dark = 0.8 + 0.2 * b;
        return { p: side > 0 ? p : p, col: [dark, dark, dark], colB: cooked.map(c => c * (0.75 + 0.5 * b)), skin: [a * o.rays, b, 0.5, FIN] };
      }));
    }
    const back = done[1], ix = back.index.array; for (let i = 0; i < ix.length; i += 3) { const k = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = k; }
    back.computeVertexNormals();
    return done;
  }
  /** A fin along the back or the belly, from t0 to t1, `h(a)` high. */
  function ridge(sp, t0, t1, h, o) {
    const dir = o && o.under ? -1 : 1, at = a => { const p = skinAt(sp, lerp(t0, t1, a), dir * Math.PI / 2, 1, 0.94); return p; };
    return fin(at, a => { const p = at(a); return [p[0], p[1] + dir * h(a), p[2]]; }, o);
  }
  function eyes(sp, parts, fine) {
    const E = sp.eye, ball = new T.SphereGeometry(1, fine ? 32 : 12, fine ? 24 : 9), lid = new T.SphereGeometry(1, fine ? 32 : 12, fine ? 16 : 6, 0, TAU, 0, Math.PI * 0.5);
    for (const side of [1, -1]) {
      const c = skinAt(sp, E.t, E.up, side, 0.9), look = new T.Vector3(0.34, 0.16 + E.up * 0.5, side).normalize(), r = E.r;
      const put = (d, k, hex, o) => parts.push(piece(ball, hex, Object.assign({ at: [c[0] + look.x * r * d, c[1] + look.y * r * d, c[2] + look.z * r * d], s: r * k }, o)));
      put(0, 1.16, 0x1b2438, { cooked: 0x4a1a0c });                                               // dark socket rim
      put(0.24, 1, E.glow ? 0xffe86a : 0xffffff, { cooked: 0xfff0d2, kind: E.glow ? GLOW : 0 });
      put(0.62, 0.68, E.glow ? 0xff9a1c : 0x2a5fae, { cooked: 0xe8d8b8, kind: E.glow ? GLOW : 0 });
      put(0.84, 0.5, 0x0f1626, { cooked: 0xd9c49c });
      parts.push(piece(ball, 0xffffff, { at: [c[0] + look.x * r * 1.28 + r * 0.2, c[1] + look.y * r * 1.28 + r * 0.26, c[2] + look.z * r * 1.24], s: r * 0.17 }));
      if (E.lid === undefined) continue;                                                          // a heavy lid, lower at the front: a cross look
      const over = new T.Vector3(0.62, 1, 0).projectOnPlane(look).normalize().addScaledVector(look, E.lid).normalize();
      parts.push(piece(lid, 0xe6e6e6, { cooked: COOKED.back, kind: BODY, belly: 0.9, at: [c[0] + look.x * r * 0.2, c[1] + look.y * r * 0.2, c[2] + look.z * r * 0.2], s: r * 1.24, q: new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), over) }));
    }
  }

  // ---------------------------------------------------------------- crests: what the big fish of a lake wear
  const leaf = (() => { const s = new T.SphereGeometry(1, 10, 8); s.translate(0, 1, 0); return s; })();
  const CREST = [
    // Ember Lake: shards of ice
    (parts, at, h, lean, turn) => parts.push(piece(new T.ConeGeometry(0.3, 1, 5), 0x8ed8fb, { cooked: 0xd9ecf5, flat: true, at: up(at, h * 0.42, lean), size: [h, h, h], rz: lean, rx: turn })),
    // Rose Lake: a rose in bloom
    (parts, at, h, lean, turn) => {
      const c = up(at, h * 0.22, lean);
      for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 6 - ring; i++) {
        const a = i / (6 - ring) * TAU + ring * 0.5 + turn;
        parts.push(piece(leaf, ring ? 0xff8fb2 : 0xf04f82, { cooked: 0x8c2c18, order: 'YXZ', at: c, ry: a, rx: ring ? 0.5 : 1.05, size: [h * (0.2 - ring * 0.05), h * (0.3 - ring * 0.05), h * 0.06] }));
      }
      parts.push(piece(new T.SphereGeometry(1, 10, 8), 0xffd45c, { cooked: 0xa8561c, at: [c[0], c[1] + h * 0.12, c[2]], s: h * 0.1 }));
    },
    // Jade Lake: moss and a mushroom
    (parts, at, h, lean, turn) => {
      const s = new T.SphereGeometry(1, 9, 7);
      for (let i = 0; i < 5; i++) { const a = i * 2.4 + turn * 3; parts.push(piece(s, [0x8fd14a, 0x6fb53a, 0xa9e35e][i % 3], { cooked: 0x5c4a18, at: [at[0] + Math.cos(a) * h * 0.2, at[1] + h * (0.04 + 0.05 * (i % 3)), at[2] + Math.sin(a) * h * 0.2], s: h * (0.2 - 0.02 * i) })); }
      parts.push(piece(new T.CylinderGeometry(0.07, 0.1, 0.5, 8), 0xfff2d8, { cooked: 0xd9a867, at: [at[0], at[1] + h * 0.3, at[2]], s: h, rz: lean * 0.4 }));
      const cap = new T.SphereGeometry(1, 14, 8, 0, TAU, 0, Math.PI * 0.55), top = [at[0] - lean * h * 0.18, at[1] + h * 0.46, at[2]];
      parts.push(piece(cap, 0xff6a4d, { cooked: 0x7d2812, at: top, size: [h * 0.27, h * 0.24, h * 0.27], rz: lean * 0.4 }));
      for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.3; parts.push(piece(s, 0xfff6e4, { cooked: 0xe8bf85, at: [top[0] + Math.cos(a) * h * 0.17, top[1] + h * 0.16, top[2] + Math.sin(a) * h * 0.17], s: h * 0.045 })); }
    },
    // Violet Lake: a crescent moon
    (parts, at, h, lean, turn) => {
      const s = new T.Shape(); s.absarc(0, 0, 0.5, -0.5 * Math.PI - 1.15, 0.5 * Math.PI - 0.35, false); s.absarc(-0.17, 0.12, 0.42, 0.5 * Math.PI - 0.45, -0.5 * Math.PI - 0.75, true);
      const g = new T.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 18 }); g.translate(0, 0, -0.06);
      parts.push(piece(g, 0xffeaa2, { cooked: 0xb8781f, kind: GLOW, at: up(at, h * 0.44, lean), s: h * 0.86, rz: lean + 0.55, ry: turn }));
    },
    // Honey Lake: rays of the sun
    (parts, at, h, lean, turn) => {
      const s = new T.Shape(); s.moveTo(-0.2, 0); s.quadraticCurveTo(-0.26, 0.42, 0.06, 1); s.quadraticCurveTo(0.02, 0.6, 0.2, 0); s.closePath();
      const g = new T.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 10 }); g.translate(0, 0, -0.06);
      parts.push(piece(g, 0xffc22e, { cooked: 0xa84a14, at, s: h, rz: lean, rx: turn }));
      parts.push(piece(g, 0xff7b2b, { cooked: 0x7d2a10, at: [at[0] + h * 0.1, at[1], at[2]], size: [h * 0.7, h * 0.58, h * 1.25], rz: lean - 0.1, rx: turn }));
    },
    // Storm Lake: a bolt of lightning
    (parts, at, h, lean, turn) => {
      const s = new T.Shape(); [[-0.13, 0], [0.02, 0.4], [-0.16, 0.38], [0.06, 1], [0.24, 0.5], [0.07, 0.53], [0.15, 0.08]].forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p))); s.closePath();
      const g = new T.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.03, bevelSegments: 1 }); g.translate(0, 0, -0.05);
      parts.push(piece(g, 0xffe354, { cooked: 0xb87a1c, kind: GLOW, at, s: h, rz: lean, rx: turn }));
    },
  ];
  function up(p, d, lean) { return [p[0] - Math.sin(lean) * d, p[1] + Math.cos(lean) * d, p[2]]; }

  // ---------------------------------------------------------------- the seven fish
  const PARTS = {
    char(sp, add, o) {
      add(ridge(sp, 0.42, 0.64, a => 0.075 * Math.pow(Math.sin(Math.PI * Math.min(1, a * 0.62 + 0.36)), 0.8), { rays: 7, sweep: [-0.045, 0, 0], ...o }));
      add(ridge(sp, 0.14, 0.2, a => 0.034 * Math.sin(Math.PI * (0.25 + a * 0.6)), { rays: 2, sweep: [-0.03, 0, 0], ...o }));
      add(ridge(sp, 0.2, 0.34, a => 0.05 * (0.4 + 0.6 * a), { rays: 5, under: true, sweep: [-0.03, 0, 0], ...o }));
      tail(add, 0.14, 0.13, 0.62, 1.4, o); side(sp, add, 0.7, -0.5, 0.115, o); side(sp, add, 0.42, -1.0, 0.07, o);
    },
    trout(sp, add, o) {
      add(ridge(sp, 0.36, 0.68, a => 0.05 + 0.055 * Math.sin(Math.PI * a), { rays: 10, dip: 0.09, sweep: [-0.035, 0, 0], ...o }));
      add(ridge(sp, 0.13, 0.2, a => 0.036 * Math.sin(Math.PI * (0.25 + a * 0.6)), { rays: 2, sweep: [-0.03, 0, 0], ...o }));
      add(ridge(sp, 0.18, 0.34, a => 0.055 * (0.35 + 0.65 * a), { rays: 6, under: true, sweep: [-0.03, 0, 0], ...o }));
      tail(add, 0.15, 0.125, 0.24, 2, o); side(sp, add, 0.7, -0.55, 0.125, o); side(sp, add, 0.42, -1.05, 0.08, o);
      add([piece(new T.ConeGeometry(0.5, 1, 10), 0xf0f0f0, { kind: BODY, belly: 0.2, cooked: COOKED.belly, at: [0.482, -0.026, 0], size: [0.034, 0.05, 0.034], rz: -0.45 })]);     // hooked chin
    },
    tuna(sp, add, o) {
      add(ridge(sp, 0.56, 0.72, a => 0.1 * Math.pow(a, 0.7) * (1.15 - 0.3 * a), { rays: 6, dip: 0.08, sweep: [-0.07, 0, 0], ...o }));
      add(ridge(sp, 0.4, 0.5, a => 0.13 * Math.pow(a, 1.6), { rays: 3, dip: 0.02, sweep: [-0.09, 0, 0], ...o }));
      add(ridge(sp, 0.34, 0.44, a => 0.13 * Math.pow(a, 1.6), { rays: 3, dip: 0.02, under: true, sweep: [-0.09, 0, 0], ...o }));
      for (let i = 0; i < 6; i++) for (const under of [false, true]) add(ridge(sp, 0.07 + i * 0.043, 0.095 + i * 0.043, a => 0.03 * a, { rays: 1, dip: 0, under, sweep: [-0.022, 0, 0], ...o }));
      tail(add, 0.135, 0.225, 0.86, 1.05, o); side(sp, add, 0.68, -0.18, 0.15, o);
    },
    jaw(sp, add, o, water) {
      const n = 9, at = a => skinAt(sp, lerp(0.24, 0.72, a), Math.PI / 2, 1, 0.95), h = a => 0.055 + 0.085 * Math.sin(Math.PI * Math.pow(a, 0.8));
      add(ridge(sp, 0.24, 0.72, h, { rays: n, dip: 0.42, sweep: [-0.06, 0, 0], ...o }));
      for (let i = 0; i <= n; i++) { const a = i / n, p = at(a); add([piece(new T.ConeGeometry(0.0085, h(a) * 1.35, 6), 0xffffff, { kind: BODY, belly: 0.9, cooked: COOKED.fin, at: up(p, h(a) * 0.6, 0.42), rz: 0.42 })]); }
      add(ridge(sp, 0.16, 0.34, a => 0.05 + 0.03 * a, { rays: 5, dip: 0.3, under: true, sweep: [-0.045, 0, 0], ...o }));
      tail(add, 0.145, 0.17, 0.42, 1.5, Object.assign({}, o, { dip: 0.26 })); side(sp, add, 0.6, -0.5, 0.15, Object.assign({}, o, { dip: 0.28 }));
      const parts = []; for (let i = 0; i < 3; i++) for (const s of i ? [1, -1] : [1]) CREST[water](parts, skinAt(sp, 0.775 - i * 0.035, Math.PI / 2 - s * i * 0.42, s, 0.97), 0.105 - i * 0.012, 0.45, s * i * 0.42); add(parts);
    },
    leviathan(sp, add, o, water) {
      add(ridge(sp, 0.08, 0.8, a => 0.03 + 0.07 * Math.sin(Math.PI * Math.pow(a, 0.75)), { rays: 17, dip: 0.36, sweep: [-0.045, 0, 0], ...o }));
      add(ridge(sp, 0.06, 0.5, a => 0.028 + 0.02 * Math.sin(Math.PI * a), { rays: 10, dip: 0.3, under: true, sweep: [-0.03, 0, 0], ...o }));
      tail(add, 0.15, 0.12, -0.5, 1.4, o, [0, Math.sin(0.6) * sp.wave * 0.62, 0]);
      side(sp, add, 0.7, -0.35, 0.14, Object.assign({}, o, { dip: 0.24 }));
      for (const s of [1, -1]) {
        const p = skinAt(sp, 0.86, 0.95, s, 0.9), horn = new T.CatmullRomCurve3([[0, 0, 0], [-0.05, 0.04, s * 0.022], [-0.105, 0.052, s * 0.04], [-0.15, 0.09, s * 0.036]].map(q => new T.Vector3(p[0] + q[0], p[1] + q[1], p[2] + q[2])));
        add([taper(horn, 0.017, 0xfff0cf, 0xd9a867, o.fine)]);
        const q = skinAt(sp, 0.965, -0.1, s, 0.95), beard = new T.CatmullRomCurve3([[0, 0, 0], [0.015, -0.035, s * 0.035], [-0.03, -0.07, s * 0.06], [-0.09, -0.066, s * 0.075]].map(k => new T.Vector3(q[0] + k[0], q[1] + k[1], q[2] + k[2])));
        add([taper(beard, 0.0065, 0xffffff, COOKED.fin, o.fine, FIN)]);
      }
      const parts = []; for (let i = 0; i < 4; i++) CREST[water](parts, skinAt(sp, 0.7 - i * 0.145, Math.PI / 2, 1, 0.96), 0.09 - i * 0.008, 0.35, 0); add(parts);
    },
    whale(sp, add, o, water) {
      add(ridge(sp, 0.24, 0.36, a => 0.05 * Math.pow(a, 0.8), { rays: 3, dip: 0.02, sweep: [-0.04, 0, 0], thick: 0.012, ...o }));
      const root = a => [X0 + 0.012, 0, lerp(0.026, -0.026, a)];                                                   // flukes lie flat
      add(fin(root, a => { const s = 1 - 2 * a; return [X0 - 0.13 * (1 - 0.58 * (1 - Math.pow(Math.abs(s), 1.2))), 0.03 * Math.abs(s), 0.19 * s]; }, { rays: 8, dip: 0.03, thick: 0.011, n: [0, 1, 0], sweep: [-0.02, 0.02, 0], ...o }));
      side(sp, add, 0.66, -0.75, 0.2, Object.assign({}, o, { dip: 0.04, thick: 0.012 }));
      const parts = [], spots = [[0.62, 1.25, 1], [0.54, 0.95, -1], [0.76, 1.15, -1], [0.45, 1.3, 1], [0.7, 0.75, 1]];
      spots.forEach(([t, a, s], i) => { if (water) CREST[water](parts, skinAt(sp, t, a, s, 0.96), 0.085 - i * 0.008, 0.25, s * (Math.PI / 2 - a) * 0.8); });
      if (!water) for (let i = 0; i < 14; i++) {                                                                   // barnacles
        const p = skinAt(sp, 0.52 + 0.4 * ((i * 0.381) % 1), 0.55 + 0.8 * ((i * 0.618) % 1), i % 2 ? 1 : -1, 0.99);
        parts.push(piece(new T.TorusGeometry(0.62, 0.38, o.fine ? 10 : 5, o.fine ? 16 : 7), 0xf3fffb, { cooked: 0xe8b070, at: p, s: 0.009 + 0.005 * (i % 3), rx: Math.PI / 2 + (i % 2 ? 1 : -1) * 0.5 }));
      }
      add(parts);
    },
    abyss(sp, add, o, water) {
      add(ridge(sp, 0.14, 0.6, a => 0.05 + 0.075 * Math.sin(Math.PI * a), { rays: 9, dip: 0.46, sweep: [-0.06, 0, 0], ...o }));
      add(ridge(sp, 0.12, 0.34, a => 0.05 + 0.03 * a, { rays: 6, dip: 0.4, under: true, sweep: [-0.05, 0, 0], ...o }));
      tail(add, 0.15, 0.19, 0.12, 1.4, Object.assign({}, o, { dip: 0.38 })); side(sp, add, 0.55, -0.45, 0.17, Object.assign({}, o, { dip: 0.36 }));
      const crown = []; for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.46; CREST[water](crown, skinAt(sp, 0.7 - Math.abs(i - 2) * 0.012, Math.PI / 2 - Math.abs(a), a < 0 ? -1 : 1, 0.97), i === 2 ? 0.15 : 0.12 - Math.abs(i - 2) * 0.012, 0.3, a); }
      const p = skinAt(sp, 0.86, Math.PI / 2, 1, 0.95), rod = new T.CatmullRomCurve3([[0, 0, 0], [0.02, 0.085, 0], [0.09, 0.125, 0], [0.145, 0.07, 0]].map(q => new T.Vector3(p[0] + q[0], p[1] + q[1], 0)));
      crown.push(taper(rod, 0.0095, 0xd8d8d8, COOKED.fin, o.fine, FIN), piece(new T.SphereGeometry(1, 16, 12), 0xfff3a6, { cooked: 0xffd070, kind: GLOW, at: [p[0] + 0.147, p[1] + 0.052, 0], s: 0.026 }));   // the lure
      add(crown);
    },
  };
  function taper(curve, r, hex, cooked, fine, kind) {
    const n = fine ? 28 : 10, segs = fine ? 14 : 6, g = new T.TubeGeometry(curve, n, r, segs, false), pos = g.attributes.position, c = new T.Vector3();
    for (let i = 0; i <= n; i++) { curve.getPointAt(i / n, c); const k = 1 - 0.88 * i / n; for (let j = 0; j <= segs; j++) { const q = i * (segs + 1) + j; pos.setXYZ(q, c.x + (pos.getX(q) - c.x) * k, c.y + (pos.getY(q) - c.y) * k, c.z + (pos.getZ(q) - c.z) * k); } }
    g.computeVertexNormals();
    return piece(g, hex, { cooked, kind });
  }
  /** Tail: `long` behind the body, `high` to each side, `fork` how deep the notch is (below 0: a pointed tail). */
  function tail(add, long, high, fork, curve, o, off) {
    const d = off || [0, 0, 0];
    add(fin(a => [X0 + 0.016 + d[0], lerp(0.026, -0.026, a) + d[1], d[2]], a => { const s = 1 - 2 * a; return [X0 - long * (1 - fork * (1 - Math.pow(Math.abs(s), curve))) + d[0], high * s + d[1], d[2]]; }, { rays: 10, dip: 0.07, thick: 0.009, ...o }));
  }
  /** A pair of side fins at t, `a` around the body, `long` from root to tip. */
  function side(sp, add, t, a, long, o) {
    for (const s of [1, -1]) {
      const p = skinAt(sp, t, a, s, 0.93);
      add(fin(k => [p[0] - k * 0.055, p[1] - k * 0.012, p[2]], k => [p[0] - 0.055 - long * (0.55 + 0.35 * k), p[1] - long * (0.72 - 0.42 * k), p[2] + s * long * (0.5 - 0.18 * k)], { rays: 6, dip: 0.08, n: [0.35, 0.5, s * 0.8], sweep: [-0.02, 0.012, 0], ...o }));
    }
  }

  M.fishBody = kind => bodyGeo(kind, false);
  /** Unit length, head towards +x. `fine` is for portraits. */
  M.fish = function (kind, water, fine) {
    const sp = SHAPE[kind], parts = [bodyGeo(kind, fine)], o = { fine: !!fine };
    if (sp.jaw) lowerJaw(sp, parts, fine);
    PARTS[kind](sp, list => parts.push(...list), o, water || 0);
    eyes(sp, parts, fine);
    return join(parts);
  };
  /** How far the belly (or the jaw) hangs below the middle. */
  M.fishDepth = kind => Math.max(...SHAPE[kind].bot.map(p => p[1]), kind === 'jaw' ? 0.142 : kind === 'abyss' ? 0.165 : 0);
  /** Broken ice crystals and plates ringed around a frozen fish. */
  M.iceShards = function (kind) {
    const r = mulberry(kind.length * 977 + 5), P = G.part, parts = [], wide = Math.max(...SHAPE[kind].w.map(p => p[1]));
    const cone = new T.ConeGeometry(1, 1, 4), plate = new T.BoxGeometry(1, 0.2, 0.7);
    const ax = 0.46, az = wide * 1.35 + 0.025, cx = 0.07;
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * TAU + (r() - 0.5) * 0.25;
      const x = cx + Math.cos(a) * ax * (0.96 + r() * 0.12), z = Math.sin(a) * az * (0.9 + r() * 0.35);
      const hex = r() < 0.5 ? 0xe4f7ff : 0xbfeaff;
      const out = Math.atan2(z, x - cx);
      parts.push(P(cone, hex, { x, y: -0.03, z, sx: 0.012 + r() * 0.014, sy: 0.05 + r() * 0.07, sz: 0.012 + r() * 0.014, rz: Math.cos(out) * -(0.5 + r() * 0.6), rx: Math.sin(out) * (0.5 + r() * 0.6), ry: r() * TAU, flat: true }));
      if (i % 2 === 0) parts.push(P(plate, 0xd8f3ff, { x: x + Math.cos(out) * 0.03, y: -0.036, z: z + Math.sin(out) * 0.025, sx: 0.04 + r() * 0.05, sy: 0.12, sz: 0.04 + r() * 0.04, ry: r() * TAU, rz: (r() - 0.5) * 0.5, flat: true }));
    }
    return G.merge(parts);
  };

  // ---------------------------------------------------------------- skin drawings
  // red: markings, green: scales, blue: ink (gills, mouth, folds). u runs from tail to snout, v from belly to back.
  const MOTIF = [
    (g, r) => { g.beginPath(); for (let i = 0; i <= 14; i++) { const a = i / 14 * TAU, k = r * (1 + 0.16 * Math.sin(a * 3 + r)); g.lineTo(Math.cos(a) * k * 1.12, Math.sin(a) * k); } g.fill(); },
    (g, r) => { for (let i = 0; i < 5; i++) { g.save(); g.rotate(i / 5 * TAU); g.beginPath(); g.ellipse(0, -r * 0.62, r * 0.4, r * 0.56, 0, 0, TAU); g.fill(); g.restore(); } },
    (g, r) => { g.beginPath(); g.moveTo(-r * 1.3, 0); g.quadraticCurveTo(0, -r * 1.15, r * 1.3, 0); g.quadraticCurveTo(0, r * 1.15, -r * 1.3, 0); g.fill(); g.save(); g.globalCompositeOperation = 'destination-out'; g.lineWidth = Math.max(1, r * 0.16); g.beginPath(); g.moveTo(-r, 0); g.lineTo(r * 1.1, 0); g.stroke(); g.restore(); },
    (g, r) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, k = i % 2 ? r * 0.46 : r * 1.2; g.lineTo(Math.cos(a) * k, Math.sin(a) * k); } g.closePath(); g.fill(); },
    (g, r) => { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(Math.cos(i / 6 * TAU) * r * 1.1, Math.sin(i / 6 * TAU) * r * 1.1); g.closePath(); g.lineWidth = r * 0.34; g.stroke(); g.globalAlpha *= 0.5; g.fill(); g.globalAlpha *= 2; },
    (g, r) => { g.beginPath(); [[0.25, -1.4], [-0.75, 0.15], [-0.05, 0.15], [-0.35, 1.4], [0.75, -0.3], [0.05, -0.3]].forEach(p => g.lineTo(p[0] * r, p[1] * r)); g.closePath(); g.fill(); },
  ];
  G.fishMarks = function (water, kind, W) {
    W = W || 512;
    const H = W / 2, layers = [], k = W / 512, random = mulberry(water * 31 + KINDS.indexOf(kind) * 7 + 5), sp = SHAPE[kind];
    const layer = () => { const c = G.canvas(W, H), g = c.getContext('2d'); g.scale(k, k); g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; layers.push(c); return g; };
    const mark = layer(), scale = layer(), ink = layer(), X = u => u * 512, Y = v => (1 - v) * 256;
    const put = (u, v, r, turn, alpha) => { mark.save(); mark.translate(X(u), Y(v)); mark.scale(1, 1.25); mark.rotate(turn || 0); mark.globalAlpha = alpha || 1; MOTIF[water](mark, r); mark.restore(); };
    const bars = (n, from, to, low, wide, jag) => { for (let i = 0; i < n; i++) { const u = lerp(from, to, i / (n - 1)), end = low + 0.12 * ((i * 0.618) % 1); mark.beginPath(); mark.moveTo(X(u) - wide, 0); for (let q = 0; q <= 6; q++) mark.lineTo(X(u) - wide * (1 - q / 6) + (q % 2 ? -jag : jag), Y(1 - (1 - end) * q / 6)); for (let q = 6; q >= 0; q--) mark.lineTo(X(u) + wide * (1 - q / 6) + (q % 2 ? -jag : jag) + 2, Y(1 - (1 - end) * q / 6)); mark.lineTo(X(u) + wide, 0); mark.fill(); } };
    const scatter = (n, u0, u1, v0, v1, r0, r1) => { const done = []; for (let i = 0; i < n * 12 && done.length < n; i++) { const u = lerp(u0, u1, random()), v = lerp(v0, v1, random()), r = lerp(r0, r1, random()); if (done.some(d => Math.hypot((d[0] - u) * 512, (d[1] - v) * 300) < (d[2] + r) * 1.45)) continue; done.push([u, v, r]); put(u, v, r, random() * TAU); } };
    if (kind === 'char') scatter(34, 0.06, 0.72, 0.42, 0.86, 5, 9);
    if (kind === 'trout') { scatter(60, 0.05, 0.86, 0.55, 0.97, 4, 8.5); mark.globalAlpha = 0.34; mark.beginPath(); mark.ellipse(X(0.42), Y(0.47), 200, 13, 0, 0, TAU); mark.fill(); mark.globalAlpha = 1; }
    if (kind === 'tuna') { bars(15, 0.1, 0.62, 0.6, 9, 3); for (let i = 0; i < 9; i++) put(0.12 + i * 0.062, 0.44, 5.5 + i * 0.35, 0); }
    if (kind === 'jaw') { bars(8, 0.1, 0.68, 0.4, 19, 5); for (let i = 0; i < 6; i++) put(0.15 + i * 0.094, 0.36, 9, i); }
    if (kind === 'leviathan') { for (let i = 0; i < 13; i++) { const u = 0.05 + i * 0.062, r = 9 + 6 * Math.sin(Math.PI * i / 12); mark.save(); mark.globalAlpha = 0.5; mark.beginPath(); mark.moveTo(X(u) - r * 1.5, Y(0.72)); mark.lineTo(X(u), Y(0.72) - r * 2.6); mark.lineTo(X(u) + r * 1.5, Y(0.72)); mark.lineTo(X(u), Y(0.72) + r * 2.6); mark.fill(); mark.restore(); put(u, 0.72, r * 0.8, 0); put(u + 0.03, 0.45, r * 0.42, 0.5); } }
    if (kind === 'whale') { scatter(26, 0.08, 0.78, 0.56, 0.95, 6, 15); mark.globalAlpha = 0.75; scatter(26, 0.1, 0.8, 0.46, 0.7, 2.5, 5); mark.globalAlpha = 1; }
    if (kind === 'abyss') { for (let i = 0; i < 8; i++) put(0.1 + i * 0.075, 0.5 + 0.03 * Math.sin(i), 9 + i * 0.7, 0); scatter(26, 0.08, 0.62, 0.62, 0.95, 5, 10); for (let i = 0; i < 9; i++) put(0.12 + i * 0.055, 0.34, 4, 0); }
    // scales: rows of little arcs, bigger on the bigger fish, none on the head or on a whale
    const head = { char: 0.75, trout: 0.74, tuna: 0.62, jaw: 0.64, leviathan: 0.78, whale: 0, abyss: 0.58 }[kind], cell = { char: 11, trout: 13, tuna: 9, jaw: 17, leviathan: 15, abyss: 22 }[kind] || 0;
    if (cell) for (let row = 0, y = 14; y < 226; row++, y += cell * 0.72) for (let x = (row % 2) * cell / 2; x < X(head); x += cell) {
      const fade = smooth(X(head), X(head) - 40, x) * smooth(226, 190, y); scale.globalAlpha = 0.85 * fade; scale.lineWidth = cell * 0.13;
      scale.beginPath(); scale.arc(x, y, cell * 0.52, Math.PI * 0.55, Math.PI * 1.45); scale.stroke();
    }
    // ink: gill cover, mouth, nostril, the folds under a whale's chin
    const line = (w, alpha, ...pts) => { ink.globalAlpha = alpha; ink.lineWidth = w; ink.beginPath(); ink.moveTo(X(pts[0][0]), Y(pts[0][1])); ink.quadraticCurveTo(X(pts[1][0]), Y(pts[1][1]), X(pts[2][0]), Y(pts[2][1])); ink.stroke(); };
    if (kind === 'whale') { for (let i = 0; i < 8; i++) line(2.4, 0.75, [0.99, 0.05 + i * 0.045], [0.75, 0.03 + i * 0.045], [0.5 + 0.02 * i, 0.06 + i * 0.04]); line(4, 1, [0.975, 0.47], [0.9, 0.34], [0.8, 0.45]); }
    else if (kind === 'leviathan') for (let i = 0; i < 3; i++) line(3, 0.7, [0.815 - i * 0.017, 0.72], [0.79 - i * 0.017, 0.5], [0.815 - i * 0.017, 0.3]);
    else { const gill = { char: 0.775, trout: 0.765, tuna: 0.745, jaw: 0.655, abyss: 0.6 }[kind]; line(4.5, 0.95, [gill + 0.03, 0.84], [gill - 0.045, 0.52], [gill + 0.02, 0.2]); if (sp.jaw) for (let i = 1; i < 3; i++) line(3, 0.6, [gill - i * 0.022, 0.74], [gill - 0.04 - i * 0.022, 0.52], [gill - i * 0.022, 0.32]); }
    if (!sp.jaw && kind !== 'whale') line(4.5, 1, [1, 0.46], [0.955, 0.46], [0.918, 0.36]);
    if (kind !== 'whale') { ink.globalAlpha = 0.9; ink.beginPath(); ink.ellipse(X(0.95), Y(0.72), 3, 3, 0, 0, TAU); ink.fill(); }
    // three drawings → one texture
    const out = G.canvas(W, H), g = out.getContext('2d'), img = g.createImageData(W, H);
    layers.forEach((c, ch) => { const d = c.getContext('2d').getImageData(0, 0, W, H).data; for (let i = 0; i < d.length; i += 4) { img.data[i + ch] = d[i + 3]; img.data[i + 3] = 255; } });
    g.putImageData(img, 0, 0);
    return G.tex(out, { linear: true });
  };
  function mulberry(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------------------------------------------------------------- material
  const marks = new Map();
  /** o: {water, kind, gold, env, cookX (world x where the grill starts), size (of the skin drawing)} */
  G.fishMaterial = function (o) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: o.gold ? 0.2 : 0.32, metalness: 0, envMap: o.env, envMapIntensity: o.gold ? 1 : 0.75 });
    const key = o.water + o.kind, pal = (o.gold ? GOLD : PALETTE[o.water][KINDS.indexOf(o.kind)]).map(G.col);
    if (!marks.has(key)) marks.set(key, G.fishMarks(o.water, o.kind, o.size));
    const u = {
      uMarks: { value: marks.get(key) }, uBack: { value: pal[0] }, uBelly: { value: pal[1] }, uMark: { value: pal[2] }, uFin: { value: pal[3] },
      uCookX: { value: o.cookX === undefined ? 1e5 : o.cookX }, uShine: { value: o.gold ? 0.3 : 0 }, uLit: { value: o.kind === 'abyss' && !o.gold ? 0.55 : 0 },
    };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 colorB; attribute vec4 aSkin; varying vec3 vColB; varying vec4 vSkin; varying float vWx;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvColB = colorB; vSkin = aSkin; vWx = (modelMatrix * vec4(position, 1.0)).x;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vColB; varying vec4 vSkin; varying float vWx; uniform sampler2D uMarks; uniform vec3 uBack, uBelly, uMark, uFin; uniform float uCookX, uShine, uLit;')
        .replace('#include <color_fragment>', `
          float cookT = smoothstep(uCookX - 0.15, uCookX + 0.9, vWx);
          vec3 raw = vColor.rgb, lamp = vec3(0.0);
          if (vSkin.w > 2.5) lamp = raw * 0.75;
          else if (vSkin.w > 1.5) {
            float ray = smoothstep(0.62, 1.0, abs(fract(vSkin.x) - 0.5) * 2.0);
            raw *= mix(uFin, mix(uFin, vec3(1.0), 0.55), smoothstep(0.55, 1.05, vSkin.y)) * (1.0 - 0.34 * ray);
          } else if (vSkin.w > 0.5) {
            vec3 d = texture2D(uMarks, vSkin.xy).rgb;
            vec3 body = mix(uBelly, uBack, smoothstep(0.3, 0.66, vSkin.z)) * mix(1.0, 0.8, smoothstep(0.78, 1.0, vSkin.z));
            body = mix(body, uMark, d.r * 0.92) * (1.0 - 0.2 * d.g) * (1.0 - 0.66 * d.b);
            raw *= body; lamp = uMark * d.r * uLit;
          }
          diffuseColor.rgb *= mix(raw, vColB, cookT);
          lamp = (lamp + raw * uShine) * (1.0 - cookT);
          float hotT = cookT * (1.0 - smoothstep(0.0, 6.0, vWx - uCookX));`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.34, 0.04) * hotT * 0.5 + lamp;');
    };
    m.customProgramCacheKey = () => 'fish';
    return m;
  };
  G.fishKinds = KINDS; G.fishPalette = PALETTE;
})(typeof window !== 'undefined' ? window : globalThis);
