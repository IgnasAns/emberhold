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
    function face(u, v, fn, turn) {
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
        if (turn) idx.push(a, b, c, b, e, c); else idx.push(a, c, b, b, c, e);      // always wound so that the outside faces out
      }
    }
    face(az, ay, (u, v) => [w / 2, v, -u], true);     // +x
    face(az, ay, (u, v) => [-w / 2, v, u], true);     // -x
    face(ax, az, (u, v) => [u, h / 2, v]);      // +y
    face(ax, az, (u, v) => [u, -h / 2, -v]);    // -y
    face(ax, ay, (u, v) => [u, v, d / 2], true);      // +z
    face(ax, ay, (u, v) => [-u, v, -d / 2], true);    // -z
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
  /** The yard floor. Every lake has its own: warm deck, rose tiles, mint slabs, violet deck, brick, slate. */
  const FLOORS = [
    { cut: 'deck', tones: ['#f3d3a2', '#eecb96', '#f6daae', '#eac48c'], gap: '#c08e5a', edge: 0x9a6236 },
    { cut: 'tile', tones: ['#f7cfd6', '#eca9ba'], gap: '#d98a9f', edge: 0xb9506f },
    { cut: 'slab', tones: ['#bfe0c4', '#b2d7ba', '#cde8cf', '#a9cfb2'], gap: '#7fb08d', edge: 0x3f8a63 },
    { cut: 'deck', tones: ['#c3aee6', '#b8a1df', '#cdbbec', '#ae96d8'], gap: '#7d63b3', edge: 0x5f45a0 },
    { cut: 'slab', tones: ['#eda06a', '#e5935c', '#f2ae7b', '#dc8750'], gap: '#b86a3a', edge: 0xa65222 },
    { cut: 'tile', tones: ['#a9bacb', '#8fa4b9'], gap: '#6f869e', edge: 0x44607e },
  ];
  G.floorOf = lake => FLOORS[(lake || 0) % FLOORS.length];
  G.yardTexture = function (lake) {
    const S = 512, c = cv(S, S), g = c.getContext('2d'), r = rngOf(11), L = G.floorOf(lake);
    g.fillStyle = L.gap; g.fillRect(0, 0, S, S);
    const block = (x, y, w, h, tone) => {                    // one board or stone: rounded, lit along its top, shaded along its foot
      g.fillStyle = tone; roundRect(g, x + 1.5, y + 1.5, w - 3, h - 3, 6); g.fill();
      g.fillStyle = 'rgba(255,255,255,.2)'; roundRect(g, x + 4, y + 3, w - 8, 3, 1.5); g.fill();
      g.fillStyle = 'rgba(70,30,30,.1)'; roundRect(g, x + 4, y + h - 6, w - 8, 3, 1.5); g.fill();
    };
    if (L.cut === 'deck') {
      for (let k = 0; k < 8; k++) {
        const off = (k * 197) % S;                           // two boards to a row, joints staggered
        for (const [a, w] of [[0, 300], [300, 212]]) for (const wrap of [0, -S]) {
          const x = (off + a) % S + wrap; if (x + w < 0) continue;
          block(x, k * 64, w, 64, L.tones[(k * 3 + (a ? 1 : 0)) % L.tones.length]);
          g.strokeStyle = 'rgba(110,60,20,.13)'; g.lineWidth = 2;
          for (const y of [20, 34, 47]) { g.beginPath(); g.moveTo(x + 16, k * 64 + y); g.quadraticCurveTo(x + w / 2, k * 64 + y + ((k + y) % 3 - 1) * 7, x + w - 16, k * 64 + y); g.stroke(); }
          g.fillStyle = 'rgba(90,50,20,.4)';
          for (const nx of [x + 12, x + w - 12]) for (const ny of [16, 48]) { g.beginPath(); g.arc(nx, k * 64 + ny, 2.6, 0, TAU); g.fill(); }
        }
      }
    } else if (L.cut === 'tile') {
      for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) block(x * S / 6, y * S / 6, S / 6, S / 6, L.tones[(x + y) % 2]);
    } else {
      for (let y = 0; y < 6; y++) for (let x = -1; x < 4; x++) block(x * S / 4 + (y % 2) * S / 8, y * S / 6, S / 4, S / 6, L.tones[(((x + 4) % 4) * 3 + y * 2) % L.tones.length]);
    }
    for (let i = 0; i < 26; i++) {                           // soft wear, so it never looks like wallpaper
      const x = r() * S, y = r() * S, rad = 40 + r() * 90, light = r() < 0.55;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        gr.addColorStop(0, light ? 'rgba(255,245,225,.13)' : 'rgba(90,40,40,.07)'); gr.addColorStop(1, light ? 'rgba(255,245,225,0)' : 'rgba(90,40,40,0)');
        g.fillStyle = gr; g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
      }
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
    const font = `700 ${size}px Fredoka,"Arial Rounded MT Bold","Arial Black",sans-serif`;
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
  G.bubbleTexture = function () {
    const S = 256, c = cv(S, S), g = c.getContext('2d');
    g.fillStyle = 'rgba(30,40,60,.45)'; g.beginPath(); g.arc(128, 124, 100, 0, TAU); g.fill();   // soft shadow ring
    g.beginPath();
    g.arc(128, 112, 92, 0, TAU);
    g.moveTo(104, 190); g.lineTo(128, 238); g.lineTo(152, 190); g.closePath();
    g.fillStyle = '#ffffff'; g.fill();
    g.lineWidth = 8; g.strokeStyle = '#14203c'; g.stroke();
    g.beginPath(); g.arc(128, 112, 78, 0, TAU); g.fillStyle = '#dcebfb'; g.fill();
    const t = tex(c), steak = () => { if (G.pic(g, 'task-sold', 128, 110, 142)) t.needsUpdate = true; else if (typeof setTimeout === 'function') setTimeout(steak, 250); };
    steak();
    return t;
  };
  // ---- rendered icons on canvases: the sheet and the cell are read from css/icons.css
  const pics = {};
  G.picsReady = 0;                                                      // goes up when a sheet arrives: redraw then
  G.pic = function (g, name, x, y, size) {
    if (typeof getComputedStyle !== 'function' || !document.body) return false;
    let c = pics[name];
    if (!c) {
      const el = document.createElement('span'); el.className = 'ic ic-' + name; document.body.appendChild(el);
      const st = getComputedStyle(el), url = (/url\("?([^")]+)/.exec(st.backgroundImage) || [])[1], nums = v => String(v).split(' ').map(n => parseFloat(n) / 100), [w, h] = nums(st.backgroundSize), [px, py] = nums(st.backgroundPosition);
      el.remove();
      if (!url) return false;
      const sheet = pics[url] || (pics[url] = new Image());
      if (!sheet.src) { sheet.onload = () => { G.picsReady++; }; sheet.src = url; }
      c = pics[name] = { img: sheet, w, h, i: Math.round(px * (w - 1)), j: Math.round(py * (h - 1)) };
    }
    if (!c.img.naturalWidth) return false;
    const sw = c.img.naturalWidth / c.w, sh = c.img.naturalHeight / c.h;
    g.drawImage(c.img, c.i * sw, c.j * sh, sw, sh, x - size / 2, y - size / 2, size, size);
    return true;
  };

  // ---- pad (floor button) -------------------------------------------------
  G.padCanvas = function () { return cv(256, 256); };
  /** (Re)draw a pad: outlined plate, white corner brackets, picture, remaining cost. */
  G.drawPad = function (canvas, type, remaining, o) {
    o = o || {};
    const S = canvas.width, g = canvas.getContext('2d');
    g.clearRect(0, 0, S, S);
    const m = S * 0.1, w = S - m * 2, r = S * 0.13;
    const look = type === 'lake' ? ['#ffd95e', '#f39a1c', '#ffeeb0'] : o.afford ? ['#6ddc62', '#259a3a', '#c6f7b4'] : ['#5677b4', '#2f4779', '#b9d2f5'];
    const fill = g.createLinearGradient(0, m, 0, m + w); fill.addColorStop(0, look[0]); fill.addColorStop(1, look[1]);
    roundRect(g, m, m, w, w, r); g.fillStyle = fill; g.fill();
    if (o.progress > 0) {                      // paid-so-far fill rising from the bottom
      g.save(); roundRect(g, m, m, w, w, r); g.clip();
      g.fillStyle = type === 'lake' ? 'rgba(255,255,255,.4)' : 'rgba(94,214,255,.5)'; g.fillRect(m, m + w * (1 - o.progress), w, w * o.progress);
      g.restore();
    }
    const e = S * 0.03; roundRect(g, m + e, m + e, w - e * 2, w - e * 2, r - e); g.lineWidth = S * 0.012; g.strokeStyle = look[2]; g.globalAlpha = 0.75; g.stroke(); g.globalAlpha = 1;
    roundRect(g, m, m, w, w, r); g.lineWidth = S * 0.03; g.strokeStyle = '#14203c'; g.stroke();
    g.strokeStyle = '#f4f6fa'; g.lineWidth = S * 0.03; g.lineCap = 'round';
    const cr = S * 0.075, o2 = S * 0.03;
    for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {   // corner brackets sit just outside the plate
      const cx = sx ? S - o2 - cr : o2 + cr, cy = sy ? S - o2 - cr : o2 + cr;
      const a0 = (sx ? (sy ? 0 : -Math.PI / 2) : (sy ? Math.PI / 2 : Math.PI)) - 0.05;
      g.beginPath(); g.arc(cx, cy, cr, a0, a0 + Math.PI / 2 + 0.1); g.stroke();
    }
    G.pic(g, 'pad-' + type, S * 0.5, S * 0.4, S * 0.56);
    // remaining cost with a small bundle of cash, centred together
    const label = typeof remaining === 'number' ? G.compact(remaining) : String(remaining), bill = S * 0.21;
    g.save();
    g.font = `700 ${S * 0.2}px Fredoka,"Arial Rounded MT Bold","Arial Black",sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const tw = g.measureText(label).width, x = S * 0.5 - (bill + tw) / 2;
    G.pic(g, 'cash', x + bill * 0.42, S * 0.775, bill);
    g.lineWidth = S * 0.055; g.strokeStyle = '#14203c'; g.strokeText(label, x + bill * 0.95, S * 0.785);
    g.fillStyle = '#fff'; g.fillText(label, x + bill * 0.95, S * 0.785);
    g.restore();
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

  // the fish live in fishery-fish.js

  // ---- characters -----------------------------------------------------------
  function limb(len, r) { return new T.CapsuleGeometry(r, len, 3, 8); }
  /** Customer: pale-blue parka crowd member (merged, facing +z, ~1.25 m tall). */
  /** A villager in winter clothes. Parts tagged with a light grey `colorB` take the
   *  coat colour or the hat colour that the crowd mesh gives each person (see G.crowdMaterial). */
  M.customer = function () {
    const P = G.part, sph = new T.SphereGeometry(1, 10, 7), dot = new T.SphereGeometry(1, 6, 4), speck = new T.OctahedronGeometry(1.15, 0), parts = [];
    const coat = (geo, hex, o) => P(geo, hex, Object.assign({ hexB: 0xff0000 }, o)), hat = (geo, hex, o) => P(geo, hex, Object.assign({ hexB: 0x00ff00 }, o)), own = (geo, hex, o) => P(geo, hex, Object.assign({ hexB: 0x000000 }, o));
    const lathe = pts => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), 11);
    parts.push(coat(lathe([[0.0, 0.12], [0.27, 0.12], [0.33, 0.2], [0.32, 0.46], [0.26, 0.78], [0.0, 0.86]]), 0xffffff, { sz: 0.9 }));
    parts.push(own(new T.TorusGeometry(0.3, 0.05, 3, 10), 0xf3f8fd, { y: 0.17, rx: Math.PI / 2, sy: 0.92 }));                 // fur hem
    parts.push(own(new T.TorusGeometry(0.305, 0.028, 3, 11), 0x5b3d2e, { y: 0.45, rx: Math.PI / 2, sy: 0.92 }));             // belt
    parts.push(own(new T.BoxGeometry(0.1, 0.09, 0.04), 0xffc83d, { y: 0.45, z: 0.29 }));
    parts.push(hat(new T.TorusGeometry(0.19, 0.075, 5, 10), 0xe6e6e6, { y: 0.79, rx: Math.PI / 2 }));                          // scarf
    parts.push(hat(new T.BoxGeometry(0.11, 0.3, 0.05), 0xd8d8d8, { x: 0.13, y: 0.64, z: 0.27, rx: -0.12, rz: 0.1 }));
    parts.push(own(sph, 0xf0bd98, { y: 0.99, sx: 0.25, sy: 0.24, sz: 0.24 }));                                                // head
    parts.push(own(speck, 0xf09a86, { y: 0.96, z: 0.235, s: 0.045 }));                                                          // nose
    parts.push(hat(new T.SphereGeometry(1, 11, 4, 0, TAU, 0, Math.PI / 2), 0xffffff, { y: 1.05, sx: 0.275, sy: 0.27, sz: 0.27 })); // woolly hat, its rim and bobble
    parts.push(own(new T.TorusGeometry(0.255, 0.052, 5, 11), 0xf7fafd, { y: 1.07, rx: Math.PI / 2 }));
    parts.push(own(dot, 0xffffff, { y: 1.35, s: 0.085 }));
    for (const sgn of [1, -1]) {
      parts.push(own(speck, 0x23232b, { x: sgn * 0.085, y: 1.0, z: 0.215, s: 0.032 }));
      parts.push(own(new T.BoxGeometry(0.15, 0.15, 0.27), 0x4a3a34, { x: sgn * 0.13, y: 0.075, z: 0.04 }));
      parts.push(coat(new T.CapsuleGeometry(0.08, 0.2, 2, 6), 0xe2e2e2, { x: sgn * 0.29, y: 0.6, z: 0.1, rx: -0.9 }));
      parts.push(hat(dot, 0xd8d8d8, { x: sgn * 0.27, y: 0.52, z: 0.26, s: 0.085 }));                                          // mitten
    }
    return G.merge(parts, true);
  };
  /** Paints each villager: instanceColor is the coat, instanceHat the hat, scarf and mittens. */
  G.crowdMaterial = function (base) {
    const m = base.clone();
    m.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute vec3 colorB;\nattribute vec3 instanceHat;\n' + sh.vertexShader.replace('#include <color_vertex>',
        '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n vColor.xyz = color.xyz * mix( mix( vec3( 1.0 ), instanceHat, colorB.g ), instanceColor, colorB.r );\n#endif');
    };
    return m;
  };
  /** The explorer's outfits: colours, and what is worn on top (add gets the part list, the part maker and a ball). */
  const ring = (R, w) => new T.TorusGeometry(R, w, 8, 22), tubeOf = (pts, w) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), 18, w, 7), GOLD = 0xffc428;
  G.outfits = {
    classic: {},
    coral: { parka: 0xff6f61, hood: 0xff8a78, pack: 0x14b0ad, roll: 0xffe08a, legs: 0x0f7f86, add(b, P, ball) {      // diving mask pushed up, snorkel at the side
      b.push(P(new T.CapsuleGeometry(0.12, 0.2, 4, 12), 0x0f8f94, { y: 1.42, z: 0.2, rz: Math.PI / 2, rx: -0.6, sz: 0.7 }), P(new T.CapsuleGeometry(0.085, 0.2, 4, 12), 0xaef0ff, { y: 1.44, z: 0.245, rz: Math.PI / 2, rx: -0.6, sz: 0.7 }));
      b.push(P(ring(0.37, 0.03), 0x0f8f94, { y: 1.27, rx: Math.PI / 2 - 0.35 }), P(tubeOf([[0.2, 1.0, 0.33], [0.36, 1.02, 0.26], [0.43, 1.3, 0.1], [0.42, 1.68, 0.0]], 0.04), GOLD), P(new T.CylinderGeometry(0.055, 0.055, 0.12, 10), 0xe8412f, { x: 0.42, y: 1.7 }));
    } },
    forest: { parka: 0xc23b2c, hood: 0x3f8f45, pack: 0x7b4d2c, roll: 0x3f8f45, legs: 0x3b4d2c, add(b, P, ball) {       // checked shirt, full beard, axe on the pack
      for (const y of [0.34, 0.62]) b.push(P(ring(y < 0.5 ? 0.365 : 0.335, 0.03), 0x7c1f18, { y, rx: Math.PI / 2, sy: 0.92 }));
      for (let i = 0; i < 7; i++) { const a = Math.PI * (0.08 + 0.84 * i / 6); b.push(P(ball, i % 2 ? 0x9a5426 : 0x864619, { x: Math.cos(a) * 0.17, y: 1.04 - Math.sin(a) * 0.13, z: 0.33, s: 0.085 })); }
      b.push(P(new T.CylinderGeometry(0.03, 0.03, 0.95, 8), 0xc98f58, { x: -0.1, y: 0.86, z: -0.53, rz: 0.5 }), P(G.roundedBox(0.3, 0.2, 0.06, 0.03, 2), 0xc9d6e6, { x: -0.36, y: 1.2, z: -0.53, rz: 0.5 }), P(G.roundedBox(0.1, 0.22, 0.09, 0.02, 2), 0x55637c, { x: -0.3, y: 1.23, z: -0.53, rz: 0.5 }));
    } },
    storm: { parka: 0xffc21f, hood: 0xffcf45, pack: 0x35507f, roll: 0xe8412f, legs: 0x35507f, add(b, P, ball) {        // oilskins and a sou'wester
      b.push(P(new T.SphereGeometry(0.4, 20, 10, 0, TAU, 0, Math.PI / 2), 0xffb400, { y: 1.27, z: -0.02, sy: 0.72 }), P(new T.CylinderGeometry(0.4, 0.56, 0.1, 26), 0xffc21f, { y: 1.27, z: -0.05, rx: -0.16, sz: 1.08 }), P(ring(0.4, 0.03), 0x35507f, { y: 1.33, z: -0.02, rx: Math.PI / 2 }));
      for (const y of [0.4, 0.6, 0.8]) b.push(P(ball, 0x35507f, { y, z: y > 0.7 ? 0.31 : 0.335, s: 0.034 }));
    } },
    violet: { parka: 0x6d43d6, hood: 0x8a5cf0, pack: 0x2c2f66, roll: 0xffd95a, legs: 0x2c2f66, add(b, P, ball) {       // headlamp, stars on the coat
      b.push(P(ring(0.375, 0.035), 0x2c2f66, { y: 1.3, rx: Math.PI / 2 - 0.3 }), P(new T.CylinderGeometry(0.1, 0.12, 0.12, 16), 0x2c2f66, { y: 1.41, z: 0.33, rx: Math.PI / 2 - 0.25 }), P(ball, 0xfff3a8, { y: 1.42, z: 0.38, s: 0.095 }));
      for (const [x, y, z] of [[-0.2, 0.7, 0.25], [0.16, 0.8, 0.24], [0.0, 0.34, 0.345], [-0.26, 0.36, 0.23]]) b.push(P(new T.OctahedronGeometry(0.055), 0xffe27a, { x, y, z }));
    } },
    polar: { parka: 0xf4f8ff, hood: 0xf4f8ff, pack: 0x5fb6ee, roll: 0xe8412f, legs: 0xd3deec, add(b, P, ball) {        // a bear's head for a hood, a red scarf
      for (const s of [1, -1]) b.push(P(ball, 0xf4f8ff, { x: s * 0.25, y: 1.47, z: 0.02, sx: 0.13, sy: 0.13, sz: 0.08 }), P(ball, 0xf5b3bd, { x: s * 0.25, y: 1.47, z: 0.075, sx: 0.075, sy: 0.075, sz: 0.045 }), P(ball, 0x1f2430, { x: s * 0.11, y: 1.43, z: 0.245, s: 0.03 }));
      b.push(P(ball, 0xffffff, { y: 1.37, z: 0.31, sx: 0.12, sy: 0.085, sz: 0.1 }), P(ball, 0x1f2430, { y: 1.4, z: 0.395, sx: 0.045, sy: 0.034, sz: 0.03 }), P(ring(0.29, 0.07), 0xe8412f, { y: 0.89, rx: Math.PI / 2 }), P(G.roundedBox(0.13, 0.34, 0.06, 0.03, 2), 0xd0332a, { x: 0.13, y: 0.7, z: 0.32, rx: -0.1 }));
    } },
    royal: { parka: 0xd32f3a, hood: 0xb3202e, pack: GOLD, roll: 0xf4f8ff, legs: 0x7c1622, add(b, P, ball) {            // crown and gold trimmings
      b.push(P(new T.CylinderGeometry(0.27, 0.24, 0.15, 20), GOLD, { y: 1.52 }), P(ring(0.25, 0.035), 0xffe07a, { y: 1.46, rx: Math.PI / 2 }));
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; b.push(P(new T.ConeGeometry(0.075, 0.19, 8), GOLD, { x: Math.cos(a) * 0.23, y: 1.67, z: Math.sin(a) * 0.23 }), P(ball, i % 2 ? 0x2f86f0 : 0x43c63e, { x: Math.cos(a) * 0.25, y: 1.53, z: Math.sin(a) * 0.25, s: 0.042 }), P(ball, 0xfff0b0, { x: Math.cos(a) * 0.23, y: 1.77, z: Math.sin(a) * 0.23, s: 0.035 })); }
      b.push(P(ring(0.36, 0.05), 0xf6fbff, { y: 0.2, rx: Math.PI / 2, sy: 0.92 }), P(ring(0.335, 0.055), GOLD, { y: 0.5, rx: Math.PI / 2, sy: 0.93 }), P(G.roundedBox(0.16, 0.16, 0.07, 0.03, 2), 0xffe07a, { y: 0.5, z: 0.32 }));
    } },
    captain: { parka: 0x22407f, hood: 0x22407f, pack: 0x8a5a34, roll: 0xf4f8ff, legs: 0x16244a, add(b, P, ball) {      // white cap with a badge, brass buttons, epaulettes
      b.push(P(new T.CylinderGeometry(0.42, 0.37, 0.13, 26), 0xf8fbff, { y: 1.51, z: 0.0, rx: 0.1 }), P(new T.CylinderGeometry(0.36, 0.36, 0.11, 26), 0x16244a, { y: 1.41, z: 0.01, rx: 0.1 }), P(new T.SphereGeometry(0.36, 22, 8, 0, TAU, 0, 0.75), 0x10182c, { y: 1.13, z: 0.2, rx: 0.42, sz: 0.95 }), P(ring(0.36, 0.022), GOLD, { y: 1.37, z: 0.01, rx: Math.PI / 2 + 0.1 }), P(ball, GOLD, { y: 1.5, z: 0.4, sx: 0.075, sy: 0.085, sz: 0.04 }));
      for (const y of [0.34, 0.5, 0.66, 0.8]) for (const s of [1, -1]) b.push(P(ball, GOLD, { x: s * 0.09, y, z: y > 0.7 ? 0.3 : 0.33, s: 0.032 }));
      for (const s of [1, -1]) b.push(P(G.roundedBox(0.2, 0.06, 0.22, 0.03, 2), GOLD, { x: s * 0.33, y: 1.08, z: -0.02, rz: -s * 0.35 }));
    } },
  };
  /** The explorer: blue parka, white fur hood, orange backpack, or one of the outfits above.
   *  Returns a Group with named parts for animation. */
  M.player = function (mats, pal) {
    pal = Object.assign({ parka: 0x2f86f0, hood: 0x3d93ff, pack: 0xe8872a, roll: 0xe6c15b, legs: 0x2c4a86 }, pal || {});
    const g = new T.Group();
    const sph = new T.SphereGeometry(1, 14, 12);
    const body = [], P = G.part;
    const bell = new T.LatheGeometry([[0.0, 0.1], [0.3, 0.1], [0.37, 0.22], [0.37, 0.56], [0.3, 0.92], [0.0, 1.0]].map(p => new T.Vector2(p[0], p[1])), 16);
    body.push(P(bell, pal.parka, { sz: 0.9 }));
    body.push(P(new T.TorusGeometry(0.335, 0.045, 6, 18), 0x5a4034, { y: 0.5, rx: Math.PI / 2, sz: 0.9 }));  // belt
    body.push(P(new T.BoxGeometry(0.16, 0.16, 0.12), 0x6a4c3a, { x: 0.3, y: 0.46, z: 0.12 }));              // pouch
    body.push(P(sph, pal.hood, { y: 1.16, sx: 0.37, sy: 0.34, sz: 0.37 }));                                   // hood
    body.push(P(new T.TorusGeometry(0.235, 0.075, 8, 20), 0xf6fbff, { y: 1.14, z: 0.24, rx: 0.12, sy: 1.08 })); // fur ring
    body.push(P(sph, 0xf2c9a5, { y: 1.13, z: 0.24, sx: 0.215, sy: 0.21, sz: 0.165 }), P(sph, 0xe8a27e, { y: 1.09, z: 0.405, s: 0.034 }));      // face and nose
    for (const sgn of [1, -1]) {
      body.push(P(sph, 0x1f2430, { x: sgn * 0.075, y: 1.155, z: 0.388, sx: 0.024, sy: 0.032, sz: 0.02 }), P(sph, 0xf0a08a, { x: sgn * 0.13, y: 1.07, z: 0.353, sx: 0.035, sy: 0.024, sz: 0.02 }));
      body.push(P(sph, 0xf6fbff, { x: sgn * 0.3, y: 1.0, z: -0.06, sx: 0.12, sy: 0.12, sz: 0.2 }));           // fur on the shoulders
    }
    // backpack with bedroll + straps
    body.push(P(G.roundedBox(0.5, 0.56, 0.3, 0.07, 2), pal.pack, { y: 0.66, z: -0.34 }));
    body.push(P(new T.CylinderGeometry(0.12, 0.12, 0.54, 12), pal.roll, { y: 1.02, z: -0.34, rz: Math.PI / 2 }));
    for (const sgn of [1, -1]) body.push(P(new T.BoxGeometry(0.05, 0.5, 0.06), 0x3b3b44, { x: sgn * 0.17, y: 0.68, z: -0.2, rx: -0.1 }));
    if (pal.add) pal.add(body, P, sph);
    const bodyMesh = new T.Mesh(G.merge(body), mats.lit);
    bodyMesh.castShadow = true; bodyMesh.name = 'body';
    g.add(bodyMesh);
    const mk = (geoParts, name, x, y, z) => {
      const grp = new T.Group(); grp.name = name; grp.position.set(x, y, z);
      const m = new T.Mesh(G.merge(geoParts), mats.lit); m.castShadow = true; grp.add(m); g.add(grp); return grp;
    };
    for (const [name, sgn] of [['legL', 1], ['legR', -1]]) {
      mk([P(new T.BoxGeometry(0.2, 0.28, 0.32), 0x4b3a33, { y: -0.1, z: 0.04 }), P(new T.BoxGeometry(0.2, 0.1, 0.34), pal.legs, { y: 0.1, z: 0.0 })], name, sgn * 0.17, 0.2, 0);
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

  /** The pets. All of them look along +z, like the explorer. Named parts: 'petBody', and 'petLegA' / 'petLegB' for the two that trot. */
  M.pet = function (kind, mats) {
    const g = new T.Group(), P = G.part, ball = new T.SphereGeometry(1, 16, 12), body = [], legs = { A: [], B: [] };
    const eyes = (x, y, z, r, hex) => { for (const s of [1, -1]) body.push(P(ball, hex || 0x1b2130, { x: s * x, y, z, s: r }), P(ball, 0xffffff, { x: s * x + r * 0.35, y: y + r * 0.4, z: z + r * 0.75, s: r * 0.36 })); };
    const scarf = (hex, y, z, R, w) => body.push(P(new T.TorusGeometry(R, w, 8, 22), hex, { y, z, rx: Math.PI / 2 }), P(new T.CapsuleGeometry(w * 0.9, w * 3, 3, 8), hex, { x: R * 0.55, y: y - w * 2.4, z: z + R * 0.86, rz: 0.2, rx: -0.25 }));
    if (kind === 'penguin') {
      body.push(P(ball, 0x2b3a5c, { y: 0.42, sx: 0.29, sy: 0.38, sz: 0.27 }), P(ball, 0xfafdff, { y: 0.39, z: 0.07, sx: 0.225, sy: 0.31, sz: 0.225 }));
      body.push(P(ball, 0x2b3a5c, { y: 0.84, s: 0.225 }), P(ball, 0x2b3a5c, { y: 1.05, z: -0.02, sx: 0.03, sy: 0.07, sz: 0.03 }));
      for (const s of [1, -1]) {
        body.push(P(ball, 0xfafdff, { x: s * 0.075, y: 0.83, z: 0.105, sx: 0.115, sy: 0.13, sz: 0.125 }), P(ball, 0xffb3a0, { x: s * 0.13, y: 0.765, z: 0.175, s: 0.034 }));
        body.push(P(ball, 0x223050, { x: s * 0.31, y: 0.46, z: 0.01, sx: 0.055, sy: 0.22, sz: 0.12, rz: s * 0.42 }), P(ball, 0xff9a2e, { x: s * 0.12, y: 0.045, z: 0.1, sx: 0.1, sy: 0.045, sz: 0.15 }));
      }
      eyes(0.085, 0.87, 0.215, 0.034); body.push(P(new T.ConeGeometry(0.06, 0.16, 10), 0xff9a2e, { y: 0.8, z: 0.28, rx: Math.PI / 2 }));
      scarf(0xe8412f, 0.665, 0.01, 0.185, 0.052);
    } else if (kind === 'husky') {
      const fur = 0x5d6f8c, white = 0xfafdff;
      body.push(P(new T.CapsuleGeometry(0.205, 0.36, 5, 14), fur, { y: 0.45, z: -0.05, rx: Math.PI / 2 }), P(ball, white, { y: 0.41, z: 0.14, sx: 0.2, sy: 0.2, sz: 0.21 }), P(ball, white, { y: 0.35, z: -0.08, sx: 0.17, sy: 0.14, sz: 0.3 }));
      body.push(P(ball, fur, { y: 0.79, z: 0.27, sx: 0.225, sy: 0.215, sz: 0.215 }), P(ball, white, { y: 0.72, z: 0.45, sx: 0.115, sy: 0.09, sz: 0.14 }), P(ball, 0x1b2130, { y: 0.765, z: 0.58, sx: 0.045, sy: 0.034, sz: 0.034 }), P(ball, 0xf0697a, { y: 0.655, z: 0.545, sx: 0.04, sy: 0.018, sz: 0.06 }));
      for (const s of [1, -1]) {
        body.push(P(ball, white, { x: s * 0.095, y: 0.765, z: 0.375, sx: 0.11, sy: 0.125, sz: 0.11 }), P(ball, white, { x: s * 0.085, y: 0.92, z: 0.415, sx: 0.036, sy: 0.026, sz: 0.026 }));
        body.push(P(new T.ConeGeometry(0.085, 0.21, 8), fur, { x: s * 0.14, y: 1.03, z: 0.24, rz: -s * 0.16 }), P(new T.ConeGeometry(0.047, 0.13, 8), 0xf2b6b0, { x: s * 0.138, y: 1.01, z: 0.283, rz: -s * 0.16 }));
      }
      eyes(0.09, 0.83, 0.465, 0.036, 0x2f8fe0);
      body.push(P(new T.TorusGeometry(0.15, 0.085, 8, 14, Math.PI * 1.15), fur, { y: 0.66, z: -0.33, ry: Math.PI / 2, rx: -0.2 }), P(ball, white, { y: 0.8, z: -0.24, s: 0.085 }));
      scarf(0xe8412f, 0.6, 0.2, 0.175, 0.042);
      for (const [x, z, k] of [[0.12, 0.16, 'A'], [-0.12, 0.16, 'B'], [0.12, -0.27, 'B'], [-0.12, -0.27, 'A']]) legs[k].push(P(new T.CapsuleGeometry(0.062, 0.18, 3, 8), white, { x, y: -0.13, z }), P(ball, white, { x, y: -0.25, z: z + 0.025, sx: 0.075, sy: 0.05, sz: 0.095 }));
    } else if (kind === 'cub') {
      const fur = 0xf6f8fc, shade = 0xdfe7f2;
      body.push(P(ball, fur, { y: 0.45, z: -0.08, sx: 0.31, sy: 0.29, sz: 0.4 }), P(ball, shade, { y: 0.47, z: -0.47, s: 0.085 }));
      body.push(P(ball, fur, { y: 0.8, z: 0.27, sx: 0.29, sy: 0.265, sz: 0.265 }), P(ball, shade, { y: 0.73, z: 0.475, sx: 0.135, sy: 0.105, sz: 0.12 }), P(ball, 0x1b2130, { y: 0.785, z: 0.585, sx: 0.052, sy: 0.038, sz: 0.036 }));
      for (const s of [1, -1]) body.push(P(ball, fur, { x: s * 0.205, y: 1.01, z: 0.22, sx: 0.1, sy: 0.1, sz: 0.065 }), P(ball, 0xf2b6b0, { x: s * 0.205, y: 1.005, z: 0.262, sx: 0.057, sy: 0.057, sz: 0.036 }), P(ball, 0xffc0b0, { x: s * 0.185, y: 0.735, z: 0.455, sx: 0.045, sy: 0.032, sz: 0.03 }));
      eyes(0.115, 0.845, 0.488, 0.038);
      scarf(0x2f86f0, 0.585, 0.2, 0.225, 0.058);
      for (const [x, z, k] of [[0.17, 0.17, 'A'], [-0.17, 0.17, 'B'], [0.17, -0.3, 'B'], [-0.17, -0.3, 'A']]) legs[k].push(P(new T.CapsuleGeometry(0.1, 0.13, 3, 10), fur, { x, y: -0.12, z }), P(ball, fur, { x, y: -0.235, z: z + 0.035, sx: 0.115, sy: 0.065, sz: 0.135 }));
    } else {                                                                                                                  // the golden seal, a ball on its nose
      const gold = 0xffc428, deep = 0xe79a12;
      body.push(P(ball, gold, { y: 0.27, z: -0.12, sx: 0.29, sy: 0.255, sz: 0.52, rx: -0.12 }), P(ball, 0xffe9a3, { y: 0.27, z: 0.13, sx: 0.215, sy: 0.215, sz: 0.27, rx: -0.5 }), P(ball, gold, { y: 0.47, z: 0.2, sx: 0.225, sy: 0.3, sz: 0.215, rx: 0.32 }));
      body.push(P(ball, gold, { y: 0.79, z: 0.33, sx: 0.225, sy: 0.21, sz: 0.225 }), P(ball, 0x1b2130, { y: 0.835, z: 0.585, sx: 0.045, sy: 0.034, sz: 0.032 }));
      for (const s of [1, -1]) {
        body.push(P(ball, 0xffe9a3, { x: s * 0.058, y: 0.755, z: 0.51, sx: 0.078, sy: 0.067, sz: 0.078 }), P(ball, deep, { x: s * 0.31, y: 0.12, z: 0.17, sx: 0.2, sy: 0.042, sz: 0.1, rz: -s * 0.4, ry: s * 0.5 }), P(ball, deep, { x: s * 0.12, y: 0.17, z: -0.68, sx: 0.09, sy: 0.034, sz: 0.19, ry: -s * 0.5 }));
        for (const k of [0, 1]) body.push(P(new T.CylinderGeometry(0.006, 0.006, 0.19, 4), 0x8a5a08, { x: s * 0.17, y: 0.765 - k * 0.04, z: 0.53, rz: Math.PI / 2 + s * (0.12 - k * 0.24) }));
      }
      eyes(0.105, 0.86, 0.5, 0.04);
      const top = 1.0; body.push(P(ball, 0xf6fbff, { y: top + 0.06, z: 0.56, s: 0.15 }));
      for (let k = 0; k < 3; k++) body.push(P(new T.SphereGeometry(0.153, 6, 12, k * 2 * Math.PI / 3, Math.PI / 3), 0xe8412f, { y: top + 0.06, z: 0.56, rz: 0.3 }));
      body.push(P(new T.ConeGeometry(0.03, 0.1, 6), 0xffe9a3, { y: 0.89, z: 0.57 }));
    }
    const add = (parts, name, y) => { const m = new T.Mesh(G.merge(parts), mats.lit); m.name = name; m.position.y = y; m.castShadow = true; g.add(m); };
    add(body, 'petBody', 0);
    if (legs.A.length) { add(legs.A, 'petLegA', 0.3); add(legs.B, 'petLegB', 0.3); }
    return g;
  };

  // ---- machines & props -------------------------------------------------------
  /** Machines come in four builds. A line starts with timber and old tin, gets painted steel in the colour of its lake,
   * then a bigger works with stacks and lamps, and ends in gold. `form` 0 to 3, `paint` from G.paint(). */
  G.FORMS = [1, 3, 6, 10];                                  // the level a build starts at
  G.FORM_NAMES = ['Timber', 'Steel', 'Steam', 'Golden'];
  G.formOf = (level, lake) => { let f = 0; while (f < 3 && level >= G.FORMS[f + 1]) f++; return Math.max(f, lake > 0 ? 1 : 0); };
  const PAINTS = [0x00a4d6, 0xe0528f, 0x1fae74, 0x8059e0, 0xf08a1c, 0x3d6fa8];
  const mixHex = (a, b, t) => { let o = 0; for (const s of [16, 8, 0]) { const p = (a >> s) & 255, q = (b >> s) & 255; o |= Math.round(p + (q - p) * t) << s; } return o; };
  G.paint = lake => { const c = PAINTS[(lake || 0) % PAINTS.length]; return { main: c, light: mixHex(c, 0xffffff, 0.22), dark: mixHex(c, 0x0a1440, 0.3), deep: mixHex(c, 0x0a1440, 0.52) }; };
  const BRASS = 0xffc02e, BRASS_LIGHT = 0xffdf78, BRASS_DARK = 0xd9901a;
  /** A leaping fish, the sign of a finished works. */
  M.goldFish = function () {
    const P = G.part, sph = new T.SphereGeometry(1, 14, 10), fin = new T.ConeGeometry(0.2, 0.42, 4);
    return G.merge([P(sph, BRASS, { sx: 0.62, sy: 0.32, sz: 0.2 }), P(sph, BRASS_LIGHT, { x: 0.1, y: -0.08, sx: 0.46, sy: 0.22, sz: 0.19 }), P(fin, BRASS_DARK, { x: -0.02, y: 0.36, sz: 0.3, rz: 0.5 }),
      P(new T.ConeGeometry(0.3, 0.46, 4), BRASS_DARK, { x: -0.74, y: 0.16, sz: 0.24, rz: -2.2 }), P(new T.ConeGeometry(0.3, 0.46, 4), BRASS_DARK, { x: -0.74, y: -0.14, sz: 0.24, rz: -0.95 }),
      P(sph, 0x20283a, { x: 0.4, y: 0.08, z: 0.13, s: 0.06 }), P(sph, 0x20283a, { x: 0.4, y: 0.08, z: -0.13, s: 0.06 })]);
  };
  M.arch = function (form) {
    form = form === undefined ? 1 : form;
    const parts = [], P = G.part, R = 2.0;
    const torus = new T.TorusGeometry(R, 0.23, 10, 40, Math.PI), ring = [0x7c6a64, 0x9a9cac, 0x4c5670, BRASS][form];
    for (const dx of [-0.5, 0.5]) parts.push(P(torus, ring, { x: dx, y: 0.08, ry: Math.PI / 2 }));
    if (form > 1) {                                          // burners along the outside, pipes between the rings
      for (let i = 1; i < 8; i++) {
        const a = i / 8 * Math.PI, y = 0.08 + Math.sin(a) * (R + 0.24), z = Math.cos(a) * (R + 0.24);
        parts.push(P(new T.CylinderGeometry(0.15, 0.19, 0.26, 10), form > 2 ? BRASS_DARK : 0xff7a2a, { y, z, rx: Math.PI / 2 - a }), P(new T.CylinderGeometry(0.06, 0.06, 1.1, 6), form > 2 ? BRASS_LIGHT : 0xcdd6e2, { y, z, rz: Math.PI / 2 }));
      }
    }
    // inner wooden slats (stair-stepped lining)
    const N = 26;
    for (let i = 0; i < N; i++) {
      const a = (i + 0.5) / N * Math.PI;
      const wood = i % 2 ? 0xc98f58 : 0xdca56c;
      parts.push(P(new T.BoxGeometry(0.98, 0.07, (Math.PI * R) / N * 0.95), wood, { y: 0.08 + Math.sin(a) * (R - 0.15), z: Math.cos(a) * (R - 0.15), rx: -(Math.PI / 2 - a) + Math.PI / 2 * 0 }));
    }
    return { arch: G.merge(parts), R };
  };
  M.archBase = function (form) {
    const P = G.part, parts = [P(G.roundedBox(1.2, 0.26, 1.2, 0.08, 2), 0x3a3b4a, { y: 0.13 })];
    if (form > 1) parts.push(P(G.roundedBox(1.32, 0.12, 1.32, 0.05, 2), form > 2 ? BRASS : 0xffc933, { y: 0.24 }));
    return G.merge(parts);
  };
  /** The first slicer: planks, a tin roof and a stove pipe. */
  function shed() {
    const P = G.part, parts = [], wood = [0xb98352, 0xa87446, 0xc68f5c];
    parts.push(P(G.roundedBox(3.6, 0.26, 3.3, 0.09, 2), 0x4a4048, { x: 1.7, y: 0.13 }), P(G.roundedBox(3.0, 1.5, 2.66, 0.08, 2), 0x8a5c3a, { x: 1.7, y: 1.0 }));
    for (const sgn of [-1, 1]) for (let k = 0; k < 7; k++) parts.push(P(G.roundedBox(0.4, 1.46 + (k % 3) * 0.05, 0.1, 0.04, 2), wood[k % 3], { x: 0.42 + k * 0.43, y: 1.02, z: sgn * 1.36, rz: (k % 2 - 0.5) * 0.02 }));
    parts.push(P(G.roundedBox(3.2, 0.12, 0.12, 0.04, 2), 0x6f4a30, { x: 1.7, y: 0.66, z: 1.44 }), P(G.roundedBox(3.2, 0.12, 0.12, 0.04, 2), 0x6f4a30, { x: 1.7, y: 0.66, z: -1.44 }));
    for (let k = 0; k < 8; k++) parts.push(P(G.roundedBox(0.42, 0.1, 3.05, 0.04, 2), k % 2 ? 0x93a0ae : 0xa7b3c0, { x: 0.22 + k * 0.42, y: 1.86 + (k % 2) * 0.03 }));       // tin sheets
    parts.push(P(G.roundedBox(0.72, 0.05, 0.9, 0.02, 2), 0xb0654a, { x: 1.9, y: 1.94, z: 0.6, ry: 0.12 }));                                                                    // a rusty patch
    for (const y of [1.74, 0.36]) parts.push(P(G.roundedBox(0.26, 0.2, 2.7, 0.06, 2), 0x7a8492, { x: 0.02, y }));
    for (const sgn of [-1, 1]) parts.push(P(G.roundedBox(0.26, 1.5, 0.3, 0.06, 2), 0x7a8492, { x: 0.02, y: 1.05, z: sgn * 1.2 }));
    parts.push(P(new T.BoxGeometry(0.1, 1.1, 2.1), 0x1b1518, { x: 0.12, y: 1.05 }), P(new T.BoxGeometry(0.2, 1.0, 1.9), 0x1b1518, { x: 3.2, y: 0.9 }), P(G.roundedBox(0.6, 0.12, 2.0, 0.05, 2), 0x7a8492, { x: 3.5, y: 0.34 }));
    parts.push(P(new T.CylinderGeometry(0.14, 0.16, 0.8, 10), 0x5d6672, { x: 2.75, y: 2.25, z: -0.8, rz: 0.06 }), P(new T.ConeGeometry(0.27, 0.2, 10), 0x4b535e, { x: 2.72, y: 2.75, z: -0.8 }));
    for (const [x, z, r] of [[3.0, 1.0, 0.44], [0.6, -1.05, 0.4], [1.1, -1.2, 0.26], [2.5, 1.2, 0.26]]) parts.push(P(new T.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI / 2), 0xfafdff, { x, z, y: 1.9, sx: r, sy: r * 0.42, sz: r }));
    return G.merge(parts);
  }
  M.slicerBody = function (form, paint) {
    form = form === undefined ? 1 : form; paint = paint || G.paint(0);
    if (form === 0) return shed();
    const P = G.part, parts = [], steel = form > 2 ? BRASS : 0xbac2cf, body = form > 2 ? paint.deep : paint.main;
    parts.push(P(G.roundedBox(3.6, 0.26, 3.3, 0.09, 2), 0x2f3b4f, { x: 1.7, y: 0.13 }));                       // base slab
    parts.push(P(G.roundedBox(3.1, 1.75, 2.8, 0.26, 4), body, { x: 1.7, y: 1.16 }));                             // body
    parts.push(P(G.roundedBox(2.7, 0.08, 2.4, 0.04, 2), form > 2 ? paint.main : paint.light, { x: 1.85, y: 2.02 }));   // top sheen plate
    // entry frame: four silver bars around a dark recessed opening
    const fx = 0.02;
    parts.push(P(G.roundedBox(0.3, 0.22, 2.7, 0.08, 2), steel, { x: fx, y: 1.95 }));
    parts.push(P(G.roundedBox(0.3, 0.2, 2.7, 0.08, 2), steel, { x: fx, y: 0.36 }));
    for (const sgn of [-1, 1]) parts.push(P(G.roundedBox(0.3, 1.78, 0.34, 0.08, 2), steel, { x: fx, y: 1.17, z: sgn * 1.2 }));
    parts.push(P(new T.BoxGeometry(0.1, 1.2, 2.1), 0x131925, { x: 0.12, y: 1.15 }));                               // mouth recess
    parts.push(P(G.roundedBox(0.52, 1.18, 0.12, 0.2, 4), 0xb7c0cd, { x: 0.45, y: 0.66, z: 1.43 }));               // door plate
    parts.push(P(new T.CylinderGeometry(0.16, 0.16, 0.07, 16), 0x8b94a2, { x: 0.55, y: 1.1, z: 1.5, rx: Math.PI / 2 }));
    parts.push(P(new T.BoxGeometry(0.2, 1.1, 1.9), 0x131925, { x: 3.27, y: 0.95 }));                                // output opening (east)
    parts.push(P(G.roundedBox(0.6, 0.12, 2.0, 0.05, 2), steel, { x: 3.5, y: 0.34 }));                           // output lip
    // painted steel: darker skirt, seams with rivets on the long sides, a light band
    parts.push(P(G.roundedBox(3.14, 0.42, 2.84, 0.12, 2), paint.dark, { x: 1.7, y: 0.5 }));
    parts.push(P(G.roundedBox(3.13, 0.16, 2.83, 0.06, 2), form > 2 ? BRASS_LIGHT : 0xf4f8fc, { x: 1.7, y: 1.52 }));
    for (const sgn of [-1, 1]) for (const x of [0.95, 1.75, 2.55]) {
      parts.push(P(new T.BoxGeometry(0.05, 1.2, 0.03), paint.dark, { x, y: 1.1, z: sgn * 1.405 }));
      for (const y of [0.85, 1.3]) parts.push(P(new T.SphereGeometry(0.045, 6, 5), 0xd7e2ee, { x: x + 0.12, y, z: sgn * 1.41 }));
    }
    // yellow and black guard over the mouth
    for (let k = 0; k < 9; k++) parts.push(P(new T.BoxGeometry(0.07, 0.2, 0.3), k % 2 ? 0x20283a : 0xffc933, { x: -0.15, y: 1.95, z: (k - 4) * 0.295 }));
    // roof: hatch with a handle, round vent, chimney pipe, warning lamp, snow in the corners
    parts.push(P(G.roundedBox(1.15, 0.1, 1.25, 0.05, 2), paint.dark, { x: 1.35, y: 2.09, z: -0.35 }));
    parts.push(P(G.roundedBox(0.95, 0.06, 1.05, 0.03, 2), paint.light, { x: 1.35, y: 2.15, z: -0.35 }));
    parts.push(P(G.roundedBox(0.12, 0.1, 0.5, 0.04, 2), 0xe8eef6, { x: 1.35, y: 2.22, z: -0.35 }));
    parts.push(P(new T.CylinderGeometry(0.42, 0.48, 0.14, 18), 0xaeb9c8, { x: 2.55, y: 2.1, z: 0.55 }));
    parts.push(P(new T.CylinderGeometry(0.33, 0.33, 0.04, 18), 0x27324a, { x: 2.55, y: 2.18, z: 0.55 }));
    for (let k = 0; k < 3; k++) parts.push(P(new T.BoxGeometry(0.66, 0.05, 0.09), 0xcdd6e2, { x: 2.55, y: 2.2, z: 0.55, ry: k * Math.PI / 3 }));
    if (form < 2) parts.push(P(new T.CylinderGeometry(0.17, 0.2, 0.62, 12), 0x8b97a8, { x: 2.75, y: 2.32, z: -0.8 }), P(new T.CylinderGeometry(0.24, 0.24, 0.09, 12), 0x5f6b7e, { x: 2.75, y: 2.63, z: -0.8 }));
    else {
      // two tall stacks, a pressure tank along the roof and a row of lamps over the mouth
      const pipe = form > 2 ? BRASS : 0xdfe6ef, cap = form > 2 ? BRASS_DARK : 0xff6a3d;
      for (const [x, z, h] of [[2.85, -0.95, 1.7], [2.35, -1.05, 1.25]]) parts.push(P(new T.CylinderGeometry(0.2, 0.24, h, 14), pipe, { x, y: 2 + h / 2, z }), P(new T.CylinderGeometry(0.27, 0.27, 0.16, 14), cap, { x, y: 2 + h, z }), P(new T.CylinderGeometry(0.25, 0.25, 0.08, 14), cap, { x, y: 2.5, z }));
      parts.push(P(new T.CylinderGeometry(0.34, 0.34, 1.5, 16), form > 2 ? paint.light : 0xffc933, { x: 1.35, y: 2.42, z: 0.72, rz: Math.PI / 2 }));
      for (const x of [0.62, 2.08]) parts.push(P(new T.SphereGeometry(0.34, 14, 10), form > 2 ? paint.light : 0xffc933, { x, y: 2.42, z: 0.72, sx: 0.5 }), P(new T.CylinderGeometry(0.36, 0.36, 0.08, 16), steel, { x: x + (x < 1 ? 0.2 : -0.2), y: 2.42, z: 0.72, rz: Math.PI / 2 }));
      for (let k = 0; k < 5; k++) parts.push(P(new T.SphereGeometry(0.11, 10, 8), 0xfff1a8, { x: -0.06, y: 2.16, z: (k - 2) * 0.56 }));
      for (const sgn of [-1, 1]) parts.push(P(G.roundedBox(2.7, 0.14, 0.1, 0.04, 2), form > 2 ? BRASS : 0xffc933, { x: 1.75, y: 1.8, z: sgn * 1.42 }), P(G.roundedBox(0.9, 0.62, 0.1, 0.08, 2), 0xffe9a0, { x: 2.2, y: 1.1, z: sgn * 1.42 }), P(new T.BoxGeometry(0.06, 0.62, 0.12), steel, { x: 2.2, y: 1.1, z: sgn * 1.43 }));
    }
    if (form < 2) parts.push(P(new T.CylinderGeometry(0.15, 0.17, 0.1, 12), 0x2f3b4f, { x: 0.5, y: 2.1, z: 0.95 }), P(new T.SphereGeometry(0.15, 12, 8), 0xff8a2a, { x: 0.5, y: 2.2, z: 0.95 }));
    if (form > 2) { const f = M.goldFish(); f.scale(1.25, 1.25, 1.25); f.rotateZ(0.35); f.translate(1.3, 3.25, -0.35); parts.push(f, P(new T.CylinderGeometry(0.07, 0.1, 0.8, 8), BRASS_DARK, { x: 1.25, y: 2.55, z: -0.35 })); }
    for (const [x, z, r] of [[3.0, 1.1, 0.42], [2.62, 1.22, 0.26], [0.62, -1.12, 0.36], [1.0, -1.24, 0.22], [3.08, 0.72, 0.24]]) parts.push(P(new T.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI / 2), 0xfafdff, { x, z, y: 2.0, sx: r, sy: 0.13, sz: r * 0.8 }));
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
  M.conveyorFrame = function (len, form, paint) {
    form = form || 0; paint = paint || G.paint(0);
    const P = G.part, side = [0x8a5a46, paint.dark, 0x3a4560, paint.deep][form], top = [0xa8735c, paint.light, 0xffc933, BRASS][form];
    const parts = [];
    for (const sgn of [1, -1]) {
      parts.push(P(G.roundedBox(len, 0.4, 0.24, 0.07, 2), side, { x: len / 2, y: 0.2, z: sgn * 1.12 }));
      parts.push(P(new T.BoxGeometry(len - 0.2, 0.05, form > 1 ? 0.16 : 0.1), top, { x: len / 2, y: 0.4, z: sgn * 1.12 }));
      if (form > 1) for (let x = 0.7; x < len - 0.3; x += 1.4) parts.push(P(new T.SphereGeometry(0.09, 8, 6), form > 2 ? BRASS_LIGHT : 0xfff1a8, { x, y: 0.22, z: sgn * 1.25 }));
    }
    parts.push(P(new T.BoxGeometry(len, 0.12, 2.04), 0x2c2e3a, { x: len / 2, y: 0.06 }));
    return G.merge(parts);
  };
  M.winch = function (mats, form, paint) {
    form = form === undefined ? 1 : form; paint = paint || G.paint(0);
    const g = new T.Group(), P = G.part, sph = new T.SphereGeometry(1, 12, 10);
    const tube = [0x9a7048, paint.main, paint.main, paint.deep][form], back = [0x6f4a30, paint.dark, 0xffc933, BRASS][form], band = form > 2 ? BRASS : form ? 0xc8d0da : 0x7a8492;
    const base = G.merge([P(G.roundedBox(1.5, 0.22, 1.5, 0.08, 2), form ? 0x2c3140 : 0x6f4a30, { y: 0.11 }), P(new T.CylinderGeometry(0.34, 0.44, 0.5, 16), form > 2 ? BRASS_DARK : 0x59606e, { y: 0.45 })]
      .concat(form > 1 ? [P(G.roundedBox(1.62, 0.1, 1.62, 0.05, 2), form > 2 ? BRASS : 0xffc933, { y: 0.2 })] : []));
    const b = new T.Mesh(base, mats.lit); b.castShadow = true; g.add(b);
    const barrel = new T.Group(); barrel.name = 'barrel'; barrel.position.set(0, 0.85, 0);
    const bp = [
      P(new T.CylinderGeometry(0.27, 0.27, 1.5, 18), tube, { x: 0.55, rz: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.285, 0.285, 0.12, 18), band, { x: 0.18, rz: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.285, 0.285, 0.12, 18), band, { x: 0.9, rz: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.3, 0.3, 0.3, 18), back, { x: -0.3, rz: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.05, 0.05, 0.5, 8), 0x2d3340, { x: -0.1, y: 0.42, rx: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.075, 0.075, 0.2, 10), 0x1f232d, { x: -0.1, y: 0.42, z: 0.28, rx: Math.PI / 2 }),
      P(new T.CylinderGeometry(0.075, 0.075, 0.2, 10), 0x1f232d, { x: -0.1, y: 0.42, z: -0.28, rx: Math.PI / 2 }),
    ];
    if (form > 1) {                                          // air tanks on both sides and a cable drum behind
      for (const z of [-0.4, 0.4]) bp.push(P(new T.CylinderGeometry(0.13, 0.13, 0.95, 12), form > 2 ? BRASS : 0xff6a3d, { x: 0.35, y: -0.04, z, rz: Math.PI / 2 }), P(sph, form > 2 ? BRASS_LIGHT : 0xffa27a, { x: 0.83, y: -0.04, z, s: 0.13 }));
      bp.push(P(new T.CylinderGeometry(0.4, 0.4, 0.5, 18), 0x2d3340, { x: -0.62, rx: Math.PI / 2 }), P(new T.CylinderGeometry(0.46, 0.46, 0.08, 18), band, { x: -0.62, z: 0.28, rx: Math.PI / 2 }), P(new T.CylinderGeometry(0.46, 0.46, 0.08, 18), band, { x: -0.62, z: -0.28, rx: Math.PI / 2 }));
    }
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
      P(new T.TorusGeometry(0.205, 0.022, 3, 12), 0xe2a95f, { y: 1.3, rx: Math.PI / 2 }),
      P(new T.TorusGeometry(0.12, 0.012, 3, 9), 0xcf9448, { y: 1.325, rx: Math.PI / 2 }),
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
  /** Triangles gathered one by one, each with its own colour (flat shaded). */
  function facets() {
    const pos = [], col = [];
    return {
      tri(a, b, c, hex) { const k = G.lin(hex); for (const v of [a, b, c]) { pos.push(v[0], v[1], v[2]); col.push(k[0], k[1], k[2]); } },
      quad(a, b, c, d, hex) { this.tri(a, b, c, hex); this.tri(a, c, d, hex); },
      done() {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(col), 3));
        g.computeVertexNormals(); return g;
      },
    };
  }
  /** A spruce made of drooping star-shaped tiers; snow lies on some boughs and slides off others. */
  const LEAVES = [[0x2c8a68, 0x389c76, 0x247a5e], [0xd9689a, 0xe884ae, 0xb94f80], [0x2f9a4e, 0x47b562, 0x23803f], [0x7a5bc4, 0x9173d6, 0x6146a6], [0xd98a2b, 0xeba23f, 0xb86e1d], [0x3c6d86, 0x4c829c, 0x2f596f]];
  M.pine = function (variant, lake) {
    const P = G.part, f = facets(), tiers = 4 + (variant % 2), greens = LEAVES[(lake || 0) % LEAVES.length];
    let seed = 7 + variant * 31; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < tiers; i++) {
      const k = 1 - i / (tiers + 0.35), R = 1.62 * k + 0.12, h = 1.15 * k + 0.55, y0 = 0.72 + i * 0.74, n = 9 - i, turn = rnd() * TAU;
      const at = (m, q, lift) => {                              // m: half-bough step, q: 0 trunk … 1 edge
        const a = turn + m / (n * 2) * TAU, tip = m % 2 === 0, r = R * q * (tip ? 1 : 1 - 0.27 * q);
        return [Math.cos(a) * r, y0 + h * Math.pow(1 - q, 1.25) - (tip ? 0.2 : 0.02) * k * q * q + (lift || 0), Math.sin(a) * r];
      };
      const snow = Array.from({ length: n }, () => (rnd() < 0.55 ? 0.8 + rnd() * 0.12 : 0.42 + rnd() * 0.12)), edge = m => (m % 2 ? 0.46 : snow[(m / 2) % n]);
      for (let m = 0; m < n * 2; m++) {
        const g = greens[(m >> 1) % 2 ? 0 : 1];
        f.tri(at(m, 0.5), [0, y0 + h, 0], at(m + 1, 0.5), g); f.quad(at(m, 1), at(m, 0.5), at(m + 1, 0.5), at(m + 1, 1), g);
        f.tri(at(m, 1), at(m + 1, 1), [0, y0 + 0.12, 0], greens[2]);                                               // underside
        const a = edge(m), b = edge(m + 1), top = i === tiers - 1 ? 0.1 : 0.06;                                         // the snow is a thin slab on top
        f.quad(at(m, a, top), at(m, 0.3, top), at(m + 1, 0.3, top), at(m + 1, b, top), 0xf6faff); f.tri(at(m, 0.3, top), [0, y0 + h + top, 0], at(m + 1, 0.3, top), 0xffffff);
        f.quad(at(m, a + 0.03), at(m, a, top), at(m + 1, b, top), at(m + 1, b + 0.03), 0xc9dcf2);
      }
    }
    return G.merge([P(new T.CylinderGeometry(0.17, 0.27, 1.0, 7), 0x7a5138, { y: 0.45, flat: true }), f.done()]);
  };
  const snowCap = (x, y, z, sx, sy, sz) => G.part(new T.SphereGeometry(1, 14, 6, 0, TAU, 0, Math.PI / 2), 0xfafdff, { x, y, z, sx, sy, sz });
  /** A small cabin with lit windows and a snowy roof in the lake's colour. */
  M.cabin = function (paint) {
    const P = G.part, parts = [], logs = [0xb5794a, 0xa56b3f];
    parts.push(P(G.roundedBox(3.9, 0.3, 3.3, 0.08, 1), 0x7d8796, { y: 0.15 }), P(new T.BoxGeometry(3.2, 1.7, 2.6), 0x8a5936, { y: 1.1 }));
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) parts.push(P(new T.CylinderGeometry(0.19, 0.19, 3.7, 6), logs[k % 2], { y: 0.48 + k * 0.35, z: s * 1.34, rz: Math.PI / 2 }), P(new T.CylinderGeometry(0.19, 0.19, 3.0, 6), logs[(k + 1) % 2], { y: 0.48 + k * 0.35, x: s * 1.64, rx: Math.PI / 2 }));
    const tri = new T.Shape(); tri.moveTo(-1.42, 0); tri.lineTo(1.42, 0); tri.lineTo(0, 1.22);
    const gable = new T.ExtrudeGeometry(tri, { depth: 3.3, bevelEnabled: false }); gable.deleteAttribute('uv');
    parts.push(P(gable, 0x9a6440, { x: -1.65, y: 1.92, ry: Math.PI / 2 }));
    for (const s of [-1, 1]) parts.push(P(G.roundedBox(4.3, 0.16, 2.3, 0.06, 1), paint.dark, { y: 2.46, z: s * 0.86, rx: s * 0.71 }), P(G.roundedBox(4.2, 0.24, 1.86, 0.11, 2), 0xfafdff, { y: 2.69, z: s * 0.76, rx: s * 0.71 }));
    parts.push(P(G.roundedBox(4.24, 0.26, 0.5, 0.12, 2), 0xffffff, { y: 3.3 }), P(new T.BoxGeometry(0.55, 1.3, 0.55), 0x8f5a50, { x: 1.1, y: 3.2, z: -0.7 }), snowCap(1.1, 3.83, -0.7, 0.38, 0.2, 0.38));
    parts.push(P(G.roundedBox(0.86, 1.4, 0.12, 0.05, 1), paint.main, { x: -0.8, y: 0.98, z: 1.52 }), P(new T.SphereGeometry(0.06, 8, 6), 0xffd95e, { x: -0.52, y: 0.95, z: 1.61 }));
    for (const [x, z, turn] of [[0.75, 1.53, 0], [-1.84, 0.1, Math.PI / 2]]) parts.push(P(G.roundedBox(1.0, 0.86, 0.1, 0.05, 1), 0xf6ead6, { x, y: 1.4, z, ry: turn }), P(new T.BoxGeometry(0.8, 0.66, 0.14), 0xffdf7a, { x, y: 1.4, z, ry: turn }), P(new T.BoxGeometry(turn ? 0.18 : 0.06, 0.66, turn ? 0.06 : 0.18), 0xf6ead6, { x, y: 1.4, z }), P(new T.BoxGeometry(turn ? 0.18 : 0.8, 0.06, turn ? 0.8 : 0.18), 0xf6ead6, { x, y: 1.4, z }));
    return G.merge(parts);
  };
  /** A stack of fish crates packed in ice. */
  M.crates = function (paint) {
    const P = G.part, parts = [], sph = new T.SphereGeometry(1, 10, 8);
    const crate = (x, y, z, ry, hex) => {
      const c = Math.cos(ry), s = Math.sin(ry), at = (u, v) => ({ x: x + u * c + v * s, z: z - u * s + v * c });
      parts.push(P(new T.BoxGeometry(1.15, 0.1, 0.85), 0x8a5936, Object.assign({ y: y + 0.05, ry }, at(0, 0))));
      for (const h of [0.2, 0.46]) for (const [u, v, w, d] of [[0, 0.42, 1.2, 0.07], [0, -0.42, 1.2, 0.07], [0.58, 0, 0.07, 0.9], [-0.58, 0, 0.07, 0.9]]) parts.push(P(new T.BoxGeometry(w, 0.2, d), h > 0.3 ? hex : 0xc48a55, Object.assign({ y: y + h, ry }, at(u, v))));
      return at;
    };
    crate(0, 0, 0, 0.1, paint.main); crate(1.35, 0, 0.12, -0.12, 0xffc24a); const top = crate(0.6, 0.6, 0.02, 0.28, paint.light);
    for (let k = 0; k < 9; k++) { const q = top((k % 3 - 1) * 0.34, (Math.floor(k / 3) - 1) * 0.26); parts.push(P(new T.IcosahedronGeometry(0.17, 0), k % 2 ? 0xe4f6ff : 0xbfe6fb, { x: q.x, y: 1.08, z: q.z, ry: k, rx: k * 2 })); }
    for (const [u, turn] of [[-0.22, 0.5], [0.24, -0.3]]) { const q = top(u, 0); parts.push(P(sph, 0x4f9fe6, { x: q.x, y: 1.24, z: q.z, sx: 0.16, sy: 0.3, sz: 0.1, rz: turn }), P(new T.ConeGeometry(0.16, 0.24, 4), 0x2f78c4, { x: q.x - Math.sin(turn) * 0.38, y: 1.24 + Math.cos(turn) * 0.38, z: q.z, rz: turn + Math.PI, sz: 0.4 })); }
    return G.merge(parts);
  };
  const BULBS = [0xff5a4a, 0xffc93c, 0x4fd66a, 0x4fb8ff, 0xff8fd0];
  /** Coloured bulbs on a sagging wire from a to b. */
  M.lights = function (a, b, sag) {
    const wire = [], bulbs = [], len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(4, Math.round(len / 0.62)), ball = new T.OctahedronGeometry(0.13, 1);
    const at = u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - Math.sin(u * Math.PI) * sag, a[2] + (b[2] - a[2]) * u];
    for (let i = 0; i < n; i++) wire.push(G.cyl(at(i / n), at((i + 1) / n), 0.022, 0x2f3850, 4));
    for (let i = 1; i < n; i++) { const p = at(i / n); bulbs.push(G.part(ball, BULBS[i % BULBS.length], { x: p[0], y: p[1] - 0.12, z: p[2], sy: 1.25 })); }
    return { wire: G.merge(wire), bulbs: G.merge(bulbs) };
  };
  /** The winter tree: a tall spruce with a star, wound with lights, presents underneath. */
  M.winterTree = function () {
    const P = G.part, wood = [], bulbs = [], tree = M.pine(1, 0), ball = new T.OctahedronGeometry(0.12, 1); tree.scale(1.35, 1.5, 1.35); wood.push(tree);
    for (let i = 0; i < 44; i++) { const u = i / 44, y = 1.35 + u * 5.1, r = 2.0 * (1 - u * 0.93), a = u * TAU * 5; bulbs.push(P(ball, BULBS[i % BULBS.length], { x: Math.cos(a) * r, y, z: Math.sin(a) * r })); }
    const tip = new T.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, r = i % 2 ? 0.24 : 0.56; tip[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const star = new T.ExtrudeGeometry(tip, { depth: 0.16, bevelEnabled: false }); star.deleteAttribute('uv'); bulbs.push(P(star, 0xffd23c, { y: 7.05, ry: -Math.PI / 4 }));
    for (const [x, z, s, hex, bow] of [[1.5, 1.5, 0.8, 0xe5484d, 0xffd95a], [2.35, 0.55, 0.62, 0x3f8fe0, 0xffffff], [0.35, 2.2, 0.66, 0x37b36b, 0xffd95a], [2.2, 1.7, 0.48, 0x9b6be0, 0xffffff]])
      wood.push(P(G.roundedBox(s, s * 0.8, s, 0.05, 2), hex, { x, y: s * 0.4, z, ry: x }), P(G.roundedBox(s * 0.2, s * 0.83, s * 1.03, 0.02, 2), bow, { x, y: s * 0.41, z, ry: x }), P(G.roundedBox(s * 1.03, s * 0.83, s * 0.2, 0.02, 2), bow, { x, y: s * 0.41, z, ry: x }), P(ball, bow, { x, y: s * 0.86, z, s: s * 1.8, sy: s * 1.1 }));
    return { tree: G.merge(wood), bulbs: G.merge(bulbs) };
  };
  M.snowman = function (paint) {
    const P = G.part, s = new T.SphereGeometry(1, 14, 10), dot = new T.OctahedronGeometry(1, 1), parts = [P(s, 0xf6faff, { y: 0.5, s: 0.62 }), P(s, 0xfcfeff, { y: 1.3, s: 0.45 }), P(s, 0xffffff, { y: 1.95, s: 0.33 })];
    parts.push(P(new T.ConeGeometry(0.07, 0.42, 8), 0xff8a2a, { x: -0.36, y: 1.95, z: 0.2, rz: Math.PI / 2, ry: 0.5 }), P(new T.TorusGeometry(0.33, 0.1, 8, 18), paint.main, { y: 1.66, rx: Math.PI / 2 }), P(G.roundedBox(0.16, 0.5, 0.1, 0.04, 2), paint.main, { x: -0.3, y: 1.42, z: 0.3, rz: -0.12 }));
    for (const [x, y, z] of [[-0.29, 2.05, 0.04], [-0.15, 2.05, 0.28], [-0.36, 1.4, 0.24], [-0.38, 1.18, 0.26]]) parts.push(P(dot, 0x2a3040, { x, y, z, s: 0.05 }));
    parts.push(P(new T.CylinderGeometry(0.4, 0.4, 0.06, 18), 0x2f3850, { y: 2.2 }), P(new T.CylinderGeometry(0.25, 0.28, 0.42, 18), 0x2f3850, { y: 2.42 }), P(new T.CylinderGeometry(0.285, 0.285, 0.1, 18), 0xffc93c, { y: 2.28 }));
    for (const q of [-1, 1]) parts.push(G.cyl([q * 0.12, 1.4, q * 0.38], [q * 0.3, 1.75, q * 0.95], 0.035, 0x7a5138, 5));
    return G.merge(parts);
  };
  /** Lantern on a post; the light itself is a glow drawn by the world. */
  M.lantern = function (paint) {
    const P = G.part;
    return G.merge([P(new T.CylinderGeometry(0.2, 0.26, 0.2, 10), 0x4a5468, { y: 0.1 }), P(new T.CylinderGeometry(0.075, 0.095, 2.2, 8), 0x3a4358, { y: 1.2 }), P(new T.CylinderGeometry(0.16, 0.12, 0.1, 6), 0x3a4358, { y: 2.32 }),
      P(new T.CylinderGeometry(0.21, 0.15, 0.4, 6), 0xffe08a, { y: 2.56 }), P(new T.ConeGeometry(0.32, 0.26, 6), paint.dark, { y: 2.88 }), snowCap(0, 2.92, 0, 0.2, 0.14, 0.2)]);
  };
  /** The counter where a line sells its steaks: painted boards, a thick top, a flag at each end. */
  M.counter = function (paint) {
    const P = G.part, parts = [], W = 4.3;
    parts.push(P(G.roundedBox(0.62, 1.34, W, 0.08, 1), paint.dark, { y: 0.67 }), P(G.roundedBox(1.02, 0.16, W + 0.3, 0.07, 2), 0xf0c78e, { y: 1.42 }), P(G.roundedBox(0.7, 0.16, W + 0.06, 0.05, 1), 0x39425c, { y: 0.08 }));
    for (let k = 0; k < 9; k++) parts.push(P(G.roundedBox(0.7, 0.98, W / 9 - 0.03, 0.05, 1), k % 2 ? 0xf8fbff : paint.main, { y: 0.74, z: (k - 4) * W / 9 }));
    for (const s of [-1, 1]) {
      parts.push(P(new T.CylinderGeometry(0.07, 0.08, 2.9, 8), 0x8a5936, { y: 1.45, z: s * (W / 2 + 0.24) }), P(new T.SphereGeometry(0.13, 10, 8), 0xffc93c, { y: 2.94, z: s * (W / 2 + 0.24) }));
      const flag = new T.Shape(); flag.moveTo(0, 0); flag.lineTo(1.05, -0.1); flag.lineTo(0.8, -0.36); flag.lineTo(1.05, -0.64); flag.lineTo(0, -0.66);
      const cloth = new T.ExtrudeGeometry(flag, { depth: 0.05, bevelEnabled: false }); cloth.deleteAttribute('uv');
      parts.push(P(cloth, s < 0 ? paint.main : 0xffc24a, { y: 2.82, z: s * (W / 2 + 0.24) }));
    }
    return G.merge(parts);
  };
  /** A chipped boulder with a cap of snow. */
  M.rock = function () {
    const src = new T.IcosahedronGeometry(1, 1), p = src.attributes.position, f = facets(), v = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = 1 + 0.16 * Math.sin(x * 5.1 + z * 2.3) * Math.cos(y * 4.2 + x) + 0.08 * Math.sin(z * 7 + y * 3);
      v.push([x * d * 1.05, y * d * 0.72 + 0.12, z * d * 0.92]);
    }
    for (let i = 0; i < v.length; i += 3) {
      const [a, b, c] = [v[i], v[i + 1], v[i + 2]], my = (a[1] + b[1] + c[1]) / 3, side = [0x9fb1ca, 0x8ea2bf, 0xadbdd4][(i / 3) % 3];
      f.tri(a, b, c, my > 0.42 ? 0xf8fbff : side);
    }
    return G.merge([f.done()]);
  };
  M.steak = function () {
    const P = G.part, parts = [];
    const R = 0.42, rim = new T.CylinderGeometry(R, R * 0.96, 0.14, 16, 1, true);
    parts.push(P(rim, 0xc9501f, {}));
    parts.push(P(new T.CylinderGeometry(R * 0.96, R * 0.96, 0.02, 16), 0xb8431a, { y: -0.07 }));
    // top: concentric ring bands for the salmon-steak look
    const bands = [[0, 0.1, 0xf9b88a], [0.1, 0.2, 0xf27a3a], [0.2, 0.3, 0xee6224], [0.3, 0.38, 0xf68a48], [0.38, 0.42, 0xcc4a1c]];
    for (const [a, b, hex] of bands) {
      const geo = a === 0 ? new T.CircleGeometry(b, 16) : new T.RingGeometry(a, b + 0.002, 16, 1);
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
