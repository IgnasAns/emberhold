'use strict';
/* Emberhold Clash: self-contained, original, three-lane winter tactics encounter.
   Load after Three.js and clashgame.css; integration calls EmberholdClash.create(). */
(() => {
  const HEROES = Object.freeze([
    { id: 'mara', name: 'Mara', title: 'Lantern Captain', role: 'Holds the line', attack: 5, guard: 8, counter: 'siege', color: 0x54d4e7 },
    { id: 'orin', name: 'Orin', title: 'Cinder Marshal', role: 'Breaks raiders', attack: 9, guard: 3, counter: 'raiders', color: 0xffbf64 },
    { id: 'tavi', name: 'Tavi', title: 'Snowpath Ranger', role: 'Catches scouts', attack: 7, guard: 4, counter: 'scouts', color: 0xa4e7b6 },
  ]);
  const FORMATIONS = Object.freeze([
    { id: 'wall', name: 'Shield wall', short: 'Wall', attack: 0.78, guard: 1.38, counter: 'siege' },
    { id: 'wedge', name: 'Cinder wedge', short: 'Wedge', attack: 1.32, guard: 0.88, counter: 'raiders' },
    { id: 'sweep', name: 'Snow sweep', short: 'Sweep', attack: 1.05, guard: 1.02, counter: 'scouts' },
  ]);
  const LANES = Object.freeze([
    { id: 'west', name: 'West drift', foe: 'raiders', x: -5.2, color: '#e5aa72' },
    { id: 'center', name: 'Furnace gate', foe: 'siege', x: 0, color: '#f5b385' },
    { id: 'east', name: 'East ridge', foe: 'scouts', x: 5.2, color: '#cba5ef' },
  ]);
  const FOES = Object.freeze({
    raiders: { name: 'Rime Raiders', threat: 8.7, hint: 'Fast assault · vulnerable to a wedge', coat: 0x954f69, size: 1 },
    siege: { name: 'Iron Sled', threat: 10.7, hint: 'Heavy armor · hold with shields', coat: 0x565c78, size: 1.14 },
    scouts: { name: 'Pale Scouts', threat: 8.8, hint: 'Mobile flank · sweep the snow', coat: 0x8a5fb5, size: .9 },
  });
  const PAYOUT = Object.freeze({ wood: 65, coal: 45, food: 60, steel: 10 });
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const byId = (items, id) => items.find(item => item.id === id);

  // Pure rule function: visible matchup advice is an actual tactical advantage.
  // `foes` is who comes down each lane, `power` the strength of your army and `mul` how strong the enemy has grown.
  function evaluateBattle(assignments, formations, foes = LANES.map(lane => lane.foe), power = 1, mul = 1) {
    const results = LANES.map((lane, i) => {
      const foe = foes[i], threat = Math.round(FOES[foe].threat * mul * 10) / 10;
      const hero = byId(HEROES, assignments[i]);
      const formation = byId(FORMATIONS, formations[i]);
      if (!hero || !formation) return { lane: lane.id, won: false, score: 0, threat };
      const score = (hero.attack * formation.attack * 0.62 + hero.guard * formation.guard * 0.53
        + (hero.counter === foe ? 3.1 : 0)
        + (formation.counter === foe ? 2.4 : 0)) * power;
      return { lane: lane.id, won: score >= threat, score: Math.round(score * 10) / 10, threat };
    });
    const held = results.filter(result => result.won).length;
    return { results, held, integrity: Math.max(0, 100 - (3 - held) * 38), victory: held >= 2 };
  }
  /** The best plan against these foes: every captain in every order, each with the formation that suits the lane. */
  function bestPlan(foes, power = 1, mul = 1) {
    let best = null;
    for (const [a, b, d] of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const heroes = [HEROES[a].id, HEROES[b].id, HEROES[d].id], forms = foes.map(foe => FORMATIONS.find(f => f.counter === foe).id);
      const out = evaluateBattle(heroes, forms, foes, power, mul), spare = out.results.map(r => r.score / r.threat).sort((x, y) => y - x)[1];
      if (!best || spare > best.spare) best = { heroes, forms, spare, held: out.held };
    }
    return best;
  }
  const isBoss = level => level % 5 === 0;
  /** Battle by battle the enemy grows and comes down other lanes. The same battle always looks the same. */
  function makeBattle(level) {
    const kinds = Object.keys(FOES), mul = (1 + .045 * (level - 1)) * (isBoss(level) ? 1.08 : 1);
    if (level <= 1) return { level: 1, foes: LANES.map(lane => lane.foe), mul: 1, boss: false };
    let seed = level * 7919 + 13;
    const next = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (;;) {
      const foes = LANES.map(() => kinds[next(3)]);
      if (new Set(foes).size > 1 && bestPlan(foes).held >= 2 && (level > 3 || new Set(foes).size === 3)) return { level, foes, mul, boss: isBoss(level) };
    }
  }
  const lootOf = level => Object.fromEntries(Object.entries(PAYOUT).map(([k, v]) => [k, Math.round(v * (1 + .12 * (level - 1)))]));

  function create({ mount, onVictory, onClose, onCity, ladder } = {}) {
    if (typeof mount === 'string') mount = document.querySelector(mount);
    if (!mount || typeof mount.appendChild !== 'function') throw new TypeError('EmberholdClash requires a mount element');
    if (onVictory != null && typeof onVictory !== 'function') throw new TypeError('onVictory must be a function');

    // which battle is next, how strong the army is and what a win pays: the shell knows, alone on a page it is always the first battle
    ladder = { level: () => 1, power: () => 1, canDouble: () => false, double() {}, ...ladder };
    const T = globalThis.THREE;
    const root = document.createElement('section');
    root.className = 'ehc';
    root.hidden = true;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Icefield Clash tactics battle');
    root.innerHTML = `
      <div class="ehc-world" aria-hidden="true"></div>
      <div class="ehc-vignette" aria-hidden="true"></div>
      <header class="ehc-top">
        <div class="ehc-brand"><span class="ehc-mark"><span class="ic ic-clash" aria-hidden="true"></span></span><div><strong>Icefield Clash</strong><small data-level>Battle 1</small></div></div>
        <div class="ehc-topright"><div class="ehc-integrity"><small>Furnace</small><div class="ehc-meter"><i data-integrity-bar></i></div><b data-integrity>100%</b></div><button class="ehc-close" type="button" data-action="close" aria-label="Close battle"><span class="ic ic-close" aria-hidden="true"></span></button></div>
      </header>
      <aside class="ehc-panel ehc-panel--left" aria-label="Deployment controls">
        <div class="ehc-kicker">Lanes</div><h2>Choose your line</h2><p class="ehc-sub">Select a route, then place a captain and formation. Each captain can command one lane.</p>
        <div class="ehc-lane-list" data-lanes></div>
        <div class="ehc-divider"></div>
        <div class="ehc-kicker">Captains</div><div class="ehc-heroes" data-heroes></div>
      </aside>
      <aside class="ehc-panel ehc-panel--right" aria-label="Battle intelligence">
        <div class="ehc-kicker">Scouts say</div><h2 data-route-name>West drift</h2>
        <div class="ehc-threat"><span>Coming</span><strong data-foe-name>Rime Raiders</strong></div>
        <p class="ehc-intel" data-intel></p>
        <p class="ehc-army" data-army></p>
        <div class="ehc-divider"></div><div class="ehc-kicker">Formation</div>
        <div class="ehc-formations" data-formations></div>
        <div class="ehc-divider"></div><div class="ehc-key"><span><i class="ehc-key-blue"></i> Your line</span><span><i class="ehc-key-red"></i> Enemy</span></div>
        <div class="ehc-status" data-status role="status" aria-live="polite">Set your formations. The enemy approaches from the north.</div>
      </aside>
      <div class="ehc-flow" aria-hidden="true"><span>West drift</span><span>Furnace gate</span><span>East ridge</span></div>
      <footer class="ehc-bottom"><div class="ehc-bottom-copy"><strong data-summary>3 routes to hold · protect the Furnace</strong></div><div class="ehc-actions"><button class="ehc-secondary" data-action="replay" type="button">Reset plan</button><button class="ehc-primary" data-action="start" type="button">Start battle</button></div></footer>
      <div class="ehc-result" data-result role="dialog" aria-modal="true" aria-label="Battle report" hidden></div>`;
    mount.appendChild(root);

    const el = selector => root.querySelector(selector);
    const world = el('.ehc-world');
    const status = el('[data-status]');
    const state = {
      phase: 'planning', selectedLane: 0, assignments: ['mara', 'orin', 'tavi'],
      formations: ['wedge', 'wall', 'wall'],               // wins the first battle as it stands; holding all three lanes takes thought
      elapsed: 0, integrity: 100,
      results: null, rewardAwarded: false, visible: false, destroyed: false, battle: makeBattle(ladder.level()),
    };
    let renderer = null, scene = null, camera = null, furnaceFire = null;
    let animation = 0, lastFrame = 0, resizeObserver = null;
    const playerGroups = [], enemyGroups = [], pathGlows = [], embers = [];

    function mat(color, emissive, intensity = 0) {
      return new T.MeshStandardMaterial({ color, roughness: 0.83, metalness: 0.07,
        emissive: emissive || 0x000000, emissiveIntensity: intensity });
    }
    function mesh(geometry, material, parent, x = 0, y = 0, z = 0) {
      const object = new T.Mesh(geometry, material);
      object.position.set(x, y, z);
      object.castShadow = true; object.receiveShadow = true;
      parent.add(object); return object;
    }
    function box(parent, w, h, d, color, x, y, z, glow) {
      return mesh(new T.BoxGeometry(w, h, d), mat(color, glow, glow ? 0.35 : 0), parent, x, y, z);
    }
    function flatBox(parent, w, h, d, color, x, y, z) {
      return mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color }), parent, x, y, z);
    }
    function cone(parent, radius, height, color, x, y, z, sides = 8) {
      return mesh(new T.ConeGeometry(radius, height, sides), mat(color), parent, x, y, z);
    }
    function cylinder(parent, top, bottom, height, color, x, y, z, sides = 12, glow) {
      return mesh(new T.CylinderGeometry(top, bottom, height, sides), mat(color, glow, glow ? 1.2 : 0), parent, x, y, z);
    }
    function makeTree(x, z, scale) {
      const g = new T.Group(); scene.add(g); g.position.set(x, 0, z); g.scale.setScalar(scale);
      cylinder(g, .10, .16, .8, 0x6f8497, 0, .38, 0, 6);
      cone(g, .67, 1.55, 0x467f8d, 0, 1.15, 0, 7);
      cone(g, .52, 1.16, 0x6cb6bd, 0, 1.70, 0, 7);
      cone(g, .36, .60, 0xf1fbff, 0, 2.21, 0, 7);
    }
    function makeUnit(color, trim, enemy = false) {
      const g = new T.Group();
      cylinder(g, .24, .28, .45, color, 0, .38, 0, 7);
      mesh(new T.SphereGeometry(.19, 8, 6), mat(0xf1d6bd), g, 0, .78, 0);
      cone(g, .27, .36, enemy ? 0x492d4e : 0x345971, 0, 1.05, 0, 7);
      box(g, .26, .30, .08, trim, -.30, .46, .03);
      box(g, .09, .75, .09, enemy ? 0x734f5d : 0xc5e6e9, .30, .64, .02);
      return g;
    }
    function makeArmy(index, enemy) {
      const group = new T.Group(); scene.add(group);
      const coat = enemy ? 0x954f69 : 0x377fa3;
      const trim = enemy ? 0xd7868c : 0xa3eff7;
      for (let n = 0; n < 12; n++) {
        const u = makeUnit(coat, trim, enemy);
        const row = Math.floor(n / 4), col = n % 4;
        u.position.set((col - 1.5) * .57, 0, (row - 1) * .58);
        u.rotation.y = enemy ? Math.PI : 0;
        group.add(u);
      }
      const shadow = mesh(new T.CircleGeometry(1.32, 24), new T.MeshBasicMaterial({
        color: enemy ? 0x733e6a : 0x387e9a, transparent: true, opacity: .17,
        depthWrite: false, side: T.DoubleSide }), group, 0, .015, 0);
      shadow.rotation.x = -Math.PI / 2;
      const banner = new T.Group(); group.add(banner);
      box(banner, .07, 1.8, .07, 0x8ca6ae, -1.45, .9, 0);
      box(banner, .68, .47, .06, trim, -1.09, 1.5, 0);
      group.userData.banner = banner;
      group.position.set(LANES[index].x, 0, enemy ? -8.7 : 8.1);
      return group;
    }
    function makeFurnace() {
      const g = new T.Group(); scene.add(g); g.position.set(0, 0, -3.55);
      cylinder(g, 2.15, 2.43, .44, 0xa4b8c6, 0, .20, 0, 10);
      cylinder(g, 1.75, 2.00, 1.6, 0x45596d, 0, 1.22, 0, 10);
      cylinder(g, 1.58, 1.82, .25, 0xaec3cc, 0, 2.07, 0, 10);
      cylinder(g, 1.18, 1.42, 2.7, 0x667484, 0, 3.42, 0, 10);
      cylinder(g, 1.46, 1.20, .34, 0x405369, 0, 4.83, 0, 10);
      cylinder(g, 1.14, 1.14, .13, 0xffa33b, 0, 5.05, 0, 16, 0xff6320);
      const flame = cone(g, .92, 2.25, 0xffaa3a, 0, 6.10, 0, 9);
      flame.material.emissive.setHex(0xff6b13); flame.material.emissiveIntensity = 1.6;
      cone(g, .53, 1.35, 0xffe18a, 0, 6.15, .08, 8);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, x = Math.cos(a) * 1.72, z = Math.sin(a) * 1.72;
        box(g, .29, 2.65, .30, 0x32475c, x, 2.60, z);
        box(g, .38, .20, .39, 0xabc2cb, x, 3.99, z);
      }
      for (const side of [-1, 1]) {
        box(g, .75, 1.12, .55, 0x34495c, side * 1.13, 1.23, 1.37);
        box(g, .46, .69, .08, 0xffb355, side * 1.13, 1.26, 1.69, 0xff8324);
      }
      const glow = mesh(new T.CircleGeometry(3.05, 32), new T.MeshBasicMaterial({ color: 0xff9e47, transparent: true, opacity: .28, depthWrite: false }), scene, 0, .04, -3.55);
      glow.rotation.x = -Math.PI / 2;
      furnaceFire = new T.PointLight(0xff9b45, 2.7, 13); furnaceFire.position.set(0, 5, -3.55); scene.add(furnaceFire);
      return flame;
    }
    /** The enemy lines wear the colours and the size of whoever comes next. */
    function dressFoes() {
      enemyGroups.forEach((group, i) => {
        const foe = FOES[state.battle.foes[i]];
        for (let n = 0; n < 12; n++) group.children[n].children[0].material.color.setHex(foe.coat);
        group.scale.setScalar(foe.size * (state.battle.boss ? 1.12 : 1));
      });
    }
    let furnaceFlame = null;
    function initThree() {
      if (!T || typeof T.WebGLRenderer !== 'function') {
        world.classList.add('ehc-world--fallback');
        world.innerHTML = '<div class="ehc-fallback-furnace" aria-hidden="true"><span class="ic ic-furnace"></span></div>';
        return;
      }
      try {
        renderer = new T.WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
        renderer.setClearColor(0xbcd9e8);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = T.PCFSoftShadowMap;
        world.appendChild(renderer.domElement);
        scene = new T.Scene(); scene.background = new T.Color(0xb3d5e3); scene.fog = new T.Fog(0xb3d5e3, 21, 46);
        camera = new T.OrthographicCamera(-13, 13, 7.4, -7.4, .1, 90);
        camera.position.set(0, 20, 20); camera.lookAt(0, 0, -1.0);
        scene.add(new T.HemisphereLight(0xe2f7ff, 0x5c8095, 1.15));
        const sun = new T.DirectionalLight(0xffe9cb, 1.45); sun.position.set(-8, 15, 7);
        sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
        sun.shadow.camera.left = -16; sun.shadow.camera.right = 16;
        sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16; scene.add(sun);
        flatBox(scene, 110, .38, 60, 0x9fc5d4, 0, -.27, 0);
        for (let i = 0; i < 90; i++) {
          const x = Math.sin(i * 19.27) * 13.2, z = Math.cos(i * 7.81) * 11.2;
          if (Math.abs(x) < 8 && z > -9 && z < 9) continue;
          if (i % 3) makeTree(x, z, .52 + (i % 5) * .12);
          else mesh(new T.DodecahedronGeometry(.18 + (i % 4) * .09), mat(0xf7fcff), scene, x, .09, z);
        }
        for (let i = 0; i < 3; i++) {
          const x = LANES[i].x;
          const path = flatBox(scene, 3.2, .035, 17.7, 0xc5e3ec, x, -.04, 1.2);
          path.rotation.y = i === 0 ? -.06 : i === 2 ? .06 : 0;
          for (const side of [-1, 1]) {
            flatBox(scene, .07, .04, 16.8, 0x5e9eb7, x + side * 1.62, -.005, 1.2);
          }
          for (let j = 0; j < 5; j++) {
            const arrow = cone(scene, .29, .55, 0x2c9cc1, x, .06, 6.25 - j * 1.35, 3);
            arrow.rotation.x = -Math.PI / 2;
            pathGlows.push(arrow);
            const incoming = cone(scene, .25, .48, 0xb36d8c, x, .06, -6.1 + j * .9, 3);
            incoming.rotation.x = Math.PI / 2;
            pathGlows.push(incoming);
          }
          const ring = mesh(new T.RingGeometry(1.34, 1.48, 32), new T.MeshBasicMaterial({ color: 0x5fd8e8, side: T.DoubleSide, transparent: true, opacity: .5 }), scene, x, .06, 6.6);
          ring.rotation.x = -Math.PI / 2; pathGlows.push(ring);
          playerGroups.push(makeArmy(i, false)); enemyGroups.push(makeArmy(i, true));
          for (let k = 0; k < 3; k++) {
            const b = box(scene, .9, .42, .68, 0xa3bac5, x + (k - 1) * .93, .13, -7.2);
            b.rotation.y = k * .22;
          }
        }
        dressFoes();
        furnaceFlame = makeFurnace();
        for (let i = 0; i < 35; i++) {
          const part = mesh(new T.SphereGeometry(.025 + (i % 3) * .018, 5, 4), new T.MeshBasicMaterial({ color: i % 2 ? 0xffc46e : 0xff7c39 }), scene);
          embers.push(part);
        }
        resize();
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(resize); resizeObserver.observe(world);
        } else globalThis.addEventListener?.('resize', resize);
      } catch (error) {
        console.warn('Emberhold Clash: WebGL unavailable; controls remain playable.', error);
        if (renderer?.domElement?.parentNode) renderer.domElement.remove();
        renderer?.dispose?.(); renderer = null; scene = null;
        world.classList.add('ehc-world--fallback');
        world.innerHTML = '<div class="ehc-fallback-furnace" aria-hidden="true"><span class="ic ic-furnace"></span></div>';
      }
    }
    function resize() {
      if (!renderer || !camera) return;
      const w = Math.max(1, world.clientWidth), h = Math.max(1, world.clientHeight);
      renderer.setSize(w, h, false);
      // The whole field, from the tower's flame to the front of your own line, fits the space the bars and panels leave free.
      // They are measured, so it holds on any screen: beside the panels held sideways, above them held upright.
      const base = world.getBoundingClientRect(), box = s => root.querySelector(s).getBoundingClientRect();
      const left = box('.ehc-panel--left'), right = box('.ehc-panel--right'), below = left.width > w * .4;
      const top = box('.ehc-top').bottom - base.top, bottom = (below ? left.top : box('.ehc-bottom').top) - base.top;
      const wide = below ? w : right.left - left.right;
      const u = Math.max(14 / Math.max(60, bottom - top), 14.4 / Math.max(60, wide));      // world units in a pixel
      const mid = (below ? w / 2 : (left.right + right.left) / 2 - base.left);
      camera.left = -mid * u; camera.right = (w - mid) * u;
      camera.top = 7.1 + (top + (bottom - top - 14 / u) / 2) * u; camera.bottom = camera.top - h * u;
      [...root.querySelectorAll('.ehc-flow span')].forEach((tag, k) => { tag.style.left = `${mid + LANES[k].x / u}px`; });
      camera.updateProjectionMatrix();
    }
    function updateScene(t) {
      if (!scene) return;
      const run = state.phase === 'battle';
      const p = run ? clamp(state.elapsed / 5.2, 0, 1) : 0;
      for (let i = 0; i < 3; i++) {
        // the lines stop front to front and shove at each other; the sled in the middle already stands at the gate, clear of the tower
        const shove = p >= 1 ? Math.sin(t * 11 + i * 2) * .13 : 0, enemyStart = i === 1 ? -.1 : -8.7;
        playerGroups[i].position.z = 8.1 - p * 5.9 + shove;
        enemyGroups[i].position.z = enemyStart + p * (.2 - enemyStart) + shove;
        const bob = run ? Math.sin(t * 8 + i) * .035 : Math.sin(t * 2 + i) * .012;
        playerGroups[i].position.y = bob;
        enemyGroups[i].position.y = -bob;
        playerGroups[i].visible = !state.results || state.results.results[i].won;
        enemyGroups[i].visible = !state.results || !state.results.results[i].won;
      }
      pathGlows.forEach((object, i) => { object.material.opacity = object.material.transparent ? .36 + Math.sin(t * 2 + i) * .12 : 1; });
      if (furnaceFlame) furnaceFlame.scale.set(1 + Math.sin(t * 6) * .045, 1 + Math.sin(t * 8) * .08, 1);
      if (furnaceFire) furnaceFire.intensity = 2.55 + Math.sin(t * 7) * .28;
      embers.forEach((e, i) => {
        const q = (t * (.23 + (i % 5) * .035) + i * .163) % 1;
        const a = i * 2.399;
        e.position.set(Math.cos(a) * (.3 + q * 1.15), 4.9 + q * 3.8, -3.55 + Math.sin(a) * (.3 + q * 1.15));
      });
      renderer.render(scene, camera);
    }
    function frame(now) {
      if (!state.visible || state.destroyed) return;
      const delta = lastFrame ? Math.min((now - lastFrame) / 1000, .1) : 0;
      lastFrame = now;
      if (state.phase === 'battle') advance(delta);
      updateScene(now / 1000);
      animation = requestAnimationFrame(frame);
    }
    function advance(dt) {
      if (state.phase !== 'battle') return;
      state.elapsed += dt;
      el('[data-summary]').textContent = `Engagement underway · ${Math.max(0, Math.ceil(9.4 - state.elapsed))}s`;
      if (state.elapsed >= 5.2 && state.elapsed - dt < 5.2) status.textContent = 'Lines have met! Watch the Furnace gate.';
      if (state.elapsed >= 9.4) finishBattle();
    }
    function finishBattle() {
      if (state.phase !== 'battle') return;
      const battle = state.battle, loot = lootOf(battle.level), power = ladder.power();
      const outcome = evaluateBattle(state.assignments, state.formations, battle.foes, power, battle.mul);
      state.results = outcome; state.integrity = outcome.integrity;
      state.phase = outcome.victory ? 'victory' : 'defeat';
      const result = el('[data-result]');
      let pay = '';
      if (outcome.victory && !state.rewardAwarded) {
        state.rewardAwarded = true;
        try { pay = onVictory?.({ ...loot }) || ''; } catch (error) { console.error('Emberhold Clash victory callback failed', error); }
      }
      const details = outcome.results.map((r, i) => `<span class="${r.won ? 'ehc-held' : 'ehc-lost'}">${LANES[i].name}: ${r.won ? 'held' : 'overrun'}</span>`).join('');
      const pic = name => `<span class="ic ic-${name}" aria-hidden="true"></span>`;
      const won = `<div class="ehc-payout">${pay ? `<b>${pay}</b>` : ''}<span>${Object.keys(loot).map(k => `${pic(k)}+${loot[k]}`).join(' ')}</span></div>${ladder.canDouble() ? `<button type="button" class="ehc-secondary ehc-double" data-action="double">${pic('shop-video')}Double the pay</button>` : ''}`;
      const lost = `<p class="ehc-army">Your army: <b>+${Math.round((power - 1) * 100)}%</b> from the City. Build and upgrade there to grow stronger.</p>${onCity ? `<button type="button" class="ehc-secondary" data-action="city">${pic('city')}To the City</button>` : ''}`;
      result.innerHTML = `<div class="ehc-result-card"><div class="ehc-kicker">BATTLE ${battle.level}${battle.boss ? ' · BOSS' : ''}</div><h2>${outcome.victory ? 'The Furnace stands' : 'The line has fallen'}</h2><p>${outcome.victory ? 'Your captains held the approaches and secured the winter stores.' : 'Two routes were lost. Rearrange your captains and try a different formation.'}</p><div class="ehc-result-lanes">${details}</div>${outcome.victory ? won : lost}<button type="button" class="ehc-primary" data-action="replay">${outcome.victory ? 'Next battle' : 'Replan defense'}</button></div>`;
      result.hidden = false;
      el('[data-integrity]').textContent = `${outcome.integrity}%`;
      el('[data-integrity-bar]').style.width = `${outcome.integrity}%`;
      status.textContent = outcome.victory ? 'Victory. The Furnace is secure.' : 'Defeat. The enemy reached the Furnace.';
      renderUi();
      result.querySelector('button')?.focus?.();
    }
    function reset() {
      state.phase = 'planning'; state.elapsed = 0; state.integrity = 100; state.results = null; state.rewardAwarded = false;
      state.battle = makeBattle(ladder.level()); dressFoes();
      el('[data-result]').hidden = true;
      el('[data-integrity]').textContent = '100%'; el('[data-integrity-bar]').style.width = '100%';
      status.textContent = state.battle.boss ? 'A boss leads them! Stronger lines, five pearls.' : 'Set your formations. The enemy approaches from the north.';
      renderUi(); updateScene(0);
    }
    function renderUi() {
      const planning = state.phase === 'planning', selected = state.selectedLane;
      for (let i = 0; i < playerGroups.length; i++) {
        const group = playerGroups[i], hero = byId(HEROES, state.assignments[i]);
        if (hero) group.userData.banner.children[1].material.color.setHex(hero.color);
        for (let n = 0; n < 12; n++) {
          const row = Math.floor(n / 4), col = n % 4, unit = group.children[n];
          if (state.formations[i] === 'wedge') unit.position.set((col - 1.5) * (.3 + row * .14), 0, (row - 1) * .65);
          else if (state.formations[i] === 'sweep') unit.position.set((col - 1.5) * .76, 0, (row - 1) * .43 + (col - 1.5) * .13);
          else unit.position.set((col - 1.5) * .57, 0, (row - 1) * .58);
        }
      }
      const battle = state.battle, power = ladder.power(), odds = evaluateBattle(state.assignments, state.formations, battle.foes, power, battle.mul).results;
      el('[data-level]').textContent = `Battle ${battle.level}${battle.boss ? ' · Boss' : ''}`;
      el('[data-lanes]').innerHTML = LANES.map((lane, i) => {
        const hero = byId(HEROES, state.assignments[i]), ratio = odds[i].score / odds[i].threat, mood = !hero ? '' : ratio >= 1.12 ? 'strong' : ratio >= .9 ? 'close' : 'weak';
        return `<button type="button" class="ehc-lane ${i === selected ? 'is-selected' : ''}" data-lane="${i}" aria-pressed="${i === selected}"><span class="ehc-lane-num">0${i + 1}</span><span><b>${lane.name}</b><small>${hero ? hero.name : 'No captain'} · ${byId(FORMATIONS, state.formations[i]).short}</small></span>${mood ? `<span class="ehc-odds is-${mood}">${mood}</span>` : '<span class="ehc-lane-chevron">›</span>'}</button>`;
      }).join('');
      el('[data-heroes]').innerHTML = HEROES.map(hero => {
        const assigned = state.assignments.indexOf(hero.id), active = assigned === selected;
        return `<button type="button" class="ehc-hero ${active ? 'is-selected' : ''}" data-hero="${hero.id}" aria-pressed="${active}" ${planning ? '' : 'disabled'}><span class="ehc-hero-emblem" style="--hero-color:#${hero.color.toString(16).padStart(6, '0')}">${hero.name[0]}</span><span><b>${hero.name}</b><small>${hero.title}</small></span><span class="ehc-hero-tag">${assigned >= 0 ? LANES[assigned].name.split(' ')[0] : 'READY'}</span></button>`;
      }).join('');
      el('[data-formations]').innerHTML = FORMATIONS.map(formation => `<button type="button" class="ehc-formation ${state.formations[selected] === formation.id ? 'is-selected' : ''}" data-formation="${formation.id}" aria-pressed="${state.formations[selected] === formation.id}" ${planning ? '' : 'disabled'}><span class="ehc-formation-glyph" aria-hidden="true"><span class="ic ic-${{ wall: 'shield', wedge: 'barracks' }[formation.id] || 'hunter'}"></span></span><span>${formation.name}</span></button>`).join('');
      el('[data-route-name]').textContent = LANES[selected].name;
      el('[data-foe-name]').textContent = (battle.boss ? 'Boss: ' : '') + FOES[battle.foes[selected]].name;
      el('[data-intel]').textContent = FOES[battle.foes[selected]].hint;
      el('[data-army]').textContent = power > 1.004 ? `Army +${Math.round((power - 1) * 100)}% from the City` : 'A bigger City makes a stronger army';
      el('[data-summary]').textContent = planning ? `${state.assignments.filter(Boolean).length}/3 captains deployed · protect the Furnace` : state.phase === 'battle' ? `Engagement underway · ${Math.max(0, Math.ceil(9.4 - state.elapsed))}s` : `${state.results.held}/3 routes held · Furnace at ${state.integrity}%`;
      el('[data-action="start"]').disabled = !planning || state.assignments.some(id => !id);
      el('[data-action="start"]').textContent = state.phase === 'battle' ? 'Battle underway' : 'Start battle';
      root.classList.toggle('ehc--battle', state.phase === 'battle');
    }
    function onClick(event) {
      const button = event.target.closest('button');
      if (!button || !root.contains(button)) return;
      const lane = button.dataset.lane;
      if (lane != null) { state.selectedLane = Number(lane); renderUi(); el(`[data-lane="${lane}"]`)?.focus?.(); return; }
      if (button.dataset.hero && state.phase === 'planning') {
        const current = state.assignments.indexOf(button.dataset.hero), selected = state.selectedLane;
        if (current !== selected) {
          const prior = state.assignments[selected];
          state.assignments[selected] = button.dataset.hero;
          if (current >= 0) state.assignments[current] = prior;
        }
        renderUi(); el(`[data-hero="${button.dataset.hero}"]`)?.focus?.(); return;
      }
      if (button.dataset.formation && state.phase === 'planning') {
        state.formations[state.selectedLane] = button.dataset.formation; renderUi();
        el(`[data-formation="${button.dataset.formation}"]`)?.focus?.(); return;
      }
      switch (button.dataset.action) {
        case 'start':
          if (state.phase !== 'planning' || state.assignments.some(id => !id)) return;
          state.phase = 'battle'; state.elapsed = 0; status.textContent = 'Orders given. Your captains advance!';
          renderUi(); break;
        case 'replay': reset(); break;
        case 'double': ladder.double(); break;
        case 'city': if (onCity) onCity(); break;
        case 'close': leave(); break;
      }
    }
    const leave = () => { if (typeof onClose === 'function') onClose(); else hide(); };
    function onKey(event) {
      if (event.key === 'Escape' && state.visible) leave();
    }
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    renderUi();

    let built = false;                 // the 3D battlefield is built on the first visit, not at app start
    function show() {
      if (state.destroyed) throw new Error('EmberholdClash instance was destroyed');
      if (state.visible) return;
      root.hidden = false; state.visible = true;
      if (state.phase === 'planning') state.battle = makeBattle(ladder.level());          // the City may have grown since
      if (!built) { built = true; initThree(); } else dressFoes();
      renderUi();
      resize(); lastFrame = 0; animation = requestAnimationFrame(frame);
    }
    function hide() {
      if (!state.visible) return;
      state.visible = false; root.hidden = true;
      cancelAnimationFrame(animation); animation = 0; lastFrame = 0;
    }
    function destroy() {
      if (state.destroyed) return;
      hide(); state.destroyed = true;
      root.removeEventListener('click', onClick); root.removeEventListener('keydown', onKey);
      resizeObserver?.disconnect();
      if (!resizeObserver) globalThis.removeEventListener?.('resize', resize);
      scene?.traverse(object => {
        object.geometry?.dispose?.();
        if (Array.isArray(object.material)) object.material.forEach(m => m.dispose?.());
        else object.material?.dispose?.();
      });
      renderer?.dispose?.(); root.remove();
    }
    function snapshot() {
      return { phase: state.phase, selectedLane: state.selectedLane, assignments: [...state.assignments],
        formations: [...state.formations], elapsed: state.elapsed, integrity: state.integrity,
        results: state.results ? { ...state.results, results: state.results.results.map(r => ({ ...r })) } : null,
        rewardAwarded: state.rewardAwarded, visible: state.visible, destroyed: state.destroyed, battle: { ...state.battle, foes: [...state.battle.foes] } };
    }
    /** The video for the double pay was watched. */
    function doubled(pay) { const b = el('[data-action="double"]'); if (b) { b.disabled = true; b.textContent = `Doubled: ${pay}`; } }
    return { show, hide, destroy, doubled, state: snapshot };
  }

  const api = { create };
  globalThis.EmberholdClash = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = { ...api, _evaluateBattle: evaluateBattle, _makeBattle: makeBattle, _bestPlan: bestPlan, _lootOf: lootOf };
})();
