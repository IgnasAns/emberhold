'use strict';
// Run with: node test/fishery-sim.js — headless economy/loop checks for the fishery sim.
const assert = require('node:assert/strict');
const Sim = require('../js/fishery-sim.js');
const { X, Z, lineZ } = Sim;

function memory() {
  const values = new Map();
  return { getItem: k => (values.has(k) ? values.get(k) : null), setItem: (k, v) => values.set(k, String(v)), values };
}

const { makeBot, makeHuman } = require('../tools/fishery-bot.js');

function run(seconds, seed, opts = {}) {
  const sim = Sim.create({ seed, storage: opts.storage });
  const bot = makeBot(Sim);
  const dt = 1 / 30;
  const log = [];
  let bought = [];
  for (let t = 0; t < seconds; t += dt) {
    sim.update(dt, bot(sim, dt));
    for (const e of sim.drainEvents()) {
      if (e.type === 'padDone') bought.push([Math.round(sim.t), e.type === 'padDone' ? e.pad.type : '', e.level]);
    }
    if (Math.round(t / dt) % (60 * 30) === 0) log.push(`${Math.round(t)}s cash=${sim.S.cash} earned=${sim.S.earned} steaks=${sim.S.stats.steaks} served=${sim.S.stats.served} fish=${sim.S.stats.cut} lv=${JSON.stringify(sim.S.levels)} lines=${sim.S.lines} help=${sim.S.helpers}`);
  }
  return { sim, log, bought };
}

// ---- basic invariants over a long run ------------------------------------------
{
  const { sim, log, bought } = run(600, 7);
  console.log(log.join('\n'));
  console.log('purchases:', bought.map(b => `${b[0]}s ${b[1]}→${b[2]}`).join(', '));
  const S = sim.S;
  assert.ok(S.earned > 200, 'bot earns money');
  assert.ok(S.stats.cut >= 8, 'fish get cut');
  assert.ok(S.stats.steaks >= 40, 'steaks get made');
  assert.ok(S.stats.served >= 15, 'customers get served');
  assert.ok(S.stats.pads >= 4, 'pads get purchased');
  assert.ok(S.cash >= 0 && Number.isInteger(S.cash), 'cash is a non-negative integer');
  for (const f of sim.fish) assert.ok(Number.isFinite(f.x) && Number.isFinite(f.z) && Number.isFinite(f.h), 'fish positions finite');
  for (const L of sim.lines) {
    assert.ok(L.pile.count >= 0 && L.cash.amount >= 0, 'no negative stock');
    assert.ok(L.queue.length <= sim.cap.queue, 'queue is capped');
    for (let i = 1; i < L.belt.length; i++) assert.ok(L.belt[i].headX <= L.belt[i - 1].headX - L.belt[i - 1].len + 1e-6, 'belt fish never overlap');
  }
  const fishCount = sim.fish.length;
  assert.ok(fishCount >= 4 && fishCount <= 30, 'lake stays stocked, got ' + fishCount);
}

// ---- determinism ------------------------------------------------------------------
{
  const a = run(90, 3).sim.S, b = run(90, 3).sim.S;
  assert.deepEqual(a.stats, b.stats, 'same seed, same outcome');
}

// ---- persistence round-trip ----------------------------------------------------------
{
  const storage = memory();
  const { sim } = run(120, 5, { storage });
  sim.save();
  const saved = JSON.parse(storage.values.get(Sim.SAVE_KEY));
  const again = Sim.create({ seed: 5, storage });
  assert.equal(again.S.cash, saved.cash);
  assert.deepEqual(again.S.levels, saved.levels);
  assert.equal(again.S.lines, saved.lines);
  storage.setItem(Sim.SAVE_KEY, JSON.stringify({ cash: -5, lines: 99, levels: { winch: 999, saw: 'x' }, helpers: 9 }));
  const hostile = Sim.create({ seed: 1, storage });
  assert.equal(hostile.S.cash, 0);
  assert.equal(hostile.S.lines, Sim.MAX_LINES);
  assert.equal(hostile.S.levels.winch, Sim.UPGRADES.winch.max);
  assert.equal(hostile.S.levels.saw, 1);
  assert.equal(hostile.S.helpers, 3);
  storage.setItem(Sim.SAVE_KEY, '{not json');
  assert.equal(Sim.create({ seed: 1, storage }).S.cash, 0, 'corrupt save falls back to a fresh game');
}

