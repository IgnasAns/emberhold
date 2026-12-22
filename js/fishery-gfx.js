/* Emberhold Fishery — graphics toolkit: geometry assembly, canvas textures and
 * the procedural models (fish, machines, characters, props). Three.js r149.
 * Everything is generated in code; there are no external art assets.
 *
 * Colour handling: authored in sRGB hex, converted to linear for materials,
 * vertex colours and lights; canvas textures are tagged sRGB; output is sRGB.
 */
(function (root) {
  'use strict';
  const T = root.THREE;
  if (!T) return;
  const G = {};
  const TAU = Math.PI * 2;

  // -------------------------------------------------------------- utilities
  const _c = new T.Color();
  G.lin = hex => { _c.setHex(hex); _c.convertSRGBToLinear(); return [_c.r, _c.g, _c.b]; };
  G.col = hex => { const c = new T.Color(hex); c.convertSRGBToLinear(); return c; };
  G.mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  G.clamp = clamp; G.smooth = smooth;
  function rngOf(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  G.rngOf = rngOf;

  // -------------------------------------------------------- geometry assembly
  const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3();
  /** Clone `geo`, bake a transform, and tag constant vertex colours (and an
   *  optional second "cooked" colour set). Returns a BufferGeometry. */
  G.part = function (geo, hex, o) {
    o = o || {};
    let g = geo.clone();
    if (o.flat) { if (g.index) g = g.toNonIndexed(); g.computeVertexNormals(); }
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0);
    _q.setFromEuler(_e);
    _p.set(o.x || 0, o.y || 0, o.z || 0);
    _s.set(o.sx === undefined ? (o.s || 1) : o.sx, o.sy === undefined ? (o.s || 1) : o.sy, o.sz === undefined ? (o.s || 1) : o.sz);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    const n = g.attributes.position.count;
    if (!g.attributes.color) {
      const c = G.lin(hex), a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; }
      g.setAttribute('color', new T.BufferAttribute(a, 3));
    }
    if (o.hexB !== undefined && !g.attributes.colorB) {
      const c = G.lin(o.hexB), a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; }
      g.setAttribute('colorB', new T.BufferAttribute(a, 3));
    }
    g.deleteAttribute('uv');
    return g;
  };
  /** Merge parts into one non-indexed geometry with position/normal/color(/colorB). */
  G.merge = function (parts, withB) {
    const list = parts.map(p => (p.index ? p.toNonIndexed() : p));
    let total = 0;
    for (const g of list) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    const colB = withB ? new Float32Array(total * 3) : null;
    let o = 0;
    for (const g of list) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      col.set(g.attributes.color.array, o * 3);
      if (colB) colB.set((g.attributes.colorB || g.attributes.color).array, o * 3);
      o += n;
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('color', new T.BufferAttribute(col, 3));
    if (colB) out.setAttribute('colorB', new T.BufferAttribute(colB, 3));
    out.computeBoundingSphere(); out.computeBoundingBox();
    return out;
  };

  /** Thin cylinder from point a to point b (arrays [x,y,z]), tagged with colour. */
  const _up = new T.Vector3(0, 1, 0), _va = new T.Vector3(), _vb = new T.Vector3(), _vd = new T.Vector3();
  G.cyl = function (a, b, r, hex, seg) {
    _va.set(a[0], a[1], a[2]); _vb.set(b[0], b[1], b[2]); _vd.subVectors(_vb, _va);
    const len = _vd.length() || 1e-4;
    _q.setFromUnitVectors(_up, _vd.normalize());
    _p.copy(_va).add(_vb).multiplyScalar(0.5); _s.set(1, len, 1);
    _m.compose(_p, _q, _s);
    const g = new T.CylinderGeometry(r, r, 1, seg || 5, 1);
    g.applyMatrix4(_m);
    const n = g.attributes.position.count, c = G.lin(hex), arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c[0]; arr[i * 3 + 1] = c[1]; arr[i * 3 + 2] = c[2]; }
    g.setAttribute('color', new T.BufferAttribute(arr, 3));
    g.deleteAttribute('uv');
    return g;
  };

  /** Rounded box with real arcs at the edges (not a chamfer). */
  G.roundedBox = function (w, h, d, r, n) {
    n = n || 3;
    r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const axis = s => {
      const a = [];
      for (let k = 0; k <= n; k++) a.push(-s / 2 + r * (1 - Math.cos(k / n * Math.PI / 2)));
      for (let k = n; k >= 0; k--) a.push(s / 2 - r * (1 - Math.cos(k / n * Math.PI / 2)));
      return a;
    };
    const ax = axis(w), ay = axis(h), az = axis(d);
    const pos = [], idx = [];
    const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
    function face(u, v, fn) {
      const base = pos.length / 3;
      for (let j = 0; j < v.length; j++) for (let i = 0; i < u.length; i++) {
        const p = fn(u[i], v[j]);
        const qx = clamp(p[0], -hw, hw), qy = clamp(p[1], -hh, hh), qz = clamp(p[2], -hd, hd);
        let dx = p[0] - qx, dy = p[1] - qy, dz = p[2] - qz;
        const len = Math.hypot(dx, dy, dz) || 1;
        pos.push(qx + dx / len * r, qy + dy / len * r, qz + dz / len * r);
      }
      for (let j = 0; j < v.length - 1; j++) for (let i = 0; i < u.length - 1; i++) {
        const a = base + j * u.length + i, b = a + 1, c = a + u.length, e = c + 1;
        idx.push(a, c, b, b, c, e);
      }
    }
    face(az, ay, (u, v) => [w / 2, v, -u]);     // +x
    face(az, ay, (u, v) => [-w / 2, v, u]);     // -x
    face(ax, az, (u, v) => [u, h / 2, v]);      // +y
    face(ax, az, (u, v) => [u, -h / 2, -v]);    // -y
    face(ax, ay, (u, v) => [u, v, d / 2]);      // +z
    face(ax, ay, (u, v) => [-u, v, -d / 2]);    // -z
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  /** Flat toothed saw-blade disc in the XZ plane (axis = Y). */
  G.sawBlade = function (R, teeth, thick) {
    const sh = new T.Shape();
    const steps = teeth * 2;
    for (let i = 0; i <= steps; i++) {
      const a = i / steps * TAU, r = i % 2 === 0 ? R : R * 0.84;
      const a2 = a + (i % 2 === 0 ? 0 : 0);
      const x = Math.cos(a2) * r, y = Math.sin(a2) * r;
      if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
    }
    const hole = new T.Path();
    hole.absarc(0, 0, R * 0.36, 0, TAU, true);
    sh.holes.push(hole);
    const g = new T.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.25, bevelSize: thick * 0.25, bevelSegments: 1, curveSegments: 6 });
    g.rotateX(-Math.PI / 2);          // lie flat: extrusion axis → +Y
    g.translate(0, -thick / 2, 0);
    return g;
  };
  /** Cubic Hermite sample of piecewise [t, v] control points. */
  G.hermite = function (pts, t) {
    const n = pts.length;
    if (t <= pts[0][0]) return pts[0][1];
    if (t >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (i < n - 2 && t > pts[i + 1][0]) i++;
    const [t0, y0] = pts[i], [t1, y1] = pts[i + 1];
    const m = k => {
      if (k <= 0) return (pts[1][1] - pts[0][1]) / (pts[1][0] - pts[0][0]);
      if (k >= n - 1) return (pts[n - 1][1] - pts[n - 2][1]) / (pts[n - 1][0] - pts[n - 2][0]);
      return (pts[k + 1][1] - pts[k - 1][1]) / (pts[k + 1][0] - pts[k - 1][0]);
    };
    const dt = t1 - t0, s = (t - t0) / dt, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * y0 + (s3 - 2 * s2 + s) * dt * m(i) + (-2 * s3 + 3 * s2) * y1 + (s3 - s2) * dt * m(i + 1);
  };

  // ------------------------------------------------------------- canvas tools
  function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  G.canvas = cv;
  function tex(canvas, o) {
    o = o || {};
    const t = new T.CanvasTexture(canvas);
    t.encoding = o.linear ? T.LinearEncoding : T.sRGBEncoding;
    if (o.repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; }
    t.anisotropy = o.aniso || 4;
    t.generateMipmaps = o.mip !== false;
    t.minFilter = o.mip === false ? T.LinearFilter : T.LinearMipmapLinearFilter;
    return t;
  }
  G.tex = tex;
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  G.roundRect = roundRect;

  G.glowTexture = function (inner, outer) {
    const c = cv(128, 128), g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, inner || 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, inner ? inner.replace(/[\d.]+\)$/, '0.55)') : 'rgba(255,255,255,.55)');
    gr.addColorStop(1, outer || 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return tex(c);
  };
  G.softDisc = function () {            // crisp-ish round particle sprite
    const c = cv(64, 64), g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,.9)');
    gr.addColorStop(0.8, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return tex(c);
  };

  /** A hand-drawn flame tongue: white-yellow core, orange body, red edge (square canvas, tip up). */
  G.flameTexture = function () {
    const S = 128, c = cv(S, S), g = c.getContext('2d');
    function tongue(sx, sy, ox, oy) {
      g.save(); g.translate(64 + ox, 124 + oy); g.scale(sx, sy);
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(-46, -4, -50, -50, -20, -72);
      g.bezierCurveTo(-26, -90, -8, -108, 4, -122);
      g.bezierCurveTo(8, -98, 38, -86, 34, -58);
      g.bezierCurveTo(60, -40, 44, -4, 0, 0);
      g.closePath();
      g.restore();
    }
    if ('filter' in g) g.filter = 'blur(1.6px)';
    // outer glow body
    tongue(1, 1, 0, 0);
    let gr = g.createRadialGradient(64, 96, 6, 64, 80, 62);
    gr.addColorStop(0, 'rgba(255,230,120,1)'); gr.addColorStop(0.45, 'rgba(255,140,24,.95)'); gr.addColorStop(1, 'rgba(225,50,6,.55)');
    g.fillStyle = gr; g.fill();
    // inner hot core
    tongue(0.6, 0.62, 3, 3);
    gr = g.createRadialGradient(66, 108, 2, 66, 100, 34);
    gr.addColorStop(0, 'rgba(255,255,225,1)'); gr.addColorStop(1, 'rgba(255,205,70,.9)');
    g.fillStyle = gr; g.fill();
    return tex(c);
  };

  G.snowTexture = function () {
    const c = cv(512, 512), g = c.getContext('2d'), r = rngOf(7);
    g.fillStyle = '#f1f4fc'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 70; i++) {            // broad soft blue-white undulations
      const x = r() * 512, y = r() * 512, rad = 40 + r() * 110;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      const dark = r() < 0.5;
      gr.addColorStop(0, dark ? 'rgba(190,205,235,.20)' : 'rgba(255,255,255,.30)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { g.save(); g.translate(ox, oy); g.fillRect(x - rad, y - rad, rad * 2, rad * 2); g.restore(); }
    }
    for (let i = 0; i < 1400; i++) {          // glints
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.7)' : 'rgba(170,190,225,.18)';
      g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2);
    }
    return tex(c, { repeat: true });
  };
  G.yardTexture = function () {
    const c = cv(512, 512), g = c.getContext('2d'), r = rngOf(11);
    g.fillStyle = '#d4b2b3'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 60; i++) {
      const x = r() * 512, y = r() * 512, rad = 30 + r() * 90;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, r() < 0.5 ? 'rgba(255,232,232,.10)' : 'rgba(120,80,95,.06)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { g.save(); g.translate(ox, oy); g.fillRect(x - rad, y - rad, rad * 2, rad * 2); g.restore(); }
    }
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(255,238,238,.16)' : 'rgba(110,75,85,.12)';
      g.fillRect(r() * 512, r() * 512, 1 + r() * 1.4, 1 + r() * 1.4);
    }
    return tex(c, { repeat: true });
  };
  /** Cracked ice: bright cyan with a web of frost fractures. Covers the lake box. */
  G.lakeTexture = function (W, H) {
    const c = cv(W, H), g = c.getContext('2d'), r = rngOf(23);
    const gr = g.createLinearGradient(0, 0, W, 0);       // west (left) deeper, shore (right) lighter
    gr.addColorStop(0, '#246899'); gr.addColorStop(0.55, '#3a86ab'); gr.addColorStop(1, '#4a9eb9');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 160; i++) {                       // mottled depth
      const x = r() * W, y = r() * H, rad = 50 + r() * 170;
      const rg = g.createRadialGradient(x, y, 0, x, y, rad);
      rg.addColorStop(0, r() < 0.5 ? 'rgba(235,250,255,.20)' : 'rgba(10,60,140,.18)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
    function crack(x, y, ang, len, width, depth) {
      const pts = [[x, y]];
      let a = ang;
      for (let s = 0; s < len; s += 14 + r() * 18) {
        a += (r() - 0.5) * 0.9;
        x += Math.cos(a) * (16 + r() * 22); y += Math.sin(a) * (16 + r() * 22);
        pts.push([x, y]);
        if (depth < 2 && r() < 0.1) crack(x, y, a + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.8), len * 0.45, width * 0.7, depth + 1);
      }
      g.lineWidth = width + 2; g.strokeStyle = 'rgba(30,110,180,.20)';
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0] + 1.5, p[1] + 2) : g.moveTo(p[0] + 1.5, p[1] + 2))); g.stroke();
      g.lineWidth = width; g.strokeStyle = `rgba(232,249,255,${0.32 + r() * 0.28})`;
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
    }
    for (let i = 0; i < 17; i++) crack(r() * W, r() * H, r() * TAU, 380 + r() * 700, 1.1 + r() * 1.5, 0);
    for (let i = 0; i < 900; i++) {                       // bubbles / glints
      g.fillStyle = r() < 0.6 ? 'rgba(255,255,255,.55)' : 'rgba(190,235,255,.4)';
      g.fillRect(r() * W, r() * H, 1 + r() * 2.5, 1 + r() * 2.5);
    }
    return tex(c, { aniso: 8 });
  };
  /** Little crack web decal used while a fish is being sawn free. */
  G.crackDecal = function () {
    const S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngOf(91);
    g.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      let a = r() * TAU, x = S / 2, y = S / 2;
      const len = 60 + r() * 60;
      g.lineWidth = 2 + r() * 2.5; g.strokeStyle = 'rgba(245,252,255,.95)';
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < len; s += 9 + r() * 9) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * 11; y += Math.sin(a) * 11; g.lineTo(x, y); }
      g.stroke();
    }
    return tex(c);
  };
  G.holeDecal = function () {           // dark open water with a jagged ragged rim
    const S = 256, c = cv(S, S), g = c.getContext('2d'), r = rngOf(5);
    g.translate(S / 2, S / 2);
    g.beginPath();
    const n = 46;
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU, rad = (i % 2 ? 0.86 : 0.96) * (0.9 + r() * 0.1) * (S / 2 - 6);
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath();
    const gr = g.createRadialGradient(0, 0, 10, 0, 0, S / 2);
    gr.addColorStop(0, '#0f6aae'); gr.addColorStop(0.7, '#1f8fd2'); gr.addColorStop(1, '#4cc0ec');
    g.fillStyle = gr; g.fill();
    g.lineWidth = 5; g.strokeStyle = 'rgba(240,252,255,.95)'; g.stroke();
    return tex(c);
  };
  G.beltTexture = function () {
    const c = cv(128, 128), g = c.getContext('2d');
    g.fillStyle = '#716f88'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#7e7c97';
    for (let i = -1; i < 3; i++) {            // slanted cleats across the belt (seamless: period 64 along u)
      g.beginPath();
      g.moveTo(i * 64, 0); g.lineTo(i * 64 + 24, 0); g.lineTo(i * 64 + 24 + 40, 128); g.lineTo(i * 64 + 40, 128); g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(30,28,60,.14)';
    for (let i = -1; i < 3; i++) { g.beginPath(); g.moveTo(i * 64 + 24, 0); g.lineTo(i * 64 + 30, 0); g.lineTo(i * 64 + 70, 128); g.lineTo(i * 64 + 64, 128); g.closePath(); g.fill(); }
    return tex(c, { repeat: true });
  };
  /** Wood-ring end grain for log tops. */
  G.logTopTexture = function () {
    const S = 128, c = cv(S, S), g = c.getContext('2d');
    g.fillStyle = '#efc07a'; g.beginPath(); g.arc(64, 64, 64, 0, TAU); g.fill();
    g.strokeStyle = '#d99a52'; g.lineWidth = 3;
    for (const rr of [50, 33, 17]) { g.beginPath(); g.arc(64, 64, rr, 0, TAU); g.stroke(); }
    g.fillStyle = '#d99a52'; g.beginPath(); g.arc(64, 64, 5, 0, TAU); g.fill();
    return tex(c);
  };

  G.arrowTexture = function () {
    const c = cv(128, 192), g = c.getContext('2d');
    g.lineJoin = 'round';
    const path = () => { g.beginPath(); g.moveTo(64, 184); g.lineTo(14, 96); g.lineTo(46, 96); g.lineTo(46, 12); g.lineTo(82, 12); g.lineTo(82, 96); g.lineTo(114, 96); g.closePath(); };
    path(); g.lineWidth = 16; g.strokeStyle = '#4a3512'; g.stroke();
    path(); g.fillStyle = '#ffd83a'; g.fill();
    g.save(); path(); g.clip();
    const gr = g.createLinearGradient(0, 0, 0, 192); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(160,100,0,.35)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 192); g.restore();
    return tex(c);
  };

  // ---- text / labels
  G.textSprite = function (text, o) {
    o = o || {};
    const size = o.size || 96;
    const font = `${o.italic === false ? '' : 'italic '}900 ${size}px "Arial Rounded MT Bold","Trebuchet MS","Arial Black",Impact,sans-serif`;
    const probe = cv(8, 8).getContext('2d');
    probe.font = font;
    const w = Math.ceil(probe.measureText(text).width) + 40, h = Math.ceil(size * 1.45);
    const c = cv(w, h), g = c.getContext('2d');
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const x = w / 2, y = h / 2 + size * 0.04;
    g.lineWidth = size * 0.30; g.strokeStyle = o.shadow || '#6d1058'; g.strokeText(text, x, y + size * 0.06);
    g.lineWidth = size * 0.20; g.strokeStyle = o.stroke || '#ffffff'; g.strokeText(text, x, y);
    const gr = g.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    gr.addColorStop(0, o.top || '#ff7be8'); gr.addColorStop(1, o.bottom || '#e02cc4');
    g.fillStyle = gr; g.fillText(text, x, y);
    const t = tex(c);
    return { texture: t, aspect: w / h, canvas: c };
  };
  G.stealIcon = function (g, cx, cy, r) {      // salmon steak, used in bubbles and pads
    g.save(); g.translate(cx, cy);
    g.fillStyle = '#9a3317'; g.beginPath(); g.ellipse(0, r * 0.14, r, r * 0.78, 0, 0, TAU); g.fill();
    const gr = g.createRadialGradient(0, -r * 0.05, r * 0.1, 0, 0, r);
    gr.addColorStop(0, '#ffb064'); gr.addColorStop(0.55, '#f2742f'); gr.addColorStop(1, '#d9531f');
    g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, r * 0.97, r * 0.72, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,220,170,.7)'; g.lineWidth = r * 0.07;
    for (const k of [0.62, 0.36]) { g.beginPath(); g.ellipse(0, 0, r * k, r * k * 0.74, 0, 0, TAU); g.stroke(); }
    g.restore();
  };
  G.bubbleTexture = function () {
    const S = 256, c = cv(S, S), g = c.getContext('2d');
    g.fillStyle = 'rgba(30,40,60,.45)'; g.beginPath(); g.arc(128, 124, 100, 0, TAU); g.fill();   // soft shadow ring
    g.beginPath();
    g.arc(128, 112, 92, 0, TAU);
    g.moveTo(104, 190); g.lineTo(128, 238); g.lineTo(152, 190); g.closePath();
    g.fillStyle = '#ffffff'; g.fill();
    g.lineWidth = 7; g.strokeStyle = '#2a3141'; g.stroke();
    G.stealIcon(g, 128, 108, 58);
    return tex(c);
  };
  G.cashIconCanvas = function (S) {
    const c = cv(S, S), g = c.getContext('2d'), k = S / 128;
    function bill(x, y, rot) {
      g.save(); g.translate(x * k, y * k); g.rotate(rot);
      roundRect(g, -52 * k, -30 * k, 104 * k, 60 * k, 10 * k);
      const gr = g.createLinearGradient(0, -30 * k, 0, 30 * k); gr.addColorStop(0, '#47e04a'); gr.addColorStop(1, '#1ca62c');
      g.fillStyle = gr; g.fill(); g.lineWidth = 4 * k; g.strokeStyle = '#0f7a1f'; g.stroke();
      g.fillStyle = '#9af58f'; g.beginPath(); g.arc(0, 0, 21 * k, 0, TAU); g.fill();
      g.fillStyle = '#1b8a2c'; g.font = `900 ${34 * k}px Arial Black, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 0, 2 * k);
      g.fillStyle = '#c9ffbf'; g.beginPath(); g.arc(-38 * k, 0, 4 * k, 0, TAU); g.arc(38 * k, 0, 4 * k, 0, TAU); g.fill();
      g.restore();
    }
    bill(70, 78, 0.14); bill(58, 62, -0.12);
    return c;
  };

  // ---- pad (floor button) -------------------------------------------------
  const ICONS = {
    winch(g, s) {      // stacked chevrons with an arrow
      g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(0, -s * 0.62); g.lineTo(s * 0.5, -s * 0.05); g.lineTo(s * 0.2, -s * 0.05); g.lineTo(s * 0.2, s * 0.14); g.lineTo(-s * 0.2, s * 0.14); g.lineTo(-s * 0.2, -s * 0.05); g.lineTo(-s * 0.5, -s * 0.05); g.closePath(); g.fill();
      g.lineWidth = s * 0.11; g.lineCap = 'round';
      for (const dy of [0.3, 0.5]) { g.beginPath(); g.moveTo(-s * 0.36, s * dy); g.lineTo(0, s * (dy + 0.15)); g.lineTo(s * 0.36, s * dy); g.stroke(); }
    },
    slicer(g, s) {     // gear-saw with an arrow
      g.fillStyle = '#fff'; g.save(); g.translate(-s * 0.1, 0);
      g.beginPath();
      for (let i = 0; i < 28; i++) { const a = i / 28 * TAU, rr = i % 2 ? s * 0.38 : s * 0.5; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      g.closePath(); g.fill();
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(0, 0, s * 0.22, 0, TAU); g.fill();
      g.globalCompositeOperation = 'source-over'; g.beginPath(); g.arc(0, 0, s * 0.1, 0, TAU); g.fill();
      g.restore();
      g.beginPath(); g.moveTo(s * 0.5, -s * 0.34); g.lineTo(s * 0.66, -s * 0.04); g.lineTo(s * 0.54, -s * 0.04); g.lineTo(s * 0.54, s * 0.16); g.lineTo(s * 0.46, s * 0.16); g.lineTo(s * 0.46, -s * 0.04); g.lineTo(s * 0.34, -s * 0.04); g.closePath(); g.fill();
    },
    saw(g, s) {        // ice saw: blade + handle
      g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(-s * 0.55, s * 0.2);
      for (let i = 0; i < 8; i++) { g.lineTo(-s * 0.55 + (i + 0.5) * s * 0.105, s * 0.4); g.lineTo(-s * 0.55 + (i + 1) * s * 0.105, s * 0.2); }
      g.lineTo(s * 0.3, -s * 0.12); g.lineTo(-s * 0.55, -s * 0.12); g.closePath(); g.fill();
      roundRect(g, s * 0.22, -s * 0.34, s * 0.34, s * 0.5, s * 0.1); g.fill();
      g.globalCompositeOperation = 'destination-out'; roundRect(g, s * 0.3, -s * 0.24, s * 0.18, s * 0.26, s * 0.06); g.fill();
      g.globalCompositeOperation = 'source-over';
    },
    price(g, s) {      // coin with up arrow
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(-s * 0.1, s * 0.08, s * 0.44, 0, TAU); g.fill();
      g.fillStyle = '#4a4a52'; g.font = `900 ${s * 0.62}px Arial Black, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', -s * 0.1, s * 0.12);
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(s * 0.52, -s * 0.5); g.lineTo(s * 0.72, -s * 0.14); g.lineTo(s * 0.58, -s * 0.14); g.lineTo(s * 0.58, s * 0.1); g.lineTo(s * 0.46, s * 0.1); g.lineTo(s * 0.46, -s * 0.14); g.lineTo(s * 0.32, -s * 0.14); g.closePath(); g.fill();
    },
    boots(g, s) {
      g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(-s * 0.3, -s * 0.5); g.lineTo(s * 0.08, -s * 0.5); g.lineTo(s * 0.08, -s * 0.05); g.lineTo(s * 0.5, s * 0.14); g.quadraticCurveTo(s * 0.62, s * 0.2, s * 0.58, s * 0.38); g.lineTo(-s * 0.3, s * 0.38); g.closePath(); g.fill();
      g.fillRect(-s * 0.3, s * 0.42, s * 0.88, s * 0.1);
    },
    magnet(g, s) {
      g.strokeStyle = '#fff'; g.lineWidth = s * 0.26; g.lineCap = 'butt';
      g.beginPath(); g.arc(0, -s * 0.04, s * 0.38, Math.PI, 0); g.lineTo(s * 0.38, s * 0.42); g.moveTo(-s * 0.38, -s * 0.04); g.lineTo(-s * 0.38, s * 0.42); g.stroke();
      g.fillStyle = '#ff8a8a'; g.fillRect(-s * 0.51, s * 0.3, s * 0.26, s * 0.18);
      g.fillStyle = '#8ab6ff'; g.fillRect(s * 0.25, s * 0.3, s * 0.26, s * 0.18);
    },
    helper(g, s) {     // person with a plus
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(-s * 0.1, -s * 0.32, s * 0.2, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(-s * 0.5, s * 0.5); g.quadraticCurveTo(-s * 0.5, -s * 0.06, -s * 0.1, -s * 0.06); g.quadraticCurveTo(s * 0.3, -s * 0.06, s * 0.3, s * 0.5); g.closePath(); g.fill();
      g.fillRect(s * 0.38, -s * 0.46, s * 0.12, s * 0.42); g.fillRect(s * 0.23, -s * 0.31, s * 0.42, s * 0.12);
    },
    lake(g, s) {       // a big snowflake: move on to a new, richer lake
      g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = s * 0.12;
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU, c = Math.cos(a), d = Math.sin(a);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(c * s * 0.6, d * s * 0.6); g.stroke();
        for (const k of [0.32, 0.46]) {
          const bx = c * s * k, by = d * s * k, l = s * 0.16;
          g.beginPath(); g.moveTo(bx + Math.cos(a + 0.8) * l, by + Math.sin(a + 0.8) * l); g.lineTo(bx, by); g.lineTo(bx + Math.cos(a - 0.8) * l, by + Math.sin(a - 0.8) * l); g.stroke();
        }
      }
      g.fillStyle = '#ffe27a'; g.beginPath(); g.arc(0, 0, s * 0.13, 0, TAU); g.fill();
    },
    line(g, s) {       // four outward arrows (expand)
      g.fillStyle = '#fff';
      for (const [sx, sy] of [[1, -1], [-1, 1]]) {
        g.save(); g.scale(sx, sy);
        g.beginPath(); g.moveTo(s * 0.1, -s * 0.1); g.lineTo(s * 0.46, -s * 0.46); g.lineTo(s * 0.2, -s * 0.46); g.lineTo(s * 0.2, -s * 0.52); g.lineTo(s * 0.52, -s * 0.52); g.lineTo(s * 0.52, -s * 0.2); g.lineTo(s * 0.46, -s * 0.2); g.lineTo(s * 0.46, -s * 0.46);
        g.closePath(); g.fill();
        g.restore();
      }
      g.lineWidth = s * 0.16; g.strokeStyle = '#fff'; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-s * 0.4, -s * 0.4); g.lineTo(s * 0.4, s * 0.4); g.moveTo(s * 0.4, -s * 0.4); g.lineTo(-s * 0.4, s * 0.4); g.stroke();
      for (const [sx, sy] of [[1, -1], [-1, 1], [1, 1], [-1, -1]]) {
        g.beginPath(); g.moveTo(sx * s * 0.58, sy * s * 0.58); g.lineTo(sx * s * 0.58, sy * s * 0.28); g.lineTo(sx * s * 0.28, sy * s * 0.58); g.closePath(); g.fill();
      }
    },
  };
  G.padCanvas = function () { return cv(256, 256); };
  /** (Re)draw a pad: dark rounded plate, white corner brackets, icon, remaining cost. */
  G.drawPad = function (canvas, type, remaining, o) {
    o = o || {};
    const S = canvas.width, g = canvas.getContext('2d');
    g.clearRect(0, 0, S, S);
    const m = S * 0.1, w = S - m * 2;
    roundRect(g, m, m, w, w, S * 0.1);
    g.fillStyle = type === 'lake' ? (o.afford ? 'rgba(214,150,32,.95)' : 'rgba(150,104,30,.93)') : o.afford ? 'rgba(46,88,62,.93)' : 'rgba(58,58,66,.93)'; g.fill();
    g.lineWidth = S * 0.012; g.strokeStyle = 'rgba(255,255,255,.18)'; g.stroke();
    if (o.progress > 0) {                      // paid-so-far fill rising from the bottom
      g.save(); roundRect(g, m, m, w, w, S * 0.1); g.clip();
      g.fillStyle = 'rgba(94,214,255,.30)'; g.fillRect(m, m + w * (1 - o.progress), w, w * o.progress);
      g.restore();
    }
    g.strokeStyle = '#f4f6fa'; g.lineWidth = S * 0.03; g.lineCap = 'round';
    const cr = S * 0.075, o2 = S * 0.035;
    for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {   // corner brackets sit just outside the plate
      const cx = sx ? S - o2 - cr : o2 + cr, cy = sy ? S - o2 - cr : o2 + cr;
      const a0 = (sx ? (sy ? 0 : -Math.PI / 2) : (sy ? Math.PI / 2 : Math.PI)) - 0.05;
      g.beginPath(); g.arc(cx, cy, cr, a0, a0 + Math.PI / 2 + 0.1); g.stroke();
    }
    g.save(); g.translate(S * 0.5, S * 0.42);
    g.lineWidth = 3; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 6;
    (ICONS[type] || ICONS.winch)(g, S * 0.34);
    g.restore();
    // remaining cost, white bold italic, with a tiny cash icon
    g.save();
    g.font = `italic 900 ${S * 0.2}px "Arial Rounded MT Bold","Trebuchet MS","Arial Black",Impact,sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const label = typeof remaining === 'number' ? G.compact(remaining) : String(remaining);
    g.lineWidth = S * 0.04; g.strokeStyle = 'rgba(20,20,28,.85)'; g.strokeText(label, S * 0.56, S * 0.77);
    g.fillStyle = '#fff'; g.fillText(label, S * 0.56, S * 0.77);
    g.restore();
    g.drawImage(G.cashIcon || (G.cashIcon = G.cashIconCanvas(64)), S * 0.17, S * 0.66, S * 0.17, S * 0.17);
  };
  G.compact = function (n) {
    n = Math.max(0, Math.floor(n));
    if (n < 10000) return String(n);
    const units = ['K', 'M', 'B', 'T', 'Q'];
    let v = n, u = -1;
    while (v >= 1000 && u < units.length - 1) { v /= 1000; u++; }
    return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(/\.0+$|(\.\d*[1-9])0+$/, '$1') + units[u];
  };
  G.streakTexture = function () {         // vertical frost light streaks for the build-glow effect
    const W = 256, H = 256, c = cv(W, H), g = c.getContext('2d'), r = rngOf(3);
    const gr = g.createLinearGradient(0, H, 0, 0);
    gr.addColorStop(0, 'rgba(120,200,255,.85)'); gr.addColorStop(0.5, 'rgba(120,200,255,.28)'); gr.addColorStop(1, 'rgba(160,220,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 46; i++) {
      const x = r() * W, h = 40 + r() * 190, w = 1 + r() * 4;
      const sg = g.createLinearGradient(0, H, 0, H - h);
      sg.addColorStop(0, 'rgba(255,255,255,.95)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sg; g.fillRect(x, H - h, w, h);
    }
    return tex(c);
  };

  // ---------------------------------------------------------------- sky cube
  /** A soft procedural environment: bright sky, white snow floor. Gives glossy
   *  surfaces (ice, blue plastic, wet fish) believable reflections. */
  G.envCube = function () {
    const S = 64, faces = [];
    const mk = (top, bottom) => {
      const c = cv(S, S), g = c.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 0, S);
      gr.addColorStop(0, top); gr.addColorStop(1, bottom);
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
      return c;
    };
    const side = mk('#bfdcff', '#f7fbff'), up = mk('#8fc0f4', '#b6d6fb'), down = mk('#f3f6fc', '#dfe6f4');
    faces.push(side, side, up, down, side, side);
    const t = new T.CubeTexture(faces);
    t.encoding = T.sRGBEncoding;
    t.needsUpdate = true;
    return t;
  };

  // ============================================================ MODELS ======
  const M = G.models = {};

  // ---- fish --------------------------------------------------------------
  const FISH_SPEC = {
    tuna: { H: 0.165, W: 0.122, prof: [[0, 0], [0.02, 0.05], [0.08, 0.1], [0.2, 0.38], [0.35, 0.78], [0.48, 0.97], [0.6, 1], [0.72, 0.93], [0.84, 0.74], [0.91, 0.55], [0.96, 0.32], [0.99, 0.14], [1, 0]],
      frozen: [0x7da4de, 0xf2f7ff, 0xffffff], cooked: [0xd25a1d, 0xf7a62c, 0xffd979], fin: [0x93b8ea, 0xc4461b] },
    slim: { H: 0.13, W: 0.098, prof: [[0, 0], [0.02, 0.08], [0.1, 0.16], [0.25, 0.5], [0.4, 0.8], [0.55, 0.92], [0.7, 0.86], [0.82, 0.68], [0.91, 0.5], [0.96, 0.3], [0.99, 0.13], [1, 0]],
      frozen: [0x6fb8de, 0xe9f7fd, 0xffffff], cooked: [0xc8431f, 0xf08a4a, 0xffc9a0], fin: [0x9ad2e8, 0xc7471f] },
    giant: { H: 0.16, W: 0.135, prof: [[0, 0], [0.02, 0.05], [0.1, 0.1], [0.25, 0.4], [0.4, 0.78], [0.55, 0.96], [0.68, 1], [0.8, 0.97], [0.9, 0.84], [0.96, 0.62], [0.99, 0.36], [1, 0.12]],
      frozen: [0x7f94dc, 0xe4ebfb, 0xfafbff], cooked: [0xb8391c, 0xe9892a, 0xffd06e], fin: [0x9aaee8, 0xa8361a] },
  };
  const BODY_X0 = -0.36, BODY_LEN = 0.86;     // body spans x∈[-0.36,0.5]; tail fin reaches -0.5
  function bodyColor(stops, sy) {              // back → flank → belly
    const a = G.lin(stops[0]), b = G.lin(stops[1]), c = G.lin(stops[2]);
    const t = (sy + 1) / 2;                    // 1 back … 0 belly
    return t > 0.5 ? G.mix(b, a, smooth(0.5, 0.92, t)) : G.mix(c, b, smooth(0.0, 0.5, t));
  }
  function finShape(pts) {
    const s = new T.Shape();
    pts.forEach((p, i) => { if (i === 0) s.moveTo(p[0], p[1]); else if (p.length === 4) s.quadraticCurveTo(p[0], p[1], p[2], p[3]); else s.lineTo(p[0], p[1]); });
    s.closePath();
    return s;
  }
  function extrudeFin(shape, depth) {
    const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -depth / 2);
    return g;
  }
  /** Unit-length (head +x) fish body only (also used for the ice shell). */
  M.fishBody = function (kind) {
    const sp = FISH_SPEC[kind] || FISH_SPEC.tuna;
    const rings = 72, segs = 22;
    const pos = [], col = [], colB = [], idx = [];
    for (let i = 0; i <= rings; i++) {
      const t = i / rings, r = Math.max(0, G.hermite(sp.prof, t)), x = BODY_X0 + BODY_LEN * t;
      for (let j = 0; j < segs; j++) {
        const th = j / segs * TAU, sy = Math.sin(th), cz = Math.cos(th);
        const y = sp.H * r * (sy >= 0 ? sy : sy * 0.88) + sp.H * 0.55 * (1 - t) * 0.0;
        const z = sp.W * r * cz;
        pos.push(x, y, z);
        let c1 = bodyColor(sp.frozen, sy), c2 = bodyColor(sp.cooked, sy);
        if (t > 0.9 && t < 0.995 && sy < 0.08 && sy > -0.42 && Math.abs(cz) > 0.7) { c1 = G.mix(c1, G.lin(0x2c4673), 0.75); c2 = G.mix(c2, G.lin(0x5a1d0c), 0.8); }   // mouth line
        // gill cover (a curved seam behind the head) and a faint lateral line along the flank
        const gillD = Math.abs(t - (0.745 - 0.055 * Math.abs(sy)));
        if (gillD < 0.011 && sy < 0.82 && sy > -0.7) { const k = 0.3 * (1 - gillD / 0.011); c1 = G.mix(c1, G.lin(0x6f8fc2), k); c2 = G.mix(c2, G.lin(0x9a3512), k * 1.2); }
        if (t > 0.16 && t < 0.7 && Math.abs(sy - 0.2) < 0.07) { c1 = G.mix(c1, G.lin(0x7ea0d4), 0.28); c2 = G.mix(c2, G.lin(0xb83f16), 0.3); }
        col.push(c1[0], c1[1], c1[2]); colB.push(c2[0], c2[1], c2[2]);
      }
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const a = i * segs + j, b = i * segs + (j + 1) % segs, c = (i + 1) * segs + j, d = (i + 1) * segs + (j + 1) % segs;
      idx.push(a, c, b, b, c, d);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setAttribute('colorB', new T.Float32BufferAttribute(colB, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  M.fish = function (kind) {
    const sp = FISH_SPEC[kind] || FISH_SPEC.tuna;
    const P = (geo, hex, hexB, o) => G.part(geo, hex, Object.assign({ hexB }, o));
    const parts = [M.fishBody(kind)];
    const fin = sp.fin;
    const H = sp.H, W = sp.W;
    // dorsal fin (swept back) + small second dorsal
    parts.push(P(extrudeFin(finShape([[0.11, 0], [0.05, H * 0.42, -0.04, H * 0.78], [-0.1, H * 1.0, -0.14, 0], [-0.13, 0, 0.11, 0]]), 0.012), fin[0], fin[1], { y: H * 0.8, x: 0.02, flat: true }));
    parts.push(P(extrudeFin(finShape([[0.07, 0], [0.02, H * 0.3, -0.03, H * 0.5], [-0.0, 0, 0.07, 0]]), 0.01), fin[0], fin[1], { y: H * 0.5, x: -0.2, flat: true }));
    // pectoral fins
    for (const sgn of [1, -1]) {
      const shape = finShape([[0.0, 0], [-0.02, -0.05, -0.1, -0.13], [-0.04, -0.02, 0.05, -0.01]]);
      const g = extrudeFin(shape, 0.01);
      parts.push(P(g, fin[0], fin[1], { x: 0.24, y: -H * 0.35, z: sgn * W * 0.78, rx: sgn * 1.0, ry: sgn * 0.35, flat: true }));
    }
    // anal fin + keel
    parts.push(P(extrudeFin(finShape([[0.05, 0], [0.0, -H * 0.5, -0.04, -H * 0.85], [-0.05, 0, 0.05, 0]]), 0.01), fin[0], fin[1], { x: -0.12, y: -H * 0.55, flat: true }));
    // crescent tail
    const tail = finShape([[-0.33, 0.012], [-0.4, 0.05, -0.47, 0.2], [-0.5, 0.27, -0.455, 0.16], [-0.42, 0.04, -0.4, 0], [-0.455, -0.16, -0.5, -0.27], [-0.47, -0.2, -0.4, -0.05], [-0.33, -0.012, -0.33, 0.012]]);
    parts.push(P(extrudeFin(tail, 0.014), fin[0], fin[1], { y: H * 0.22, flat: true }));
    // eyes (white + dark pupil) on both sides
    const eyeX = BODY_X0 + BODY_LEN * 0.86, eyeY = H * 0.3, eyeZ = W * 0.62;
    const sph = new T.SphereGeometry(1, 10, 8);
    for (const sgn of [1, -1]) {
      parts.push(P(sph, 0xf4f8ff, 0xfff3d6, { x: eyeX, y: eyeY, z: sgn * eyeZ, s: 0.027 }));
      parts.push(P(sph, 0x16233b, 0x16233b, { x: eyeX + 0.009, y: eyeY + 0.002, z: sgn * (eyeZ + 0.012), s: 0.018 }));
      // mouth line + gill arc
    }
    if (kind === 'giant') {                      // teeth along the jaw + a spiny back
      const cone = new T.ConeGeometry(0.009, 0.026, 5);
      for (const sgn of [1, -1]) for (let i = 0; i < 9; i++) {
        const t = 0.82 + i * 0.018;
        parts.push(P(cone, 0xf6f6ff, 0xfff0c8, { x: BODY_X0 + BODY_LEN * t, y: -H * (0.5 - i * 0.025), z: sgn * W * (0.52 - i * 0.045), rz: Math.PI }));
      }
      for (let i = 0; i < 4; i++) parts.push(P(new T.ConeGeometry(0.014, 0.07, 5), fin[0], fin[1], { x: -0.12 + i * 0.075, y: H * (1.0 - i * 0.04), rz: 0.35 }));
    }
    return G.merge(parts, true);
  };

  /** Broken ice crystals and plates ringed around a frozen fish (unit-length fish space). */
  M.iceShards = function (kind) {
    const sp = FISH_SPEC[kind] || FISH_SPEC.tuna, r = rngOf(kind.length * 977 + 5), P = G.part, parts = [];
    const cone = new T.ConeGeometry(1, 1, 4), plate = new T.BoxGeometry(1, 0.2, 0.7);
    const ax = 0.46, az = sp.W * 1.35 + 0.025, cx = 0.07;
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

  // ---- characters -----------------------------------------------------------
  function limb(len, r) { return new T.CapsuleGeometry(r, len, 3, 8); }
  /** Customer: pale-blue parka crowd member (merged, facing +z, ~1.25 m tall). */
  M.customer = function () {
    const P = G.part, sph = new T.SphereGeometry(1, 12, 10);
    const parts = [];
    const bell = new T.LatheGeometry([[0.0, 0.07], [0.24, 0.07], [0.31, 0.16], [0.31, 0.46], [0.26, 0.78], [0.0, 0.86]].map(p => new T.Vector2(p[0], p[1])), 14);
    parts.push(P(bell, 0x72b6e2, { sx: 1, sy: 1, sz: 0.9 }));
    parts.push(P(sph, 0x86c6ec, { y: 1.0, sx: 0.31, sy: 0.29, sz: 0.31 }));                 // hood
    parts.push(P(new T.TorusGeometry(0.19, 0.045, 6, 16), 0xe6f5fc, { y: 0.99, z: 0.2, rx: 0.15, sx: 1, sy: 1.05 })); // fur trim
    parts.push(P(sph, 0xc99c7c, { y: 0.97, z: 0.2, sx: 0.15, sy: 0.15, sz: 0.1 }));            // face
    for (const sgn of [1, -1]) {
      parts.push(P(sph, 0x23232b, { x: sgn * 0.055, y: 1.0, z: 0.285, s: 0.02 }));
      parts.push(P(new T.BoxGeometry(0.13, 0.12, 0.26), 0x4a3a34, { x: sgn * 0.13, y: 0.07, z: 0.04 }));
      parts.push(P(limb(0.2, 0.075), 0x72b6e2, { x: sgn * 0.29, y: 0.6, z: 0.1, rx: -0.9 }));
      parts.push(P(sph, 0x5a4137, { x: sgn * 0.27, y: 0.52, z: 0.26, s: 0.08 }));
    }
    return G.merge(parts);
  };
  /** The explorer: blue parka, white fur hood, orange backpack. Returns a Group
   *  with named parts for animation. */
  M.player = function (mats, pal) {
    pal = Object.assign({ parka: 0x2f86f0, hood: 0x3d93ff, pack: 0xe8872a, roll: 0xe6c15b }, pal || {});
    const g = new T.Group();
    const sph = new T.SphereGeometry(1, 14, 12);
    const body = [], P = G.part;
    const bell = new T.LatheGeometry([[0.0, 0.1], [0.3, 0.1], [0.37, 0.22], [0.37, 0.56], [0.3, 0.92], [0.0, 1.0]].map(p => new T.Vector2(p[0], p[1])), 16);
    body.push(P(bell, pal.parka, { sz: 0.9 }));
    body.push(P(new T.TorusGeometry(0.335, 0.045, 6, 18), 0x5a4034, { y: 0.5, rx: Math.PI / 2, sz: 0.9 }));  // belt
    body.push(P(new T.BoxGeometry(0.16, 0.16, 0.12), 0x6a4c3a, { x: 0.3, y: 0.46, z: 0.12 }));              // pouch
    body.push(P(sph, pal.hood, { y: 1.16, sx: 0.37, sy: 0.34, sz: 0.37 }));                                   // hood
    body.push(P(new T.TorusGeometry(0.235, 0.075, 8, 20), 0xf6fbff, { y: 1.14, z: 0.24, rx: 0.12, sy: 1.08 })); // fur ring
    body.push(P(sph, 0xf2c9a5, { y: 1.11, z: 0.25, sx: 0.17, sy: 0.16, sz: 0.1 }));
    for (const sgn of [1, -1]) {
      body.push(P(sph, 0x1f2430, { x: sgn * 0.065, y: 1.14, z: 0.345, s: 0.024 }));
      body.push(P(sph, 0xf6fbff, { x: sgn * 0.3, y: 1.0, z: -0.06, sx: 0.12, sy: 0.12, sz: 0.2 }));           // fur on the shoulders
    }
    // backpack with bedroll + straps
    body.push(P(G.roundedBox(0.5, 0.56, 0.3, 0.07, 2), pal.pack, { y: 0.66, z: -0.34 }));
    body.push(P(new T.CylinderGeometry(0.12, 0.12, 0.54, 12), pal.roll, { y: 1.02, z: -0.34, rz: Math.PI / 2 }));
    for (const sgn of [1, -1]) body.push(P(new T.BoxGeometry(0.05, 0.5, 0.06), 0x3b3b44, { x: sgn * 0.17, y: 0.68, z: -0.2, rx: -0.1 }));
    const bodyMesh = new T.Mesh(G.merge(body), mats.lit);
    bodyMesh.castShadow = true; bodyMesh.name = 'body';
    g.add(bodyMesh);
    const mk = (geoParts, name, x, y, z) => {
      const grp = new T.Group(); grp.name = name; grp.position.set(x, y, z);
      const m = new T.Mesh(G.merge(geoParts), mats.lit); m.castShadow = true; grp.add(m); g.add(grp); return grp;
    };
    for (const [name, sgn] of [['legL', 1], ['legR', -1]]) {
      mk([P(new T.BoxGeometry(0.2, 0.28, 0.32), 0x4b3a33, { y: -0.1, z: 0.04 }), P(new T.BoxGeometry(0.2, 0.1, 0.34), 0x2c4a86, { y: 0.1, z: 0.0 })], name, sgn * 0.17, 0.2, 0);
    }
    for (const [name, sgn] of [['armL', 1], ['armR', -1]]) {
      const arm = mk([P(limb(0.28, 0.1), pal.parka, { y: -0.2 }), P(sph, 0xf6fbff, { y: -0.43, s: 0.12 }), P(sph, 0x4a3a34, { y: -0.5, s: 0.1 })], name, sgn * 0.42, 0.88, 0.02);
      arm.rotation.z = -sgn * 0.18;
    }
    // hand-held ice cutter: a spinning toothed disc on a rod, held out in front (visible while sawing)
    const saw = new T.Group(); saw.name = 'saw'; saw.visible = false;
    const disc = new T.Group(); disc.name = 'sawDisc';
    const dm = new T.Mesh(G.merge([P(G.sawBlade(0.52, 20, 0.07), 0xb4bfcd, {}), P(new T.CylinderGeometry(0.13, 0.13, 0.16, 12), 0xd04a38, {})]), mats.metal);
    dm.castShadow = true; disc.add(dm); saw.add(disc);
    const frame = G.merge([
      G.cyl([0, 0.1, -0.08], [0, 0.8, -0.66], 0.04, 0x3a3f4c, 6),
      P(G.roundedBox(0.13, 0.13, 0.3, 0.04, 2), 0xd04a38, { y: 0.84, z: -0.7, rx: 0.9 }),
      P(new T.TorusGeometry(0.55, 0.045, 6, 16, Math.PI), 0xd04a38, { y: 0.11, rx: Math.PI / 2, ry: Math.PI }),
    ]);
    const fm = new T.Mesh(frame, mats.lit); fm.castShadow = true; saw.add(fm);
    saw.position.set(0, 0.1, 0.98);
    g.add(saw);
    return g;
  };

  // ---- machines & props -------------------------------------------------------
  M.arch = function () {
    const parts = [], P = G.part, R = 2.0;
    const torus = new T.TorusGeometry(R, 0.23, 10, 40, Math.PI);
    for (const dx of [-0.5, 0.5]) parts.push(P(torus, 0x9a9cac, { x: dx, y: 0.08, ry: Math.PI / 2 }));
    // inner wooden slats (stair-stepped lining)
    const N = 26;
    for (let i = 0; i < N; i++) {
      const a = (i + 0.5) / N * Math.PI;
      const wood = i % 2 ? 0xc98f58 : 0xdca56c;
      parts.push(P(new T.BoxGeometry(0.98, 0.07, (Math.PI * R) / N * 0.95), wood, { y: 0.08 + Math.sin(a) * (R - 0.15), z: Math.cos(a) * (R - 0.15), rx: -(Math.PI / 2 - a) + Math.PI / 2 * 0 }));
    }
    return { arch: G.merge(parts), R };
  };
  M.archBase = function () {
    return G.merge([G.part(G.roundedBox(1.2, 0.26, 1.2, 0.08, 2), 0x3a3b4a, { y: 0.13 })]);
  };
  M.slicerBody = function () {
    const P = G.part, parts = [];
    parts.push(P(G.roundedBox(3.6, 0.26, 3.3, 0.09, 2), 0x2f3b4f, { x: 1.7, y: 0.13 }));                       // base slab
    parts.push(P(G.roundedBox(3.1, 1.75, 2.8, 0.26, 4), 0x00a4d6, { x: 1.7, y: 1.16 }));                         // body
    parts.push(P(G.roundedBox(2.7, 0.08, 2.4, 0.04, 2), 0x00b2dc, { x: 1.85, y: 2.02 }));                         // top sheen plate
    // entry frame: four silver bars around a dark recessed opening
    const fx = 0.02;
    parts.push(P(G.roundedBox(0.3, 0.22, 2.7, 0.08, 2), 0xbac2cf, { x: fx, y: 1.95 }));
    parts.push(P(G.roundedBox(0.3, 0.2, 2.7, 0.08, 2), 0xbac2cf, { x: fx, y: 0.36 }));
    for (const sgn of [-1, 1]) parts.push(P(G.roundedBox(0.3, 1.78, 0.34, 0.08, 2), 0xbac2cf, { x: fx, y: 1.17, z: sgn * 1.2 }));
    parts.push(P(new T.BoxGeometry(0.1, 1.2, 2.1), 0x131925, { x: 0.12, y: 1.15 }));                               // mouth recess
    parts.push(P(G.roundedBox(0.52, 1.18, 0.12, 0.2, 4), 0xb7c0cd, { x: 0.45, y: 0.66, z: 1.43 }));               // door plate
    parts.push(P(new T.CylinderGeometry(0.16, 0.16, 0.07, 16), 0x8b94a2, { x: 0.55, y: 1.1, z: 1.5, rx: Math.PI / 2 }));
    parts.push(P(new T.BoxGeometry(0.2, 1.1, 1.9), 0x131925, { x: 3.27, y: 0.95 }));                                // output opening (east)
    parts.push(P(G.roundedBox(0.6, 0.12, 2.0, 0.05, 2), 0xbac2cf, { x: 3.5, y: 0.34 }));                           // output lip
    return G.merge(parts);
  };
  M.sawBlade = function () {
    const P = G.part;
    return G.merge([
      P(G.sawBlade(0.74, 24, 0.12), 0x9aa3b0, {}),
      P(new T.CylinderGeometry(0.26, 0.26, 0.2, 18), 0xd2d9e2, {}),
      P(new T.CylinderGeometry(0.12, 0.12, 0.26, 12), 0x6c7684, {}),
    ]);
  };
  M.conveyorFrame = function (len) {
    const P = G.part;
    const parts = [];
    for (const sgn of [1, -1]) {
      parts.push(P(G.roundedBox(len, 0.4, 0.24, 0.07, 2), 0x8a5a46, { x: len / 2, y: 0.2, z: sgn * 1.12 }));
      parts.push(P(new T.BoxGeometry(len - 0.2, 0.05, 0.1), 0xa8735c, { x: len / 2, y: 0.4, z: sgn * 1.12 }));
    }
    parts.push(P(new T.BoxGeometry(len, 0.12, 2.04), 0x2c2e3a, { x: len / 2, y: 0.06 }));
    return G.merge(parts);
  };
  M.winch = function (mats) {
    const g = new T.Group(), P = G.part, sph = new T.SphereGeometry(1, 12, 10);
    const base = G.merge([P(G.roundedBox(1.5, 0.22, 1.5, 0.08, 2), 0x2c3140, { y: 0.11 }), P(new T.CylinderGeometry(0.34, 0.44, 0.5, 16), 0x59606e, { y: 0.45 })]);
    const b = new T.Mesh(base, mats.lit); b.castShadow = true; g.add(b);
    const barrel = new T.Group(); barrel.name = 'barrel'; barrel.position.set(0, 0.85, 0);
    const bp = [
      P(new T.CylinderGeometry(0.27, 0.27, 1.5, 18), 0x2f8bff, { x: 0.55, rz: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.285, 0.285, 0.12, 18), 0xc8d0da, { x: 0.18, rz: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.285, 0.285, 0.12, 18), 0xc8d0da, { x: 0.9, rz: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.3, 0.3, 0.3, 18), 0x1d62c9, { x: -0.3, rz: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.05, 0.05, 0.5, 8), 0x2d3340, { x: -0.1, y: 0.42, rx: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.075, 0.075, 0.2, 10), 0x1f232d, { x: -0.1, y: 0.42, z: 0.28, rx: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.075, 0.075, 0.2, 10), 0x1f232d, { x: -0.1, y: 0.42, z: -0.28, rx: Math.PI / 2 }),
    ];
    // trident head on the muzzle
    for (const z of [-0.16, 0, 0.16]) bp.push(P(new T.CylinderGeometry(0.018, 0.026, 0.55, 6), 0x9aa3b0, { x: 1.42, z, rz: Math.PI / 2 }));
    bp.push(P(new T.BoxGeometry(0.06, 0.05, 0.42), 0x9aa3b0, { x: 1.16 }));
    const bm = new T.Mesh(G.merge(bp), mats.lit); bm.castShadow = true;
    barrel.add(bm);
    g.add(barrel);
    return g;
  };
  M.log = function () {
    const P = G.part;
    const side = new T.CylinderGeometry(0.21, 0.235, 1.3, 14, 1, true);
    const parts = [
      P(side, 0xd89548, { y: 0.65, hexB: 0xd89548 }),
      P(new T.CylinderGeometry(0.205, 0.205, 0.04, 14), 0xf0c27c, { y: 1.3 }),
      P(new T.TorusGeometry(0.205, 0.022, 5, 14), 0xe2a95f, { y: 1.3, rx: Math.PI / 2 }),
      P(new T.TorusGeometry(0.12, 0.012, 4, 12), 0xcf9448, { y: 1.325, rx: Math.PI / 2 }),
      P(new T.TorusGeometry(0.055, 0.01, 4, 10), 0xcf9448, { y: 1.325, rx: Math.PI / 2 }),
    ];
    // shade the lower trunk darker for contact shadow
    const g = G.merge(parts);
    const pos = g.attributes.position, col = g.attributes.color;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), k = 0.72 + 0.28 * smooth(0, 0.55, y);
      col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
    }
    return g;
  };
  M.post = function () {          // rope-fence post (small log)
    const P = G.part;
    return G.merge([P(new T.CylinderGeometry(0.1, 0.12, 1.0, 8), 0x9c6b3e, { y: 0.5 }), P(new T.CylinderGeometry(0.1, 0.1, 0.03, 8), 0xe2b77a, { y: 1.0 })]);
  };
  M.pine = function (variant) {
    const P = G.part, parts = [];
    const tiers = 4 + (variant % 2);
    parts.push(P(new T.CylinderGeometry(0.18, 0.26, 0.9, 6), 0x6b5648, { y: 0.45, flat: true }));
    for (let i = 0; i < tiers; i++) {
      const k = 1 - i / (tiers + 0.5);
      const r = 1.5 * k + 0.2, h = 1.2 * k + 0.5, y = 0.8 + i * 0.78 * 0.92;
      parts.push(P(new T.ConeGeometry(r * 1.1, h * 0.42, 7), i % 2 ? 0x86abc2 : 0x7ba2ba, { y: y + h * 0.21, flat: true }));   // shaded boughs peeking out under the snow
      parts.push(P(new T.ConeGeometry(r * 0.97, h, 7), i % 2 ? 0xf4f8ff : 0xeaf2fc, { y: y + h * 0.52, flat: true }));            // snow-laden tier
    }
    return G.merge(parts);
  };
  M.rock = function () {
    return G.merge([G.part(new T.IcosahedronGeometry(1, 0), 0xdfe6f2, { flat: true, sy: 0.55 })]);
  };
  M.steak = function () {
    const P = G.part, parts = [];
    const R = 0.42, rim = new T.CylinderGeometry(R, R * 0.96, 0.14, 24, 1, true);
    parts.push(P(rim, 0xc9501f, {}));
    parts.push(P(new T.CylinderGeometry(R * 0.96, R * 0.96, 0.02, 24), 0xb8431a, { y: -0.07 }));
    // top: concentric ring bands for the salmon-steak look
    const bands = [[0, 0.1, 0xf9b88a], [0.1, 0.2, 0xf27a3a], [0.2, 0.3, 0xee6224], [0.3, 0.38, 0xf68a48], [0.38, 0.42, 0xcc4a1c]];
    for (const [a, b, hex] of bands) {
      const geo = a === 0 ? new T.CircleGeometry(b, 24) : new T.RingGeometry(a, b + 0.002, 24, 1);
      parts.push(P(geo, hex, { y: 0.071, rx: -Math.PI / 2 }));
    }
    return G.merge(parts);
  };
  M.bundle = function () {                 // one banknote bundle
    const P = G.part, parts = [];
    for (let i = 0; i < 4; i++) parts.push(P(new T.BoxGeometry(0.62, 0.03, 0.31), i % 2 ? 0x2cbc2c : 0x38d338, { y: 0.015 + i * 0.03 }));
    parts.push(P(new T.BoxGeometry(0.64, 0.126, 0.08), 0xe9ffe0, { y: 0.063 }));
    parts.push(P(new T.CylinderGeometry(0.095, 0.095, 0.01, 14), 0x1d9a2a, { y: 0.125 }));
    return G.merge(parts);
  };
  M.bill = function () {                   // single flat note for flying / back stack
    const P = G.part;
    return G.merge([P(new T.BoxGeometry(0.46, 0.045, 0.3), 0x3fdc3b, {}), P(new T.CylinderGeometry(0.075, 0.075, 0.012, 12), 0x1fa22c, { y: 0.026 })]);
  };

  root.EmberholdGfx = G;
})(typeof window !== 'undefined' ? window : globalThis);
