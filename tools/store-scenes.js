'use strict';
/* The moments shown on the store pages. tools/store-shots.mjs loads the game with each scene's save, calls
   stage() inside the page and takes the picture. Everything on screen is the real game; the scenes only put
   the fish, the player and the camera in their places. */
(() => {
  const DAY = Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5);
  const Sim = globalThis.EmberholdFisherySim;
  const save = (lake, o = {}) => {
    const book = {};
    for (const f of Sim ? Sim.allFish() : []) if (f.water < (o.known || lake + 1)) { const g = (f.water * 3 + f.tier.len | 0) % 3 === 0 ? 1 : 0; book[f.key] = { n: 4 + (f.tier.min * 7 + f.water * 5) % 38, best: f.tier.max - 5, g }; }
    return { v: 1, cash: o.cash || 640, earned: 4e5, lines: o.lines || 1, helpers: o.helpers || 0, prestige: lake, levels: Object.assign({ winch: 12, slicer: 8, saw: 6, price: 6, boots: 4, magnet: 4 }, o.levels),
      stats: { cut: 160, steaks: 6000, sold: 5900, served: 800, pads: 46, spent: 2e5, playTime: 5400, gold: 6, goals: 20 }, starter: false, savedAt: Date.now(), book, gift: { day: DAY, n: 6 }, pearls: 128, wear: o.wear || 'classic', own: { coral: 1, forest: 1, storm: 1, violet: 1, polar: 1, royal: 1 } };
  };
  let F, sim, view, bot;
  const step = (t, play) => F.debug.step(t, play ? bot : null, false);
  const go = (x, z, h) => { Object.assign(sim.player, { x, z, vx: 0, vz: 0 }); if (h !== undefined) sim.player.h = h; };
  const until = (test, max) => { let t = 0; while (t < max && !test()) { step(1 / 30, true); t += 1 / 30; } };
  const cam = (x, z, dist, pitch, yaw) => { view.cam.override = { x, z, dist, pitch, yaw }; };
  const hero = (tier, x, z, h, gold) => {                       // one big fish, its neighbours pushed out of the picture
    const T = Sim.TIERS.find(t => t.id === tier), f = sim.fish.find(g => g.state === 'frozen' && g.tier === tier) || sim.fish.find(g => g.state === 'frozen');
    for (const g of sim.fish) if (g !== f && g.state === 'frozen' && Math.hypot(g.x - x, g.z - z) < T.len) { g.x -= 16; g.z -= 12; }
    Object.assign(f, { x, z, h, tier, name: Sim.WATERS[Sim.waterOf(sim.S)].fish[Sim.TIERS.indexOf(T)], weight: T.max - 40, len: T.len, hw: T.len * 0.13, gold: !!gold, locked: false, cut: 0, spawn: 0 });
    f.id = sim.nextId++; return f;
  };
  const beside = (...list) => {                                 // smaller fish around it, still in the ice
    const free = sim.fish.filter(g => g.state === 'frozen' && Math.hypot(g.x - sim.player.x, g.z - sim.player.z) > 7);
    list.forEach(([tier, x, z, h, gold], i) => { const f = free[i], T = Sim.TIERS.find(t => t.id === tier); if (f) Object.assign(f, { x, z, h, tier, weight: T.max - 15, len: T.len, hw: T.len * 0.13, gold: !!gold, locked: false, cut: 0, spawn: 0, id: sim.nextId++ }); });
  };
  const quiet = () => { sim.idle = 0; view.objective = null; document.querySelectorAll('.fy-toast,.fy-hint,.fy-tip').forEach(e => { e.style.visibility = 'hidden'; }); };
  const scenes = [
    { name: 'giants', sky: ['#63c4f7', '#1d6fd2'], title: ['Saw giants', 'out of the ice'], save: () => save(0, { cash: 14, known: 1, levels: { saw: 3 } }),
      stage() { const f = hero('jaw', -17, 2, 0.5); go(f.x - 1.2, f.z + 1.7); beside(['trout', -13.6, 7.6, 0.2], ['tuna', -20.8, 8, 1.1], ['char', -21.4, -3.4, 0.7, true]); step(0.9); cam(-17, 3, 26, 0.84); } },
    { name: 'grill', sky: ['#ffb24d', '#e2571f'], title: ['Grill them', 'whole'], save: () => save(0, { cash: 60, known: 1 }),
      stage() { until(() => sim.lines[0].belt.some(f => { const v = view.debug.fishViews.get(f.id); return v && v.inArch && f.headX > -0.6 && f.tier === 'jaw'; }), 400); sim.S.cash = 12; go(-6.2, 3.4); step(0.1); cam(-2.2, 0.4, 27, 0.8); } },
    { name: 'crowd', sky: ['#ffd45c', '#ec8a12'], title: ['Feed the', 'hungry crowd'], save: () => save(4, { cash: 60 }),
      stage() { step(25, true); const L = sim.lines[0]; L.pile.count = 90; L.cash.amount = 0; L.nextArrival = 0; sim.S.cash = 14; go(8.7, 3.5); step(0.6); cam(10, 0.6, 28, 0.8); } },
    { name: 'gold', sky: ['#b79bff', '#5a35c9'], title: ['Hunt rare', 'golden fish'], save: () => save(3, { cash: 14, levels: { saw: 3 } }),
      stage() { const f = hero('leviathan', -18, 2, 0.6, true); go(f.x - 1.8, f.z + 1.9); beside(['tuna', -14.5, 9, 0.3], ['trout', -22, 9.4, 1.2], ['char', -23.6, -4, 0.7]); step(0.9); cam(-18, 3, 31, 0.84); } },
    { name: 'book', sky: ['#5fdcc0', '#0f8f8c'], title: ['42 fish to find', 'on six lakes'], save: () => save(4, { cash: 3400 }), stage() { document.querySelector('[data-fy="book"]').click(); document.querySelector('[data-tab="fish"]').click(); } },
    { name: 'outfits', sky: ['#ff9db6', '#d6386f'], title: ['Dress up', 'your angler'], save: () => save(5, { cash: 14, wear: 'royal' }),
      stage() { document.querySelector('[data-fy="book"]').click(); document.querySelector('[data-tab="shop"]').click();
        const page = document.querySelector('[data-fy="page"]'), at = page.querySelector('.fy-wear'); if (at) page.scrollTop += at.getBoundingClientRect().top - page.getBoundingClientRect().top - 48; } },
  ];
  globalThis.StoreScenes = {
    scenes, key: Sim && Sim.SAVE_KEY,
    stage(name) {
      F = EmberholdApp.fishery; sim = F.sim; view = F.view; bot = EmberholdFisheryBot.makeBot(Sim);
      F.debug.pause(true); view.cam.override = null; const boot = document.getElementById('boot'); if (boot) boot.remove();
      const card = document.querySelector('[data-fy="offline"]'); if (!card.hidden) document.querySelector('[data-fy="offlineOk"]').click();
      step(4); scenes.find(s => s.name === name).stage(); quiet(); F.debug.step(0.04, null, true); quiet();
      return `${sim.fish.length} fish`;
    },
  };
})();