// ---- mechanics in isolation ------------------------------------------------------------
{
  const sim = Sim.create({ seed: 11 });
  // collisions: the world outside the yard and lake is solid, the slicer is solid.
  sim.player.x = 1; sim.player.z = 0.2;
  for (let i = 0; i < 60; i++) sim.update(1 / 30, { x: 1, z: 0 });
  assert.ok(sim.player.x < X.mouth, 'slicer blocks the player');
  sim.player.x = 9; sim.player.z = 5;
  for (let i = 0; i < 90; i++) sim.update(1 / 30, { x: 1, z: 0 });
  assert.ok(sim.player.x < X.fence, 'fence blocks the player');
  sim.player.x = 0; sim.player.z = 7;
  for (let i = 0; i < 90; i++) sim.update(1 / 30, { x: 0, z: 1 });
  assert.ok(sim.player.z < Z.south, 'south fence blocks the player');
  sim.player.x = -20; sim.player.z = -8;
  for (let i = 0; i < 200; i++) sim.update(1 / 30, { x: 1, z: 0 });
  assert.ok(sim.player.x < X.west, 'locked plots stay roped off from the ice side');
}
{
  // a single fish, cut → winch → belt → slicer → pile
  const sim = Sim.create({ seed: 2 });
  sim.fish.length = 0;
  const L = sim.lines[0];
  L.pile.count = 0;
  const f = { id: 999, tier: 'trout', body: 'tuna', name: 'Glacier Trout', weight: 100, len: 4.2, x: -15, z: 0, h: 0,
    state: 'frozen', cut: 0, cutIdle: 0, line: -1, spawn: 0, locked: false, headX: 0, sliceP: 0, steaks: 0, emitted: 0, hw: 0.5, seed: 1 };
  sim.fish.push(f);
  sim.player.x = -15; sim.player.z = 1.4;
  const seen = new Set();
  for (let i = 0; i < 30 * 40; i++) {
    sim.update(1 / 30, { x: 0, z: 0 });
    for (const e of sim.drainEvents()) seen.add(e.type);
    if (!sim.fish.includes(f)) break;
    // keep other fish from spawning during this isolated check
    sim.fish = sim.fish.filter(x => x === f);
  }
  for (const t of ['cutStart', 'freed', 'aim', 'harpoon', 'hooked', 'landed', 'sliceStart', 'steak', 'sliced'])
    assert.ok(seen.has(t), `fish pipeline emits ${t}`);
  assert.equal(f.emitted, 10, '100 lb → 10 steaks');
  assert.ok(!sim.fish.includes(f), 'sliced fish is consumed');
  for (let i = 0; i < 30; i++) sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(L.pile.count + L.cash.flights.length + sim.S.stats.served * 0, L.pile.count, 'flights resolve');
}
{
  // heavy fish refuse to be cut until the winch is upgraded
  const sim = Sim.create({ seed: 4 });
  sim.fish.length = 0;
  const f = { id: 1000, tier: 'jaw', body: 'giant', name: 'Frostjaw', weight: 500, len: 7.4, x: -18, z: 0, h: 0,
    state: 'frozen', cut: 0, cutIdle: 0, line: -1, spawn: 0, locked: true, headX: 0, sliceP: 0, steaks: 0, emitted: 0, hw: 0.9, seed: 1 };
  sim.fish.push(f);
  sim.player.x = -18; sim.player.z = 1.6;
  const seen = new Set();
  for (let i = 0; i < 90; i++) { sim.update(1 / 30, { x: 0, z: 0 }); sim.fish = sim.fish.filter(x => x === f); for (const e of sim.drainEvents()) seen.add(e.type); }
  assert.equal(f.cut, 0, 'locked fish does not take damage');
  assert.ok(seen.has('tooHeavy'), 'player is told it is too heavy');
}
{
  // pads: pay from the wallet, partial payments persist, effect applies
  const sim = Sim.create({ seed: 5 });
  sim.fish.length = 0;
  const pad = sim.pads.find(p => p.type === 'winch');
  assert.ok(pad, 'winch pad is available from the start');
  assert.equal(pad.cost, 20);
  sim.S.cash = 12;
  sim.player.x = pad.x; sim.player.z = pad.z;
  for (let i = 0; i < 60; i++) sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(pad.paid, 12);
  assert.equal(sim.S.cash, 0);
  sim.player.x = 0; sim.player.z = 0;
  sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(pad.paid, 12, 'partial payment persists');
  sim.S.cash = 50;
  sim.player.x = pad.x; sim.player.z = pad.z;
  for (let i = 0; i < 60; i++) sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(sim.S.levels.winch, 2);
  assert.equal(sim.S.cash, 42);
  const next = sim.pads.find(p => p.type === 'winch');
  assert.ok(next.cost > 20 && next.cost === sim.padCost('winch'), 'next level costs more');
}
{
  // offline earnings
  const sim = Sim.create({ seed: 6, state: { cash: 10, income: 5 } });
  const g = sim.applyOffline(1000);
  assert.equal(g, Math.floor(5 * 1000 * 0.4));
  assert.equal(sim.applyOffline(5), 0, 'short absences earn nothing');
  const night = sim.applyOffline(8 * 3600), week = sim.applyOffline(7 * 86400);
  assert.ok(night > sim.applyOffline(7200), 'a night away pays more than two hours');
  assert.equal(night, week, 'capped at 8 hours');
}

