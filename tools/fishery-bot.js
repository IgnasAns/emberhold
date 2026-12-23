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
    const { X, Z, lineZ } = Sim;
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
      // slicer and counter are a wall from the mouth to the fence: change sides over the belt, just west of it
      for (let k = 0; k < sim.lines.length; k++) {
        const z0 = lineZ(k), to = tz - z0, gap = X.mouth - 0.9;
        if ((p.z - z0) * to >= 0 && Math.abs(p.z - z0) > 1.9 || Math.abs(to) < 1.9) continue;
        if (Math.max(p.x, tx) < gap) continue;
        if (p.x > gap + 0.3) { tx = gap; tz = p.z; } else { tx = gap; tz = z0 + Math.sign(to) * 2.1; }
        break;
      }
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
  /** The same player, but a person: needs a moment to react to every new target, wanders a little and
   *  runs at less than full stick. Used for first-session timing. */
  function makeHuman(Sim, seed) {
    const bot = makeBot(Sim), rnd = Sim.mulberry32(seed === undefined ? 7 : seed);
    let key = '', hold = 0, drift = 0, driftT = 0;
    return function humanMove(sim, dt) {
      const o = sim.objective(), k = o.type + (o.pad ? o.pad.id : o.fish ? o.fish.id : '');
      if (k !== key) { key = k; hold = 0.35 + rnd() * 0.65; }
      if (hold > 0) { hold -= dt; return { x: 0, z: 0 }; }
      if ((driftT -= dt) <= 0) { driftT = 0.5 + rnd(); drift = (rnd() - 0.5) * 0.5; }
      const m = bot(sim, dt), c = Math.cos(drift), s = Math.sin(drift);
      return { x: (m.x * c - m.z * s) * 0.92, z: (m.x * s + m.z * c) * 0.92 };
    };
  }
  return { makeBot, makeHuman };
});
