/* The photo studio for every picture in the menus: it renders the game's own 3D models with
   studio light, a dark outline and a rim of light, and hands them out as canvases.
   Opened by tools/icon-studio.html (to look) and tools/render-icons.mjs (to save). */
(function () {
  'use strict';
  const T = THREE, G = EmberholdGfx, TAU = Math.PI * 2;
  const SS = 3;                                                    // render this much bigger, then shrink
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.outputEncoding = T.sRGBEncoding;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  const env = G.envCube();
  const scene = new T.Scene(); scene.environment = env;
  scene.add(new T.HemisphereLight(0xf2f7ff, 0x7f8fc8, 0.44));
  const key = new T.DirectionalLight(0xfff3df, 0.8); key.position.set(-2.4, 4.6, 4.2); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 5;
  Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2, near: 0.5, far: 14 });
  const rim = new T.DirectionalLight(0x9fd4ff, 0.6); rim.position.set(3, 2.4, -4.5);
  const warm = new T.DirectionalLight(0xffb27a, 0.22); warm.position.set(4, -2, 3);
  scene.add(key, rim, warm);
  const cam = new T.PerspectiveCamera(20, 1, 0.1, 50);

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  /** Photograph an object: fit it into w × h with the outline inside the edges. */
  function shoot(obj, w, h, o) {
    o = Object.assign({ yaw: 0.5, pitch: 0.2, roll: 0, outline: 0.02, ink: '#14203c', pad: 0.03 }, o);
    const holder = new T.Group(); holder.add(obj); holder.rotation.set(0, o.yaw, o.roll, 'ZYX'); scene.add(holder); holder.updateMatrixWorld(true);
    obj.traverse(n => { if (n.isMesh) n.castShadow = n.receiveShadow = !n.material.transparent; });
    const dist = 7, W = w * SS, H = h * SS, line = Math.round(Math.min(W, H) * o.outline);
    cam.position.set(0, Math.sin(o.pitch) * dist, Math.cos(o.pitch) * dist); cam.lookAt(0, 0, 0); cam.aspect = W / H; cam.zoom = 1; cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    // measure on screen, then aim and zoom so that the object fills the frame
    const v = new T.Vector3(), box = { x0: 9, x1: -9, y0: 9, y1: -9 };
    holder.traverse(n => { if (!n.isMesh) return; const p = n.geometry.attributes.position, step = Math.max(1, Math.floor(p.count / 40000)); for (let i = 0; i < p.count; i += step) { v.fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld).project(cam); box.x0 = Math.min(box.x0, v.x); box.x1 = Math.max(box.x1, v.x); box.y0 = Math.min(box.y0, v.y); box.y1 = Math.max(box.y1, v.y); } });
    const room = 1 - 2 * (o.pad + line / Math.min(W, H)), scale = Math.min(room * 2 / (box.x1 - box.x0), room * 2 / (box.y1 - box.y0), o.maxZoom || 1e3), cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
    const e = cam.projectionMatrix.elements; for (const k of [0, 4, 8, 12]) { e[k] *= scale; e[k + 1] *= scale; } e[8] += cx * scale; e[9] += cy * scale; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    renderer.setSize(W, H, false); renderer.setClearColor(0, 0); renderer.render(scene, cam);
    scene.remove(holder);
    const shot = canvas(W, H); shot.getContext('2d').drawImage(renderer.domElement, 0, 0);
    if (o.raw) return shrink(shot, w, h);
    // outline: the silhouette in ink, stamped around in circles; a thin light line inside it on the upper edge
    const ink = canvas(W, H), ig = ink.getContext('2d'), flat = canvas(W, H), fg = flat.getContext('2d');
    fg.drawImage(shot, 0, 0); fg.drawImage(shot, 0, 0); fg.globalCompositeOperation = 'source-in'; fg.fillStyle = o.ink; fg.fillRect(0, 0, W, H);
    for (const r of [line, line * 0.75, line * 0.5, line * 0.25]) for (let i = 0; i < 96; i++) ig.drawImage(flat, Math.cos(i / 96 * TAU) * r, Math.sin(i / 96 * TAU) * r + line * 0.16);
    const lit = canvas(W, H), lg = lit.getContext('2d'); lg.drawImage(shot, 0, 0); lg.globalCompositeOperation = 'destination-out'; lg.drawImage(shot, line * 0.28, line * 0.42); lg.globalCompositeOperation = 'source-in'; lg.fillStyle = '#fff'; lg.fillRect(0, 0, W, H);
    ig.drawImage(shot, 0, 0); ig.globalAlpha = o.rim === undefined ? 0.4 : o.rim; ig.drawImage(lit, 0, 0);
    return shrink(ink, w, h);
  }
  function shrink(c, w, h) { let cur = c; while (cur.width > w * 1.99) { const n = canvas(Math.max(w, cur.width / 2 | 0), Math.max(h, cur.height / 2 | 0)), g = n.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cur, 0, 0, n.width, n.height); cur = n; } if (cur.width !== w) { const n = canvas(w, h), g = n.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cur, 0, 0, w, h); cur = n; } return cur; }

  const LOOK = {
    char: { yaw: -0.42, pitch: 0.2, roll: 0.1 }, trout: { yaw: -0.42, pitch: 0.2, roll: 0.08 }, tuna: { yaw: -0.46, pitch: 0.18, roll: 0.08 }, jaw: { yaw: -0.62, pitch: 0.16, roll: 0.04 },
    leviathan: { yaw: -0.5, pitch: 0.3, roll: 0.06 }, whale: { yaw: -0.55, pitch: 0.2, roll: 0.04 }, abyss: { yaw: -0.66, pitch: 0.15, roll: 0.02 },
  };
  function fish(kind, water, gold, w, h) {
    const m = new T.Mesh(G.models.fish(kind, water, true), G.fishMaterial({ water, kind, gold, env, size: 1024 }));
    const c = shoot(m, w, h, LOOK[kind]); m.geometry.dispose(); m.material.dispose();
    return c;
  }
  window.Studio = { fish, shoot, scene, env, canvas, LOOK, triangles: kind => G.models.fish(kind, 0).attributes.position.count / 3 };
})();
