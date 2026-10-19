/* Emberhold Fishery — GPU-friendly effects: billboard particle pool and the
 * ambient snowfall. Both are single draw calls (instanced quads). */
(function (root) {
  'use strict';
  const T = root.THREE;
  if (!T) return;
  const FX = {};

  const VERT = `
    attribute vec3 iPos; attribute vec4 iCol; attribute vec2 iSize;
    varying vec2 vUv; varying vec4 vCol;
    void main() {
      vUv = uv; vCol = iCol;
      vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
      float c = cos(iSize.y), s = sin(iSize.y);
      vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iSize.x;
      mv.xy += p;
      gl_Position = projectionMatrix * mv;
    }`;
  // Colours are authored in linear space; encode them for the output like the built-in materials do
  // (three.js already prepends linearToOutputTexel for ShaderMaterial).
  const FRAG = `
    uniform sampler2D map; varying vec2 vUv; varying vec4 vCol;
    void main() {
      vec4 t = texture2D(map, vUv);
      gl_FragColor = vec4(vCol.rgb * t.rgb, vCol.a * t.a);
      if (gl_FragColor.a < 0.004) discard;
      gl_FragColor = linearToOutputTexel(gl_FragColor);
    }`;

  /** A pool of billboard particles with per-particle colour fade and size. */
  FX.ParticlePool = class {
    constructor(max, texture, additive) {
      this.max = max; this.n = 0;
      this.px = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
      this.life = new Float32Array(max); this.age = new Float32Array(max);
      this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
      this.c0 = new Float32Array(max * 4); this.c1 = new Float32Array(max * 4);
      this.grav = new Float32Array(max); this.drag = new Float32Array(max);
      this.rot = new Float32Array(max); this.spin = new Float32Array(max);
      const base = new T.PlaneGeometry(1, 1);
      const geo = new T.InstancedBufferGeometry();
      geo.index = base.index; geo.attributes.position = base.attributes.position; geo.attributes.uv = base.attributes.uv;
      this.aPos = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(T.DynamicDrawUsage);
      this.aCol = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage);
      this.aSize = new T.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(T.DynamicDrawUsage);
      geo.setAttribute('iPos', this.aPos); geo.setAttribute('iCol', this.aCol); geo.setAttribute('iSize', this.aSize);
      geo.instanceCount = 0;
      this.geo = geo;
      const mat = new T.ShaderMaterial({
        uniforms: { map: { value: texture } }, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending,
      });
      this.mesh = new T.Mesh(geo, mat);
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = additive ? 31 : 30;
    }
    /** o: x,y,z, vx,vy,vz, life, s0,s1, c0:[r,g,b,a], c1:[r,g,b,a], grav, drag, spin */
    emit(o) {
      if (this.n >= this.max) return;
      const i = this.n++;
      this.px[i * 3] = o.x; this.px[i * 3 + 1] = o.y; this.px[i * 3 + 2] = o.z;
      this.vel[i * 3] = o.vx || 0; this.vel[i * 3 + 1] = o.vy || 0; this.vel[i * 3 + 2] = o.vz || 0;
      this.life[i] = o.life || 1; this.age[i] = 0;
      this.s0[i] = o.s0 === undefined ? 0.2 : o.s0; this.s1[i] = o.s1 === undefined ? this.s0[i] : o.s1;
      const a = o.c0 || [1, 1, 1, 1], b = o.c1 || [a[0], a[1], a[2], 0];
      for (let k = 0; k < 4; k++) { this.c0[i * 4 + k] = a[k]; this.c1[i * 4 + k] = b[k]; }
      this.grav[i] = o.grav || 0; this.drag[i] = o.drag || 0;
      this.rot[i] = o.rot || 0; this.spin[i] = o.spin || 0;
    }
    update(dt) {
      let i = 0;
      while (i < this.n) {
        this.age[i] += dt;
        if (this.age[i] >= this.life[i]) {            // swap-remove
          const j = --this.n;
          if (i !== j) this._copy(j, i);
          continue;
        }
        const k = i * 3, dg = Math.max(0, 1 - this.drag[i] * dt);
        this.vel[k] *= dg; this.vel[k + 1] = this.vel[k + 1] * dg - this.grav[i] * dt; this.vel[k + 2] *= dg;
        this.px[k] += this.vel[k] * dt; this.px[k + 1] += this.vel[k + 1] * dt; this.px[k + 2] += this.vel[k + 2] * dt;
        this.rot[i] += this.spin[i] * dt;
        i++;
      }
      const ap = this.aPos.array, ac = this.aCol.array, as = this.aSize.array;
      for (let p = 0; p < this.n; p++) {
        const t = this.age[p] / this.life[p];
        ap[p * 3] = this.px[p * 3]; ap[p * 3 + 1] = this.px[p * 3 + 1]; ap[p * 3 + 2] = this.px[p * 3 + 2];
        for (let c = 0; c < 4; c++) ac[p * 4 + c] = this.c0[p * 4 + c] + (this.c1[p * 4 + c] - this.c0[p * 4 + c]) * t;
        as[p * 2] = this.s0[p] + (this.s1[p] - this.s0[p]) * t; as[p * 2 + 1] = this.rot[p];
      }
      this.geo.instanceCount = this.n;
      this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = true;
    }
    _copy(from, to) {
      for (let k = 0; k < 3; k++) { this.px[to * 3 + k] = this.px[from * 3 + k]; this.vel[to * 3 + k] = this.vel[from * 3 + k]; }
      for (let k = 0; k < 4; k++) { this.c0[to * 4 + k] = this.c0[from * 4 + k]; this.c1[to * 4 + k] = this.c1[from * 4 + k]; }
      this.life[to] = this.life[from]; this.age[to] = this.age[from];
      this.s0[to] = this.s0[from]; this.s1[to] = this.s1[from];
      this.grav[to] = this.grav[from]; this.drag[to] = this.drag[from]; this.rot[to] = this.rot[from]; this.spin[to] = this.spin[from];
    }
    clear() { this.n = 0; this.geo.instanceCount = 0; }
  };

  /** Ambient snowfall fully animated on the GPU around a moving centre. */
  FX.Snowfall = class {
    constructor(count, texture) {
      const base = new T.PlaneGeometry(1, 1);
      const geo = new T.InstancedBufferGeometry();
      geo.index = base.index; geo.attributes.position = base.attributes.position; geo.attributes.uv = base.attributes.uv;
      const seed = new Float32Array(count * 4);      // x, z, phase, size
      let a = 1234567;
      const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
      for (let i = 0; i < count; i++) {
        seed[i * 4] = rnd(); seed[i * 4 + 1] = rnd(); seed[i * 4 + 2] = rnd();
        const big = rnd() < 0.025;                   // a few large soft bokeh flakes close to the lens
        seed[i * 4 + 3] = big ? 0.14 + rnd() * 0.16 : 0.05 + rnd() * 0.07;
      }
      geo.setAttribute('aSeed', new T.InstancedBufferAttribute(seed, 4));
      geo.instanceCount = count;
      this.uniforms = { map: { value: texture }, uTime: { value: 0 }, uCenter: { value: new T.Vector3() }, uArea: { value: 44 }, uHeight: { value: 16 } };
      const mat = new T.ShaderMaterial({
        uniforms: this.uniforms, transparent: true, depthWrite: false,
        vertexShader: `
          attribute vec4 aSeed; uniform float uTime; uniform vec3 uCenter; uniform float uArea; uniform float uHeight;
          varying vec2 vUv; varying float vA;
          void main() {
            vUv = uv;
            float fall = 0.55 + aSeed.z * 0.9;
            float y = mod(aSeed.z * 97.0 - uTime * fall, uHeight);
            float sway = sin(uTime * 0.6 + aSeed.z * 40.0) * 0.8;
            vec3 base = vec3((aSeed.x - 0.5) * uArea, y, (aSeed.y - 0.5) * uArea);
            base.xz += vec2(sway, sway * 0.6) - vec2(uTime * 0.25);
            base.xz = mod(base.xz + uArea * 0.5, uArea) - uArea * 0.5;
            vec3 wp = uCenter + base;
            vec4 mv = modelViewMatrix * vec4(wp, 1.0);
            mv.xy += position.xy * aSeed.w;
            vA = smoothstep(0.0, 1.5, y) * smoothstep(uHeight, uHeight - 2.0, y);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform sampler2D map; varying vec2 vUv; varying float vA;
          void main() { float a = texture2D(map, vUv).a * vA * 0.78; if (a < 0.01) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, a); }`,
      });
      this.mesh = new T.Mesh(geo, mat);
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 40;
    }
    update(time, center) { this.uniforms.uTime.value = time; this.uniforms.uCenter.value.copy(center); }
  };

  root.EmberholdFx = FX;
})(typeof window !== 'undefined' ? window : globalThis);