{
  // standing on a pad with no cash tells the player (rate-limited) and never goes negative
  const sim = Sim.create({ seed: 8 });
  const pad = sim.pads[0];
  sim.player.x = pad.x; sim.player.z = pad.z;
  const seen = [];
  for (let i = 0; i < 30 * 8; i++) {
    sim.update(1 / 30, { x: 0, z: 0 });
    sim.fish = sim.fish.filter(f => f.state === 'frozen');
    for (const e of sim.drainEvents()) if (e.type === 'padBroke') seen.push(e);
  }
  assert.ok(seen.length >= 2 && seen.length <= 3, 'padBroke is rate limited, got ' + seen.length);
  assert.equal(sim.S.cash, 0);
}
{
  // a player who ends up inside a solid is pushed out
  const sim = Sim.create({ seed: 9 });
  sim.player.x = 5; sim.player.z = 0.2;
  sim.update(1 / 30, { x: 0, z: 0 });
  assert.ok(!(sim.player.x > 3.2 && sim.player.x < 6.4 && Math.abs(sim.player.z) < 1.5), 'player is moved out of the slicer');
}
{
  // helpers cut fish on their own and the line busy gate holds back runaway cutting
  const sim = Sim.create({ seed: 10, state: { helpers: 1 } });
  sim.player.x = 5; sim.player.z = 6;               // the player stays out of the way
  for (let i = 0; i < 30 * 40; i++) sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(sim.helpers.length, 1);
  assert.ok(sim.S.stats.cut >= 3, 'a hired cutter frees fish by itself, cut=' + sim.S.stats.cut);
  const waiting = sim.fish.filter(f => f.state === 'free' || f.state === 'claimed').length;
  assert.ok(waiting <= sim.lines.length * 2 + 1, 'free fish queue stays bounded');
}
{
  // the saw bites whenever a fish is within reach — even at a run — but only while you stay near it
  const sim = Sim.create({ seed: 11 });
  sim.fish.length = 0;
  const f = { id: 2001, tier: 'trout', body: 'tuna', name: 'Glacier Trout', weight: 100, len: 5, x: -18, z: 0, h: 0, state: 'frozen', cut: 0, cutIdle: 0, line: -1, spawn: 0,
    locked: false, headX: 0, sliceP: 0, steaks: 0, emitted: 0, hw: 0.65, seed: 1 };
  sim.fish.push(f);
  sim.player.x = -18; sim.player.z = 1.3; sim.player.vx = sim.player.vz = 0;
  for (let i = 0; i < 20; i++) { sim.update(1 / 30, { x: 1, z: 0 }); sim.fish = [f]; }   // running along the fish at full speed
  assert.ok(f.cut > 0.05, 'standing/running beside it cuts');
  const mid = f.cut;
  sim.player.x = -30; sim.player.z = 8;                                                   // walk away
  for (let i = 0; i < 30 * 6; i++) { sim.update(1 / 30, { x: 0, z: 0 }); sim.fish = [f]; }
  assert.ok(f.cut < mid, 'abandoned cuts slowly heal');
}
{
  // what is waiting on the plate / cash pad survives a save → load
  const storage = memory();
  const a = Sim.create({ seed: 12, storage });
  a.lines[0].pile.count = 37; a.lines[0].cash.amount = 640;
  a.S.cash = 55; a.S.levels.saw = 3;
  a.save();
  const b = Sim.create({ seed: 12, storage });
  assert.equal(b.S.cash, 55);
  assert.equal(b.lines[0].pile.count, 37, 'serving plate restored');
  assert.equal(b.lines[0].cash.amount, 640, 'cash pad restored');
  assert.equal(b.S.starter, false, 'the starter pile is only ever granted once');
  // hostile carry data is clamped
  storage.setItem(Sim.SAVE_KEY, JSON.stringify({ carry: [{ pile: 1e9, cash: -4 }, 'x', null, { pile: 'a' }, {}, {}, {}] }));
  const c = Sim.create({ seed: 12, storage });
  assert.ok(c.lines[0].pile.count <= 120 && c.lines[0].cash.amount >= 0, 'carry is sanitized');
}
{
  // "Reset progress" really erases: nothing (pagehide, autosave) may write the old game back
  const storage = memory();
  const a = Sim.create({ seed: 13, storage });
  a.S.levels.winch = 5; a.S.earned = 9999; a.save();
  assert.ok(storage.getItem(Sim.SAVE_KEY), 'a save exists');
  a.reset();
  a.save();
  for (let i = 0; i < 30 * 8; i++) a.update(1 / 30, { x: 0, z: 0 });      // autosave ticks
  assert.ok(!storage.getItem(Sim.SAVE_KEY), 'no save is written after a reset');
  const b = Sim.create({ seed: 13, storage });
  assert.equal(b.S.levels.winch, 1);
  assert.equal(b.S.earned, 0);
  assert.equal(b.lines[0].pile.count, 5, 'a fresh game starts with the starter steaks again');
}

