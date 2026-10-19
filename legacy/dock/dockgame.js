/* Emberhold coastal dock: original, self-contained Three.js minigame. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EmberholdDock = { create: api.create };
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const SAVE_KEY = 'emberhold.coastalDock.v1';
  const scriptUrl = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';
  const LIMIT = { capacity: 8, net: 6, dock: 5 };
  const START = { cash: 20, carried: 0, foodEarned: 0, cashEarned: 0, fishCaught: 0,
    capacity: 1, net: 1, dock: 1, served: 0, queue: [], nextVisitor: 6 };
  const clone = value => JSON.parse(JSON.stringify(value));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const cost = (kind, level) => ({ capacity: 40, net: 70, dock: 120 })[kind] * level;
  const slots = state => 6 + (state.capacity - 1) * 4;
  const reward = state => ({ food: state.dock + 2, cash: state.dock * 3 + 7 });

  function validSave(raw) {
    const s = Object.assign({}, START);
    if (!raw || typeof raw !== 'object') return s;
    for (const k of ['cash', 'carried', 'foodEarned', 'cashEarned', 'fishCaught', 'served']) {
      if (Number.isFinite(raw[k])) s[k] = clamp(Math.floor(raw[k]), 0, 1e9);
    }
    for (const k of Object.keys(LIMIT)) {
      if (Number.isFinite(raw[k])) s[k] = clamp(Math.floor(raw[k]), 1, LIMIT[k]);
    }
    s.carried = clamp(s.carried, 0, slots(s));
    if (Array.isArray(raw.queue)) s.queue = raw.queue.slice(0, 4).map(q => ({
      need: clamp(Number.isFinite(q.need) ? Math.floor(q.need) : 2, 1, 8),
      color: clamp(Number.isFinite(q.color) ? Math.floor(q.color) : 0, 0, 3),
    }));
    if (Number.isFinite(raw.nextVisitor)) s.nextVisitor = clamp(raw.nextVisitor, 0, 30);
    return s;
  }

  function createModel(storage, onDeliver, random) {
    random = typeof random === 'function' ? random : Math.random;
    let saved = null;
    try { saved = JSON.parse(storage.getItem(SAVE_KEY)); } catch (_) { /* private mode */ }
    const data = validSave(saved);
    let netClock = 0;
    let visitorClock = 0;
    function persist() {
      try { storage.setItem(SAVE_KEY, JSON.stringify(data)); } catch (_) { /* quota */ }
    }
    function catchFish(amount) {
      const caught = Math.min(Math.max(0, Math.floor(amount)), slots(data) - data.carried);
      if (caught < 1) return 0;
      data.carried += caught;
      data.fishCaught += caught;
      persist();
      return caught;
    }
    function deliver() {
      if (!data.carried) return null;
      const count = data.carried;
      const base = reward(data);
      let bonus = 0;
      let served = false;
      if (data.queue.length) {
        const visitor = data.queue[0];
        const supplied = Math.min(count, visitor.need);
        visitor.need -= supplied;
        if (!visitor.need) {
          data.queue.shift();
          data.served++;
          bonus = 12 + data.dock * 5;
          served = true;
        }
      }
      const food = count * base.food;
      const cash = count * base.cash + bonus;
      data.carried = 0;
      data.cash += cash;
      data.foodEarned += food;
      data.cashEarned += cash;
      persist();
      if (typeof onDeliver === 'function') onDeliver({ food, cash });
      return { food, cash, count, served, bonus };
    }
    function upgrade(kind) {
      if (!Object.prototype.hasOwnProperty.call(LIMIT, kind)) return false;
      if (data[kind] >= LIMIT[kind] || data.cash < cost(kind, data[kind])) return false;
      data.cash -= cost(kind, data[kind]);
      data[kind]++;
      persist();
      return true;
    }
    function addVisitor() {
      if (data.queue.length >= (data.dock >= 3 ? 4 : 3)) return false;
      data.queue.push({ need: 2 + Math.floor(random() * 4), color: Math.floor(random() * 4) });
      persist();
      return true;
    }
    function tick(seconds) {
      const dt = clamp(Number(seconds) || 0, 0, 1);
      const events = { autoCaught: 0, visitor: false };
      visitorClock += dt;
      if (visitorClock >= data.nextVisitor) {
        visitorClock = 0;
        data.nextVisitor = 8 + random() * 6;
        events.visitor = addVisitor();
      }
      if (data.net > 1) {
        netClock += dt;
        const interval = 7 / (data.net - 1);
        if (netClock >= interval) {
          netClock -= interval;
          events.autoCaught = catchFish(1);
        }
      }
      return events;
    }
    return { data, catchFish, deliver, upgrade, addVisitor, tick, persist,
      state: () => clone(data), cost: kind => cost(kind, data[kind]), capacity: () => slots(data) };
  }

  function create(options) {
    if (!options || !options.mount || typeof options.mount.appendChild !== 'function')
      throw new TypeError('EmberholdDock.create requires a mount element');
    const mount = options.mount;
    const doc = mount.ownerDocument || document;
    const win = doc.defaultView || window;
    if (!doc.querySelector('link[data-emberhold-dock]')) {
      const style = doc.createElement('link');
      style.rel = 'stylesheet';
      style.dataset.emberholdDock = 'true';
      style.href = scriptUrl ? new URL('../css/dockgame.css', scriptUrl).href : 'css/dockgame.css';
      doc.head.appendChild(style);
    }
    const model = createModel(win.localStorage || { getItem: () => null, setItem() {} }, options.onDeliver);
    const panel = doc.createElement('section');
    panel.className = 'eh-dock';
    panel.hidden = true;
    panel.setAttribute('aria-label', 'Coastal resource dock');
    panel.innerHTML = `
      <div class="eh-dock__scene" aria-label="Fishing water and delivery pier"></div>
      <div class="eh-dock__hud">
        <div class="eh-dock__brand"><span class="eh-dock__brand-mark">✦</span><span>EMBERHOLD<small>COASTAL DOCK</small></span></div>
        <div class="eh-dock__resources"><span class="eh-dock__chip" title="Dock coins">◈ <b data-dock-cash>0</b></span><span class="eh-dock__chip" title="Fish carried">◆ <b data-dock-fish>0 / 6</b></span></div>
      </div>
      <div class="eh-dock__hint" data-dock-hint aria-live="polite">Tap the glimmering fish in the lagoon.</div>
      <div class="eh-dock__toast" data-dock-toast aria-live="polite"></div>
      <button type="button" class="eh-dock__target eh-dock__target--table" data-dock-deliver aria-label="Deliver carried fish to the table"><span>DELIVER CATCH</span><small data-dock-deliver-detail>Tap when carrying fish</small></button>
      <div class="eh-dock__queue"><span class="eh-dock__queue-title">VISITORS WAITING</span><span data-dock-queue>—</span></div>
      <div class="eh-dock__upgrades" aria-label="Dock upgrades">
        <button type="button" data-dock-upgrade="capacity"><span class="eh-dock__upgrade-icon">▣</span><span><b>Carry crate</b><small data-dock-capacity-detail></small></span><strong data-dock-capacity-cost></strong></button>
        <button type="button" data-dock-upgrade="net"><span class="eh-dock__upgrade-icon">⌁</span><span><b>Tide net</b><small data-dock-net-detail></small></span><strong data-dock-net-cost></strong></button>
        <button type="button" data-dock-upgrade="dock"><span class="eh-dock__upgrade-icon">⚑</span><span><b>Longer pier</b><small data-dock-dock-detail></small></span><strong data-dock-dock-cost></strong></button>
      </div>
      <div class="eh-dock__footer"><span>FISH THE LAGOON</span><i></i><span>LOAD YOUR CARRIER</span><i></i><span>SUPPLY THE SHORE</span></div>`;
    mount.appendChild(panel);
    const q = selector => panel.querySelector(selector);
    const stage = q('.eh-dock__scene');
    const T = win.THREE || (typeof THREE !== 'undefined' ? THREE : null);
    let renderer = null, scene = null, camera = null, water = null, courier = null, carrierStack = null, tableHit = null;
    let fish = [], people = [], seaFoam = [], pierExtension = null;
    let raycaster = null, pointer = null;
    let raf = 0, active = false, disposed = false, lastTime = 0, seconds = 0, toastTimer = 0;
    const onPointer = e => {
      if (!active || !renderer || !camera) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(fish.map(f => f.hit), false)[0];
      if (!hit) {
        if (tableHit && raycaster.intersectObject(tableHit, false).length) onDeliverClick();
        return;
      }
      const target = fish.find(f => f.hit === hit.object);
      if (!target || target.cooldown > 0) return;
      if (!model.catchFish(1)) { toast('Crate full — deliver your catch!'); return; }
      target.cooldown = 2.5 + Math.random() * 2;
      target.group.visible = false;
      target.hit.visible = false;
      courier.userData.bob = 0.7;
      toast('Fresh catch +1');
      renderHud();
    };
    const onDeliverClick = () => {
      const result = model.deliver();
      if (!result) { toast('Catch fish first. Tap the water!'); return; }
      toast(`Delivered ${result.count} · +${result.food} food · +${result.cash} coins${result.served ? ' · visitor served!' : ''}`);
      renderHud();
    };
    const onUpgradeClick = e => {
      const kind = e.currentTarget.dataset.dockUpgrade;
      if (model.upgrade(kind)) {
        if (kind === 'dock') updatePier();
        toast({ capacity: 'Carry crate expanded!', net: 'Tide net is catching fish!', dock: 'Pier expanded — deliveries pay more!' }[kind]);
        renderHud();
      } else toast(model.data[kind] >= LIMIT[kind] ? 'Fully upgraded' : 'Earn more dock coins first');
    };
    function toast(message) {
      const el = q('[data-dock-toast]');
      el.textContent = message;
      el.classList.add('is-visible');
      win.clearTimeout(toastTimer);
      toastTimer = win.setTimeout(() => el.classList.remove('is-visible'), 2300);
    }
    function renderHud() {
      const s = model.data;
      q('[data-dock-cash]').textContent = s.cash.toLocaleString();
      q('[data-dock-fish]').textContent = `${s.carried} / ${model.capacity()}`;
      q('[data-dock-deliver-detail]').textContent = s.carried ? `+${s.carried * reward(s).food} food · +${s.carried * reward(s).cash}${s.queue.length && s.carried >= s.queue[0].need ? ' + bonus' : ''} coins` : 'Tap when carrying fish';
      q('[data-dock-deliver]').disabled = !s.carried;
      q('[data-dock-queue]').textContent = s.queue.length ? s.queue.map(v => `${v.need} fish`).join('  ·  ') : 'A visitor is on the way';
      q('[data-dock-capacity-detail]').textContent = `${model.capacity()} fish max · Lv ${s.capacity}`;
      q('[data-dock-net-detail]').textContent = s.net === 1 ? 'Unlock auto-catch' : `Auto-catch · Lv ${s.net}`;
      q('[data-dock-dock-detail]').textContent = `+${reward(s).cash} coins/fish · Lv ${s.dock}`;
      for (const kind of Object.keys(LIMIT)) {
        const btn = q(`[data-dock-upgrade="${kind}"]`);
        const max = s[kind] >= LIMIT[kind];
        btn.disabled = max || s.cash < model.cost(kind);
        btn.querySelector('strong').textContent = max ? 'MAX' : `◈ ${model.cost(kind)}`;
      }
      q('[data-dock-hint]').textContent = s.carried >= model.capacity() ? 'Crate full! Tap the delivery table.' : s.carried ? 'Keep fishing or tap the delivery table.' : 'Tap the glimmering fish in the lagoon.';
      if (carrierStack) {
        carrierStack.children.forEach((child, i) => { child.visible = i < s.carried; });
      }
    }
    function mat(color, roughness) { return new T.MeshStandardMaterial({ color, roughness: roughness === undefined ? 0.75 : roughness, flatShading: true }); }
    function add(parent, geom, material, x, y, z, sx, sy, sz) {
      const mesh = new T.Mesh(geom, material);
      mesh.position.set(x, y, z);
      if (sx !== undefined) mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true; mesh.receiveShadow = true;
      parent.add(mesh); return mesh;
    }
    function box(parent, material, x, y, z, w, h, d) { return add(parent, new T.BoxGeometry(w, h, d), material, x, y, z); }
    function ball(parent, material, x, y, z, rx, ry, rz) { return add(parent, new T.SphereGeometry(1, 10, 8), material, x, y, z, rx, ry, rz); }
    function person(x, z, coatColor, courierRole) {
      const group = new T.Group();
      const coat = mat(coatColor), face = mat(0xf3c3a0), trim = mat(0xffe4ae), boots = mat(0x33465b);
      ball(group, coat, 0, 0.68, 0, 0.38, 0.51, 0.32);
      ball(group, face, 0, 1.35, 0.03, 0.27, 0.28, 0.27);
      ball(group, coat, 0, 1.57, -0.02, 0.31, 0.17, 0.3);
      ball(group, trim, 0, 1.61, -0.02, 0.23, 0.07, 0.24);
      box(group, boots, -0.17, 0.18, 0.06, 0.2, 0.32, 0.23);
      box(group, boots, 0.17, 0.18, 0.06, 0.2, 0.32, 0.23);
      ball(group, face, -0.43, 0.82, 0.05, 0.13, 0.27, 0.14);
      ball(group, face, 0.43, 0.82, 0.05, 0.13, 0.27, 0.14);
      group.position.set(x, 0.77, z);
      group.scale.setScalar(courierRole ? 1.2 : 0.88);
      scene.add(group);
      return group;
    }
    function makeFish(index) {
      const group = new T.Group();
      const palette = [0x2474a2, 0x276b83, 0xe9a960, 0x5c89ae, 0x2a9d9c];
      const body = mat(palette[index % palette.length], 0.35), fin = mat(index % 5 === 2 ? 0xb96c4b : 0x164c70), eye = mat(0x173649);
      ball(group, body, 0, 0, 0, 0.67, 0.24, 0.31);
      const tail = add(group, new T.ConeGeometry(0.32, 0.62, 3), fin, -0.84, 0, 0);
      tail.rotation.z = Math.PI / 2;
      const dorsal = add(group, new T.ConeGeometry(0.19, 0.34, 3), fin, 0.04, 0.27, 0);
      dorsal.rotation.z = 0.2;
      ball(group, eye, 0.45, 0.1, -0.18, 0.055, 0.05, 0.055);
      const hit = add(group, new T.SphereGeometry(0.95, 8, 6), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), 0, 0, 0, 1, 0.7, 0.75);
      hit.userData.fishId = index;
      const f = { group, hit, x: 3.3 + (index % 4) * 2.8 + Math.random() * 0.9,
        z: -5.2 + Math.floor(index / 4) * 2.7 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2, speed: 0.35 + Math.random() * 0.25, cooldown: 0 };
      scene.add(group);
      return f;
    }
    function buildScene() {
      if (!T || !T.WebGLRenderer) { stage.textContent = '3D dock view is unavailable on this device.'; return; }
      try {
        renderer = new T.WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'high-performance' });
      } catch (_) { stage.textContent = '3D dock view is unavailable on this device.'; return; }
      renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      if ('outputEncoding' in renderer) renderer.outputEncoding = T.sRGBEncoding;
      renderer.toneMapping = T.NoToneMapping;
      renderer.domElement.className = 'eh-dock__canvas';
      renderer.domElement.setAttribute('aria-label', 'Tap a swimming fish to catch it');
      stage.appendChild(renderer.domElement);
      scene = new T.Scene(); scene.background = new T.Color(0xb6eaf4);
      scene.fog = new T.Fog(0xb6eaf4, 60, 110);
      camera = new T.OrthographicCamera(-15, 15, 8.5, -8.5, 0.1, 100);
      camera.position.set(17, 22, 23); camera.lookAt(0, 0, 0);
      scene.add(new T.HemisphereLight(0xf6ffff, 0x619caa, 0.5));
      const sun = new T.DirectionalLight(0xffebc2, 0.95);
      sun.position.set(-5, 20, 11); sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -25; sun.shadow.camera.right = 25;
      sun.shadow.camera.top = 25; sun.shadow.camera.bottom = -25;
      scene.add(sun);
      const sea = mat(0x29b6c7, 0.38);
      water = add(scene, new T.PlaneGeometry(44, 36, 28, 24), sea, 9, -0.15, 0);
      water.rotation.x = -Math.PI / 2;
      water.receiveShadow = true; water.castShadow = false;
      const ice = mat(0xeaf9f9), shore = mat(0xc0ebef), wood = mat(0xb88862), edge = mat(0x644f4e);
      box(scene, ice, -14.3, -0.34, 0, 18, 0.5, 28);
      for (let i = 0; i < 11; i++) {
        const z = -12 + i * 2.4;
        ball(scene, shore, -5.9 + Math.sin(i * 3.2) * 0.35, -0.05, z, 1.6, 0.18, 1.4);
      }
      // A broad, original octagonal wooden landing, plank by plank.
      box(scene, edge, -2.8, 0.35, 0, 8.8, 0.8, 11.7);
      for (let i = 0; i < 13; i++) {
        const plank = box(scene, mat(i % 3 === 0 ? 0xc99670 : 0xd0a47e), -2.8, 0.79, -5.2 + i * 0.86, 8.55, 0.12, 0.8);
        plank.receiveShadow = true;
      }
      for (const z of [-5.65, 5.65]) for (let x = -7; x < 2; x += 1.5) {
        const post = add(scene, new T.CylinderGeometry(0.13, 0.16, 1.55, 8), wood, x, 1.13, z);
        add(scene, new T.SphereGeometry(0.18, 8, 6), mat(0xe7c993), x, 1.93, z);
      }
      for (const x of [-6.8, -3, 0.8]) {
        add(scene, new T.CylinderGeometry(0.15, 0.2, 1.3, 8), edge, x, -0.65, -5.4);
        add(scene, new T.CylinderGeometry(0.15, 0.2, 1.3, 8), edge, x, -0.65, 5.4);
      }
      // Delivery counter with canvas canopy, crates, and a small brass lamp.
      box(scene, edge, -5.25, 1.08, -2.5, 2.8, 0.28, 1.6);
      box(scene, wood, -5.25, 1.25, -2.5, 2.9, 0.17, 1.7);
      for (const x of [-6.4, -4.1]) for (const z of [-3.1, -1.9]) box(scene, edge, x, 0.48, z, 0.16, 1, 0.16);
      for (const x of [-6.3, -4.2]) box(scene, mat(0x576875), x, 2, -3.2, 0.12, 1.65, 0.12);
      box(scene, mat(0xf2d99f), -5.25, 2.85, -2.7, 3.4, 0.19, 2.2);
      tableHit = add(scene, new T.BoxGeometry(3.4, 1.5, 2.1),
        new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), -5.25, 1.7, -2.5);
      tableHit.castShadow = false;
      box(scene, mat(0xa16f56), -6.15, 0.93, 1.55, 1.1, 0.9, 1.05);
      box(scene, mat(0xb37c59), -4.9, 0.98, 2.1, 1.05, 1, 1.0);
      for (let i = 0; i < 6; i++) {
        const pine = new T.Group(), x = -13 + (i % 2) * 2.7, z = -9 + Math.floor(i / 2) * 8;
        add(pine, new T.CylinderGeometry(0.16, 0.22, 1.1, 7), mat(0x725f53), 0, 0.5, 0);
        for (let j = 0; j < 3; j++) add(pine, new T.ConeGeometry(1.45 - j * 0.25, 1.85, 7), mat(j % 2 ? 0x368780 : 0x226c72), 0, 1.3 + j * 0.72, 0);
        pine.position.set(x, 0, z); scene.add(pine);
      }
      // The carrier holds a stack that physically grows with every fish.
      courier = person(-1.0, 0.8, 0xe47855, true);
      courier.rotation.y = -0.8;
      carrierStack = new T.Group(); courier.add(carrierStack);
      for (let i = 0; i < 34; i++) {
        const fishMat = mat(i % 2 ? 0x4289a8 : 0xe7b972);
        const piece = ball(carrierStack, fishMat, 0.54, 0.78 + i * 0.18, -0.08, 0.45, 0.08, 0.15);
        piece.rotation.y = i * 1.2; piece.visible = false;
      }
      for (let i = 0; i < 4; i++) people.push(person(-8.5 - (i % 2) * 1.1, -2.8 + i * 1.65, [0x55a4b8, 0xf5b566, 0x8b9cc7, 0x93b889][i], false));
      for (let i = 0; i < 16; i++) fish.push(makeFish(i));
      const foamMat = new T.MeshBasicMaterial({ color: 0xd6ffff, transparent: true, opacity: 0.42, side: T.DoubleSide, depthWrite: false });
      for (let i = 0; i < 16; i++) {
        const ring = add(scene, new T.RingGeometry(0.35, 0.39, 24), foamMat.clone(), 2 + (i % 4) * 3.1, -0.02, -7 + Math.floor(i / 4) * 4.4);
        ring.rotation.x = -Math.PI / 2; ring.castShadow = false;
        seaFoam.push(ring);
      }
      pierExtension = new T.Group(); scene.add(pierExtension); updatePier();
      raycaster = new T.Raycaster(); pointer = new T.Vector2();
      renderer.domElement.addEventListener('pointerdown', onPointer);
      resize();
    }
    function updatePier() {
      if (!pierExtension || !scene) return;
      pierExtension.children.forEach(mesh => { mesh.geometry.dispose(); mesh.material.dispose(); });
      while (pierExtension.children.length) pierExtension.remove(pierExtension.children[0]);
      for (let i = 1; i < model.data.dock; i++) {
        box(pierExtension, mat(0xc99b72), 1.7 + i * 1.45, 0.66, 0.6, 1.48, 0.18, 3.1);
        add(pierExtension, new T.CylinderGeometry(0.15, 0.18, 1.4, 8), mat(0x694d45), 1.7 + i * 1.45, -0.1, -0.8);
      }
    }
    function resize() {
      if (!renderer || !camera) return;
      const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
      const aspect = w / h;
      const halfH = aspect > 1 ? 8.8 : 15;
      camera.left = -halfH * aspect; camera.right = halfH * aspect;
      camera.top = halfH; camera.bottom = -halfH;
      camera.updateProjectionMatrix(); renderer.setSize(w, h, false);
      const tablePoint = new T.Vector3(-5.25, 1.7, -2.5).project(camera);
      const target = q('[data-dock-deliver]');
      target.style.left = `${clamp((tablePoint.x + 1) * 50, 12, 78)}%`;
      target.style.top = `${clamp((1 - tablePoint.y) * 50 + 7, 17, 70)}%`;
    }
    function frame(now) {
      if (!active || disposed) return;
      raf = win.requestAnimationFrame(frame);
      const dt = Math.min((now - (lastTime || now)) / 1000, 0.08); lastTime = now; seconds += dt;
      const events = model.tick(dt);
      if (events.autoCaught) { toast('Tide net caught a fish!'); renderHud(); }
      if (events.visitor) renderHud();
      if (!renderer) return;
      const position = water.geometry.attributes.position;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i);
        position.setZ(i, Math.sin(x * 0.6 + seconds * 1.25) * 0.09 + Math.cos(y * 0.45 + seconds * 0.9) * 0.055);
      }
      position.needsUpdate = true;
      fish.forEach((f, i) => {
        if (f.cooldown > 0) {
          f.cooldown -= dt;
          if (f.cooldown <= 0) { f.group.visible = true; f.hit.visible = true; }
        }
        f.group.position.set(f.x + Math.sin(seconds * f.speed + f.phase) * 0.6,
          0.12 + Math.sin(seconds * 2 + f.phase) * 0.09,
          f.z + Math.cos(seconds * f.speed * 0.8 + f.phase) * 0.65);
        f.group.rotation.y = Math.sin(seconds * f.speed + f.phase) * 0.4 - 0.4;
      });
      seaFoam.forEach((ring, i) => {
        const pulse = 0.8 + ((seconds * 0.33 + i * 0.17) % 1) * 0.7;
        ring.scale.setScalar(pulse); ring.material.opacity = 0.35 * (2 - pulse);
      });
      courier.userData.bob = Math.max(0, (courier.userData.bob || 0) - dt);
      courier.position.y = 0.77 + Math.sin(seconds * 3.3) * 0.035 + (courier.userData.bob ? Math.sin((0.7 - courier.userData.bob) * 17) * 0.08 : 0);
      people.forEach((p, i) => { p.visible = i < model.data.queue.length + 1; p.position.y = 0.77 + Math.sin(seconds * 2 + i) * 0.035; });
      renderer.render(scene, camera);
    }
    q('[data-dock-deliver]').addEventListener('click', onDeliverClick);
    q('[data-dock-upgrade="capacity"]').addEventListener('click', onUpgradeClick);
    q('[data-dock-upgrade="net"]').addEventListener('click', onUpgradeClick);
    q('[data-dock-upgrade="dock"]').addEventListener('click', onUpgradeClick);
    buildScene(); renderHud();
    let observer = null;
    if (win.ResizeObserver) { observer = new win.ResizeObserver(resize); observer.observe(stage); }
    else win.addEventListener('resize', resize);
    return {
      show() { if (disposed) return; panel.hidden = false; active = true; resize(); if (!raf) { lastTime = 0; raf = win.requestAnimationFrame(frame); } },
      hide() { active = false; panel.hidden = true; if (raf) win.cancelAnimationFrame(raf); raf = 0; },
      destroy() {
        if (disposed) return;
        active = false; disposed = true;
        if (raf) win.cancelAnimationFrame(raf);
        win.clearTimeout(toastTimer);
        if (observer) observer.disconnect(); else win.removeEventListener('resize', resize);
        if (renderer) {
          renderer.domElement.removeEventListener('pointerdown', onPointer);
          scene.traverse(obj => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => m.dispose());
          });
          renderer.dispose();
        }
        panel.remove();
      },
      state: model.state,
    };
  }

  return { create, __test: { createModel, validSave, cost, slots, SAVE_KEY } };
});
