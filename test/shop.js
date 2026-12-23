'use strict';
// Run with: node test/shop.js — what is sold, what pearls and videos give, and that nothing is ever paid out twice.
const assert = require('node:assert/strict');
const Sim = require('../js/fishery-sim.js');
const { makeHuman } = require('../tools/fishery-bot.js');
const still = { x: 0, z: 0 }, tick = (sim, n = 1) => { for (let i = 0; i < n; i++) sim.update(1 / 30, still); };
function memory() { const v = new Map(); return { getItem: k => (v.has(k) ? v.get(k) : null), setItem: (k, x) => v.set(k, String(x)), removeItem: k => v.delete(k), v }; }

{
  // paid items: handed over once per receipt, saved with the receipt, and strangers' ids do nothing
  const storage = memory(), sim = Sim.create({ seed: 1, storage }), S = sim.S, before = Sim.saleMult(S);
  assert.equal(sim.grant('starter_pack', 'a'), true); assert.equal(sim.grant('starter_pack', 'a'), false);
  assert.equal(S.pearls, 120); assert.equal(S.wear, 'captain'); assert.equal(S.boost, 4 * 3600);
  assert.ok(Math.abs(Sim.saleMult(S) / before - 2 * 1.05) < 1e-9, 'double price and one outfit more');
  assert.equal(sim.grant('pearls_small', 'b'), true); assert.equal(sim.grant('pearls_small', 'c'), true); assert.equal(S.pearls, 180);
  assert.equal(sim.grant('free_money', 'd'), false); assert.equal(sim.grant('__proto__', 'e'), false);
  const again = Sim.create({ seed: 2, storage });
  assert.equal(again.grant('pearls_small', 'b'), false, 'the receipt is in the save'); assert.equal(again.S.pearls, 180); assert.equal(again.S.wear, 'captain');
}
{
  // the golden grill stacks with a boost, the clock only runs while playing, and the end is announced
  const sim = Sim.create({ seed: 3 }), S = sim.S, base = Sim.saleMult(S);
  sim.grant('golden_grill', 'g'); assert.equal(Sim.saleMult(S), base * 2);
  S.boost = 1; assert.equal(Sim.saleMult(S), base * 4);
  sim.drainEvents(); tick(sim, 35);
  assert.equal(S.boost, 0); assert.equal(Sim.saleMult(S), base * 2); assert.ok(sim.drainEvents().some(e => e.type === 'boostOver'));
}
{
  // help for pearls: never without enough of them
  const sim = Sim.create({ seed: 4 }), S = sim.S;
  assert.equal(sim.buyHelp('rush'), false); assert.equal(sim.buyHelp('nothing'), false); assert.equal(sim.buyHelp('pearls'), false, 'pearls are not for sale for pearls');
  S.pearls = 30; S.income = 10; const cash = S.cash;
  assert.ok(sim.buyHelp('rush')); assert.equal(S.boost, 1800); assert.equal(S.pearls, 20);
  assert.ok(sim.buyHelp('skip')); assert.equal(S.cash - cash, sim.skipWorth()); assert.equal(S.pearls, 8);
  assert.ok(sim.buyHelp('lure')); assert.equal(S.pearls, 0); assert.ok(sim.fish.some(f => f.gold && !f.locked), 'a golden fish the winch can pull');
}
{
  // videos: a few a day, fresh ones tomorrow; the crew's money doubles once per return
  const sim = Sim.create({ seed: 5 }), S = sim.S; sim.today = 100; S.income = 10;
  for (const k of ['rush', 'lure', 'pearls']) {
    for (let i = 0; i < Sim.HELPS[k].day; i++) assert.ok(sim.videoDone(k), k);
    assert.equal(sim.videosLeft(k), 0); assert.equal(sim.videoDone(k), false, k);
  }
  assert.equal(S.boost, 300 * 5); assert.equal(S.pearls, 6);
  sim.today = 101; assert.equal(sim.videosLeft('rush'), Sim.HELPS.rush.day);
  assert.equal(sim.videoDone('away'), false, 'nothing to double');
  sim.offlineGain = 500; const cash = S.cash; assert.ok(sim.videoDone('away')); assert.equal(S.cash, cash + 500); assert.equal(sim.videoDone('away'), false);
}
{
  // nothing that costs money changes a chance: perks, outfits, items and help leave the golden fish as rare as before
  const sim = Sim.create({ seed: 8 }), S = sim.S, chance = sim.derived.goldChance(S);
  for (const id of Object.keys(Sim.SHOP)) sim.grant(id, id);
  S.pearls = 1e6; for (const k of Object.keys(Sim.PERKS)) while (sim.buyPerk(k)); for (const k of Object.keys(Sim.OUTFITS)) sim.buyOutfit(k); for (const k of Object.keys(Sim.PETS)) assert.ok(sim.callPet(k));
  assert.equal(S.perks.luck, Sim.perkMax('luck')); assert.ok(sim.buyHelp('rush') && sim.buyHelp('sled')); assert.equal(sim.derived.goldChance(S), chance);
  // the golden hook makes them pay more instead, by exactly what it says
  const golden = lv => {
    const sim = Sim.create({ seed: 22 }), bot = makeHuman(Sim, 22), got = []; if (lv) sim.S.perks.luck = lv;
    for (let i = 0; i < 30 * 900 && got.length < 4; i++) {
      if (i % 900 === 0 && !sim.fish.some(f => f.gold)) { sim.S.pearls += Sim.HELPS.lure.cost; sim.buyHelp('lure'); }
      sim.update(1 / 30, bot(sim, 1 / 30)); got.push(...sim.drainEvents().filter(e => e.type === 'gold'));
    }
    assert.ok(got.length >= 4, `golden fish caught: ${got.length}`);
    const S = sim.S, base = S.stats.gold + 2 * Object.values(S.book).filter(b => b.g).length;
    return { base, pearls: got.reduce((n, e) => n + e.pearls, 0), first: got[0].pay };
  };
  const none = golden(0), three = golden(3), full = golden(10);
  assert.equal(none.pearls, none.base); assert.equal(three.pearls, Math.floor(three.base * 1.9 + 1e-6)); assert.equal(full.pearls, full.base * 4);
  assert.ok(Math.abs(full.first - 4 * none.first) < 4, `pays four times as much: ${full.first} and ${none.first}`);
}
{
  // outfits: pearls once, then free to wear; the captain comes only with the pack
  const sim = Sim.create({ seed: 6 }), S = sim.S;
  assert.equal(sim.buyOutfit('coral'), false); assert.equal(sim.buyOutfit('captain'), false); assert.equal(sim.buyOutfit('gone'), false);
  S.pearls = 25; assert.ok(sim.buyOutfit('coral')); assert.equal(S.pearls, 0); assert.ok(sim.buyOutfit('classic')); assert.ok(sim.buyOutfit('coral')); assert.equal(S.wear, 'coral');
  assert.equal(Sim.outfitBonus(S), 1.05);
}
{
  // the derby: every fish scores, steps pay once, Monday starts over
  const sim = Sim.create({ seed: 7 }), S = sim.S, monday = 4 + 7 * 2900;       // day 4 after 1 January 1970 was a Monday
  assert.equal(new Date(monday * 864e5).getUTCDay(), 1); assert.equal(Sim.weekOf(monday), Sim.weekOf(monday + 6)); assert.equal(Sim.weekOf(monday - 1) + 1, Sim.weekOf(monday));
  sim.today = monday; tick(sim); assert.equal(S.derby, null, 'not for a beginner');
  S.stats.pads = Sim.TASKS_FROM; tick(sim); assert.equal(S.derby.pts, 0);
  S.derby.pts = 999; S.derby.got = 2; sim.today = monday + 6; tick(sim); assert.equal(S.derby.pts, 999);
  sim.today = monday + 7; tick(sim); assert.equal(S.derby.pts, 0); assert.equal(S.derby.got, 0);
  for (let i = 1; i < Sim.DERBY.length; i++) assert.ok(Sim.DERBY[i].at > Sim.DERBY[i - 1].at && Sim.DERBY[i].pearls >= Sim.DERBY[i - 1].pearls);
}
{
  // a spoiled save is cleaned: no unknown clothes, no free ownership of things that do not exist
  const storage = memory(); storage.setItem(Sim.SAVE_KEY, JSON.stringify({ own: { evil: 1, coral: 1 }, wear: 'royal', boost: 'x', bought: -4, buys: [1, 'ok'], videos: { day: 3, n: { rush: 2, bad: 9 } }, derby: { week: 1, pts: -5, got: 99 } }));
  const S = Sim.create({ seed: 8, storage }).S;
  assert.deepEqual(S.own, { coral: 1 }); assert.equal(S.wear, 'classic'); assert.equal(S.boost, 0); assert.equal(S.bought, 0); assert.deepEqual(S.buys, ['ok']);
  assert.deepEqual(S.videos.n, { rush: 2 }); assert.equal(S.derby.pts, 0); assert.equal(S.derby.got, Sim.DERBY.length);
}
{
  // starting over keeps what was paid for, and only that
  const storage = memory(), sim = Sim.create({ seed: 9, storage });
  sim.grant('golden_grill', 'g'); sim.grant('pearls_small', 'p'); sim.S.pearls += 50; sim.S.cash = 9999; sim.S.own.coral = 1;
  sim.reset(); const S = Sim.create({ seed: 10, storage }).S;
  assert.ok(S.own.double && !S.own.coral); assert.equal(S.pearls, 30); assert.ok(S.cash < 9999); assert.deepEqual(S.buys, ['g', 'p']);
}
{
  // pets: pearls once, then they come and go for free; every one owned counts, also at home
  const storage = memory(), sim = Sim.create({ seed: 12, storage }), S = sim.S, before = Sim.saleMult(S);
  assert.equal(sim.callPet('penguin'), false); assert.equal(sim.callPet('constructor'), false);
  S.pearls = Sim.PETS.penguin.cost + Sim.PETS.husky.cost + 5;
  assert.ok(sim.callPet('penguin')); assert.equal(S.pet, 'penguin'); assert.ok(sim.callPet('husky')); assert.equal(S.pet, 'husky'); assert.equal(S.pearls, 5);
  assert.ok(sim.callPet('husky')); assert.equal(S.pet, ''); assert.ok(sim.callPet('penguin')); assert.equal(S.pearls, 5, 'calling a pet is free');
  assert.ok(Math.abs(Sim.saleMult(S) / before - (1 + 2 * Sim.PET_BONUS)) < 1e-9);
  assert.equal(Sim.create({ seed: 12, storage }).S.pet, 'penguin');
  // the biggest packs are only offered while there is that much left to buy
  const all = Sim.pearlsToSpend(S); assert.ok(all > Sim.SHOP.pearls_whale.pearls, `a new player can spend ${all}`);
  S.pearls = 1e6; for (const k of Object.keys(Sim.PERKS)) while (sim.buyPerk(k)); for (const k of Object.keys(Sim.OUTFITS)) sim.buyOutfit(k); for (const k of Object.keys(Sim.PETS)) if (!S.pets[k]) sim.callPet(k);
  assert.equal(Sim.pearlsToSpend(S), 0);
  const packs = ['small', 'medium', 'large', 'huge', 'giant', 'whale'].map(k => Sim.SHOP['pearls_' + k].pearls); assert.deepEqual(packs, [...packs].sort((a, b) => a - b));
}
{
  // the link to the phone: early answers wait for the game, receipts are always confirmed, a skipped video still counts against the day
  globalThis.EmberholdFisherySim = Sim; require('../js/store.js');
  const store = globalThis.EmberholdStore, sim = Sim.create({ seed: 11 }), heard = []; sim.today = 5;
  assert.equal(store.sells(), false); assert.equal(store.videos('rush'), false);
  const done = [], bought = [];
  globalThis.EmberholdNative = { buy: id => bought.push(id), storeDone: t => done.push(t), video() {}, restore() {}, storeStart() {} };
  store.on('paid', { id: 'pearls_small', token: 'x' }); assert.equal(sim.S.pearls, 0);
  store.start(sim, (what, d) => heard.push([what, d])); assert.equal(sim.S.pearls, 30); assert.deepEqual(done, ['x']);
  store.on('paid', { id: 'pearls_small', token: 'x' }); assert.equal(sim.S.pearls, 30); assert.deepEqual(done, ['x', 'x'], 'confirmed again, paid once'); assert.equal(heard.length, 1);
  store.on('paid', { id: 'from_the_future', token: 'y' }); assert.equal(done.length, 2, 'an unknown item is not confirmed');
  store.buy('pearls_small'); assert.equal(bought.length, 0, 'no price, no sale');
  store.on('items', [{ id: 'pearls_small', price: '€0.99', micros: 990000 }, { id: 'pearls_medium', price: '€4.99', micros: 4990000 }, { id: 'odd', price: '1', micros: 1 }]);
  assert.equal(store.price('pearls_medium'), '€4.99'); assert.equal(store.price('odd'), ''); assert.equal(store.more('pearls_medium'), 32); assert.equal(store.more('pearls_small'), 0);
  assert.equal(store.covered(), false); store.buy('pearls_small'); assert.ok(store.covered()); store.buy('pearls_medium'); assert.deepEqual(bought, ['pearls_small'], 'one purchase at a time');
  store.on('end', { id: 'pearls_small', why: 'cancel' }); assert.equal(store.busy(), ''); assert.ok(store.covered(), 'coming back from the payment sheet is not a return from being away');
  store.watch('rush'); assert.equal(store.coming(), 'rush'); store.on('video', 'closed'); assert.equal(store.coming(), ''); assert.equal(sim.S.boost, 0, 'a closed video gives nothing'); store.watch('rush'); store.on('video', 'done'); assert.equal(sim.S.boost, 300);
  store.on('video', 'done'); assert.equal(sim.S.boost, 300, 'a stray answer gives nothing');
  sim.grant('skip_videos', 'z'); globalThis.EmberholdNative.video = () => assert.fail('no video for this player'); store.watch('rush'); assert.equal(sim.S.boost, 600); assert.equal(sim.videosLeft('rush'), 3);
}
console.log('SHOP OK');