{
  // prestige: the "New lake" pad appears late, fills slowly, resets progress and boosts steak prices
  const storage = memory();
  const sim = Sim.create({ seed: 14, storage, state: { lines: 4, levels: { winch: 8, price: 3 }, road: 4, cash: 5e6, earned: 9e6, goal: { i: 90, k: 'earn', n: 1e12, base: 0, pay: 321 }, stats: { cut: 77, pads: 40 } } });
  sim.refreshPads();
  const pad = sim.pads.find(p => p.type === 'lake');
  assert.ok(pad, 'lake pad revealed once all lines are built');
  assert.equal(pad.cost, Sim.lakeStage({ prestige: 0, road: 4 })); assert.ok(pad.last);
  const priceBefore = Sim.derived.price(sim.S);
  sim.player.x = pad.x; sim.player.z = pad.z;
  sim.fish.length = 0;
  for (let i = 0; i < 30; i++) sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(sim.S.prestige, 0, 'one second on the pad is not enough');
  const seen = [];
  for (let i = 0; i < 30 * 5; i++) {
    for (const L of sim.lines) L.pile.count = 90;                             // a busy yard: every line has something to tell in the very tick of the move
    if (sim.lines.length > 1) sim.events.push({ type: 'take', line: 3 });
    sim.update(1 / 30, { x: 0, z: 0 });
    for (const e of sim.drainEvents()) { seen.push(e.type); assert.ok(!(e.line >= sim.lines.length), `${e.type} tells about line ${e.line} of ${sim.lines.length}`); }
  }
  assert.ok(seen.includes('prestige')); assert.ok(seen.includes('take'));
  assert.equal(sim.S.prestige, 1);
  assert.equal(sim.S.lines, 1); assert.equal(sim.S.levels.winch, 1); assert.equal(sim.S.cash, 0);
  assert.equal(sim.S.stats.cut, 77, 'lifetime stats are kept');
  assert.notEqual(sim.S.goal.k, 'earn', 'a goal sized for the old yard is swapped'); assert.equal(sim.S.goal.pay, 321);
  const fresh = Sim.create({ seed: 14, storage });
  assert.equal(fresh.S.prestige, 1, 'prestige is saved');
  assert.equal(fresh.lines.length, 1);
  assert.equal(Sim.derived.price(fresh.S), 2 * Sim.LAKE_BONUS, 'steaks sell for double on lake #2');
  assert.ok(priceBefore > 0);
  assert.ok(Sim.lakeCost({ prestige: 1 }) > Sim.lakeCost({ prestige: 0 }), 'each lake costs more');
}

