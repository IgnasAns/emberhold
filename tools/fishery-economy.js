'use strict';
// Economy report: node tools/fishery-economy.js [minutes] [seed]
// Plays the fishery with a scripted player and prints when each pad was bought.
const Sim = require('../js/fishery-sim.js');
const { makeBot } = require('./fishery-bot.js');

const minutes = Number(process.argv[2]) || 30;
const seed = Number(process.argv[3]) || 7;
const sim = Sim.create({ seed });
const bot = makeBot(Sim);
const dt = 1 / 30;
const rows = [];
let lastReport = 0;
const fmt = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n));
for (let step = 0; step < minutes * 60 * 30; step++) {
  sim.update(dt, bot(sim, dt));
  for (const e of sim.drainEvents()) {
    if (e.type === 'padDone') rows.push(`${(sim.t / 60).toFixed(1)}m ${e.pad.type}→${e.level} (${fmt(e.pad.cost)})`);
  }
  if (sim.t - lastReport >= 120) {
    lastReport = sim.t;
    const S = sim.S;
    console.log(`t=${(sim.t / 60).toFixed(0)}m earned=${fmt(S.earned)} income≈${fmt(S.income)}/s pads=${S.stats.pads} lines=${S.lines} helpers=${S.helpers} lv=${Object.values(S.levels).join('/')}`);
  }
}
console.log(rows.join('\n'));
