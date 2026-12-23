/* Emberhold Fishery — pure simulation (no DOM / WebGL), unit-testable in Node.
 *
 * The loop (as in the reference footage): walk onto the frozen lake, saw giant
 * fish free from the ice, a harpoon winch hauls each catch ashore, it rides a
 * conveyor through a grill arch (cooking as it passes) into a saw slicer, the
 * steaks pile up, a crowd of customers buys them, and the cash piles up on a
 * pad where the player collects it, stacked on their back. Cash is spent by
 * standing on floor pads: upgrades, helpers and whole new production lines.
 *
 * World: x = east, z = south, y = up (metres). Production lines run west→east
 * from the lake shore (west) to the customers (east) and are stacked northward.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EmberholdFisherySim = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const SAVE_KEY = 'emberhold.fishery.v1';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;
  function angleDiff(a, b) {            // shortest signed a→b
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------- layout
  const LINE_DZ = 8.5;                    // z distance between production lines
  const MAX_LINES = 4;
  const X = {
    west: -9.8,       // shore: ice to the west, yard to the east
    belt0: -9.3,      // visual start of the conveyor
    land: -8.0,       // fish head lands here (belt origin)
    arch: -3.6,       // grill arch centre
    mouth: 3.2,       // slicer mouth plane
    slicer1: 6.4,     // slicer far face
    pile: 8.2,        // steak pile centre
    cash: 5.0,        // cash pad centre
    fence: 10.0,      // customer-side fence (solid)
    queue: 11.4,      // front row of the customer crowd
    spawn: 27,        // customers appear here
    winch: -8.7,
  };
  const Z = { south: 9.0, cash: 3.0, winch: 2.3, padRow: 5.9, plotHalf: 4.25 };
  const lineZ = k => -LINE_DZ * k;
  const PLAYER_R = 0.42;
  const LAKE = { x0: -45, x1: X.west, z0: -40, z1: 20 };

  // ------------------------------------------------------------- fish tiers
  const TIERS = Object.freeze([
    { id: 'char', name: 'Arctic Char', min: 25, max: 55, len: 3.8, minWinch: 1, first: 10 },
    { id: 'trout', name: 'Glacier Trout', min: 80, max: 120, len: 5.0, minWinch: 1, first: 15 },
    { id: 'tuna', name: 'Frost Tuna', min: 160, max: 260, len: 6.4, minWinch: 2, first: 30 },
    { id: 'jaw', name: 'Frostjaw', min: 400, max: 600, len: 8.2, minWinch: 4, first: 150 },
    { id: 'leviathan', name: 'Leviathan', min: 950, max: 1500, len: 10, minWinch: 6, first: 900 },
    { id: 'whale', name: 'Glacier Whale', min: 2400, max: 3800, len: 12, minWinch: 8, first: 5000 },
    { id: 'abyss', name: 'Abyss King', min: 7000, max: 10000, len: 14, minWinch: 11, first: 40000 },
  ]);
  const WINCH_CAP = [0, 140, 270, 480, 760, 1150, 1700, 2500, 3800, 5600, 8200, 11000, 15000];
  const PRICE = [0, 2, 3, 4, 5, 7, 9, 12, 16, 21, 28, 37, 49, 65];
  // Six waters, visited in turn. Each has its own seven fish (same order as TIERS) and one thing it does better.
  const WATERS = Object.freeze([
    { name: 'Ember Lake', note: '', twist: {}, fish: ['Arctic Char', 'Glacier Trout', 'Frost Tuna', 'Frostjaw', 'Leviathan', 'Glacier Whale', 'Abyss King'] },
    { name: 'Rose Lake', note: 'Bigger crowds', twist: { crowd: 1.5 }, fish: ['Rose Smelt', 'Blush Salmon', 'Coral Tuna', 'Thornjaw', 'Rosefin', 'Dusk Whale', 'Rose Queen'] },
    { name: 'Jade Lake', note: 'Soft ice, saws cut faster', twist: { saw: 1.4 }, fish: ['Moss Perch', 'Jade Trout', 'Kelp Tuna', 'Vinejaw', 'Bog Serpent', 'Jade Whale', 'Old Mossback'] },
    { name: 'Violet Lake', note: 'Twice as many golden fish', twist: { gold: 2 }, fish: ['Violet Char', 'Plum Salmon', 'Night Tuna', 'Duskjaw', 'Moon Serpent', 'Star Whale', 'Night Emperor'] },
    { name: 'Honey Lake', note: 'Buyers tip 25% extra', twist: { price: 1.25 }, fish: ['Honey Perch', 'Amber Trout', 'Sun Tuna', 'Lionjaw', 'Sunback', 'Dawn Whale', 'Sun King'] },
    { name: 'Storm Lake', note: 'The crew works faster', twist: { crew: 1.5 }, fish: ['Slate Perch', 'Rain Trout', 'Storm Tuna', 'Thunderjaw', 'Gale Serpent', 'Storm Whale', 'Storm Lord'] },
  ]);
  const waterOf = s => (s.prestige || 0) % WATERS.length;
  const twist = (s, k) => WATERS[waterOf(s)].twist[k] || 1;
  const fishKey = (water, id) => (water ? water + '-' : '') + id;
  const allFish = () => WATERS.flatMap((w, i) => TIERS.map((t, j) => ({ key: fishKey(i, t.id), water: i, tier: t, name: w.fish[j] })));

  // Pearls come from golden fish, daily tasks and new lakes. They buy perks that stay for good.
  const PERKS = Object.freeze({
    saw: { name: 'Sharp saw', step: 0.2, max: 15, text: v => `Cut ice ${v}% faster` },
    grill: { name: 'Secret sauce', step: 0.15, text: v => `Steaks sell for ${v}% more` },
    crew: { name: 'Strong crew', step: 0.2, max: 15, text: v => `Cutters work ${v}% faster` },
    start: { name: 'Packed sled', step: 1, max: 5, text: v => `New lakes start with winch, slicer and saw ${v} ${v === 1 ? 'level' : 'levels'} up`, whole: true },
    night: { name: 'Night shift', step: 0.25, text: v => `Earn ${v}% more while away` },
    luck: { name: 'Golden hook', step: 0.3, text: v => `Golden fish pay ${v}% more cash and pearls` },
    fame: { name: 'Good name', step: 0.25, text: v => `Goals and gifts pay ${v}% more` },
  });
  const PERK_MAX = 30, perkMax = k => PERKS[k].max || PERK_MAX;
  const perkLv = (s, k) => (s.perks && s.perks[k]) || 0;
  const perk = (s, k) => 1 + PERKS[k].step * perkLv(s, k);
  const perkCost = lv => 3 + 3 * lv;
  const perkText = (k, lv) => PERKS[k].text(PERKS[k].whole ? lv : Math.round(PERKS[k].step * lv * 100));
  const GOLD_CHANCE = 0.008, GOLD_PAY = 8;

  // ---------------------------------------------------------------- the shop
  // Store items. Every one says exactly what is in it, and the game can be finished without any of them.
  // `own` stays for good (it comes back when the game is installed again), the rest is handed over once.
  const SHOP = Object.freeze({
    pearls_small: { pearls: 30 },
    pearls_medium: { pearls: 200 },
    pearls_large: { pearls: 450 },
    pearls_huge: { pearls: 1000 },
    pearls_giant: { pearls: 2750 },
    pearls_whale: { pearls: 6000 },
    starter_pack: { pearls: 120, boost: 4 * 3600, own: 'captain' },
    golden_grill: { own: 'double' },
    skip_videos: { pearls: 30, own: 'novideo' },
  });
  const sold = id => Object.keys(SHOP).includes(id);
  // Small helpers, for pearls or for a video the player chose to watch (`day`: how many videos a day).
  const HELPS = Object.freeze({
    rush: { cost: 10, boost: 1800, video: 300, day: 5 },     // steaks sell for double; the clock only runs while playing
    skip: { cost: 12, seconds: 1800 },                       // the money the yard makes in half an hour
    lure: { cost: 8, day: 2 },                               // a golden fish right away
    pearls: { give: 2, day: 3 },
    away: { day: 20 },                                       // the crew's money doubled, once per return
    sled: { cost: 10, day: 3 },                              // supplies for the City; the City works out how much
    spoils: { day: 5 },                                      // the pay of a won battle once more
  });
  // Outfits: each one owned makes every steak worth a little more.
  const OUTFIT_BONUS = 0.05;
  const OUTFITS = Object.freeze({
    classic: { name: 'Explorer', cost: 0 },
    coral: { name: 'Coral diver', cost: 25 },
    forest: { name: 'Woodsman', cost: 45 },
    storm: { name: 'Storm guard', cost: 70 },
    violet: { name: 'Night fisher', cost: 100 },
    polar: { name: 'Polar bear', cost: 140 },
    royal: { name: 'Golden angler', cost: 200 },
    captain: { name: 'Captain', pack: 'starter_pack' },
  });
  const outfits = s => Object.keys(OUTFITS).filter(k => k === 'classic' || (s.own && s.own[k]));
  const outfitBonus = s => 1 + OUTFIT_BONUS * (outfits(s).length - 1);
  // Pets walk behind the angler. Each one owned makes every steak worth more, whichever one is out.
  const PET_BONUS = 0.1;
  const PETS = Object.freeze({
    penguin: { name: 'Penguin', cost: 60 },
    husky: { name: 'Husky pup', cost: 200 },
    cub: { name: 'Polar bear cub', cost: 500 },
    seal: { name: 'Golden seal', cost: 1200 },
  });
  const petBonus = s => 1 + PET_BONUS * Object.keys(s.pets || {}).length;
  // The other two places pay back here: every finished City quest raises the steak price for good, and battles pay cash and pearls.
  const TOWN_QUESTS = 12, TOWN_BONUS = 0.05, TOWN_PEARLS = 3;
  const townBonus = s => 1 + TOWN_BONUS * (s.town || 0);
  const isBoss = level => level % 5 === 0;
  /** A soft spring towards `to`. Always taken in steps of 1/120 s, so it looks the same on a slow phone as on a fast one. */
  function spring(s, to, dt) {
    for (let left = Math.min(dt, 0.25); left > 1e-5; left -= 1 / 120) { const h = Math.min(left, 1 / 120); s.v += ((to - s.at) * 70 - s.v * 8) * h; s.at += s.v * h; }
    return s.at;
  }
  const BATTLE = Object.freeze({ seconds: 180, pearls: 1, boss: 5 });
  /** Everything pearls can still buy for this player: a pack bigger than that is not offered. */
  const pearlsToSpend = s => {
    let sum = 0;
    for (const k of Object.keys(PERKS)) for (let lv = perkLv(s, k); lv < perkMax(k); lv++) sum += perkCost(lv);
    for (const k of Object.keys(OUTFITS)) if (OUTFITS[k].cost && !s.own[k]) sum += OUTFITS[k].cost;
    for (const k of Object.keys(PETS)) if (!s.pets[k]) sum += PETS[k].cost;
    return Math.max(0, sum - s.pearls);
  };
  // The weekly derby: every landed fish scores, big ones more, golden ones five times. A new one starts every Monday.
  const DERBY = Object.freeze([[300, 1], [1200, 2], [3000, 4], [6000, 6], [10000, 8], [16000, 10]].map(([at, pearls]) => Object.freeze({ at, pearls })));
  const weekOf = day => Math.floor((day + 3) / 7);

  const owned = s => s.lines - 1 + s.helpers + Object.values(s.levels).reduce((n, v) => n + v - 1, 0);
  const crowdMult = s => (1 + 0.12 * owned(s)) * twist(s, 'crowd');   // a thriving fishery draws bigger orders

  // ----------------------------------------------------------- upgrade table
  function ladder(base, growth, n) {          // tidy geometric cost ladder
    return Array.from({ length: n }, (_, i) => {
      const v = base * Math.pow(growth, i);
      if (v < 100) return Math.round(v / 5) * 5;
      const mag = Math.pow(10, Math.floor(Math.log10(v)) - 1);
      return Math.round(v / mag) * mag;
    });
  }
  const UPGRADES = Object.freeze({
    winch: { name: 'Winch power', max: 12, costs: ladder(20, 2.5, 11) },
    slicer: { name: 'Slicer speed', max: 12, costs: ladder(20, 2.45, 11) },
    saw: { name: 'Ice saw', max: 10, costs: ladder(30, 2.5, 9) },
    price: { name: 'Steak price', max: 12, costs: ladder(45, 2.55, 11) },
    boots: { name: 'Boots', max: 5, costs: [80, 400, 2000, 10000] },
    magnet: { name: 'Cash magnet', max: 4, costs: [100, 700, 5000] },
    helper: { name: 'Hire cutter', max: 4, costs: [90, 1500, 15000] },
    line: { name: 'New line', max: MAX_LINES, costs: [60, 600, 8000] },
    lake: { name: 'New lake', max: Infinity, costs: [] },        // prestige: cost grows with every lake (see padCost)
  });
  // The first move comes after about 20 minutes. Later lakes are bigger: prices there rise almost as fast as income,
  // so every lake is a full game of its own instead of a sprint.
  const LAKE_BASE = 6e5, LAKE_NEXT = 2.2e6, LAKE_STEP = 0.9, PAD_STEP = 1.4, LAKE_TOP = 25, LAKE_BONUS = 2, LAKE_PEARLS = 5;
  // Steak prices double per lake (up to LAKE_TOP); stars and perks add roughly another step per lake, so costs do too.
  const lakePower = s => Math.min(s.prestige || 0, LAKE_TOP);
  const lakePrice = s => Math.pow(LAKE_BONUS, lakePower(s));
  const lakeCost = s => (s.prestige ? tidy(LAKE_NEXT * lakePrice(s) * (1 + LAKE_STEP * lakePower(s))) : LAKE_BASE);
  // The road to the next lake is bought in stages, so saving up always has a next step close by.
  const LAKE_ROAD = [0.1, 0.15, 0.2, 0.25, 0.3];
  const lakeStage = s => tidy(lakeCost(s) * LAKE_ROAD[s.road]);
  const nextLake = s => WATERS[((s.prestige || 0) + 1) % WATERS.length].name;
  // Pads sit on the yard's south apron in two staggered rows, so the cards read as a staircase on screen and never
  // touch; `line` pads sit at the rope boundary of the next plot instead.
  const PAD_SLOT = {
    winch: [-7.5, Z.padRow - 1], saw: [-4.85, Z.padRow + 1], slicer: [-2.2, Z.padRow - 1],
    price: [0.45, Z.padRow + 1], boots: [3.1, Z.padRow - 1], magnet: [5.75, Z.padRow + 1], helper: [8.4, Z.padRow - 1],
    lake: [0, 3.0],
  };
  // Reveal rules keep the first minute uncluttered (a few cheap pads at a time).
  const REVEAL = {
    winch: () => true,
    slicer: () => true,
    line: s => s.earned >= 30 || s.stats.pads >= 1,
    saw: s => s.earned >= 45 || s.stats.pads >= 2,
    price: s => s.earned >= 110 || s.stats.pads >= 3,
    boots: s => s.earned >= 260,
    magnet: s => s.earned >= 420 || s.lines >= 2,
    helper: s => s.lines >= 2 && s.earned >= 200,
    lake: s => s.lines >= MAX_LINES && s.levels.winch >= 8,
  };

  // ------------------------------------------------------------------ goals
  // One small goal is always on screen and pays cash. `n` counts the lifetime total, or, for the endless
  // goals after the list, what happened since the goal began (`base`).
  const GOALS = Object.freeze([
    ['cut', 1, 10], ['sold', 10, 10], ['pads', 2, 15], ['lines', 2, 30], ['cut', 8, 30], ['helpers', 1, 60],
    ['pads', 10, 80], ['weigh', 200, 100], ['sold', 300, 120], ['weigh', 450, 250], ['lines', 3, 400], ['cut', 40, 500],
    ['pads', 24, 900], ['weigh', 1000, 1800], ['helpers', 2, 2500], ['sold', 4000, 4000], ['lines', 4, 7000],
    ['weigh', 2500, 12000], ['pads', 40, 20000], ['helpers', 3, 30000], ['weigh', 7000, 60000], ['lakes', 1, 2000],
  ].map(([k, n, pay]) => Object.freeze({ k, n, pay })));
  const GOAL_KINDS = ['cut', 'sold', 'pads', 'lines', 'helpers', 'weigh', 'lakes', 'earn'];
  const count = n => Math.round(n).toLocaleString('en-US');
  const GOAL_TEXT = {
    cut: n => (n === 1 ? 'Saw a fish free' : `Saw ${count(n)} fish free`),
    sold: n => `Sell ${count(n)} steaks`,
    pads: n => `Buy ${count(n)} upgrades`,
    lines: n => `Open line ${n}`,
    helpers: n => (n === 1 ? 'Hire a cutter' : `Hire ${n} cutters`),
    weigh: n => `Land a fish over ${count(n)} lb`,
    lakes: () => 'Move to a new lake',
    earn: n => `Earn $${count(n)}`,
    gold: n => (n === 1 ? 'Land a golden fish' : `Land ${count(n)} golden fish`),
    goals: n => `Finish ${count(n)} goals`,
  };
  const goalText = g => GOAL_TEXT[g.k](g.n);
  const TASKS_FROM = 12;            // daily tasks start once the player knows the basics
  const TASKS = ['cut', 'sold', 'pads', 'gold', 'goals', 'cut', 'sold'];
  function tidy(v) { const mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 1)); return Math.round(v / mag) * mag; }

  // ------------------------------------------------------------- fish book
  // Every species earns up to three stars; each star makes every steak worth a little more, on every lake.
  const STAR_AT = [1, 20, 80], STAR_BONUS = 0.03;
  const stars = e => (e ? STAR_AT.filter(n => e.n >= n).length : 0);
  const bookStars = s => Object.values(s.book || {}).reduce((n, e) => n + stars(e), 0);
  const bookBonus = s => 1 + STAR_BONUS * bookStars(s);
  const saleMult = s => bookBonus(s) * perk(s, 'grill') * twist(s, 'price') * outfitBonus(s) * petBonus(s) * townBonus(s) * (s.own && s.own.double ? 2 : 1) * (s.boost > 0 ? 2 : 1);

  // ------------------------------------------------------- away and daily gift
  // The crew works on for up to 8 hours: 40% of the usual pace at first, then a slow trickle,
  // so a night away is worth coming back for without skipping half the game.
  const AWAY_MAX = 8 * 3600;
  function awaySeconds(t) { t = clamp(t, 0, AWAY_MAX); return Math.min(t, 1500) * 0.4 + Math.max(0, t - 1500) * 0.015; }

  // ---------------------------------------------------------- derived stats
  const D = {
    walkSpeed: s => 5.4 * (1 + 0.1 * (s.levels.boots - 1)),
    winchCap: s => WINCH_CAP[Math.min(s.levels.winch, WINCH_CAP.length - 1)],
    haulSpeed: (s, f) => 4.4 * (1 + 0.17 * (s.levels.winch - 1)) * (1 - 0.32 * clamp(f.weight / D.winchCap(s), 0, 1)),
    beltSpeed: s => 2.6 * (1 + 0.1 * (s.levels.slicer - 1)),
    sliceRate: s => 3.2 * (1 + 0.45 * (s.levels.slicer - 1)),
    sawMult: s => (1 + 0.45 * (s.levels.saw - 1)) * perk(s, 'saw') * twist(s, 'saw'),
    crew: s => perk(s, 'crew') * twist(s, 'crew'),
    // Pearls are sold in the shop, so no perk may change a chance: the hook makes golden fish pay more instead.
    goldChance: s => GOLD_CHANCE * twist(s, 'gold'),
    cutTime: (s, f) => (1 + 0.5 * Math.sqrt(f.weight / 10)) / D.sawMult(s),
    price: s => Math.round(PRICE[Math.min(s.levels.price, PRICE.length - 1)] * lakePrice(s)),
    magnet: s => (s.levels.magnet - 1) * 1.6,
    steaks: f => Math.max(2, Math.round(f.weight / 10)),
  };

  // --------------------------------------------------------------- the sim
  function freshState() {
    return {
      v: 1, cash: 0, earned: 0, lines: 1, helpers: 0, prestige: 0, road: 0,
      levels: { winch: 1, slicer: 1, saw: 1, price: 1, boots: 1, magnet: 1 },
      stats: { cut: 0, steaks: 0, sold: 0, served: 0, pads: 0, spent: 0, playTime: 0, gold: 0, goals: 0 },
      starter: true, income: 0, savedAt: 0, carry: [], lake: [], paid: {},
      goal: null, book: {}, gift: { day: 0, n: 0 }, pearls: 0, perks: {}, tasks: null,
      own: {}, wear: 'classic', boost: 0, bought: 0, buys: [], videos: { day: 0, n: {} }, derby: null,
      pets: {}, pet: '', town: 0, wins: 0,
    };
  }
  function sanitize(raw) {
    const s = freshState();
    if (!raw || typeof raw !== 'object') return s;
    const n = (v, lo, hi, d) => (Number.isFinite(v) ? clamp(Math.floor(v), lo, hi) : d);
    s.cash = n(raw.cash, 0, 9e15, 0);
    s.earned = n(raw.earned, 0, 9e15, 0);
    s.lines = n(raw.lines, 1, MAX_LINES, 1);
    s.helpers = n(raw.helpers, 0, 3, 0);
    s.prestige = n(raw.prestige, 0, 9999, 0);
    s.road = n(raw.road, 0, LAKE_ROAD.length - 1, 0);
    for (const k of Object.keys(s.levels)) s.levels[k] = n(raw.levels && raw.levels[k], 1, UPGRADES[k].max, 1);
    for (const k of Object.keys(s.stats)) s.stats[k] = n(raw.stats && raw.stats[k], 0, 9e15, 0);
    s.starter = raw.starter === undefined ? false : !!raw.starter;
    s.income = Number.isFinite(raw.income) ? clamp(raw.income, 0, 1e13) : 0;
    s.savedAt = Number.isFinite(raw.savedAt) ? raw.savedAt : 0;
    if (Array.isArray(raw.carry)) s.carry = raw.carry.slice(0, MAX_LINES).map(c => ({
      pile: n(c && c.pile, 0, 120, 0), cash: n(c && c.cash, 0, 1e15, 0),
    }));
    if (Array.isArray(raw.lake)) s.lake = raw.lake.filter(f => Array.isArray(f) && f.length === 12 && f.every(Number.isFinite) && TIERS[f[0]]).slice(0, 60);
    if (raw.stats && raw.stats.sold === undefined) s.stats.sold = s.stats.steaks;       // saves from before 1.2
    for (const k of Object.keys(UPGRADES)) { const v = n(raw.paid && raw.paid[k], 0, 9e15, 0); if (v) s.paid[k] = v; }
    for (const { key, tier: t } of allFish()) {
      const e = raw.book && raw.book[key], c = n(e && e.n, 0, 1e9, 0);
      if (c) s.book[key] = { n: c, best: n(e.best, t.min, t.max, t.min), g: n(e.g, 0, 1e6, 0) };
    }
    s.pearls = n(raw.pearls, 0, 1e6, 0);
    for (const k of Object.keys(PERKS)) { const v = n(raw.perks && raw.perks[k], 0, perkMax(k), 0); if (v) s.perks[k] = v; }
    const tk = raw.tasks;
    if (tk && Array.isArray(tk.list) && tk.list.length === 3 && tk.list.every(t => t && TASKS.includes(t.k)))
      s.tasks = { day: n(tk.day, 0, 1e6, 0), list: tk.list.map(t => ({ k: t.k, n: n(t.n, 1, 9e15, 1), base: n(t.base, 0, 9e15, 0), done: !!t.done })) };
    s.gift = { day: n(raw.gift && raw.gift.day, 0, 1e6, 0), n: n(raw.gift && raw.gift.n, 0, 1e6, 0) };
    for (const k of [...Object.keys(OUTFITS), 'double', 'novideo']) if (raw.own && raw.own[k]) s.own[k] = 1;
    if (outfits(s).includes(raw.wear)) s.wear = raw.wear;
    for (const k of Object.keys(PETS)) if (raw.pets && raw.pets[k]) s.pets[k] = 1;
    if (typeof raw.pet === 'string' && Object.keys(s.pets).includes(raw.pet)) s.pet = raw.pet;
    s.town = n(raw.town, 0, TOWN_QUESTS, 0); s.wins = n(raw.wins, 0, 1e6, 0);
    s.boost = Number.isFinite(raw.boost) ? clamp(raw.boost, 0, 1e6) : 0;
    s.bought = n(raw.bought, 0, 1e6, 0);
    if (Array.isArray(raw.buys)) s.buys = raw.buys.filter(t => typeof t === 'string').slice(-200);
    if (raw.videos) { s.videos.day = n(raw.videos.day, 0, 1e6, 0); for (const k of Object.keys(HELPS)) { const v = n(raw.videos.n && raw.videos.n[k], 0, 99, 0); if (v) s.videos.n[k] = v; } }
    if (raw.derby) s.derby = { week: n(raw.derby.week, 0, 1e6, 0), pts: n(raw.derby.pts, 0, 1e9, 0), got: n(raw.derby.got, 0, DERBY.length, 0) };
    const g = raw.goal;
    if (g && GOAL_KINDS.includes(g.k)) s.goal = { i: n(g.i, 0, 1e6, 0), k: g.k, n: n(g.n, 1, 9e15, 1), base: n(g.base, 0, 9e15, 0), pay: n(g.pay, 0, 9e15, 0) };
    return s;
  }

  function create(options) {
    options = options || {};
    const rand = typeof options.random === 'function' ? options.random : mulberry32(options.seed === undefined ? 12345 : options.seed);
    const storage = options.storage || null;
    let S = freshState();
    if (storage) {
      try { const raw = storage.getItem(SAVE_KEY); if (raw) S = sanitize(JSON.parse(raw)); } catch (_) { /* private mode */ }
    }
    if (options.state) S = sanitize(options.state);

    const sim = {
      S, t: 0, events: [], fish: [], customers: [], helpers: [], lines: [], pads: [],
      player: { x: -6.0, z: 3.4, vx: 0, vz: 0, heading: Math.PI * 0.25, speed: 0, cutId: 0, sawing: false },
      nextId: 1, autosave: 0, spawnTimer: 0, trophyTimer: 6, lastCutTick: 0, idle: 0,
      colliders: [], offlineGain: 0, incomeAcc: 0, incomeClock: 0,
    };
    const emit = (type, data) => { const e = data || {}; e.type = type; sim.events.push(e); if (sim.events.length > 600) sim.events.shift(); };

    // ---- lines -------------------------------------------------------------
    function makeLine(k) {
      return {
        k, z0: lineZ(k), builtAt: sim.t,
        winch: { state: 'idle', fish: null, t: 0, rope: 0, ax: X.winch, az: lineZ(k) + Z.winch },
        belt: [],
        slicer: { fish: null, jam: false, spin: 0, wake: 0 },
        pile: { count: 0, flights: [] },
        cash: { amount: 0, flights: [], acc: 0 },
        queue: [], nextArrival: 1.2 + k * 0.5,
      };
    }
    function rebuildLines() {
      while (sim.lines.length < S.lines) sim.lines.push(makeLine(sim.lines.length));
      refreshColliders();
      refreshPads();
    }

    // ---- collision geometry (axis-aligned boxes; circle player) -------------
    function refreshColliders() {
      const c = [];
      const box = (x0, x1, z0, z1, tag) => c.push({ x0, x1, z0, z1, tag });
      const zNorth = lineZ(S.lines - 1) - Z.plotHalf;
      // The world outside the lake and yard is solid.
      box(LAKE.x0 - 6, LAKE.x0, LAKE.z0 - 6, LAKE.z1 + 8, 'wall');
      box(LAKE.x0 - 6, X.fence + 10, LAKE.z0 - 8, LAKE.z0, 'wall');
      box(LAKE.x0 - 6, X.west, LAKE.z1, LAKE.z1 + 8, 'wall');
      box(X.west, X.fence + 10, Z.south, LAKE.z1 + 8, 'fence');        // south fence + beyond
      box(X.fence - 0.2, X.fence + 10, LAKE.z0 - 8, LAKE.z1 + 8, 'fence'); // customer-side fence + beyond
      if (zNorth > LAKE.z0) box(X.west, X.fence, LAKE.z0, zNorth, 'locked'); // roped-off plots to the north
      for (const L of sim.lines) {
        const z0 = L.z0;
        box(X.mouth, X.slicer1, z0 - 1.55, z0 + 1.55, 'slicer');
        box(X.slicer1, X.fence, z0 - 1.55, z0 + 1.55, 'pile');
        box(X.arch - 0.6, X.arch + 0.6, z0 - 2.65, z0 - 1.35, 'arch');
        box(X.arch - 0.6, X.arch + 0.6, z0 + 1.35, z0 + 2.65, 'arch');
        box(X.winch - 0.75, X.winch + 0.75, z0 + Z.winch - 0.75, z0 + Z.winch + 0.75, 'winch');
      }
      sim.colliders = c;
    }
    function hitsBox(x, z, r) {
      for (const b of sim.colliders) {
        const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1);
        if (dx * dx + dz * dz < r * r) return true;
      }
      return false;
    }

    // ---- pads --------------------------------------------------------------
    function padCost(type) {
      if (type === 'lake') return lakeStage(S);
      const lvl = type === 'helper' ? S.helpers + 1 : type === 'line' ? S.lines : S.levels[type];
      const worn = type === 'boots' || type === 'magnet';       // these come along, so they keep their price
      const cost = UPGRADES[type].costs[lvl - 1];
      return S.prestige && !worn ? tidy(cost * lakePrice(S) * (1 + PAD_STEP * lakePower(S))) : cost;
    }
    function padMaxed(type) {
      if (type === 'lake') return false;
      if (type === 'helper') return S.helpers >= 3;
      if (type === 'line') return S.lines >= MAX_LINES;
      return S.levels[type] >= UPGRADES[type].max;
    }
    function refreshPads() {
      const keep = new Map(sim.pads.map(p => [p.type, p]));
      const out = [];
      let shown = 0;
      for (const type of Object.keys(UPGRADES)) {
        if (padMaxed(type)) continue;
        const cost = padCost(type);
        let p = keep.get(type);
        const revealed = (p && p.revealed) || REVEAL[type](S);
        if (!revealed) continue;
        if (p && p.cost === cost) { out.push(p); shown++; continue; }
        const kept = S.paid && S.paid[type]; if (kept) delete S.paid[type];      // money already in the pad when the game was closed
        const slot = type === 'line'
          ? [-6.0, lineZ(S.lines - 1) - Z.plotHalf + 1.5]
          : PAD_SLOT[type];
        p = { id: sim.nextId++, type, x: slot[0], z: slot[1], w: 2.1, cost, paid: Math.min(kept || 0, cost - 1), revealed: true,
          level: type === 'lake' ? S.prestige + 2 : type === 'helper' ? S.helpers + 1 : type === 'line' ? S.lines + 1 : S.levels[type] + 1,
          stage: type === 'lake' ? S.road + 1 : 0, last: type === 'lake' && S.road === LAKE_ROAD.length - 1,
          acc: 0, dwell: 0, born: sim.t,
          // a fresh pad (the next level of one just bought) stays inert until the player steps off it
          armed: !(Math.abs(sim.player.x - slot[0]) <= 1.15 && Math.abs(sim.player.z - slot[1]) <= 1.15) };
        out.push(p); shown++;
        emit('reveal', { pad: p });
      }
      sim.pads = out;
    }

    // ---- fish --------------------------------------------------------------
    function tierWeights() {
      const lvl = S.levels.winch;
      const allowed = TIERS.filter(t => t.minWinch <= lvl);
      const top = allowed.length;
      return allowed.map((t, i) => ({ t, w: i >= top - 2 ? 3 : 1 }));
    }
    function pickTier() {
      const list = tierWeights();
      let total = 0;
      for (const e of list) total += e.w;
      let r = rand() * total;
      for (const e of list) { r -= e.w; if (r <= 0) return e.t; }
      return list[list.length - 1].t;
    }
    function makeFish(tier, x, z, heading, opts) {
      const weight = Math.round(lerp(tier.min, tier.max, rand()) / 5) * 5;
      const f = {
        id: sim.nextId++, tier: tier.id, name: WATERS[waterOf(S)].fish[TIERS.indexOf(tier)], weight,
        gold: !!(opts && opts.gold) || !(opts && opts.trophy) && !(opts && opts.first) && (S.stats.cut >= 14 && S.stats.gold === 0 ? !sim.fish.some(g => g.gold) : rand() < D.goldChance(S)),      // everyone meets the first one early
        len: tier.len * lerp(0.94, 1.06, rand()), x, z, h: heading, state: 'frozen',
        cut: 0, cutIdle: 0, line: -1, spawn: 0, locked: weight > D.winchCap(S),
        headX: 0, sliceP: 0, steaks: 0, emitted: 0, trophy: !!(opts && opts.trophy), seed: rand(), born: sim.t,
      };
      f.hw = f.len * 0.13;                       // half-width (z) used for reach tests
      sim.fish.push(f);
      emit('spawnFish', { fish: f });
      if (f.gold && sim.t > 5) emit('goldSeen', { fish: f });
      return f;
    }
    function fishHead(f) { return [f.x + Math.cos(f.h) * f.len / 2, f.z + Math.sin(f.h) * f.len / 2]; }
    function setHead(f, hx, hz) { f.x = hx - Math.cos(f.h) * f.len / 2; f.z = hz - Math.sin(f.h) * f.len / 2; }
    function distToFish(f, px, pz) {
      const dx = px - f.x, dz = pz - f.z;
      const c = Math.cos(f.h), s = Math.sin(f.h);
      const u = dx * c + dz * s, v = -dx * s + dz * c;
      const a = Math.max(Math.abs(u) - f.len * 0.46, 0), b = Math.max(Math.abs(v) - f.hw, 0);
      return Math.hypot(a, b);
    }
    function frozenCount() { let n = 0; for (const f of sim.fish) if (f.state === 'frozen' && !f.trophy) n++; return n; }
    function targetFish() { return Math.min(12, 6 + (S.lines - 1) * 2); }
    /** Nothing else is lying in the way and nobody stands there. */
    function roomAt(x, z, len) {
      for (const g of sim.fish) {
        if (g.state === 'belt' || g.state === 'slicing') continue;
        if (Math.hypot(g.x - x, g.z - z) < (g.len + len) * 0.45 + 1.2) return false;
      }
      return sim.helpers.every(hp => Math.hypot(hp.x - x, hp.z - z) > len * 0.5 + 0.6) && Math.hypot(sim.player.x - x, sim.player.z - z) > len * 0.5 + 0.6;
    }
    function findSpot(len, nearLine, minFromPlayer) {
      for (let i = 0; i < 40; i++) {
        const L = sim.lines[nearLine === undefined ? Math.floor(rand() * sim.lines.length) : nearLine] || sim.lines[0];
        const x = lerp(-31 - len * 0.2, -11.6 - len * 0.5, rand());   // big fish stay clear of the shore
        const z = L.z0 + lerp(-7.5, 10, rand());
        if (z < LAKE.z0 + 3 || z > LAKE.z1 - 3) continue;
        const ph = Math.hypot(x - sim.player.x, z - sim.player.z);
        if (ph < (minFromPlayer || 5)) continue;
        if (roomAt(x, z, len)) return [x, z];
      }
      return null;
    }
    function spawnRegular(first) {
      const tier = first ? TIERS[0] : pickTier();
      const len = tier.len;
      const spot = first || findSpot(len);
      if (!spot) return null;
      const f = makeFish(tier, spot[0], spot[1], rand() * TAU, { first });
      if (first) { f.weight = 60; f.len = tier.len * 1.1; f.hw = f.len * 0.13; f.locked = false; }
      return f;
    }
    /** A golden fish on demand: near the player, never one the winch cannot pull. */
    function lureGold() {
      const tier = pickTier();
      let spot = null; for (let i = 0; i < 4 && !spot; i++) spot = findSpot(tier.len, i ? undefined : 0, 5);
      if (!spot) return null;
      const f = makeFish(tier, spot[0], spot[1], rand() * TAU, { gold: true });
      f.weight = Math.min(f.weight, Math.floor(D.winchCap(S))); f.locked = false;
      return f;
    }
    function spawnTrophy() {
      const next = TIERS.find(t => t.minWinch > S.levels.winch + 0 && WINCH_CAP[S.levels.winch] < t.max);
      if (!next) return null;
      if (sim.fish.some(f => f.trophy)) return null;
      let spot = null;
      for (let i = 0; i < 12 && !spot; i++) { const x = lerp(-36, -30, rand()), z = sim.lines[0].z0 + lerp(-6, 5, rand()); if (roomAt(x, z, next.len)) spot = [x, z]; }
      if (!spot) return null;                          // the lake is full there: try again in a few seconds
      const f = makeFish(next, spot[0], spot[1], rand() * TAU, { trophy: true });
      f.locked = true;
      return f;
    }
    // The lake is saved with everything in it, so a catch on its way, or a golden fish still in the ice, is there again next time.
    const PLACE = { frozen: 0, free: 1, claimed: 1, hauling: 1, belt: 2, slicing: 2 };
    const packFish = f => [TIERS.findIndex(t => t.id === f.tier), f.weight, (f.gold ? 1 : 0) + (f.trophy ? 2 : 0), +f.x.toFixed(2), +f.z.toFixed(2), +f.h.toFixed(3), +f.len.toFixed(3),
      PLACE[f.state], Math.max(0, f.line), +f.headX.toFixed(3), +(f.state === 'slicing' ? f.sliceP : f.cut).toFixed(3), f.emitted];
    function unpackFish(a) {
      const t = TIERS[a[0]], len = clamp(a[6], t.len * 0.9, t.len * 1.12), L = sim.lines[a[8]], onBelt = a[7] === 2;
      if (onBelt && !L) return;
      const f = { id: sim.nextId++, tier: t.id, name: WATERS[waterOf(S)].fish[a[0]], weight: clamp(Math.round(a[1]), 5, t.max * 1.2), gold: !!(a[2] & 1), trophy: !!(a[2] & 2), len, hw: len * 0.13,
        x: clamp(a[3], LAKE.x0, X.slicer1), z: clamp(a[4], LAKE.z0, LAKE.z1), h: a[5] % TAU, state: ['frozen', 'free', 'belt'][a[7]] || 'frozen', cut: 0, cutIdle: 0, line: onBelt ? L.k : -1, spawn: 0, locked: false,
        headX: 0, sliceP: 0, steaks: 0, emitted: 0, seed: rand(), born: -9 };
      f.locked = f.weight > D.winchCap(S);
      if (f.state === 'frozen') f.cut = clamp(a[10], 0, 0.99);
      if (onBelt) {
        f.h = 0; f.headX = clamp(a[9], X.land, X.mouth + len);
        if (a[10] > 0 && !L.slicer.fish) { L.slicer.fish = f; f.state = 'slicing'; f.sliceP = clamp(a[10], 0, 1); f.steaks = D.steaks(f); f.emitted = clamp(Math.floor(a[11]), 0, f.steaks); }
        setHead(f, f.headX, L.z0); L.belt.push(f); L.belt.sort((m, n) => n.headX - m.headX);
      }
      sim.fish.push(f);
    }
    function populate() {
      if (!sim.fish.length) S.lake.forEach(unpackFish);
      if (!sim.fish.length) {
        const f = spawnRegular([-13.4, 3.6]);
        if (f) f.h = Math.PI * 0.1;
        while (frozenCount() < targetFish()) if (!spawnRegular()) break;
      }
    }

    // ---- winch / belts / slicers --------------------------------------------
    function canLand(L) {
      const last = L.belt[L.belt.length - 1];
      return !last || last.headX - last.len >= X.land + 0.7;
    }
    function updateWinch(L, h) {
      const w = L.winch;
      if (w.state === 'idle') {
        let best = null, bd = 1e9;
        for (const f of sim.fish) {
          if (f.state !== 'free') continue;
          const d = Math.hypot(f.x - w.ax, f.z - w.az);
          if (d < bd) { bd = d; best = f; }
        }
        if (best) {
          w.fish = best; best.state = 'claimed'; best.line = L.k; w.state = 'aim'; w.t = 0; w.rope = 0;
          emit('aim', { line: L.k, fish: best });
        }
      } else if (w.state === 'aim') {
        w.t += h;
        if (w.t >= 0.32) { w.state = 'fire'; w.t = 0; emit('harpoon', { line: L.k, fish: w.fish }); }
      } else if (w.state === 'fire') {
        w.t += h; w.rope = clamp(w.t / 0.24, 0, 1);
        if (w.t >= 0.24) { w.state = 'haul'; w.t = 0; w.rope = 1; w.lane = false; w.fish.state = 'hauling'; emit('hooked', { line: L.k, fish: w.fish }); }
      } else if (w.state === 'haul') {
        const f = w.fish;
        let [hx, hz] = fishHead(f);
        // first to the open ice in front of the belt, then straight onto it: the catch never cuts through the winch
        const ahead = X.west - 1.6;
        if (!w.lane && (hx > ahead || Math.hypot(ahead - hx, L.z0 - hz) < 0.4)) w.lane = true;
        const tx = w.lane ? X.land : ahead, tz = L.z0;
        const dx = tx - hx, dz = tz - hz, dist = Math.hypot(dx, dz);
        const blocked = !canLand(L);
        if (w.lane && dist < 0.3 && !blocked) {
          f.state = 'belt'; f.line = L.k; f.headX = hx; L.belt.push(f);
          w.state = 'retract'; w.t = 0; w.fish = null;
          emit('landed', { line: L.k, fish: f });
          logCatch(f);
          return;
        }
        if (!(blocked && w.lane && dist < 1.6)) {
          const desired = Math.atan2(dz, dx);
          const turn = 2.8 * h;
          f.h += clamp(angleDiff(f.h, desired), -turn, turn);
          const v = Math.min(D.haulSpeed(S, f), dist / Math.max(h, 1e-4));
          hx += (dx / (dist || 1)) * v * h; hz += (dz / (dist || 1)) * v * h;
          setHead(f, hx, hz);
          f.towSpeed = v;
        } else f.towSpeed = 0;
      } else if (w.state === 'retract') {
        w.t += h; w.rope = clamp(1 - w.t / 0.3, 0, 1);
        if (w.t >= 0.3) { w.state = 'idle'; w.rope = 0; }
      }
    }
    function updateBelt(L, h) {
      const speed = D.beltSpeed(S);
      for (let i = 0; i < L.belt.length; i++) {
        const f = L.belt[i];
        // settle the heading and lateral position onto the belt
        f.h += clamp(angleDiff(f.h, 0), -4 * h, 4 * h);
        if (f.state === 'slicing') continue;
        const limit = i === 0 ? X.mouth : L.belt[i - 1].headX - L.belt[i - 1].len - 0.55;
        let hx = f.headX;
        const hz = lerp(fishHead(f)[1], L.z0, clamp(6 * h, 0, 1));
        hx = Math.min(limit, hx + speed * h);
        f.headX = hx;
        setHead(f, hx, hz);
        if (i === 0 && !L.slicer.fish && hx >= X.mouth - 0.001 && Math.abs(angleDiff(f.h, 0)) < 0.25) {
          L.slicer.fish = f; f.state = 'slicing'; f.sliceP = 0; f.steaks = D.steaks(f); f.emitted = 0;
          emit('sliceStart', { line: L.k, fish: f });
        }
      }
    }
    const PILE_CAP = 120;
    function updateSlicer(L, h) {
      const sl = L.slicer;
      sl.wake = Math.max(0, sl.wake - h);
      const waiting = L.belt[0] && L.belt[0].headX > X.mouth - 2.5;
      sl.spin = lerp(sl.spin, sl.fish || waiting ? 1 : 0, clamp(3 * h, 0, 1));
      const f = sl.fish;
      if (!f) { sl.jam = false; return; }
      const full = L.pile.count + L.pile.flights.length >= PILE_CAP;
      if (full) { if (!sl.jam) emit('jam', { line: L.k }); sl.jam = true; return; }
      sl.jam = false;
      f.sliceP = Math.min(1, f.sliceP + (D.sliceRate(S) / f.steaks) * h);
      f.headX = X.mouth + f.sliceP * f.len;
      setHead(f, f.headX, L.z0);
      const due = Math.min(f.steaks, Math.floor(f.sliceP * f.steaks + 1e-6));
      while (f.emitted < due) {
        f.emitted++;
        L.pile.flights.push({ t: 0, dur: 0.42 });
        S.stats.steaks++;
        sl.wake = 0.18;
        emit('steak', { line: L.k, fish: f, j: f.emitted, total: f.steaks });
      }
      if (f.sliceP >= 1) {
        sl.fish = null;
        L.belt.splice(L.belt.indexOf(f), 1);
        sim.fish.splice(sim.fish.indexOf(f), 1);
        emit('sliced', { line: L.k, fish: f });
      }
    }
    function updateFlights(L, h) {
      const keep = [];
      for (const fl of L.pile.flights) {
        fl.t += h;
        if (fl.t >= fl.dur) { L.pile.count++; emit('stock', { line: L.k }); } else keep.push(fl);
      }
      L.pile.flights = keep;
      const kc = [];
      for (const fl of L.cash.flights) {
        fl.t += h;
        if (fl.t >= fl.dur) { L.cash.amount += fl.amount; emit('cashLand', { line: L.k, amount: fl.amount }); } else kc.push(fl);
      }
      L.cash.flights = kc;
    }

    // ---- fish book ------------------------------------------------------------
    function logCatch(f) {
      const key = fishKey(waterOf(S), f.tier);
      const e = S.book[key] || (S.book[key] = { n: 0, best: 0, g: 0 }), before = stars(e);
      e.n++; e.best = Math.max(e.best, f.weight);
      if (S.derby) {
        S.derby.pts += (1 + TIERS.findIndex(t => t.id === f.tier)) * (f.gold ? 5 : 1);
        while (S.derby.got < DERBY.length && S.derby.pts >= DERBY[S.derby.got].at) {
          const pearls = DERBY[S.derby.got++].pearls; S.pearls += pearls;
          emit('derby', { step: S.derby.got, of: DERBY.length, pearls });
        }
      }
      if (f.gold) {
        const pay = Math.round(D.steaks(f) * D.price(S) * saleMult(S) * GOLD_PAY * perk(S, 'luck')), base = e.g ? 1 : 3;
        e.g = (e.g || 0) + 1; S.stats.gold++;
        // The hook's share comes in whole pearls: every so many golden pearls add one, never by luck.
        const all = S.stats.gold + 2 * Object.values(S.book).filter(b => b.g).length, more = perk(S, 'luck') - 1 + 1e-9;
        const pearls = base + Math.floor(all * more) - Math.floor((all - base) * more);
        S.cash += pay; S.earned += pay; S.pearls += pearls;
        emit('gold', { fish: f, pay, pearls });
      }
      if (e.n === 1) {
        const pay = Math.round(((TIERS.find(t => t.id === f.tier) || {}).first || 0) * lakePrice(S));
        const pearls = S.prestige ? 1 : 0;             // on the first lake pearls would only confuse
        S.cash += pay; S.earned += pay; S.pearls += pearls;
        emit('species', { fish: f, pay, pearls });
      } else if (stars(e) > before) emit('star', { fish: f, stars: stars(e), bonus: bookBonus(S) });
    }

    // ---- daily tasks and perks ---------------------------------------------------
    function rollTasks(day) {
      const pick = mulberry32(day * 7919 + 17), kinds = [];
      while (kinds.length < 3) { const k = TASKS[Math.floor(pick() * TASKS.length)]; if (!kinds.includes(k)) kinds.push(k); }
      const size = { cut: 30 + 10 * (S.lines + S.helpers), sold: tidy(Math.max(200, 150 * crowdMult(S) * S.lines)), pads: 6, gold: 1, goals: 4 };
      S.tasks = { day, list: kinds.map(k => ({ k, n: size[k], base: goalValue(k), done: false })) };
    }
    function updateTasks() {
      if (sim.today && S.stats.pads >= TASKS_FROM && (!S.tasks || S.tasks.day !== sim.today)) rollTasks(sim.today);
      if (sim.today && S.stats.pads >= TASKS_FROM && (!S.derby || S.derby.week !== weekOf(sim.today))) S.derby = { week: weekOf(sim.today), pts: 0, got: 0 };
      if (!S.tasks) return;
      for (const t of S.tasks.list) {
        if (t.done || goalProgress(t) < t.n) continue;
        t.done = true;
        const all = S.tasks.list.every(x => x.done), pearls = all ? 3 : 1;
        S.pearls += pearls;
        emit('taskDone', { task: t, text: goalText(t), pearls, all });
      }
    }
    /** Spend pearls on the next level of a perk. */
    function buyPerk(k) {
      if (!PERKS[k]) return false;
      const lv = perkLv(S, k), cost = perkCost(lv);
      if (lv >= perkMax(k) || S.pearls < cost) return false;
      S.pearls -= cost; S.perks[k] = lv + 1;
      emit('perk', { perk: k, level: lv + 1 });
      save();
      return true;
    }
    // ---- the shop ----------------------------------------------------------------
    /** Hand over a paid item. `token` is the store's receipt id: the same receipt never pays twice. */
    function grant(id, token) {
      const it = sold(id) && SHOP[id];
      if (!it || (token && S.buys.includes(token))) return false;
      if (token) { S.buys.push(token); S.buys = S.buys.slice(-200); }
      if (it.pearls) { S.pearls += it.pearls; S.bought += it.pearls; }
      if (it.boost) S.boost += it.boost;
      if (it.own) { S.own[it.own] = 1; if (OUTFITS[it.own]) S.wear = it.own; }
      emit('bought', { id }); save();
      return true;
    }
    const skipWorth = () => tidy(Math.max(100, S.income * HELPS.skip.seconds));
    function help(k, seconds) {
      if (k === 'rush') S.boost += seconds;
      else if (k === 'sled') return true;                      // the City unloads it
      else if (k === 'skip') { const pay = skipWorth(); S.cash += pay; S.earned += pay; }
      else if (k === 'lure') { if (!lureGold()) return false; }
      else if (k === 'pearls') S.pearls += HELPS.pearls.give;
      else if (k === 'spoils') { const p = sim.spoils; if (!p) return false; sim.spoils = null; S.cash += p.cash; S.earned += p.cash; S.pearls += p.pearls; }
      else if (k === 'away') { const pay = sim.offlineGain; if (!pay) return false; sim.offlineGain = 0; S.cash += pay; S.earned += pay; }
      return true;
    }
    function buyHelp(k) {
      const h = HELPS[k];
      if (!h || !h.cost || S.pearls < h.cost || !help(k, h.boost)) return false;
      S.pearls -= h.cost; emit('help', { help: k }); save();
      return true;
    }
    /** How many videos of this kind are left today. */
    function videosLeft(k) {
      if (S.videos.day !== (sim.today || 0)) S.videos = { day: sim.today || 0, n: {} };
      return (k === 'away' && !sim.offlineGain) || (k === 'spoils' && !sim.spoils) ? 0 : HELPS[k].day ? Math.max(0, HELPS[k].day - (S.videos.n[k] || 0)) : 0;
    }
    /** The player watched a video to the end. */
    function videoDone(k) {
      if (videosLeft(k) < 1 || !help(k, HELPS[k].video)) return false;
      S.videos.n[k] = (S.videos.n[k] || 0) + 1; emit('help', { help: k, video: true }); save();
      return true;
    }
    /** A pet: pearls once, then it can be called or sent home for free. */
    function callPet(k) {
      if (!Object.keys(PETS).includes(k)) return false;
      if (!S.pets[k]) { if (S.pearls < PETS[k].cost) return false; S.pearls -= PETS[k].cost; S.pets[k] = 1; S.pet = k; } else S.pet = S.pet === k ? '' : k;
      emit('pet', { pet: S.pet }); save();
      return true;
    }
    // ---- the City and the Icefield --------------------------------------------------
    /** `n` City quests are finished: the new ones pay pearls and raise the steak price for good. */
    function townGrew(n) {
      n = clamp(Math.floor(n) || 0, 0, TOWN_QUESTS);
      if (n <= S.town) return null;
      const more = n - S.town, pearls = more * TOWN_PEARLS;
      S.town = n; S.pearls += pearls; save();
      return { more, pearls, bonus: townBonus(S) };
    }
    /** What the next battle pays, and the pay itself once it is won. */
    const battlePay = () => ({ cash: tidy(Math.max(150, S.income * BATTLE.seconds)), pearls: isBoss(S.wins + 1) ? BATTLE.boss : BATTLE.pearls });
    function battleWon() {
      const pay = battlePay();
      S.wins++; S.cash += pay.cash; S.earned += pay.cash; S.pearls += pay.pearls; sim.spoils = pay; save();
      return pay;
    }
    function buyOutfit(k) {
      const o = OUTFITS[k];
      if (!o) return false;
      if (!outfits(S).includes(k)) { if (!o.cost || S.pearls < o.cost) return false; S.pearls -= o.cost; S.own[k] = 1; }
      S.wear = k; emit('wear', { outfit: k }); save();
      return true;
    }
    const canBuyPerk = () => Object.keys(PERKS).some(k => perkLv(S, k) < perkMax(k) && S.pearls >= perkCost(perkLv(S, k)));

    // ---- goals ------------------------------------------------------------------
    function goalValue(k) {
      if (k === 'lines') return S.lines;
      if (k === 'helpers') return S.helpers;
      if (k === 'lakes') return S.prestige + S.road / LAKE_ROAD.length;
      if (k === 'earn') return S.earned;
      if (k === 'weigh') return Object.values(S.book).reduce((m, e) => Math.max(m, e.best), 0);
      return S.stats[k];
    }
    function makeGoal(i) {
      if (i < GOALS.length) return Object.assign({ i, base: 0 }, GOALS[i]);
      const k = ['cut', 'sold', 'earn', 'pads'][(i - GOALS.length) % 4];
      const n = k === 'cut' ? 10 + 4 * (S.lines + S.helpers) : k === 'sold' ? tidy(40 * crowdMult(S) * S.lines) : k === 'earn' ? tidy(Math.max(200, S.income * 75)) : 3;
      return { i, k, n, base: goalValue(k), pay: tidy(Math.max(50, S.income * 30)) };
    }
    const goalPay = g => Math.round(g.pay * perk(S, 'fame'));
    const goalProgress = g => clamp(goalValue(g.k) - g.base, 0, g.n);
    function updateGoal(h) {
      if (!S.goal) {                                  // a new game, or a save from before goals: skip what is already done
        let i = 0; while (i < GOALS.length && goalValue(GOALS[i].k) >= GOALS[i].n) i++;
        S.goal = makeGoal(i);
      }
      sim.goalRest = Math.max(0, (sim.goalRest || 0) - h);
      if (sim.goalRest > 0 || goalProgress(S.goal) < S.goal.n) return;
      const g = S.goal, pay = goalPay(g);
      S.cash += pay; S.earned += pay; S.stats.goals++;
      S.goal = makeGoal(g.i + 1);
      sim.goalRest = 1.6;                             // let the player enjoy it before the next one can finish
      emit('goalDone', { goal: Object.assign({ text: goalText(g) }, g, { pay }) });
    }

    // ---- customers ----------------------------------------------------------
    const COLS = [0, -1, 1, -2, 2];              // a wide crowd: five abreast, the front row is served together
    const NC = COLS.length;
    function slotPos(L, i) {
      const row = Math.floor(i / NC), col = COLS[i % NC];
      return [X.queue + row * 0.95, L.z0 + col * 0.86];
    }
    const QUEUE_CAP = 25;
    function spawnCustomer(L) {
      const i = L.queue.length;
      const [sx, sz] = slotPos(L, i);
      const need = Math.max(1, Math.round([1, 1, 2, 2, 3][Math.floor(rand() * 5)] * crowdMult(S)));
      const c = { id: sim.nextId++, line: L.k, x: X.spawn + rand() * 1.5, z: sz, vx: 0, vz: 0, heading: Math.PI,
        state: 'queue', need, got: 0, take: 0, tint: rand(), side: 0, path: null, bubble: 0, born: sim.t, seed: rand() };
      L.queue.push(c);
      sim.customers.push(c);
      emit('customer', { customer: c });
      return c;
    }
    function moveToward(c, tx, tz, speed, h) {
      const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
      if (d < 1e-4) { c.vx = c.vz = 0; return true; }
      const step = Math.min(d, speed * h);
      c.x += (dx / d) * step; c.z += (dz / d) * step;
      c.vx = (dx / d) * speed; c.vz = (dz / d) * speed;
      c.heading = Math.atan2(dz, dx);
      return d - step < 0.04;
    }
    function updateCustomers(L, h) {
      L.nextArrival -= h;
      if (L.nextArrival <= 0) {
        L.nextArrival = lerp(0.35, 0.9, rand());
        if (L.queue.length < QUEUE_CAP) spawnCustomer(L);
      }
      for (let i = 0; i < L.queue.length; i++) {
        const c = L.queue[i];
        const [sx, sz] = slotPos(L, i);
        const arrived = moveToward(c, sx, sz, 3.6, h);
        c.slot = i;
        c.vx = arrived ? 0 : c.vx; c.vz = arrived ? 0 : c.vz;
        if (arrived) c.heading = Math.PI;
        c.bubble = i < NC ? 1 : 0;
        if (i < NC && arrived) {
          c.take -= h;
          if (c.got < c.need && c.take <= 0 && L.pile.count > 0) {
            c.take = 0.2 / Math.min(3, Math.sqrt(crowdMult(S)));
            L.pile.count--; c.got++;
            const exact = D.price(S) * saleMult(S) + (sim.cents || 0), price = Math.floor(exact);
            sim.cents = exact - price; S.stats.sold++;
            L.cash.flights.push({ t: 0, dur: 0.5, amount: price, fx: c.x, fz: c.z });
            emit('take', { line: L.k, customer: c });
            emit('pay', { line: L.k, customer: c, amount: price });
          }
          if (c.got >= c.need) {
            c.state = 'leaving'; S.stats.served++;
            const col = COLS[i % NC], side = col < 0 ? -1 : col > 0 ? 1 : (rand() < 0.5 ? -1 : 1);
            c.path = [[c.x, L.z0 + side * 3.2], [X.spawn + 4, L.z0 + side * 3.2]];
            emit('served', { line: L.k, customer: c });
            L.queue.splice(i, 1); i--;
          }
        }
      }
      // light separation so a crowd never overlaps
      const all = sim.customers;
      for (let i = 0; i < all.length; i++) {
        const a = all[i];
        if (a.line !== L.k) continue;
        for (let j = i + 1; j < all.length; j++) {
          const b = all[j];
          if (b.line !== L.k) continue;
          const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
          if (d2 > 0.0001 && d2 < 0.5) {
            const d = Math.sqrt(d2), push = (0.707 - d) * 0.5 * clamp(10 * h, 0, 1);
            a.x -= dx / d * push; a.z -= dz / d * push; b.x += dx / d * push; b.z += dz / d * push;
          }
        }
      }
    }
    function updateLeavers(h) {
      for (let i = sim.customers.length - 1; i >= 0; i--) {
        const c = sim.customers[i];
        if (c.state !== 'leaving') continue;
        if (!c.path.length) { sim.customers.splice(i, 1); emit('customerGone', { customer: c }); continue; }
        if (moveToward(c, c.path[0][0], c.path[0][1], 3.9, h)) c.path.shift();
      }
    }

    // ---- player ---------------------------------------------------------------
    // If the player ever ends up inside a solid (e.g. a plot opens under their feet), step out to the nearest free spot.
    function unstick(p) {
      for (let r = 0.5; r <= 4; r += 0.5) for (let a = 0; a < 16; a++) {
        const x = p.x + Math.cos(a / 16 * TAU) * r, z = p.z + Math.sin(a / 16 * TAU) * r;
        if (!hitsBox(x, z, PLAYER_R)) { p.x = x; p.z = z; p.vx = p.vz = 0; return; }
      }
    }
    function movePlayer(h, move) {
      const p = sim.player;
      let mx = move ? move.x : 0, mz = move ? move.z : 0;
      const m = Math.hypot(mx, mz);
      if (m > 1) { mx /= m; mz /= m; }
      if (hitsBox(p.x, p.z, PLAYER_R * 0.8)) unstick(p);
      const sp = D.walkSpeed(S);
      p.vx += (mx * sp - p.vx) * clamp(14 * h, 0, 1);
      p.vz += (mz * sp - p.vz) * clamp(14 * h, 0, 1);
      let nx = p.x + p.vx * h, nz = p.z + p.vz * h;
      // running into the edge of a winch or an oven post slides the player round it instead of stopping dead
      const round = (ax, az) => { for (const side of [1, -1]) if (!hitsBox(p.x + ax * 0.15 + az * side * 0.6, p.z + az * 0.15 + ax * side * 0.6, PLAYER_R)) return side * sp * h * 0.7; return 0; };
      if (hitsBox(nx, p.z, PLAYER_R)) { nx = p.x; p.vx = 0; if (Math.abs(mx) > 2 * Math.abs(mz)) nz += Math.sign(mx) * round(Math.sign(mx), 0); }
      if (hitsBox(nx, nz, PLAYER_R)) { nz = p.z; p.vz = 0; if (Math.abs(mz) > 2 * Math.abs(mx) && !hitsBox(nx, nz, PLAYER_R)) nx += Math.sign(mz) * round(0, Math.sign(mz)); }
      if (hitsBox(nx, nz, PLAYER_R)) { nx = p.x; nz = p.z; }
      p.x = nx; p.z = nz;
      p.speed = Math.hypot(p.vx, p.vz);
      if (p.speed > 0.35) p.heading = Math.atan2(p.vz, p.vx);
    }

    // ---- cutting (the player and the hired cutters share these rules) -------
    function nearestInReach(px, pz, reach, skipId) {
      let best = null, bd = reach;
      for (const f of sim.fish) {
        if (f.state !== 'frozen' || f.id === skipId) continue;
        const d = distToFish(f, px, pz);
        if (d < bd) { bd = d; best = f; }
      }
      return best;
    }
    function freeWaiting() {
      let n = 0;
      for (const f of sim.fish) if (f.state === 'free' || f.state === 'claimed') n++;
      return n;
    }
    function sawFish(f, h, rate) {
      f.cut = Math.min(1, f.cut + h * rate / D.cutTime(S, f));
      f.cutIdle = 0;
      if (f.cut >= 1) {
        f.state = 'free'; f.cutDoneAt = sim.t; S.stats.cut++;
        emit('freed', { fish: f });
        return true;
      }
      return false;
    }
    function updateCutting(h) {
      const p = sim.player;
      const f = nearestInReach(p.x, p.z, 1.5);
      let sawing = false;
      if (f) {
        f.locked = f.weight > D.winchCap(S);
        const busy = freeWaiting() >= sim.lines.length * 2;
        if (f.locked) { if (sim.t - (f.lockedNote || -9) > 2.5) { f.lockedNote = sim.t; emit('tooHeavy', { fish: f }); } }
        else if (busy) { if (sim.t - (f.busyNote || -9) > 2.5) { f.busyNote = sim.t; emit('lineBusy', { fish: f }); } }
        else {
          sawing = true;
          if (p.cutId !== f.id) { p.cutId = f.id; emit('cutStart', { fish: f }); }
          f.hand = true;
          sawFish(f, h, 1);
        }
      }
      if (!sawing && p.cutId) { emit('cutStop', { id: p.cutId }); p.cutId = 0; }
      p.sawing = sawing;
      for (const g of sim.fish) {
        if (g.state !== 'frozen' || g.cut <= 0) continue;
        if (sawing && g.id === p.cutId) continue;
        if (g.workedBy) continue;
        g.cutIdle += h;
        if (g.cutIdle > 1.8) g.cut = Math.max(0, g.cut - 0.3 * h);
      }
    }
    function updateHelpers(h) {
      while (sim.helpers.length < S.helpers) {
        sim.helpers.push({ id: sim.nextId++, x: -12.5 - sim.helpers.length * 1.5, z: 4.5 - sim.helpers.length * 3.2,
          vx: 0, vz: 0, heading: Math.PI, state: 'idle', target: 0, sawing: false });
      }
      for (const g of sim.fish) { g.workedBy = 0; g.buzz = false; }
      for (const hp of sim.helpers) {
        let f = sim.fish.find(x => x.id === hp.target && x.state === 'frozen');
        if (!f) {
          hp.target = 0; hp.sawing = false;
          let bd = 1e9;
          for (const g of sim.fish) {
            if (g.state !== 'frozen' || g.locked || g.workedBy) continue;
            if (sim.helpers.some(o => o !== hp && o.target === g.id)) continue;
            const d = Math.hypot(g.x - hp.x, g.z - hp.z) + (g.id === sim.player.cutId ? 50 : 0);
            if (d < bd) { bd = d; f = g; }
          }
          if (f) hp.target = f.id;
        }
        if (!f) { hp.vx *= 0.8; hp.vz *= 0.8; continue; }
        f.workedBy = hp.id;
        const d = distToFish(f, hp.x, hp.z);
        if (d > 1.0) {
          // walk toward the fish's near flank
          const dx = f.x - hp.x, dz = f.z - hp.z, dd = Math.hypot(dx, dz) || 1;
          const sp = 4.4 * Math.sqrt(D.crew(S));
          hp.vx = dx / dd * sp; hp.vz = dz / dd * sp;
          hp.x += hp.vx * h; hp.z += hp.vz * h;
          hp.heading = Math.atan2(dz, dx); hp.sawing = false;
        } else {
          hp.vx = hp.vz = 0; hp.heading = Math.atan2(f.z - hp.z, f.x - hp.x);
          hp.sawing = f.buzz = freeWaiting() < sim.lines.length * 2;           // with every line full they rest the saw and wait
          if (hp.sawing && sawFish(f, h, 0.7 * D.crew(S))) { hp.sawing = f.buzz = false; hp.target = 0; }
        }
      }
      for (const a of sim.helpers) for (const b of [...sim.helpers, sim.player]) {      // nobody walks through anybody
        const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz);
        if (a === b || d >= 0.9 || d < 1e-3) continue;
        const push = (0.9 - d) * clamp(8 * h, 0, 1); a.x += dx / d * push; a.z += dz / d * push;
      }
    }

    // ---- cash + pads ------------------------------------------------------------
    function cashRect(L) { return { x0: X.cash - 1.3, x1: X.cash + 1.3, z0: L.z0 + Z.cash - 1.15, z1: L.z0 + Z.cash + 1.15 }; }
    function distToRect(r, x, z) { return Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)); }
    function updateCash(L, h) {
      const c = L.cash;
      if (c.amount <= 0) { c.acc = 0; return; }
      const reach = distToRect(cashRect(L), sim.player.x, sim.player.z);
      if (reach > D.magnet(S)) return;
      c.acc += Math.max(24, c.amount * 3) * h;
      const take = Math.min(c.amount, Math.floor(c.acc));
      if (take > 0) {
        c.acc -= take; c.amount -= take;
        S.cash += take; S.earned += take; sim.incomeAcc += take;
        emit('collect', { line: L.k, amount: take });
      }
    }
    function updatePads(h) {
      const p = sim.player;
      for (const pad of sim.pads) {
        const inside = Math.abs(p.x - pad.x) <= pad.w / 2 + 0.1 && Math.abs(p.z - pad.z) <= pad.w / 2 + 0.1;
        pad.active = inside && pad.armed;
        if (!inside) { pad.acc = 0; pad.dwell = 0; pad.armed = true; continue; }
        if (!pad.armed) {                              // just bought: walk on, or stay a moment to buy the next level too, once it is affordable
          pad.rest = sim.player.speed < 0.3 ? (pad.rest || 0) + h : 0;
          if (pad.rest > (pad.type === 'lake' ? 1.6 : 0.8) && S.cash >= pad.cost - pad.paid) pad.armed = true;
          continue;
        }
        // money only leaves the wallet once the player stops on the pad, never while running across it
        if (sim.player.speed < 2.6) pad.dwell += h;
        if (pad.dwell < (pad.last ? 0.8 : 0.2)) continue;
        const remaining = pad.cost - pad.paid;
        if (remaining <= 0) continue;
        // the lake pad takes the whole price at once or nothing: it lies on the way to the till and must not eat savings
        if (S.cash <= 0 || (pad.type === 'lake' && S.cash < remaining && !pad.filling)) {
          pad.broke = (pad.broke || 0) + h;
          if (pad.broke > 0.45 && sim.t - (pad.brokeNote || -9) > 3) { pad.brokeNote = sim.t; emit('padBroke', { pad }); }
          continue;
        }
        pad.broke = 0; pad.filling = true;
        // leaving for a new lake is a big decision: the last stage fills over ~4 s so nobody leaves by accident
        pad.acc += (pad.last ? pad.cost * 0.25 : Math.max(20, pad.cost * 1.1)) * h;
        const take = Math.min(remaining, S.cash, Math.floor(pad.acc));
        if (take > 0) {
          pad.acc -= take; pad.paid += take; S.cash -= take; S.stats.spent += take;
          emit('padPay', { pad, amount: take });
        }
        if (pad.paid >= pad.cost) { completePad(pad); break; }
      }
    }
    function completePad(pad) {
      S.stats.pads++;
      const t = pad.type;
      if (S.paid) delete S.paid[t];                    // what was in this pad is spent, the next level starts empty
      if (t === 'lake' && !pad.last) {
        S.road++; S.pearls++;
        emit('road', { stage: S.road, of: LAKE_ROAD.length, name: nextLake(S) });
      } else if (t === 'lake') {
        // Prestige: move to a fresh, richer lake. The yard starts over; steaks sell for twice as much per lake. Boots, magnet, goals and the fish book stay.
        S.prestige++;
        const own = { boots: S.levels.boots, magnet: S.levels.magnet };                 // what the player wears comes along
        const keep = { prestige: S.prestige, stats: S.stats, savedAt: S.savedAt, goal: S.goal, book: S.book, gift: S.gift, perks: S.perks, tasks: S.tasks, pearls: S.pearls + LAKE_PEARLS,
          own: S.own, wear: S.wear, boost: S.boost, bought: S.bought, buys: S.buys, videos: S.videos, derby: S.derby, pets: S.pets, pet: S.pet, town: S.town, wins: S.wins };
        Object.assign(S, freshState(), keep, { starter: true, carry: [] });
        Object.assign(S.levels, own);
        for (const k of ['winch', 'slicer', 'saw']) S.levels[k] += perkLv(S, 'start');
        // an "earn" goal was sized for the old, full yard: swap it for the next one, same reward
        if (S.goal && S.goal.k === 'earn') S.goal = Object.assign(makeGoal(S.goal.i + 1), { pay: S.goal.pay });
        // the new lake starts with a single line (the page reloads to rebuild the 3D world)
        sim.lines.length = 0; sim.customers.length = 0; sim.helpers.length = 0;
        sim.fish = sim.fish.filter(f => f.state === 'frozen');
        sim.pads = [];
        rebuildLines();
        sim.lines[0].pile.count = 5; S.starter = false; sim.moving = true;
        sim.events = sim.events.filter(e => !(e.line > 0));        // the other lines are gone: nothing more to tell about them
        emit('padDone', { pad, level: pad.level });
        emit('prestige', { level: S.prestige });
        save();
        return;
      }
      if (t === 'lake') { /* one stage closer */ }
      else if (t === 'helper') S.helpers++;
      else if (t === 'line') { S.lines++; rebuildLines(); }
      else S.levels[t]++;
      for (const f of sim.fish) f.locked = f.weight > D.winchCap(S);
      emit('padDone', { pad, level: pad.level });
      if (t === 'line') emit('lineBuilt', { k: S.lines - 1 });
      sim.pads = sim.pads.filter(x => x !== pad);
      refreshPads();
      save();
    }

    // ---- objective pointer (tutorial arrow) --------------------------------------
    function objective() {
      let afford = null;
      for (const pad of sim.pads) if (S.cash >= pad.cost - pad.paid && S.cash > 0 && (!afford || pad.cost < afford.cost)) afford = pad;
      if (afford) return { type: 'pad', x: afford.x, z: afford.z, pad: afford, text: afford.type === 'lake' ? afford.last ? `Move on to ${nextLake(S)}: new fish, steaks sell for double!` : `Pay for the next stage of the road to ${nextLake(S)}!` : 'Step on the pad to upgrade!' };
      // the pile that pays best for the walk; it stays the target until it is picked up, so the arrow does not jump about
      let bestCash = null, best = 0;
      for (const L of sim.lines) {
        const worth = L.cash.amount / (8 + Math.hypot(X.cash - sim.player.x, L.z0 + Z.cash - sim.player.z)) * (sim.cashGoal === L.k ? 3 : 1);
        if (L.cash.amount >= 4 && worth > best) { bestCash = L; best = worth; }
      }
      sim.cashGoal = bestCash ? bestCash.k : -1;
      if (bestCash) return { type: 'cash', x: X.cash, z: bestCash.z0 + Z.cash, text: 'Collect the cash!' };
      const p = sim.player;
      let bf = null, bd = 1e9;
      for (const f of sim.fish) {
        if (f.state !== 'frozen' || f.locked) continue;
        const d = Math.hypot(f.x - p.x, f.z - p.z) - (f.gold ? 100 : 0);
        if (d < bd) { bd = d; bf = f; }
      }
      if (bf && freeWaiting() < sim.lines.length * 2) return { type: 'fish', x: bf.x, z: bf.z, fish: bf, text: bf.gold ? 'A golden fish! Cut it free!' : 'Cut a frozen fish!' };
      return { type: 'none', text: '' };
    }

    // ---- save / offline -------------------------------------------------------------
    function save() {
      if (!storage || sim.erased) return;                       // never resurrect a reset game
      S.savedAt = sim.leftAt || Date.now();                     // in the City or the battle the lake is still waiting to be paid for the time away
      // what is waiting on the serving plates and cash pads survives a reload too
      S.carry = sim.lines.map(L => ({ pile: L.pile.count + L.pile.flights.length, cash: L.cash.amount + L.cash.flights.reduce((n, fl) => n + fl.amount, 0) }));
      S.lake = sim.moving ? [] : sim.fish.map(packFish);
      S.paid = {}; for (const p of sim.pads) if (p.paid > 0) S.paid[p.type] = p.paid;
      try { storage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (_) { /* quota */ }
    }
    function applyOffline(seconds) {
      const away = clamp(seconds, 0, AWAY_MAX);
      if (away < 30 || S.income <= 0.05) return 0;
      const gain = Math.floor(S.income * awaySeconds(away) * perk(S, 'night'));
      if (gain > 0) { S.cash += gain; S.earned += gain; sim.offlineGain = gain; emit('offline', { amount: gain, seconds: away }); }
      return gain;
    }
    /** What the daily gift is worth on visit day `n` (2 = the first time the player comes back). */
    function giftWorth(n) { return tidy(Math.max(50 * n, S.income * 60 * (1 + Math.min(n, 7))) * perk(S, 'fame')); }
    /** Call with the local calendar day number. Returns {n, amount} once per new day, else null.
     *  Days may be skipped without losing the count. */
    function dailyGift(day) {
      const g = S.gift;
      sim.today = day;
      if (g.day > day + 1) g.day = day;               // the phone's clock was once set ahead
      if (!(day > g.day)) return null;
      const first = g.day === 0 && S.stats.pads === 0;
      g.day = day; g.n++;
      if (first) { save(); return null; }              // the very first launch: the gift starts tomorrow
      if (g.n < 2) g.n = 2;
      const amount = giftWorth(g.n);
      S.cash += amount; S.earned += amount;
      save();
      return { n: g.n, amount };
    }

    // ---- main step ---------------------------------------------------------------------
    function tick(h, move) {
      sim.t += h; S.stats.playTime += h;
      if (S.boost > 0) { S.boost = Math.max(0, S.boost - h); if (!S.boost) emit('boostOver'); }
      movePlayer(h, move);
      updateHelpers(h);
      updateCutting(h);
      for (const L of sim.lines) {
        updateWinch(L, h); updateBelt(L, h); updateSlicer(L, h); updateFlights(L, h);
        updateCustomers(L, h); updateCash(L, h);
      }
      updateLeavers(h);
      updatePads(h);
      updateGoal(h);
      updateTasks();
      // keep the lake stocked (a new catch freezes in a couple of seconds after one is freed)
      sim.spawnTimer -= h;
      if (sim.spawnTimer <= 0) {
        sim.spawnTimer = 1.2;
        if (frozenCount() < targetFish()) spawnRegular();
      }
      sim.trophyTimer -= h;
      if (sim.trophyTimer <= 0) { sim.trophyTimer = 8; spawnTrophy(); }
      // reveal new pads as the economy grows
      sim.padCheck = (sim.padCheck || 0) - h;
      if (sim.padCheck <= 0) { sim.padCheck = 0.5; refreshPads(); }
      // income estimate (cash earned per second, smoothed) for offline progress
      sim.incomeClock += h;
      if (sim.incomeClock >= 5) {
        const rate = sim.incomeAcc / sim.incomeClock;
        S.income = S.income === 0 ? rate : lerp(S.income, rate, 0.15);
        sim.incomeAcc = 0; sim.incomeClock = 0;
      }
      sim.idle = (p => p.speed < 0.3 && !p.sawing)(sim.player) ? sim.idle + h : 0;
      sim.autosave += h;
      if (sim.autosave >= 6) { sim.autosave = 0; save(); }
    }
    function update(dt, move) {
      dt = clamp(Number(dt) || 0, 0, 0.5);
      const n = Math.max(1, Math.ceil(dt / (1 / 30)));
      const h = dt / n;
      for (let i = 0; i < n; i++) tick(h, move);
    }

    // seed the world
    rebuildLines();
    sim.lines.forEach((L, i) => {
      const c = S.carry && S.carry[i];
      if (c) { L.pile.count = c.pile; L.cash.amount = c.cash; }
    });
    if (S.starter) {
      S.starter = false;
      sim.lines[0].pile.count = 5;
      sim.lines[0].cash.amount = 0;
    }
    populate();
    if (S.stats.sold) for (const L of sim.lines) for (let i = 0; i < 10; i++) { const c = spawnCustomer(L); [c.x, c.z] = slotPos(L, i); }      // back at a running yard: the queue is there already
    spawnTrophy();
    sim.refreshPads = refreshPads;

    Object.assign(sim, {
      update, objective, save, applyOffline, dailyGift, giftWorth, goalProgress, goalPay, buyPerk, canBuyPerk, callPet, townGrew, battlePay, battleWon, grant, buyHelp, videosLeft, videoDone, buyOutfit, skipWorth, padCost, cashRect, distToFish, fishHead,
      drainEvents() { const e = sim.events; sim.events = []; return e; },
      /** Erase the saved game for good: later save() calls (pagehide, autosave) become no-ops. */
      reset() {
        sim.erased = true;
        if (storage) {
          // what was paid for with real money outlives a reset
          const own = {}; for (const it of Object.values(SHOP)) if (it.own && S.own[it.own]) own[it.own] = 1;
          const paid = Object.assign(freshState(), { own, pearls: Math.min(S.pearls, S.bought), buys: S.buys, boost: S.bought ? S.boost : 0 }); paid.bought = paid.pearls;
          try { if (S.buys.length || Object.keys(own).length) storage.setItem(SAVE_KEY, JSON.stringify(paid)); else if (storage.removeItem) storage.removeItem(SAVE_KEY); else storage.setItem(SAVE_KEY, ''); } catch (_) { /* ignore */ }
        }
      },
      derived: D, cap: { pile: PILE_CAP, queue: QUEUE_CAP },
    });
    return sim;
  }

  return {
    WATERS, waterOf, fishKey, TASKS_FROM, LAKE_PEARLS, allFish, PERKS, PERK_MAX, perkMax, SHOP, sold, HELPS, OUTFITS, OUTFIT_BONUS, outfits, outfitBonus, PETS, PET_BONUS, petBonus, TOWN_QUESTS, TOWN_BONUS, TOWN_PEARLS, townBonus, isBoss, spring, pearlsToSpend, DERBY, weekOf, perkLv, perkCost, perkText, saleMult,
    create, SAVE_KEY, lakeCost, lakeStage, LAKE_ROAD, nextLake, LAKE_BONUS, GOALS, goalText, STAR_AT, STAR_BONUS, stars, bookStars, bookBonus, awaySeconds, AWAY_MAX, X, Z, LINE_DZ, MAX_LINES, LAKE, TIERS, UPGRADES, PRICE, WINCH_CAP, PAD_SLOT, PLAYER_R,
    lineZ, angleDiff, mulberry32, sanitize, freshState, derived: D,
    __test: { sanitize, freshState },
  };
});