{
  // the road to a new lake: five stages, a pearl for each of the first four, kept in the save, and only the last one moves you
  assert.ok(Math.abs(Sim.LAKE_ROAD.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  const storage = memory(), sim = Sim.create({ seed: 26, storage, state: { lines: 4, levels: { winch: 8 }, cash: 3e5, earned: 9e6, goal: { i: 90, k: 'earn', n: 1e12, base: 0, pay: 1 } } });
  sim.refreshPads(); sim.fish.length = 0;
  const pad = sim.pads.find(p => p.type === 'lake'); sim.player.x = pad.x; sim.player.z = pad.z;
  for (let i = 0; i < 30 * 12; i++) { sim.update(1 / 30, { x: 0, z: 0 }); sim.fish.length = 0; }
  assert.equal(sim.S.road, 3, 'standing there buys stage after stage'); assert.equal(sim.S.pearls, 3); assert.equal(sim.S.prestige, 0);
  assert.equal(sim.S.lines, 4, 'nothing starts over yet');
  assert.equal(Sim.create({ seed: 1, storage }).S.road, 3);
}
{
  // a pad that was just bought wakes up again for a player who stays on it; its next level starts empty
  const storage = memory(), sim = Sim.create({ seed: 27, storage, state: { cash: 1000, earned: 50, paid: { winch: 7 } } });
  sim.fish.length = 0;
  const pad = sim.pads.find(p => p.type === 'winch'); assert.equal(pad.paid, 7);
  sim.save(); sim.player.x = pad.x; sim.player.z = pad.z;
  for (let i = 0; i < 300 && sim.S.levels.winch < 2; i++) sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(sim.pads.find(p => p.type === 'winch').paid, 0, 'no free money in the next level');
  for (let i = 0; i < 30 * 5; i++) sim.update(1 / 30, { x: 0, z: 0 });
  assert.ok(sim.S.levels.winch >= 3, 'the next level is bought without stepping off');
}
{
  // the lake pad lies on the way to the till: without the whole price it must not touch the savings
  const sim = Sim.create({ seed: 15, state: { lines: 4, levels: { winch: 8 }, cash: 5000, earned: 9e6, goal: { i: 90, k: 'earn', n: 1e12, base: 0, pay: 1 } } });
  sim.refreshPads(); sim.fish.length = 0;
  const pad = sim.pads.find(p => p.type === 'lake');
  sim.player.x = pad.x; sim.player.z = pad.z;
  for (let i = 0; i < 30 * 5; i++) { sim.update(1 / 30, { x: 0, z: 0 }); sim.fish.length = 0; }
  assert.equal(pad.paid, 0); assert.ok(sim.S.cash >= 5000, 'savings untouched');
  assert.equal(sim.S.prestige, 0);
}
{
  // running across a pad costs nothing
  const sim = Sim.create({ seed: 16 });
  sim.fish.length = 0;
  const pad = sim.pads.find(p => p.type === 'winch');
  sim.S.cash = 500; sim.player.x = pad.x - 3; sim.player.z = pad.z;
  for (let i = 0; i < 30 && sim.player.x < pad.x + 2.5; i++) sim.update(1 / 30, { x: 1, z: 0 });
  assert.ok(sim.player.x > pad.x, 'crossed the pad'); assert.equal(pad.paid, 0, 'nothing paid while running over it');
}
{
  // money already in a pad survives closing the game
  const storage = memory(), a = Sim.create({ seed: 17, storage });
  a.pads.find(p => p.type === 'winch').paid = 12; a.save();
  assert.equal(Sim.create({ seed: 17, storage }).pads.find(p => p.type === 'winch').paid, 12);
}
{
  // goals: always one, paid automatically, kept in the save; old saves skip what they already did
  const { sim } = run(400, 9);
  assert.ok(sim.S.goal.i >= 6, 'goals move on, at ' + sim.S.goal.i);
  const storage = memory();
  storage.setItem(Sim.SAVE_KEY, JSON.stringify({ v: 1, lines: 3, helpers: 1, cash: 100, earned: 9000, stats: { cut: 60, steaks: 900, pads: 26 } }));
  const old = Sim.create({ seed: 1, storage });
  old.update(1 / 30, { x: 0, z: 0 });
  assert.ok(old.S.goal.n > 0 && Sim.goalText(old.S.goal), 'an old save gets a goal');
  assert.equal(old.S.stats.sold, 900, 'steaks sold carried over');
  assert.equal(old.S.lines, 3); assert.equal(old.S.cash, 100, 'nothing is lost');
  for (let i = 0; i < Sim.GOALS.length; i++) assert.ok(Sim.goalText(Sim.GOALS[i]).length > 5);
  storage.setItem(Sim.SAVE_KEY, JSON.stringify({ goal: { k: '__proto__', n: 'x' }, book: { char: { n: -4, best: 'q' }, junk: 1 }, gift: { day: 'a', n: -1 }, paid: { winch: 1e99 } }));
  const bad = Sim.create({ seed: 1, storage });
  bad.update(1 / 30, { x: 0, z: 0 });
  assert.ok(bad.S.goal.n > 0); assert.deepEqual(bad.S.book, {}); assert.equal(bad.S.gift.n, 0);
}
{
  // fish book: stars raise the steak price; book and goals move along to the next lake
  assert.equal(Sim.bookBonus({ book: {} }), 1);
  assert.equal(Sim.bookStars({ book: { char: { n: 20, best: 50 }, '1-trout': { n: 1, best: 100 } } }), 3);
  const sim = Sim.create({ seed: 18, state: { lines: 4, road: 4, levels: { winch: 8, boots: 3 }, cash: 5e6, earned: 9e6, book: { char: { n: 12, best: 50 } } } });
  sim.refreshPads(); sim.fish.length = 0;
  const pad = sim.pads.find(p => p.type === 'lake'); sim.player.x = pad.x; sim.player.z = pad.z;
  for (let i = 0; i < 30 * 7; i++) sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(sim.S.prestige, 1); assert.equal(sim.S.book.char.n, 12); assert.equal(sim.S.levels.boots, 3);
}
{
  // six lakes with their own fish: 42 names, none twice; the catch lands on the right page
  const all = Sim.allFish();
  assert.equal(all.length, 42); assert.equal(new Set(all.map(f => f.name)).size, 42); assert.equal(new Set(all.map(f => f.key)).size, 42);
  const sim = Sim.create({ seed: 21, state: { prestige: 1, lines: 1 } });
  assert.ok(sim.fish.every(f => Sim.WATERS[1].fish.includes(f.name)), 'rose lake has rose fish');
  const bot = makeHuman(Sim, 5);
  for (let i = 0; i < 30 * 90; i++) sim.update(1 / 30, bot(sim, 1 / 30));
  assert.ok(sim.S.book['1-char'] && !sim.S.book.char, 'caught fish go to the page of their own lake');
}
{
  // golden fish: one shows up early for everybody, pays cash and pearls, and is marked in the book
  const sim = Sim.create({ seed: 22 }), bot = makeHuman(Sim, 22); let gold = null;
  for (let i = 0; i < 30 * 400 && !gold; i++) { sim.update(1 / 30, bot(sim, 1 / 30)); gold = sim.drainEvents().find(e => e.type === 'gold'); }
  assert.ok(gold && gold.pay > 0 && gold.pearls === 3, 'a golden fish within the first minutes');
  assert.equal(sim.S.pearls, 3); assert.equal(sim.S.book[gold.fish.tier].g, 1);
}
{
  // perks: cost pearls, make a difference, survive a new lake and a restart; bad saves are cleaned
  const storage = memory(), sim = Sim.create({ seed: 23, storage, state: { lines: 4, road: 4, levels: { winch: 8 }, cash: 5e6, earned: 9e6, pearls: 6 } });
  const before = Sim.derived.sawMult(sim.S);
  assert.ok(sim.canBuyPerk() && sim.buyPerk('saw') && sim.buyPerk('start')); assert.equal(sim.S.pearls, 0);
  assert.ok(!sim.buyPerk('saw') && !sim.buyPerk('nonsense') && !sim.canBuyPerk());
  assert.ok(Sim.derived.sawMult(sim.S) > before * 1.15);
  sim.refreshPads(); sim.fish.length = 0;
  const pad = sim.pads.find(p => p.type === 'lake'); sim.player.x = pad.x; sim.player.z = pad.z;
  for (let i = 0; i < 30 * 7; i++) sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(sim.S.prestige, 1); assert.equal(sim.S.pearls, Sim.LAKE_PEARLS);
  assert.deepEqual(sim.S.perks, { saw: 1, start: 1 }); assert.equal(sim.S.levels.winch, 2, 'the packed sled gives a head start');
  const again = Sim.create({ seed: 1, storage });
  assert.deepEqual(again.S.perks, { saw: 1, start: 1 }); assert.equal(again.S.pearls, Sim.LAKE_PEARLS);
  storage.setItem(Sim.SAVE_KEY, JSON.stringify({ pearls: -5, perks: { saw: 99, evil: 3 }, tasks: { day: 1, list: [{ k: '__proto__', n: 1 }, {}, {}] } }));
  const bad = Sim.create({ seed: 1, storage });
  assert.equal(bad.S.pearls, 0); assert.deepEqual(bad.S.perks, { saw: Sim.perkMax('saw') }); assert.equal(bad.S.tasks, null);
  for (const k of Object.keys(Sim.PERKS)) for (let l = 1; l <= Sim.perkMax(k); l++) assert.ok(Sim.perkText(k, l).length > 8);
}
{
  // the money on the back: standing, running right, turning left, stopping. It sways gently and never jumps from side to side, whatever the phone's speed
  for (const fps of [120, 60, 30, 20, 12]) {
    const s = { at: 0, v: 0 }; let flips = 0, jump = 0, last = 0, r = 1;
    for (let t = 0; t < 6;) {
      r = (r * 16807) % 2147483647; const dt = (0.6 + 0.8 * r / 2147483647) / fps, was = s.at; t += dt;
      Sim.spring(s, (t < 1 ? 0 : t < 3 ? 5 : t < 4.5 ? -5 : 0) * 0.05, dt);
      const d = s.at - was; if (d * last < 0 && Math.abs(d) > 0.01) flips++; if (d) last = d; if (fps >= 30) jump = Math.max(jump, Math.abs(d));
    }
    assert.ok(flips <= 3, `${fps} pictures a second: ${flips} flips`); assert.ok(jump < 0.13, `jump ${jump}`); assert.ok(Math.abs(s.at) < 0.02, 'it comes to rest');
  }
}
{
  // the City and the battle pay at the lake, and none of it is lost by moving on or by a broken save
  const storage = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
  const sim = Sim.create({ seed: 31, storage }), S = sim.S, before = Sim.saleMult(S);
  assert.equal(sim.townGrew(0), null); assert.equal(sim.townGrew(2).pearls, 2 * Sim.TOWN_PEARLS); assert.equal(sim.townGrew(2), null, 'the same quests pay once');
  assert.ok(Math.abs(Sim.saleMult(S) / before - (1 + 2 * Sim.TOWN_BONUS)) < 1e-9); assert.equal(S.pearls, 2 * Sim.TOWN_PEARLS);
  sim.townGrew(999); assert.equal(S.town, Sim.TOWN_QUESTS);
  S.pearls = 0; const cash = S.cash;
  for (let i = 1; i <= 5; i++) { const pay = sim.battleWon(); assert.ok(pay.cash >= 150); assert.equal(pay.pearls, i === 5 ? 5 : 1, 'every fifth battle is a boss'); }
  assert.equal(S.wins, 5); assert.equal(S.pearls, 9); assert.ok(S.cash >= cash + 750);
  assert.equal(sim.videosLeft('spoils'), 5); assert.ok(sim.videoDone('spoils')); assert.equal(S.pearls, 14); assert.equal(sim.videosLeft('spoils'), 0, 'one battle is doubled once');
  assert.equal(sim.videoDone('spoils'), false);
  sim.leftAt = 1e12; sim.battleWon(); assert.equal(JSON.parse(storage.getItem(Sim.SAVE_KEY)).savedAt, 1e12, 'a win in the battle does not eat the lake\'s money for the time away'); S.wins = 5; sim.save(); sim.leftAt = 0;
  const again = Sim.create({ seed: 31, storage }); assert.equal(again.S.wins, 5); assert.equal(again.S.town, Sim.TOWN_QUESTS);
  storage.setItem(Sim.SAVE_KEY, JSON.stringify({ pets: { husky: 1, dragon: 1 }, pet: 'dragon', town: 1e9, wins: -4 }));
  const bad = Sim.create({ seed: 31, storage }).S; assert.deepEqual(bad.pets, { husky: 1 }); assert.equal(bad.pet, ''); assert.equal(bad.town, Sim.TOWN_QUESTS); assert.equal(bad.wins, 0);
}
{
  // daily tasks: three different ones, not before the basics, new ones each day, pearls when done
  const sim = Sim.create({ seed: 24 });
  sim.dailyGift(100); sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(sim.S.tasks, null, 'no tasks for a beginner');
  sim.S.stats.pads = Sim.TASKS_FROM; sim.update(1 / 30, { x: 0, z: 0 });
  const kinds = sim.S.tasks.list.map(t => t.k);
  assert.equal(new Set(kinds).size, 3); assert.ok(sim.S.tasks.list.every(t => !t.done && Sim.goalText(t)));
  for (const k of ['cut', 'sold', 'pads', 'gold', 'goals']) sim.S.stats[k] += 1e6;
  sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(sim.S.pearls, 5, '1 + 1 + 3 for finishing the day');
  sim.update(1 / 30, { x: 0, z: 0 }); assert.equal(sim.S.pearls, 5, 'paid once');
  sim.dailyGift(101); sim.update(1 / 30, { x: 0, z: 0 });
  assert.equal(sim.S.tasks.day, 101); assert.ok(sim.S.tasks.list.every(t => !t.done));
}
{
  // later lakes: everything costs more, crowds start small again, numbers stay finite
  const cost = p => { const s = Sim.create({ seed: 25, state: { prestige: p } }); return s.padCost('saw'); };
  assert.ok(cost(1) > cost(0) && cost(6) > cost(5) && Number.isSafeInteger(cost(200)));
  assert.ok(Sim.lakeCost({ prestige: 1 }) > Sim.lakeCost({ prestige: 0 }) && Number.isSafeInteger(Sim.lakeCost({ prestige: 9999 })));
}
{
  // daily gift: nothing on the very first day, once per new day after that, days may be skipped
  const sim = Sim.create({ seed: 19 });
  assert.equal(sim.dailyGift(100), null); assert.equal(sim.dailyGift(100), null);
  const two = sim.dailyGift(101); assert.equal(two.n, 2); assert.ok(two.amount > 0 && sim.S.cash === two.amount);
  assert.equal(sim.dailyGift(101), null);
  assert.equal(sim.dailyGift(105).n, 3);
  assert.equal(sim.dailyGift(50), null); assert.ok(sim.dailyGift(51), 'a clock set back does not lock the gift');
  assert.ok(Sim.create({ seed: 1, state: { stats: { pads: 9 } } }).dailyGift(7).amount > 0, 'players from before gifts get one at once');
}

{
  // the lake you left is the lake you come back to: same fish, same places, no trophy lying on another fish
  const box = {}, storage = { getItem: k => (k in box ? box[k] : null), setItem: (k, v) => { box[k] = String(v); }, removeItem: k => { delete box[k]; } };
  const sim = Sim.create({ seed: 31, storage }), bot = makeHuman(Sim, 31);
  for (let i = 0; i < 30 * 150; i++) { sim.update(1 / 30, bot(sim, 1 / 30)); sim.drainEvents(); }
  sim.save();
  const list = s => s.fish.map(f => [f.tier, f.weight, +f.x.toFixed(1), +f.z.toFixed(1)].join()).sort(), left = list(sim), back = Sim.create({ seed: 77, storage });
  back.update(1 / 30, { x: 0, z: 0 });
  assert.ok(left.length > 0); const now = new Set(list(back)); assert.ok(left.every(f => now.has(f)), 'every fish is back in its place');
}

console.log('FISHERY SIM OK');
