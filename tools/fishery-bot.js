// A competent scripted player for balance tests, the economy report and visual QA.
// Works in Node (require) and in the browser (EmberholdFisheryBot.makeBot(Sim)).
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EmberholdFisheryBot = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  /** Returns botMove(sim, dt) → {x, z}: follows the objective pointer, fishes, collects,
   *  buys, steers around obstacles (stuck timer + sidestep) and approaches pads from a clear lane. */
  function makeBot(Sim) {
    const { X, Z } = Sim;
    let lastX = 0, lastZ = 0, stuck = 0, sidestep = 0, side = 1;
    return function botMove(sim, dt) {
      const p = sim.player;
      const o = sim.objective();
      let tx, tz;
      if (o.type === 'pad') {
        const lane = Z.padRow - 1.9;
        if (Math.abs(p.x - o.x) > 0.5 && p.z > lane - 0.3 && o.z > lane + 0.4) { tx = o.x; tz = lane; }
        else { tx = o.x; tz = o.z; }
      } else if (o.type === 'cash') { tx = o.x; tz = o.z; }
      else if (o.type === 'fish') { tx = o.fish.x; tz = o.fish.z + o.fish.hw + 0.4; }
      else { tx = X.cash; tz = Z.cash; }
      const moved = Math.hypot(p.x - lastX, p.z - lastZ);
      lastX = p.x; lastZ = p.z;
      stuck = moved < 0.2 * dt ? stuck + dt : 0;
      if (stuck > 0.4 && sidestep <= 0) { sidestep = 1.0; side = -side; stuck = 0; }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      if (d < 0.25) return { x: 0, z: 0 };
      const mx = dx / d, mz = dz / d;
      if (sidestep > 0) { sidestep -= dt; return { x: -mz * side, z: mx * side }; }
      return { x: mx, z: mz };
    };
  }
  return { makeBot };
});
