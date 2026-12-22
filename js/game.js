'use strict';
/* =====================================================================
   EMBERHOLD — an original winter-survival city builder.
   Keep the Furnace burning. Melt the snow. Survive the white.
   ===================================================================== */
(() => {

// ================= CONFIG =================
const GRID = 15;                       // 15x15 tile map
const TILE = 48;                       // px per tile on canvas
const CENTER = (GRID - 1) / 2;         // furnace sits here
const DAY_LEN = 100;                   // seconds per full day/night cycle
const SAVE_KEY = 'emberhold-save-v1';
const MAX_LVL = 4;                     // regular buildings

const BUILDINGS = {
  tent:     { name:'Tent',         icon:'⛺', cost:{wood:20}, desc:'+4 shelter capacity per level. Survivors need homes.' },
  sawmill:  { name:'Sawmill',      icon:'🪓', cost:{wood:30}, slots:3, prod:{wood:0.50}, desc:'Workers cut timber from the frozen treeline.' },
  coalmine: { name:'Coal Mine',    icon:'⛏️', cost:{wood:25}, slots:3, prod:{coal:0.40}, desc:'Dig coal to feed the ever-hungry Furnace.' },
  hunter:   { name:"Hunter's Hut", icon:'🏹', cost:{wood:25}, slots:3, prod:{food:0.35}, desc:'Hunt and trap to keep everyone fed.' },
  fishery:  { name:'Fishery',      icon:'🎣', cost:{wood:40, food:10}, slots:2, prod:{food:0.22}, desc:'Workers jig fish through the ice. Click in and Cast Line to play the ice-fishing minigame — rare trophy catches await!' },
  clinic:   { name:'Clinic',       icon:'🏥', cost:{wood:40}, slots:2, desc:'Workers here nurse the sick back to health.' },
  steelworks:{ name:'Steelworks',  icon:'🏭', cost:{wood:60, coal:20}, slots:2, prod:{steel:0.12}, reqFurnace:2, desc:'Smelt steel for high-tier upgrades and research. Requires Furnace Lv.2.' },
  workshop: { name:'Workshop',     icon:'🔧', cost:{wood:50, coal:10}, desc:'Unlocks the Research panel.' },
  barracks: { name:'Barracks',     icon:'⚔️', cost:{wood:70, steel:20}, desc:'Train guards to defend Emberhold and clear beast dens.' },
  watchtower:{ name:'Watchtower',  icon:'🗼', cost:{wood:45}, slots:2, defense:3, desc:'Garrison lookouts. +3 defense per worker against Frostfang raids.' },
};

// Expedition missions — send a hero out, collect loot when they return.
const MISSIONS = [
  { id:'scout',  name:'Scout the Treeline', icon:'🌲', dur:60,  loot:{wood:40} },
  { id:'convoy', name:'Abandoned Convoy',   icon:'🛷', dur:90,  loot:{coal:25, food:15} },
  { id:'cache',  name:'Frozen Lake Cache',  icon:'🧊', dur:150, loot:{wood:20, coal:20, food:30} },
];

// Timed events
const EVENTS = {
  golden: { name:'Golden Hour',     icon:'🌟', dur:45, desc:'All production doubled!' },
  aurora: { name:'Aurora Blessing', icon:'🌌', dur:60, desc:'The Furnace burns half as much coal.' },
  crate:  { name:'Supply Drop',     icon:'📦', dur:30, desc:'A crate dropped in town — click it before it sinks!' },
};

const heroTrainCost = () => ({ wood: 20 * S.heroLvl, food: 30 * S.heroLvl });

// Timed research (needs a Workshop). One project at a time.
const TECHS = {
  burners:  { name:'Efficient Burners',   icon:'🔥', cost:{wood:40, coal:20},   dur:45, desc:'Furnace burns 20% less coal.' },
  tools:    { name:'Advanced Tools',      icon:'⚒️', cost:{wood:60, steel:10},  dur:45, desc:'+20% production everywhere.' },
  walls:    { name:'Insulated Walls',     icon:'🧱', cost:{wood:50, steel:5},   dur:45, desc:'Cold & hunger sickness −30%.' },
  medicine: { name:'Field Medicine',      icon:'💊', cost:{food:40, steel:5},   dur:45, desc:'Clinics heal 40% faster.' },
  steeldef: { name:'Steel Reinforcement', icon:'🛡️', cost:{wood:40, steel:15},  dur:45, desc:'+25% defense against raids.' },
};

// Chapter quests — auto-complete, grant rewards, guide progression.
const QUESTS = [
  { id:'q1', name:'Fire Keeper',    desc:'Reach Furnace Lv.2',     check:() => furnaceLevel() >= 2,                               reward:{wood:30} },
  { id:'q2', name:'Full Bellies',   desc:'Stockpile 100 food',     check:() => S.res.food >= 100,                                 reward:{coal:30} },
  { id:'q3', name:'Growing Town',   desc:'Reach 14 survivors',     check:() => S.pop >= 14,                                       reward:{wood:40, food:20} },
  { id:'q4', name:'Industrial Age', desc:'Build a Steelworks',     check:() => hasBuilding('steelworks'),                         reward:{steel:10} },
  { id:'q5', name:'Fortified',      desc:'Repel a Frostfang raid', check:() => (S.raid.won || 0) > 0,                             reward:{wood:50, steel:10} },
  { id:'q6', name:'Scholars',       desc:'Complete 2 researches',  check:() => Object.values(S.techs).filter(Boolean).length >= 2, reward:{food:60} },
  { id:'q7', name:'Trailblazers',   desc:'Finish 3 expeditions',   check:() => S.expedDone >= 3,                                  reward:{coal:40, steel:15} },
  { id:'q8', name:'The Ember Age',  desc:'Reach Furnace Lv.5',     check:() => furnaceLevel() >= 5,                               reward:{wood:100, coal:100, food:100, steel:60} },
  { id:'q9', name:'Cartographer',   desc:'Secure 3 frontier sites', check:() => S.nodesDone >= 3,                                 reward:{steel:30} },
  { id:'q10', name:'Savior',        desc:'Rescue 2 villages',       check:() => S.villagesSaved >= 2,                             reward:{food:100} },
  { id:'q11', name:'Ice Angler',    desc:'Catch 4 fish at the Fishery', check:() => S.fishCaught >= 4,                            reward:{coal:40} },
  { id:'q12', name:'Snow Digger',   desc:'Dig up 3 buried treasures', check:() => S.treasuresFound >= 3,                          reward:{steel:20} },
];

const KIND_ICON = { cache:'📦', ruin:'🏚️', village:'🏘️', beast:'🐺' };
const GUARD_COST = { food:15, wood:10 };

// The Frozen Frontier: 12 sites in 4 rings around Emberhold.
function makeWorld() {
  const defs = [
    { ring:1, kind:'cache',   name:'Frozen Supply Cache', loot:{wood:80} },
    { ring:1, kind:'cache',   name:'Abandoned Sled',      loot:{coal:60} },
    { ring:1, kind:'village', name:'Shivering Refugees',  pop:3 },
    { ring:2, kind:'ruin',    name:'Buried Hamlet',       loot:{wood:120, steel:15} },
    { ring:2, kind:'beast',   name:'Wolf Den',            req:4,  loot:{food:120} },
    { ring:2, kind:'cache',   name:'Crashed Hauler',      loot:{coal:100, wood:60} },
    { ring:3, kind:'ruin',    name:'Frozen Foundry',      loot:{steel:40} },
    { ring:3, kind:'beast',   name:'Alpha Den',           req:8,  loot:{food:200, steel:20} },
    { ring:3, kind:'village', name:'Snowbound Family',    pop:3 },
    { ring:3, kind:'cache',   name:'Meteor Crater',       loot:{steel:25, coal:80} },
    { ring:4, kind:'beast',   name:'Frostfang Camp',      req:12, loot:{wood:150, food:150, steel:30}, peace:600 },
    { ring:4, kind:'ruin',    name:'Ancient Beacon',      req:14, loot:{wood:250, coal:250, food:250, steel:60} },
  ];
  const R_RAD = { 1:19, 2:31, 3:41, 4:47 };
  const TRAVEL = { 1:60, 2:120, 3:200, 4:300 };
  const perRing = {};
  return defs.map((d, i) => {
    perRing[d.ring] = (perRing[d.ring] || 0) + 1;
    const total = defs.filter(x => x.ring === d.ring).length;
    const a = d.ring * 0.9 + (perRing[d.ring] - 1) * (Math.PI * 2 / total);
    return Object.assign({
      id: 'n' + i,
      x: 50 + R_RAD[d.ring] * Math.cos(a),
      y: 50 + R_RAD[d.ring] * Math.sin(a),
      travel: TRAVEL[d.ring],
      done: false, active: false, hero: null, guards: 0,
    }, d);
  });
}
const FURNACE = {
  name:'The Furnace', icon:'🔥', maxLevel:5,
  baseBurn:0.22, burnPerLevel:0.10,          // coal per second
  cost: lvl => ({ wood: 30*lvl, coal: 15*lvl }),
};
const HEROES = {
  asha: { name:'Asha the Keeper',   icon:'🕯️', desc:'Furnace burns 15% less coal.' },
  bram: { name:'Bram the Forester', icon:'🌲', desc:'+15% Wood production. (Unlock: 12 survivors)' },
  nyra: { name:'Nyra the Medic',    icon:'💉', desc:'Clinic heals 50% faster. (Unlock: 3+ sick at once)' },
};
const RES_META = {
  wood:  { icon:'🪵', name:'Wood' },
  coal:  { icon:'🪨', name:'Coal' },
  food:  { icon:'🍖', name:'Food' },
  steel: { icon:'🔩', name:'Steel' },
};

// ================= STATE =================
let S = null;
let saveT = 0;

function freshState() {
  const tiles = Array.from({ length: GRID*GRID }, (_, i) => ({ x: i % GRID, y: (i / GRID) | 0, b: null }));
  tiles[CENTER * GRID + CENTER].b = { type:'furnace', level:1, workers:0 };
  // starter settlement so the first minutes aren't empty
  tiles[7 * GRID + 6].b = { type:'tent',    level:1, workers:0 };
  tiles[6 * GRID + 8].b = { type:'sawmill', level:1, workers:2 };
  tiles[8 * GRID + 6].b = { type:'hunter',  level:1, workers:2 };
  return {
    res: { wood:60, coal:40, food:50, steel:0 },
    pop: 8, sick: 0,
    tiles,
    furnaceOn: true,
    dayT: 20, playT: 0,
    storm: { active:false, t:0, next:140 },
    heroes: { asha:true, bram:false, nyra:false },
    emberAge: false,
    arrivalT: 25,
    heroLvl: 1,
    exped: { asha:null, bram:null, nyra:null },
    raid:  { count:0, next:240 },
    event: { type:null, t:0, next:150 },
    crate: null,
    fishing: null,              // null | { phase:'wait'|'bite', until, x, y }
    fishCaught: 0,
    treasure: null,             // null | { x, y, t } glint under the snow
    treasureNext: 90,
    treasuresFound: 0,
    techs: {},
    research: { id:null, ends:0 },
    quests: {},
    expedDone: 0,
    overdrive: false,
    guards: 0,
    training: { queue:0, ends:0 },
    world: makeWorld(),
    nodesDone: 0,
    villagesSaved: 0,
    savedAt: Date.now(),
  };
}

function save() {
  S.savedAt = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* storage unavailable */ }
}
function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.tiles) || d.tiles.length !== GRID * GRID) return false;
    const base = freshState();
    const defaultResources = { ...base.res };
    S = Object.assign(base, d);
    S.res = Object.assign(defaultResources, d.res || {}); // add resources introduced by newer saves
    return true;
  } catch (e) { return false; }
}

// ================= HELPERS =================
const idx   = (x, y) => y * GRID + x;
const tile  = (x, y) => (x < 0 || y < 0 || x >= GRID || y >= GRID) ? null : S.tiles[idx(x, y)];
const cheby = (x, y) => Math.max(Math.abs(x - CENTER), Math.abs(y - CENTER));
const furnaceTile  = () => S.tiles[idx(CENTER, CENTER)].b;
const furnaceLevel = () => (furnaceTile() ? furnaceTile().level : 1);
const heatRadius   = () => (S.furnaceOn ? 1 + furnaceLevel() + (S.overdrive ? 1 : 0) : 0);
const isMelted     = (x, y) => cheby(x, y) <= heatRadius();
const isNight      = () => (S.dayT % DAY_LEN) > 55;

function temperature() {
  let t = -18 + 6 * Math.sin(((S.dayT % DAY_LEN) / DAY_LEN) * Math.PI * 2);
  if (isNight()) t -= 5;
  if (S.storm.active) t -= 14;
  return Math.round(t);
}

function popCap() {
  let c = 8;
  for (const t of S.tiles) if (t.b && t.b.type === 'tent') c += 3 + t.b.level;
  return c;
}
// beds that actually sit inside the heat radius (cold tents half-shelter)
function warmBeds() {
  let c = 4;   // bunks in the furnace hall
  for (const t of S.tiles) if (t.b && t.b.type === 'tent') {
    c += (3 + t.b.level) * (cheby(t.x, t.y) <= heatRadius() ? 1 : 0.5);
  }
  return Math.floor(c);
}
function assignedTotal() {
  let n = 0;
  for (const t of S.tiles) if (t.b) n += t.b.workers || 0;
  return n;
}
const healthy = () => Math.max(0, S.pop - Math.ceil(S.sick));
const buffScale = () => 1 + 0.15 * (S.heroLvl - 1);   // shared hero level boosts all buffs
const heroHome  = h => S.heroes[h] && !S.exped[h];    // away on expedition = buff paused
const hasBuilding = type => S.tiles.some(t => t.b && t.b.type === type);
function workerScale() {
  const a = assignedTotal();
  return a > 0 ? Math.min(1, healthy() / a) : 0;
}
function upgradeCost(b) {
  const base = b.type === 'furnace' ? FURNACE.cost(b.level) : BUILDINGS[b.type].cost;
  const mul = b.type === 'furnace' ? 1 : Math.pow(1.6, b.level - 1);
  const out = {};
  for (const k in base) out[k] = Math.ceil(base[k] * mul);
  if (b.level >= 3) out.steel = (out.steel || 0) + 10 * (b.level - 2);   // high tiers need steel
  return out;
}
const canAfford = cost => Object.keys(cost).every(k => S.res[k] >= cost[k]);
function pay(cost) { for (const k in cost) S.res[k] -= cost[k]; }
const fmt = n => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : Math.floor(n).toString();
const costStr = cost => Object.keys(cost).map(k => `${RES_META[k].icon}${cost[k]}`).join(' ');

// ================= ECONOMY =================
// Net per-second rates for every resource (production + consumption).
function computeRates() {
  const r = { wood:0, coal:0, food:0, steel:0 };
  const ws = workerScale();
  const stormMul = S.storm.active ? 0.7 : 1;
  const emberMul = S.emberAge ? 1.25 : 1;
  const goldenMul = S.event.type === 'golden' ? 2 : 1;

  for (const t of S.tiles) {
    const b = t.b;
    if (!b || b.type === 'furnace') continue;
    const def = BUILDINGS[b.type];
    if (!def.prod) continue;
    if (cheby(t.x, t.y) > heatRadius()) continue;      // frozen buildings don't produce
    const eff = (b.workers || 0) * ws;
    const lvlMul = 1 + 0.35 * (b.level - 1);
    for (const k in def.prod) {
      let v = def.prod[k] * eff * lvlMul * stormMul * emberMul * goldenMul;
      if (k === 'wood' && heroHome('bram')) v *= 1 + 0.15 * buffScale();
      if (S.techs.tools) v *= 1.2;
      r[k] += v;
    }
  }
  if (S.furnaceOn) {
    let burn = (FURNACE.baseBurn + FURNACE.burnPerLevel * (furnaceLevel() - 1)) * (S.storm.active ? 1.5 : 1);
    if (heroHome('asha')) burn *= 1 - 0.15 * buffScale();
    if (S.event.type === 'aurora') burn *= 0.5;
    if (S.techs.burners) burn *= 0.8;
    if (S.overdrive) burn *= 2;
    r.coal -= burn;
  }
  r.food -= S.pop * 0.06;                               // everyone eats
  return r;
}

function healRate() {
  const ws = workerScale();
  let h = 0;
  for (const t of S.tiles) {
    const b = t.b;
    if (b && b.type === 'clinic' && cheby(t.x, t.y) <= heatRadius()) {
      h += (b.workers || 0) * ws * 0.05 * (1 + 0.35 * (b.level - 1));
    }
  }
  if (heroHome('nyra')) h *= 1 + 0.5 * buffScale();
  if (S.techs.medicine) h *= 1.4;
  return h;
}

// Defense against Frostfang raids: watchtower garrisons + heroes at home.
function defense() {
  const ws = workerScale();
  let d = 0;
  for (const t of S.tiles) {
    const b = t.b;
    if (b && b.type === 'watchtower' && cheby(t.x, t.y) <= heatRadius()) {
      d += (b.workers || 0) * ws * BUILDINGS.watchtower.defense * (1 + 0.35 * (b.level - 1));
    }
  }
  for (const h in S.heroes) if (heroHome(h)) d += 3 + S.heroLvl;
  d += S.guards * 2;
  if (S.techs.steeldef) d *= 1.25;
  return d;
}
const raidStrength = () => 8 + 4 * S.raid.count;

// mission id -> display info (regular missions and frontier nodes)
function missionInfo(id) {
  if (id.startsWith('node:')) {
    const n = S.world.find(w => w.id === id.slice(5));
    return n ? { icon: KIND_ICON[n.kind], name: n.name } : { icon: '🗺️', name: 'the frontier' };
  }
  return MISSIONS.find(m => m.id === id);
}

// frontier site resolution
function resolveNode(node, heroKey) {
  node.done = true;
  node.active = false;
  const mul = 1 + 0.2 * (S.heroLvl - 1);
  const parts = [];
  if (node.kind === 'village') {
    const add = Math.max(0, Math.min(node.pop, popCap() - S.pop));
    S.pop += add;
    S.villagesSaved++;
    parts.push(`+${add} 👥 rescued`);
    if (add < node.pop) parts.push('(no beds for more!)');
  } else {
    for (const k in node.loot) {
      const amt = Math.round(node.loot[k] * mul);
      S.res[k] = (S.res[k] || 0) + amt;
      parts.push(`+${amt}${RES_META[k].icon}`);
    }
  }
  if (node.req) {
    const lostGuards = Math.random() < 0.5 ? 1 : 0;
    S.guards += node.guards - lostGuards;          // survivors of the fight return
    if (lostGuards) parts.push(`⚔️ lost ${lostGuards} guard`);
    node.guards = 0;
  }
  if (node.peace) {
    S.raid.next += node.peace;
    parts.push(`🕊️ raids paused for ${Math.round(node.peace / 60)} min`);
  }
  S.nodesDone++;
  toast(`${KIND_ICON[node.kind]} ${HEROES[heroKey].name.split(' ')[0]}'s party secured <b>${node.name}</b>: ${parts.join(' ')}`);
}

// ================= TICK =================
function tick(dt) {
  S.playT += dt;
  S.dayT  += dt;

  // --- blizzards ---
  const st = S.storm;
  if (st.active) {
    st.t -= dt;
    if (st.t <= 0) { st.active = false; st.next = 150 + Math.random() * 120; toast('🌤️ The blizzard has passed.'); }
  } else {
    st.next -= dt;
    if (st.next <= 0) { st.active = true; st.t = 25; toast('🌨️ BLIZZARD! Coal burns 50% faster, production slowed!', 'warn'); }
  }

  // --- resources ---
  const r = computeRates();
  for (const k of Object.keys(r)) S.res[k] = Math.max(0, (S.res[k] || 0) + r[k] * dt);

  // --- furnace flameout / relight ---
  if (S.furnaceOn && S.res.coal <= 0) {
    S.furnaceOn = false;
    toast('🥶 The Furnace has gone OUT! Gather coal immediately!', 'warn');
  } else if (!S.furnaceOn && S.res.coal > 15) {
    S.furnaceOn = true;
    toast('🔥 The Furnace roars back to life!');
  }

  // --- sickness: starvation + cold exposure, clinic healing ---
  let pressure = 0;
  if (S.res.food <= 0) pressure += 0.05 * S.pop;
  if (!S.furnaceOn)    pressure += 0.04 * S.pop * (1 + (isNight() ? 1 : 0) + (S.storm.active ? 2 : 0));
  const homeless = Math.max(0, S.pop - warmBeds());
  if (homeless > 0 && isNight()) pressure += 0.02 * homeless;   // folk without warm beds sicken at night
  if (S.techs.walls) pressure *= 0.7;
  S.sick = Math.min(S.pop - 1, Math.max(0, S.sick + (pressure - healRate()) * dt));

  if (!S.heroes.nyra && S.sick >= 3) {
    S.heroes.nyra = true;
    toast('💉 Hero unlocked: <b>Nyra the Medic</b> — clinic heals 50% faster!');
  }

  // --- new survivors arrive when life is good ---
  if (S.pop < popCap() && S.res.food > 25 && S.sick < 1) {
    S.arrivalT -= dt;
    if (S.arrivalT <= 0) { S.pop++; S.arrivalT = 25; toast('🧑‍🤝‍🧑 A survivor joined Emberhold!'); }
  }
  if (!S.heroes.bram && S.pop >= 12) {
    S.heroes.bram = true;
    toast('🌲 Hero unlocked: <b>Bram the Forester</b> — +15% wood production!');
  }

  // --- endgame milestone ---
  if (!S.emberAge && furnaceLevel() >= FURNACE.maxLevel) {
    S.emberAge = true;
    toast('💠 <b>THE EMBER AGE!</b> Ancient heat awakens — ALL production +25%!');
  }

  // --- expeditions returning (missions AND frontier sites) ---
  for (const h in S.exped) {
    const ex = S.exped[h];
    if (ex && S.playT >= ex.ends) {
      S.expedDone++;
      S.exped[h] = null;
      if (ex.mission.startsWith('node:')) {
        const node = S.world.find(n => n.id === ex.mission.slice(5));
        if (node) resolveNode(node, h);
      } else {
        const m = MISSIONS.find(mm => mm.id === ex.mission);
        const mul = 1 + 0.2 * (S.heroLvl - 1);
        const parts = [];
        for (const k in m.loot) {
          const amt = Math.round(m.loot[k] * mul);
          S.res[k] += amt;
          parts.push(`+${amt}${RES_META[k].icon}`);
        }
        toast(`${HEROES[h].icon} ${HEROES[h].name.split(' ')[0]} returned from ${m.name}: ${parts.join(' ')}`);
      }
    }
  }

  // --- Frostfang raids ---
  S.raid.next -= dt;
  if (S.raid.next <= 0) {
    const str = raidStrength(), def = defense();
    S.raid.count++;
    S.raid.next = 180 + Math.random() * 60;
    if (def >= str) {
      S.raid.won = (S.raid.won || 0) + 1;
      const w = 15 + 5 * S.raid.count, c = 8 + 3 * S.raid.count;
      S.res.wood += w; S.res.coal += c;
      toast(`<span class="raid-result-icon" aria-hidden="true">🛡️</span><span class="raid-result-copy"><strong>Frostfang raiders repelled!</strong><span>Defense ${def.toFixed(0)} vs attack ${str} · Spoils: +${w}🪵 +${c}🪨</span></span>`, 'raid-toast raid-toast--won');
    } else {
      const lost = {};
      for (const k of ['wood', 'coal', 'food']) { lost[k] = Math.floor(S.res[k] * 0.2); S.res[k] -= lost[k]; }
      let extra = '';
      if (S.guards > 0) { S.guards--; extra = ' A guard fell defending the gates.'; }
      S.sick = Math.min(S.pop - 1, S.sick + 1.5);
      toast(`<span class="raid-result-icon" aria-hidden="true">⚔️</span><span class="raid-result-copy"><strong>Frostfang raid!</strong><span>Lost ${lost.wood}🪵 ${lost.coal}🪨 ${lost.food}🍖.${extra} Build Watchtowers!</span></span>`, 'warn raid-toast raid-toast--lost');
    }
  }

  // --- timed events ---
  const ev = S.event;
  if (ev.type) {
    ev.t -= dt;
    if (ev.t <= 0) {
      if (ev.type === 'crate') S.crate = null;
      ev.type = null;
      ev.next = 160 + Math.random() * 90;
    }
  } else {
    ev.next -= dt;
    if (ev.next <= 0) startEvent();
  }

  // --- crate expiry ---
  if (S.crate) {
    S.crate.t -= dt;
    if (S.crate.t <= 0) { S.crate = null; toast('📦 The supply crate sank into the snow…'); }
  }

  // --- ice fishing: wait -> bite window -> got away ---
  const fsx = S.fishing;
  if (fsx && S.playT >= fsx.until) {
    if (fsx.phase === 'wait') {
      fsx.phase = 'bite';
      fsx.until = S.playT + 2;
      toast('❗ <b>BITE!</b> Click the Fishery (or the HOOK button) NOW!');
    } else {
      S.fishing = null;
      toast('🎣 Too slow — the fish got away…', 'warn');
    }
  }

  // --- buried treasure glints in the frozen snow ---
  if (S.treasure) {
    S.treasure.t -= dt;
    if (S.treasure.t <= 0) {
      S.treasure = null;
      S.treasureNext = 90 + Math.random() * 70;
      toast('✨ The glint vanished beneath the drifting snow…');
    }
  } else {
    S.treasureNext -= dt;
    if (S.treasureNext <= 0) spawnTreasure();
  }

  // --- guard training (Barracks) ---
  if (S.training.queue > 0 && S.playT >= S.training.ends) {
    S.guards++;
    S.training.queue--;
    S.training.ends = S.training.queue > 0 ? S.playT + 20 : 0;
    toast('⚔️ A guard finished training!');
  }

  // --- research completion ---
  if (S.research.id && S.playT >= S.research.ends) {
    const t = TECHS[S.research.id];
    S.techs[S.research.id] = true;
    S.research.id = null;
    toast(`🔬 Research complete: <b>${t.name}</b> — ${t.desc}`);
  }

  // --- overdrive safety cut-off ---
  if (S.overdrive && (S.res.coal < 5 || !S.furnaceOn)) {
    S.overdrive = false;
    toast('⚠️ Overdrive cut out — coal reserves too low.', 'warn');
  }

  // --- chapter quests (auto-complete) ---
  for (const q of QUESTS) {
    if (!S.quests[q.id] && q.check()) {
      S.quests[q.id] = true;
      for (const k in q.reward) S.res[k] = (S.res[k] || 0) + q.reward[k];
      toast(`📜 Quest complete: <b>${q.name}</b> — ${costStr(q.reward)}`);
    }
  }

  saveT += dt;
  if (saveT > 5) { saveT = 0; save(); }
}

// ---------- Timed events & crates ----------
function startEvent() {
  const keys = Object.keys(EVENTS);
  const type = keys[(Math.random() * keys.length) | 0];
  const e = EVENTS[type];
  S.event.type = type;
  S.event.t = e.dur;
  if (type === 'crate') {
    const empties = S.tiles.filter(t => !t.b && isMelted(t.x, t.y));
    if (empties.length) {
      const t = empties[(Math.random() * empties.length) | 0];
      S.crate = { x: t.x, y: t.y, t: 30 };
    } else {
      S.event.t = 5;   // nowhere to drop — fizzle out quickly
    }
  }
  toast(`${e.icon} <b>${e.name}</b> — ${e.desc}`);
}

function collectCrate() {
  const mul = 1 + S.pop * 0.1;
  const loot = { wood: Math.round(30 * mul), coal: Math.round(20 * mul), food: Math.round(20 * mul) };
  for (const k in loot) S.res[k] += loot[k];
  S.crate = null;
  S.event.type = null;
  S.event.next = 160 + Math.random() * 90;
  toast(`📦 Supplies claimed: +${loot.wood}🪵 +${loot.coal}🪨 +${loot.food}🍖`);
}

// ---------- Ice fishing minigame ----------
function fisheryTile() {
  return S.tiles.find(t => t.b && t.b.type === 'fishery') || null;
}
function castLine() {
  if (S.fishing) return;
  const ft = fisheryTile();
  if (!ft) { toast('🎣 Build a Fishery first!', 'warn'); return; }
  const dur = 2.5 + Math.random() * 3.5;
  S.fishing = { phase:'wait', until: S.playT + dur, dur, x: ft.x, y: ft.y };
  toast('🎣 Line cast through the ice… watch for a bite!');
}
function hookFish() {
  const f = S.fishing;
  if (!f) return;
  if (f.phase !== 'bite') {
    S.fishing = null;
    toast('🎣 Pulled too soon — the fish scattered. Cast again!', 'warn');
    return;
  }
  const roll = Math.random();
  const mul = 1 + 0.1 * (S.heroLvl - 1);
  let icon, name, loot;
  if (roll < 0.65)      { icon = '🐟'; name = 'Arctic Char';                 loot = { food: 10 }; }
  else if (roll < 0.93) { icon = '🐠'; name = 'Glacier Trout';               loot = { food: 24 }; }
  else                  { icon = '🦈'; name = 'Frostjaw — a trophy catch!';  loot = { food: 50, steel: 3 }; }
  const parts = [];
  for (const k in loot) {
    const amt = Math.round(loot[k] * mul);
    S.res[k] = (S.res[k] || 0) + amt;
    parts.push(`+${amt}${RES_META[k].icon}`);
  }
  S.fishCaught++;
  S.fishing = null;
  toast(`${icon} Caught a <b>${name}</b>: ${parts.join(' ')}`);
}

// ---------- Buried treasures ----------
function spawnTreasure() {
  S.treasureNext = 90 + Math.random() * 70;
  const spots = S.tiles.filter(t => !t.b && !isMelted(t.x, t.y));
  if (!spots.length) return;
  const t = spots[(Math.random() * spots.length) | 0];
  S.treasure = { x: t.x, y: t.y, t: 25 };
  toast('✨ Something glints beneath the snow… click it to dig it up!');
}
function digTreasure() {
  const lvl = furnaceLevel();
  const loot = { wood: 10 + 6 * lvl, coal: 8 + 5 * lvl, food: 8 + 5 * lvl };
  if (Math.random() > 0.75) loot.steel = 2 + lvl;
  const parts = [];
  for (const k in loot) { S.res[k] += loot[k]; parts.push(`+${loot[k]}${RES_META[k].icon}`); }
  S.treasure = null;
  S.treasuresFound++;
  toast(`💎 Dug up a buried cache: ${parts.join(' ')}`);
}

// ================= RENDERING =================
const canvas = document.getElementById('game');
let ctx = null;        // acquired lazily — only when the 2D renderer is active
let R3 = null;         // active Three.js renderer (null = canvas 2D fallback)
let hoverTile = null;

// deterministic per-tile snow speckle
function speckle(x, y, i) {
  const s = Math.sin(x * 374761 + y * 668265 + i * 974711) * 43758.5453;
  return s - Math.floor(s);
}

// snow particles
const flakes = Array.from({ length: 380 }, () => ({
  x: Math.random() * 720, y: Math.random() * 720,
  v: 20 + Math.random() * 45, s: 1 + Math.random() * 2.2,
  drift: Math.random() * Math.PI * 2,
}));

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTiles(rad) {
  for (const t of S.tiles) {
    const px = t.x * TILE, py = t.y * TILE;
    const melted = cheby(t.x, t.y) <= rad;
    if (melted) {
      ctx.fillStyle = (t.x + t.y) % 2 ? '#5d4f40' : '#655648';
    } else {
      const edge = cheby(t.x, t.y) === rad + 1;   // thawing edge glows slightly
      ctx.fillStyle = edge ? '#cdddf0' : ((t.x + t.y) % 2 ? '#dfe9f5' : '#e8f0fa');
    }
    ctx.fillRect(px, py, TILE, TILE);
    if (!melted) {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 3; i++) {
        const sx = px + 6 + speckle(t.x, t.y, i) * (TILE - 12);
        const sy = py + 6 + speckle(t.y, t.x, i) * (TILE - 12);
        ctx.fillRect(sx, sy, 2, 2);
      }
    }
    ctx.strokeStyle = melted ? 'rgba(0,0,0,0.15)' : 'rgba(120,150,190,0.25)';
    ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  }
}

function drawGlow(rad, flick) {
  if (rad <= 0) return;
  const cx = CENTER * TILE + TILE / 2, cy = CENTER * TILE + TILE / 2;
  const R = rad * TILE + TILE * 0.8;
  const g = ctx.createRadialGradient(cx, cy, TILE * 0.4, cx, cy, R * flick);
  g.addColorStop(0, 'rgba(255,140,40,0.40)');
  g.addColorStop(0.55, 'rgba(255,120,30,0.16)');
  g.addColorStop(1, 'rgba(255,110,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawBuildings(rad, flick) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const t of S.tiles) {
    const b = t.b;
    if (!b) continue;
    const px = t.x * TILE, py = t.y * TILE;
    const frozen = b.type !== 'furnace' && cheby(t.x, t.y) > rad;

    if (b.type === 'furnace') {
      ctx.fillStyle = '#3a3f4a';
      roundRect(px + 4, py + 4, TILE - 8, TILE - 8, 8); ctx.fill();
      ctx.strokeStyle = '#ffb066'; ctx.lineWidth = 2;
      roundRect(px + 4, py + 4, TILE - 8, TILE - 8, 8); ctx.stroke();
      ctx.font = `${S.furnaceOn ? 26 * flick : 24}px serif`;
      ctx.fillText(S.furnaceOn ? '🔥' : '🧊', px + TILE / 2, py + TILE / 2 + 1);
    } else {
      ctx.fillStyle = frozen ? '#4a5a70' : '#7a6a55';
      roundRect(px + 5, py + 6, TILE - 10, TILE - 11, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      roundRect(px + 5, py + 6, TILE - 10, TILE - 11, 6); ctx.stroke();
      ctx.font = '22px serif';
      ctx.fillText(BUILDINGS[b.type].icon, px + TILE / 2, py + TILE / 2 + 1);
      if (frozen) {
        ctx.fillStyle = 'rgba(140,190,255,0.45)';
        roundRect(px + 5, py + 6, TILE - 10, TILE - 11, 6); ctx.fill();
        ctx.font = '13px serif';
        ctx.fillText('❄️', px + TILE - 12, py + 13);
      }
      const def = BUILDINGS[b.type];
      if (def.slots) {   // worker dots
        for (let i = 0; i < def.slots; i++) {
          ctx.fillStyle = i < Math.round((b.workers || 0) * workerScale()) ? '#7ee08a' : 'rgba(0,0,0,0.35)';
          ctx.beginPath();
          ctx.arc(px + 11 + i * 9, py + TILE - 8, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (b.level > 1) {
      ctx.fillStyle = '#ffc06a';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('★'.repeat(Math.min(b.level, 5)), px + TILE / 2, py + TILE - 6);
    }
    if (selected && selected.x === t.x && selected.y === t.y) {
      ctx.strokeStyle = '#ff9a3c'; ctx.lineWidth = 3;
      ctx.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4);
    }
  }
}

// 0 = full day, 1 = full night (shared by both renderers)
function darkness() {
  const phase = (S.dayT % DAY_LEN) / DAY_LEN;
  return phase > 0.55 ? Math.min(1, (phase - 0.55) / 0.1) * (phase > 0.9 ? 1 - (phase - 0.9) / 0.1 : 1) : 0;
}

function drawEffects(now, dt) {
  const W = canvas.width, H = canvas.height;
  const dark = darkness();
  if (dark > 0) {
    ctx.fillStyle = `rgba(8,16,48,${0.38 * dark})`;
    ctx.fillRect(0, 0, W, H);
  }
  const count = S.storm.active ? flakes.length : 130;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < count; i++) {
    const f = flakes[i];
    f.y += f.v * dt * (S.storm.active ? 2.4 : 1);
    f.x += Math.sin(now / 900 + f.drift) * (S.storm.active ? 2.2 : 0.6);
    if (f.y > H) { f.y = -4; f.x = Math.random() * W; }
    if (f.x > W) f.x -= W; else if (f.x < 0) f.x += W;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.s * (S.storm.active ? 0.8 : 1), 0, Math.PI * 2);
    ctx.fill();
  }
  if (S.storm.active) {
    const v = ctx.createRadialGradient(W/2, H/2, W*0.25, W/2, H/2, W*0.75);
    v.addColorStop(0, 'rgba(220,235,255,0)');
    v.addColorStop(1, 'rgba(220,235,255,0.35)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawGhost() {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (buildMode && hoverTile) {
    const ok = canPlace(hoverTile.x, hoverTile.y);
    ctx.fillStyle = ok ? 'rgba(126,224,138,0.35)' : 'rgba(255,107,107,0.35)';
    ctx.fillRect(hoverTile.x * TILE, hoverTile.y * TILE, TILE, TILE);
    ctx.font = '22px serif';
    ctx.fillText(BUILDINGS[buildMode].icon, hoverTile.x * TILE + TILE / 2, hoverTile.y * TILE + TILE / 2);
  } else if (hoverTile && !tile(hoverTile.x, hoverTile.y).b) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.strokeRect(hoverTile.x * TILE + 1, hoverTile.y * TILE + 1, TILE - 2, TILE - 2);
  }
}

function draw(now, dt) {
  if (R3) { R3.draw(now, dt); return; }
  const rad = heatRadius();
  const flick = 0.92 + 0.08 * Math.sin(now / 90) + 0.04 * Math.sin(now / 31);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawTiles(rad);
  drawGlow(rad, flick);
  drawBuildings(rad, flick);
  if (S.crate) {
    const px = S.crate.x * TILE, py = S.crate.y * TILE;
    const pulse = 1 + 0.15 * Math.sin(now / 120);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${24 * pulse}px serif`;
    ctx.fillText('📦', px + TILE / 2, py + TILE / 2);
  }
  if (S.treasure) {
    const px = S.treasure.x * TILE, py = S.treasure.y * TILE;
    const pulse = 1 + 0.25 * Math.sin(now / 100);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${22 * pulse}px serif`;
    ctx.fillText('✨', px + TILE / 2, py + TILE / 2);
  }
  if (S.fishing) {
    const px = S.fishing.x * TILE, py = S.fishing.y * TILE;
    const pulse = 1 + 0.3 * Math.sin(now / 80);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${(S.fishing.phase === 'bite' ? 22 * pulse : 18)}px serif`;
    ctx.fillText(S.fishing.phase === 'bite' ? '❗' : '🎣', px + TILE / 2, py + 10);
  }
  drawGhost();
  drawEffects(now, dt);
}

// ================= UI =================
let selected = null;     // {x,y} of selected building tile
let heroFocus = 'asha';  // visual focus in the hero roster; never saved
let panelMode = 'home';   // home or heroes; presentation only
let buildMode = null;    // building type being placed
let mapOpen = false;     // world map overlay visible
let worldMapKey = '', mapOpener = null, mapFocusOnOpen = false;
let paletteOpen = false; // build palette expanded above the main buttons

const resbar = document.getElementById('resbar');
const envbar = document.getElementById('envbar');
const buildbar = document.getElementById('buildbar');
const panelBody = document.getElementById('panel-body');
const toastsEl = document.getElementById('toasts');
const fishgameEl = document.getElementById('fishgame');

// ---------- Mobile bottom sheet (only affects ≤900px screens) ----------
const sidepanel = document.getElementById('sidepanel');
const sheetToggle = document.getElementById('sheet-toggle');
let sheetOpen = false;
function setSheet(open) {
  sheetOpen = !!open;
  sidepanel.classList.toggle('open', sheetOpen);
  sheetToggle.textContent = sheetOpen ? '✕' : '📋';
}
sheetToggle.addEventListener('click', () => setSheet(!sheetOpen));

function toast(html, cls) {
  const el = document.createElement('div');
  el.className = 'toast' + (cls ? ' ' + cls : '');
  el.innerHTML = html;
  toastsEl.appendChild(el);
  setTimeout(() => el.classList.add('fade'), 3800);
  setTimeout(() => el.remove(), 4500);
  while (toastsEl.children.length > 4) toastsEl.firstChild.remove();
}

// ---------- Ice fishing overlay ----------
let fgKey = '', fgFill = null, fgOpener = null;
function renderFishgame() {
  const f = S.fishing;
  if (!f) {
    if (fgKey !== 'off') {
      fgKey = 'off'; fgFill = null;
      fishgameEl.classList.add('hidden'); fishgameEl.innerHTML = '';
      const opener = fgOpener; fgOpener = null;
      if (opener && opener.focus) opener.focus();
    }
    return;
  }
  const bite = f.phase === 'bite';
  const remain = Math.max(0, f.until - S.playT);
  const pct = Math.max(0, Math.min(1, bite ? remain / 2 : 1 - remain / (f.dur || 6)));
  const key = bite ? 'bite' : 'wait';
  if (key !== fgKey) {   // rebuild the static DOM only on phase change (never mid-click)
    if (fgKey === 'off') fgOpener = document.activeElement || null;
    fgKey = key;
    fishgameEl.classList.remove('hidden');
    fishgameEl.innerHTML = `
      <section class="fg-screen fg-screen--${key}" aria-labelledby="fg-title">
        <header class="fg-header"><h2 id="fg-title" class="fg-title">ICE FISHING</h2>
          <div class="fg-bar" role="progressbar" aria-label="Time until the next fishing phase" aria-valuemin="0" aria-valuemax="100"><div class="fg-fill ${bite ? 'bite' : ''}"></div></div></header>
        <div class="fg-scene screen-art" aria-hidden="true">
          <div class="fg-fisher scene-illustration scene-illustration--angler"></div>
          <div class="fg-ice"><div class="fg-hole"><span class="fg-water"></span><span class="fg-fish">🐟</span><span class="fg-float"></span></div></div>
        </div>
        <div class="fg-controls screen-controls">
          <div class="fg-hint" role="status" aria-live="polite">${bite ? '❗ BITE! Tap REEL now!' : 'Waiting for a bite…'}</div>
          <div class="fg-btns">
            <button class="fg-btn fg-cancel" data-action="fish-cancel" aria-label="Cancel fishing">✕<span>CANCEL</span></button>
            <button class="fg-btn fg-reel ${bite ? 'pulse' : ''}" data-action="fish-hook"
              aria-label="${bite ? 'Reel in now to catch the fish' : 'Reel early and end this attempt'}">⬆<span>REEL</span></button>
          </div>
        </div>
      </section>`;
    fgFill = fishgameEl.querySelector ? fishgameEl.querySelector('.fg-fill') : null;
    const focusTarget = fishgameEl.querySelector ? fishgameEl.querySelector(bite ? '.fg-reel' : '.fg-cancel') : null;
    if (focusTarget && focusTarget.focus) focusTarget.focus();
  }
  if (fgFill) fgFill.style.width = Math.round(pct * 100) + '%';
  if (fishgameEl.querySelector) {
    const bar = fishgameEl.querySelector('.fg-bar');
    if (bar) bar.setAttribute('aria-valuenow', String(Math.round(pct * 100)));
  }
}

function renderTopbar() {
  const r = computeRates();
  resbar.innerHTML = Object.keys(RES_META).map(k => {
    const rate = r[k];
    const cls = rate > 0.001 ? 'pos' : rate < -0.001 ? 'neg' : '';
    const sign = rate > 0 ? '+' : '';
    return `<div class="res-pill" title="${RES_META[k].name}">
      <span class="ric">${RES_META[k].icon}</span><span class="rlab">${RES_META[k].name.toUpperCase()}</span>
      <span class="val">${fmt(S.res[k])}</span>
      <span class="rate ${cls}">${sign}${rate.toFixed(1)}/s</span></div>`;
  }).join('') +
  `<div class="res-pill" title="Survivors / Capacity (sick)">
     <span class="ric">👥</span><span class="rlab">FOLK</span><span class="val">${S.pop}/${popCap()}</span>
     <span class="rate ${S.sick >= 1 ? 'neg' : ''}">${S.sick >= 0.5 ? '🤒' + Math.ceil(S.sick) : 'healthy'}</span></div>`;

  envbar.innerHTML =
    `<div class="env-pill">🌡️ ${temperature()}°C</div>` +
    `<div class="env-pill">${isNight() ? '🌙 Night' : '☀️ Day'}</div>` +
    `<div class="env-pill">${FURNACE.icon} Lv.${furnaceLevel()} · radius ${heatRadius()}</div>` +
    (S.storm.active ? `<div class="env-pill storm">🌨️ BLIZZARD ${Math.ceil(S.storm.t)}s</div>` : '') +
    (!S.storm.active && S.storm.next < 60 ? `<div class="env-pill">🌨️ in ${Math.ceil(S.storm.next)}s</div>` : '') +
    (S.event.type ? `<div class="env-pill storm">${EVENTS[S.event.type].icon} ${EVENTS[S.event.type].name} ${Math.ceil(S.event.t)}s</div>` : '') +
    (S.fishing && S.fishing.phase === 'bite' ? `<div class="env-pill storm" title="A fish is biting — hook it!">🎣 BITE! ${Math.max(0, Math.ceil(S.fishing.until - S.playT))}s</div>` : '') +
    (S.treasure ? `<div class="env-pill" title="A glint in the snow — click the ✨ tile to dig!">✨ dig ${Math.ceil(S.treasure.t)}s</div>` : '') +
    `<div class="env-pill" title="Frostfang raid ETA / your defense">🗡️ ${Math.max(0, Math.ceil(S.raid.next))}s · 🛡️ ${defense().toFixed(0)}</div>` +
    `<div class="env-pill" title="Guards ready / Warm beds">⚔️ ${S.guards} · 🛏️ ${warmBeds()}</div>` +
    (S.emberAge ? `<div class="env-pill">💠 Ember Age</div>` : '');
}

function renderBuildbar() {
  const cards = Object.keys(BUILDINGS).map(type => {
    const def = BUILDINGS[type];
    const afford = canAfford(def.cost);
    return `<div class="build-card ${buildMode === type ? 'selected' : ''} ${afford ? '' : 'disabled'}"
                 data-action="build" data-type="${type}" title="${def.desc}">
      <div class="bicon">${def.icon}</div>
      <div class="bname">${def.name}</div>
      <div class="bcost">${costStr(def.cost)}</div>
    </div>`;
  }).join('');
  const open = paletteOpen || !!buildMode;
  buildbar.innerHTML = `
    <div id="buildpalette" class="${open ? '' : 'hidden'}">${cards}</div>
    <div id="mainbtns">
      <button class="big-btn b-build ${open ? 'active' : ''}" data-action="toggle-build"><i>🔨</i>BUILD</button>
      <button class="big-btn b-heroes" data-action="heroes"><i>🧑‍🤝‍🧑</i>HEROES</button>
      <button class="big-btn b-map" data-action="open-map"><i>🗺️</i>MAP</button>
    </div>`;
}

function canPlace(x, y) {
  const t = tile(x, y);
  if (!(t && !t.b && isMelted(x, y) && buildMode && canAfford(BUILDINGS[buildMode].cost))) return false;
  const req = BUILDINGS[buildMode].reqFurnace;
  return !req || furnaceLevel() >= req;
}

function tryPlace(x, y) {
  if (!canPlace(x, y)) {
    const t = tile(x, y);
    const req = buildMode && BUILDINGS[buildMode].reqFurnace;
    if (t && !t.b && isMelted(x, y) && req && furnaceLevel() < req) {
      toast(`🏭 ${BUILDINGS[buildMode].name} requires Furnace Lv.${req}!`, 'warn');
    } else if (t && !t.b && !isMelted(x, y)) {
      toast('❄️ Too cold! Build inside the Furnace\'s warmth.', 'warn');
    }
    return;
  }
  const def = BUILDINGS[buildMode];
  pay(def.cost);
  tile(x, y).b = { type: buildMode, level: 1, workers: 0 };
  toast(`${def.icon} ${def.name} built!`);
  selected = { x, y };
  buildMode = null;
  renderBuildbar();
  renderPanel();
}

// ---------- Side panel ----------
function setPanelMarkup(markup) {
  const active = document.activeElement;
  const prior = panelBody.contains && active && panelBody.contains(active) && active.dataset
    ? { action: active.dataset.action, hero: active.dataset.hero, mission: active.dataset.mission, id: active.dataset.id }
    : null;
  panelBody.innerHTML = markup;
  if (prior && prior.action && panelBody.querySelectorAll) {
    const match = [...panelBody.querySelectorAll('[data-action]')].find(el =>
      el.dataset.action === prior.action && el.dataset.hero === prior.hero &&
      el.dataset.mission === prior.mission && el.dataset.id === prior.id);
    if (match && !match.disabled && match.focus) match.focus();
  }
}
function renderPanel() {
  if (!selected) { renderDefaultPanel(); return; }
  const t = tile(selected.x, selected.y);
  if (!t || !t.b) { selected = null; renderDefaultPanel(); return; }
  const b = t.b;
  const isFurnace = b.type === 'furnace';
  const def = isFurnace ? FURNACE : BUILDINGS[b.type];
  const maxLvl = isFurnace ? FURNACE.maxLevel : MAX_LVL;
  const frozen = !isFurnace && cheby(t.x, t.y) > heatRadius();
  const ws = workerScale();
  const eff = ((b.workers || 0) * ws).toFixed(1);

  let html = `<section class="detail-view detail-view--building detail-view--${b.type}" aria-labelledby="detail-title">
    <div class="detail-scene screen-art scene-panel scene-panel--${b.type}" aria-hidden="true">
      <div class="scene-landscape"></div><div class="scene-illustration scene-illustration--${b.type}"></div><div class="scene-survivor"></div>
    </div>
    <div class="detail-card screen-controls">
      <header class="detail-header"><span class="detail-icon" aria-hidden="true">${def.icon}</span>
        <div><h2 id="detail-title">${def.name}</h2><p class="detail-level">LEVEL ${b.level} OF ${maxLvl}</p></div></header>
      <div class="detail-level-track" role="progressbar" aria-label="${def.name} level" aria-valuemin="1" aria-valuemax="${maxLvl}" aria-valuenow="${b.level}">
        <span class="detail-level-fill" style="width:${100 * b.level / maxLvl}%"></span></div>`;

  if (isFurnace) {
    const burn = (FURNACE.baseBurn + FURNACE.burnPerLevel * (b.level - 1)) * (heroHome('asha') ? 1 - 0.15 * buffScale() : 1);
    html += `<p class="detail-description">The heart of Emberhold. Its heat melts the snow — keep it fed with coal or your people freeze.</p>
      <div class="detail-stats">
      <div class="stat-row"><span class="k">Status</span><span class="v ${S.furnaceOn ? 'good' : 'bad'}">${S.furnaceOn ? '🔥 Burning' : '🧊 OUT'}</span></div>
      <div class="stat-row"><span class="k">Heat radius</span><span class="v">${heatRadius()} tiles</span></div>
      <div class="stat-row"><span class="k">Coal burn</span><span class="v bad">-${burn.toFixed(2)}/s</span></div></div>
      <div class="detail-actions detail-actions--furnace">
        <button class="btn secondary" data-action="toggle-furnace">${S.furnaceOn ? 'Douse (save coal)' : 'Relight (needs 1+ coal)'}</button>
        <button class="btn ${S.overdrive ? 'danger' : 'secondary'}" data-action="overdrive">${S.overdrive ? '🛑 Overdrive ON (+1 radius, 2× coal) — tap to stop' : '🔥 Overdrive: +1 heat radius, 2× coal burn'}</button>
      </div>`;
  } else {
    html += `<p class="detail-description">${def.desc}</p>
      <div class="detail-stats"><div class="stat-row"><span class="k">Status</span><span class="v ${frozen ? 'bad' : 'good'}">${frozen ? '❄️ Frozen (no heat)' : '✅ Warm'}</span></div></div>`;
    if (def.slots) {
      html += `<section class="worker-assignment" aria-label="Assign workers to ${def.name}">
        <h3>👷 Assign workers</h3><p class="worker-availability">${Math.max(0, healthy() - assignedTotal())} available · ${eff} effective at this building</p>
        <div class="worker-row"><span>Workers</span><div class="worker-stepper">
          <button class="btn small secondary" data-action="worker-minus" aria-label="Remove one worker from ${def.name}" ${b.workers === 0 ? 'disabled' : ''}>−</button>
          <output class="worker-count" aria-label="Assigned workers">${b.workers} / ${def.slots}</output>
          <button class="btn small secondary" data-action="worker-plus" aria-label="Assign one worker to ${def.name}" ${b.workers >= def.slots || assignedTotal() >= healthy() ? 'disabled' : ''}>+</button>
        </div></div></section>`;
    }
    if (def.prod) {
      const per = Object.keys(def.prod).map(k =>
        `${RES_META[k].icon} ${(def.prod[k] * (1 + 0.35 * (b.level - 1))).toFixed(2)}/s per worker`).join('<br>');
      html += `<div class="stat-row"><span class="k">Output</span><span class="v">${per}</span></div>`;
    }
    if (b.type === 'tent') html += `<div class="stat-row"><span class="k">Shelter</span><span class="v">+${3 + b.level} capacity</span></div>`;
    if (b.type === 'clinic') html += `<div class="stat-row"><span class="k">Healing</span><span class="v good">${healRate().toFixed(2)}/s</span></div>`;
    if (b.type === 'watchtower') html += `<div class="stat-row"><span class="k">Defense</span><span class="v good">🛡️ ${((b.workers || 0) * ws * BUILDINGS.watchtower.defense * (1 + 0.35 * (b.level - 1))).toFixed(1)}</span></div>`;
    if (b.type === 'barracks') html += `
      <div class="stat-row"><span class="k">⚔️ Guards ready</span><span class="v">${S.guards}</span></div>
      <div class="stat-row"><span class="k">In training</span><span class="v">${S.training.queue ? `${S.training.queue} (next in ${Math.max(0, Math.ceil(S.training.ends - S.playT))}s)` : 'none'}</span></div>
      <button class="btn" data-action="train-guard" ${S.training.queue < 3 && canAfford(GUARD_COST) ? '' : 'disabled'}>Train Guard (${costStr(GUARD_COST)}, 20s)</button>`;
    if (b.type === 'fishery') {
      const f = S.fishing;
      html += `<section class="detail-minigame"><h3>🎣 Ice Fishing</h3>
        <div class="stat-row"><span class="k">Fish caught</span><span class="v">${S.fishCaught}</span></div>`;
      if (!f) html += `<button class="btn" data-action="fish-cast">🎣 Cast line</button>`;
      else if (f.phase === 'wait') html += `<button class="btn secondary" data-action="fish-hook" title="Wait for the ❗ BITE! — pulling now scares the fish">…waiting for a bite (don't pull!)</button>`;
      else html += `<button class="btn danger" data-action="fish-hook">❗ BITE! HOOK NOW!</button>`;
      html += `</section>`;
    }
  }

  if (b.level < maxLvl) {
    const c = upgradeCost(b);
    html += `<div class="upgrade-block"><h3>Next level</h3><div class="upgrade-costs" aria-label="Upgrade cost">
      ${Object.keys(c).map(k => `<span class="upgrade-cost ${S.res[k] >= c[k] ? 'affordable' : 'unaffordable'}"><span aria-hidden="true">${RES_META[k].icon}</span> ${c[k]} ${RES_META[k].name}</span>`).join('')}
      </div><button class="btn upgrade-button" data-action="upgrade" ${canAfford(c) ? '' : 'disabled'}>⬆️ Upgrade to level ${b.level + 1}</button></div>`;
  } else {
    html += `<div class="stat-row"><span class="k" style="color:var(--accent2)">★ MAX LEVEL ★</span></div>`;
  }
  if (!isFurnace) html += `<button class="btn danger detail-demolish" data-action="demolish">Demolish (50% refund)</button>`;
  html += `<button class="btn secondary detail-close" data-action="close" aria-label="Close ${def.name} details">Close</button></div></section>`;
  setPanelMarkup(html);
}

function renderDefaultPanel() {
  const mins = Math.floor(S.playT / 60);
  const focusedHero = HEROES[heroFocus], focusedUnlocked = S.heroes[heroFocus], focusedExpedition = S.exped[heroFocus];
  const homeHtml = `
    <section class="home-view" aria-labelledby="home-title"><h2 id="home-title">🏔️ Emberhold</h2>
    <p>The blizzard reset the world. Your Furnace is the last spark of civilization — feed it coal, melt the snow, and rebuild.</p>
    <h3>How to play</h3>
    <p>① Pick a building below, then click a <b>melted</b> tile.<br>
       ② Click a building to assign workers or upgrade it.<br>
       ③ Watch your <span style="color:var(--bad)">coal</span> — if the Furnace dies, people get sick.<br>
       ④ Upgrade the Furnace to grow your warm zone. Reach <b>Lv.5</b> to awaken the Ember Age.</p>
    <button class="btn" data-action="open-map">🗺️ World Map — ${S.nodesDone}/${S.world.length} sites secured</button></section>
    <section class="quest-view" aria-labelledby="quest-title"><h3 id="quest-title">📜 Quests</h3>
    ${QUESTS.map(q => `<div class="stat-row"><span class="k">${S.quests[q.id] ? '✅' : '⬜'} ${q.name}</span><span class="v">${q.desc}</span></div>`).join('')}</section>`;
  const heroesHtml = `<section class="heroes-view" aria-labelledby="heroes-title">
      <header class="heroes-head"><h3 id="heroes-title">Heroes · shared Lv.${S.heroLvl}</h3>
        <button class="btn small" data-action="train" ${S.heroLvl < 10 && canAfford(heroTrainCost()) ? '' : 'disabled'}
          aria-label="Train all heroes to level ${S.heroLvl + 1} for ${costStr(heroTrainCost())}">Train (${costStr(heroTrainCost())})</button></header>
      <p class="heroes-training-note">One level empowers every hero.</p>
      <div class="hero-spotlight hero-spotlight--${heroFocus} ${focusedUnlocked ? '' : 'locked'}">
        <div class="hero-scene screen-art scene-panel scene-panel--hero" aria-hidden="true"><div class="scene-landscape"></div><div class="scene-illustration scene-illustration--hero-${heroFocus}"></div></div>
        <div class="hero-spotlight-card screen-controls"><span class="hero-role">${focusedUnlocked ? focusedExpedition ? 'ON EXPEDITION' : 'READY TO EXPLORE' : 'LOCKED'}</span>
          <h4>${focusedHero.name}</h4><p>${focusedHero.desc}</p>
          ${focusedUnlocked && focusedExpedition ? (() => { const m = missionInfo(focusedExpedition.mission); return `<div class="hero-return">⏳ ${m.icon} ${m.name} · back in ${Math.max(0, Math.ceil(focusedExpedition.ends - S.playT))}s</div>`; })() : ''}
          ${focusedUnlocked && !focusedExpedition ? `<div class="mission-list" aria-label="Expeditions for ${focusedHero.name}">
            ${MISSIONS.map(m => `<button class="btn mission-card" data-action="send" data-hero="${heroFocus}" data-mission="${m.id}"
              aria-label="Send ${focusedHero.name} to ${m.name}, ${m.dur} seconds, reward ${costStr(m.loot)}">
              <span class="mission-icon" aria-hidden="true">${m.icon}</span><span class="mission-copy"><strong>${m.name}</strong><small>${costStr(m.loot)}</small></span><span class="mission-time">${m.dur}s</span></button>`).join('')}
          </div>` : ''}
        </div>
      </div>
      <div class="hero-roster" role="group" aria-label="Select a hero">
    ${Object.keys(HEROES).map(k => {
      const h = HEROES[k], un = S.heroes[k], ex = S.exped[k];
      return `<button class="hero-card hero-card--${k} ${un ? '' : 'locked'} ${heroFocus === k ? 'selected' : ''}" type="button"
        data-action="select-hero" data-hero="${k}" aria-pressed="${heroFocus === k}" aria-label="View ${h.name}, ${un ? ex ? 'on expedition' : 'ready' : 'locked'}">
        <span class="hicon" aria-hidden="true">${h.icon}</span>
        <span class="hero-card-copy"><span class="hname">${h.name}</span><span class="hdesc">${un ? ex ? 'On expedition' : 'Ready' : 'Locked'}</span></span>
      </button>`;
    }).join('')}</div></section>`;
  const systemsHtml = `<section class="raid-view" aria-labelledby="raid-title"><div class="raid-scene screen-art scene-panel scene-panel--raid" aria-hidden="true">
      <div class="scene-landscape"></div><div class="scene-illustration scene-illustration--frostfang"></div><div class="scene-defenders"></div></div>
    <div class="raid-card screen-controls"><h3 id="raid-title">⚔️ Frostfang Clan</h3><p>Guard the settlement before the next raid.</p>
    <div class="raid-readiness ${defense() >= raidStrength() ? 'ready' : 'at-risk'}">
      ${defense() >= raidStrength() ? '🛡️ Defenses ready' : '⚠️ Defenses need reinforcements'}</div>
    <div class="stat-row"><span class="k">Next raid in</span><span class="v ${S.raid.next < 30 ? 'bad' : ''}">${Math.max(0, Math.ceil(S.raid.next))}s</span></div>
    <div class="stat-row"><span class="k">Defense vs strength</span><span class="v ${defense() >= raidStrength() ? 'good' : 'bad'}">🛡️ ${defense().toFixed(0)} vs ${raidStrength()}</span></div>
    <div class="stat-row"><span class="k">Guards available</span><span class="v">${S.guards}</span></div>
    <div class="stat-row"><span class="k">Raids faced</span><span class="v">${S.raid.count}</span></div></div></section>
    <section class="research-view" aria-labelledby="research-title"><h3 id="research-title">🔬 Research</h3>
    ${hasBuilding('workshop') ? `
      ${S.research.id ? `<div class="stat-row"><span class="k">⏳ ${TECHS[S.research.id].name}</span><span class="v">${Math.max(0, Math.ceil(S.research.ends - S.playT))}s left</span></div>` : ''}
      ${Object.keys(TECHS).map(k => {
        const t = TECHS[k], done = S.techs[k], busy = !!S.research.id;
        return `<div class="stat-row"><span class="k" title="${t.desc}">${t.icon} ${t.name}${done ? ' ✅' : ''}</span>
          ${done ? '' : `<button class="btn small" data-action="research" data-id="${k}" ${!busy && canAfford(t.cost) ? '' : 'disabled'}>${costStr(t.cost)} · ${t.dur}s</button>`}</div>`;
      }).join('')}` : '<p>Build a 🔧 Workshop to unlock research projects.</p>'}</section>
    <div class="stat-row survival-time"><span class="k">Survived</span><span class="v">${mins} min</span></div>
    <button class="btn danger" data-action="reset">🗑️ New Game (wipe save)</button>`;
  setPanelMarkup(panelMode === 'heroes'
    ? `<div class="panel-screen panel-screen--heroes"><button class="btn secondary panel-back" data-action="home" aria-label="Back to settlement">← Settlement</button>${heroesHtml}</div>`
    : `<div class="panel-screen panel-screen--home">${homeHtml}${heroesHtml}${systemsHtml}</div>`);
}

// ---------- World map overlay ----------
function renderWorldMap() {
  const el = document.getElementById('worldmap');
  if (!mapOpen) { el.classList.add('hidden'); worldMapKey = ''; return; }
  el.classList.remove('hidden');
  const ringOpen = r => r === 1 || S.world.some(n => n.ring === r - 1 && n.done);
  const infoFor = n => n.kind === 'village' ? `+${n.pop} survivors`
    : n.req ? `needs ${n.req} ⚔️ — ${costStr(n.loot)}` : costStr(n.loot);
  const statusFor = n => {
    const locked = !ringOpen(n.ring);
    return n.done ? '✅ secured'
      : n.active ? `⏳ ${Math.max(0, Math.ceil(S.exped[n.hero].ends - S.playT))}s`
      : locked ? `🔒 ${infoFor(n)}` : infoFor(n);
  };
  const key = S.world.map(n => {
    const locked = !ringOpen(n.ring);
    const needsGuards = !!(n.req && S.guards < n.req);
    return `${n.id}:${n.done ? 1 : 0}${n.active ? 1 : 0}${locked ? 1 : 0}${needsGuards ? 1 : 0}`;
  }).join('|');
  const active = document.activeElement;
  const focusAction = el.contains && active && el.contains(active) && active.dataset
    ? active.dataset.action : '';
  const focusId = focusAction === 'send-node' && active.dataset ? active.dataset.id : '';
  if (key !== worldMapKey) {
    worldMapKey = key;
    const dots = S.world.map(n => {
      let d = '';
      const nx = 50 + (n.x - 50) * 0.8, ny = 50 + (n.y - 50) * 0.8;
      for (let k = 1; k <= 4; k++) {
        const fx = 50 + (nx - 50) * k / 5, fy = 50 + (ny - 50) * k / 5;
        d += `<span class="wm-dot" aria-hidden="true" style="left:${fx}%;top:${fy}%"></span>`;
      }
      return d;
    }).join('');
    el.innerHTML = `
      <section class="wm-screen" aria-labelledby="wm-title"><header class="wm-head"><h2 id="wm-title">🗺️ The Frozen Frontier</h2>
        <span class="wm-stats" data-map-stats></span>
        <button class="btn small secondary wm-close" data-action="close-map" aria-label="Close world map">Close</button></header>
      <div class="wm-layout"><div class="wm-field screen-art" role="group" aria-label="Frontier sites around Emberhold">
        <div class="wm-water" aria-hidden="true"></div><div class="wm-home" aria-hidden="true"><span class="wm-home-art scene-illustration scene-illustration--map-home">🏔️</span></div>
        ${dots}
        ${S.world.map(n => {
          const locked = !ringOpen(n.ring);
          const cls = n.done ? 'done' : n.active ? 'active' : locked ? 'locked' : '';
          const disabled = locked || n.active || n.done;
          const info = infoFor(n), status = statusFor(n);
          const x = 50 + (n.x - 50) * 0.8, y = 50 + (n.y - 50) * 0.8;
          return `<button type="button" class="wm-node wm-node--${n.kind} wm-node--ring-${n.ring} ${cls}" style="left:${x}%;top:${y}%" data-action="send-node" data-id="${n.id}"
              aria-label="${n.name}: ${status}" title="${n.name}: ${info} (${n.travel}s round trip)" ${disabled ? 'disabled' : ''}>
            <span class="wm-island" aria-hidden="true"><span class="ni">${KIND_ICON[n.kind]}</span></span>
            <span class="wm-node-name">${n.name}</span><small data-node-status="${n.id}">${status}</small></button>`;
        }).join('')}
      </div><aside class="wm-info-card screen-controls"><h3>Explore the frontier</h3>
        <p>Send a free hero to a nearby site. Secure a site to open the next ring.</p>
        <div class="wm-info-stat"><span>Sites secured</span><strong data-map-sites>${S.nodesDone} / ${S.world.length}</strong></div>
        <div class="wm-info-stat"><span>Guards ready</span><strong data-map-guards>${S.guards}</strong></div>
        <div class="wm-legend"><span>📦 Supplies</span><span>🏚️ Ruins</span><span>🏘️ Survivors</span><span>🐺 Beasts</span></div>
      </aside></div></section>`;
    if (el.querySelector) {
      const selector = mapFocusOnOpen ? '[data-action="close-map"]'
        : focusId ? `[data-action="send-node"][data-id="${focusId}"]`
        : focusAction === 'close-map' ? '[data-action="close-map"]' : '';
      let target = selector && el.querySelector(selector);
      if (target && target.disabled) target = el.querySelector('[data-action="close-map"]');
      if (target && target.focus) target.focus();
    }
    mapFocusOnOpen = false;
  }
  if (el.querySelector) {
    const stats = el.querySelector('[data-map-stats]');
    if (stats) stats.textContent = `${S.nodesDone}/${S.world.length} secured · ⚔️ ${S.guards} guards ready`;
    const sites = el.querySelector('[data-map-sites]');
    if (sites) sites.textContent = `${S.nodesDone} / ${S.world.length}`;
    const guards = el.querySelector('[data-map-guards]');
    if (guards) guards.textContent = String(S.guards);
    for (const n of S.world) {
      const status = statusFor(n);
      const node = el.querySelector(`[data-node-status="${n.id}"]`);
      if (node) node.textContent = status;
      const button = el.querySelector(`[data-action="send-node"][data-id="${n.id}"]`);
      if (button) button.setAttribute('aria-label', `${n.name}: ${status}`);
    }
  }
}

// ---------- Panel + buildbar actions ----------
function handleAction(action, ds = {}) {
  if (action === 'build') {
    buildMode = (buildMode === ds.type) ? null : ds.type;
    if (buildMode) paletteOpen = true;         // keep the palette open while placing
    renderBuildbar();
    return;
  }
  if (action === 'toggle-build') { paletteOpen = !paletteOpen; renderBuildbar(); return; }
  if (action === 'heroes') { selected = null; panelMode = 'heroes'; renderPanel(); setSheet(true); return; }
  if (action === 'home') { selected = null; panelMode = 'home'; renderPanel(); return; }
  if (action === 'select-hero') {
    if (HEROES[ds.hero]) { heroFocus = ds.hero; selected = null; panelMode = 'heroes'; renderPanel(); }
    return;
  }
  if (action === 'train') {
    const c = heroTrainCost();
    if (S.heroLvl < 10 && canAfford(c)) {
      pay(c); S.heroLvl++;
      toast(`⭐ Heroes trained to shared Lv.${S.heroLvl}!`);
      renderPanel();
    }
    return;
  }
  if (action === 'send') {
    const h = ds.hero, m = MISSIONS.find(mm => mm.id === ds.mission);
    if (S.heroes[h] && !S.exped[h] && m) {
      S.exped[h] = { mission: m.id, ends: S.playT + m.dur };
      toast(`${HEROES[h].icon} ${HEROES[h].name.split(' ')[0]} departed: ${m.name} (${m.dur}s) — buff paused while away.`);
      renderPanel();
    }
    return;
  }
  if (action === 'open-map')  {
    if (!mapOpen) { mapOpener = document.activeElement || null; mapFocusOnOpen = true; }
    mapOpen = true; renderWorldMap(); return;
  }
  if (action === 'close-map') {
    mapOpen = false; renderWorldMap();
    const opener = mapOpener; mapOpener = null;
    if (opener && opener.focus) opener.focus();
    return;
  }
  if (action === 'send-node') {
    const n = S.world.find(w => w.id === ds.id);
    if (!n || n.done || n.active) return;
    const ringOpen = n.ring === 1 || S.world.some(w => w.ring === n.ring - 1 && w.done);
    if (!ringOpen) { toast('Secure a nearer site first!', 'warn'); return; }
    if (n.req && S.guards < n.req) { toast(`Need ${n.req} ⚔️ guards — train them in a Barracks!`, 'warn'); return; }
    const hero = ['asha', 'bram', 'nyra'].find(h => S.heroes[h] && !S.exped[h]);
    if (!hero) { toast('No hero available — everyone is out!', 'warn'); return; }
    if (n.req) { S.guards -= n.req; n.guards = n.req; }
    n.active = true;
    n.hero = hero;
    S.exped[hero] = { mission: 'node:' + n.id, ends: S.playT + n.travel };
    toast(`🗺️ ${HEROES[hero].name.split(' ')[0]} leads an expedition to <b>${n.name}</b> (${n.travel}s)!`);
    renderWorldMap();
    return;
  }
  if (action === 'train-guard') {
    if (S.training.queue < 3 && canAfford(GUARD_COST)) {
      pay(GUARD_COST);
      S.training.queue++;
      if (S.training.queue === 1) S.training.ends = S.playT + 20;
      renderPanel();
    }
    return;
  }
  if (action === 'research') {
    const t = TECHS[ds.id];
    if (t && hasBuilding('workshop') && !S.techs[ds.id] && !S.research.id && canAfford(t.cost)) {
      pay(t.cost);
      S.research = { id: ds.id, ends: S.playT + t.dur };
      toast(`🔬 Researching <b>${t.name}</b>… (${t.dur}s)`);
      renderPanel();
    }
    return;
  }
  if (action === 'fish-cast') { castLine(); renderPanel(); renderFishgame(); return; }
  if (action === 'fish-hook') { hookFish(); renderPanel(); renderFishgame(); return; }
  if (action === 'fish-cancel') {
    if (S.fishing) { S.fishing = null; toast('🎣 Fishing canceled.'); }
    renderPanel(); renderFishgame(); return;
  }
  if (action === 'overdrive') {
    if (S.overdrive) { S.overdrive = false; }
    else if (S.res.coal >= 10) { S.overdrive = true; toast('🔥 <b>OVERDRIVE!</b> The Furnace blazes — heat radius +1, coal burning 2×!'); }
    else toast('Need 10+ 🪨 to overdrive!', 'warn');
    renderPanel();
    return;
  }
  if (action === 'reset') {
    if (confirm('Wipe your settlement and start over?')) { localStorage.removeItem(SAVE_KEY); location.reload(); }
    return;
  }
  if (!selected) return;
  const t = tile(selected.x, selected.y);
  if (!t || !t.b) return;
  const b = t.b;
  const def = b.type === 'furnace' ? FURNACE : BUILDINGS[b.type];

  if (action === 'close') { selected = null; panelMode = 'home'; setSheet(false); renderPanel(); }
  else if (action === 'toggle-furnace') {
    if (S.furnaceOn) S.furnaceOn = false;
    else if (S.res.coal >= 1) S.furnaceOn = true;
    else toast('Need at least 1 🪨 to relight!', 'warn');
    renderPanel();
  }
  else if (action === 'worker-plus') {
    if (b.workers < def.slots && assignedTotal() < healthy()) { b.workers++; }
    else if (assignedTotal() >= healthy()) toast('No healthy survivors available!', 'warn');
    renderPanel();
  }
  else if (action === 'worker-minus') { if (b.workers > 0) b.workers--; renderPanel(); }
  else if (action === 'upgrade') {
    const c = upgradeCost(b);
    if (canAfford(c)) {
      pay(c); b.level++;
      toast(`⬆️ ${def.name} upgraded to Lv.${b.level}!`);
      renderPanel(); renderBuildbar();
    }
  }
  else if (action === 'demolish') {
    const c = BUILDINGS[b.type].cost;
    S.res.wood += Math.floor((c.wood || 0) / 2);
    if (b.type === 'fishery') S.fishing = null;    // line goes with the hut
    t.b = null; selected = null;
    renderPanel(); renderBuildbar();
  }
}

// ---------- Input ----------
function canvasTile(e) {
  if (R3) return R3.tileFromEvent(e);
  const rect = canvas.getBoundingClientRect();
  const scale = canvas.width / rect.width;
  return {
    x: Math.floor((e.clientX - rect.left) * scale / TILE),
    y: Math.floor((e.clientY - rect.top) * scale / TILE),
  };
}

function handleTileClick(x, y) {
  const t = tile(x, y);
  if (!t) return;
  if (S.crate && S.crate.x === x && S.crate.y === y) { collectCrate(); return; }
  if (S.treasure && S.treasure.x === x && S.treasure.y === y) { digTreasure(); return; }
  if (S.fishing && S.fishing.x === x && S.fishing.y === y) {
    hookFish(); renderPanel(); renderFishgame(); return;
  }
  if (buildMode) { tryPlace(x, y); return; }
  selected = t.b ? { x, y } : null;
  panelMode = 'home';
  if (selected) setSheet(true);
  renderPanel();
}
canvas.addEventListener('click', e => {
  const { x, y } = canvasTile(e);
  handleTileClick(x, y);
});
canvas.addEventListener('mousemove', e => { hoverTile = canvasTile(e); });
canvas.addEventListener('mouseleave', () => { hoverTile = null; });
canvas.addEventListener('contextmenu', e => {
  e.preventDefault();
  buildMode = null; selected = null; setSheet(false);
  renderBuildbar(); renderPanel();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && S.fishing) {
    S.fishing = null; toast('🎣 Fishing canceled.'); renderPanel(); renderFishgame(); return;
  }
  if (e.key === 'Escape' && mapOpen) { handleAction('close-map'); return; }
  const dialog = mapOpen ? document.getElementById('worldmap') : S.fishing ? fishgameEl : null;
  if (e.key === 'Tab' && dialog && dialog.querySelectorAll) {
    const controls = [...dialog.querySelectorAll('button:not([disabled])')];
    if (controls.length) {
      const first = controls[0], last = controls[controls.length - 1];
      if (e.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        e.preventDefault(); first.focus();
      }
    }
  }
  if (e.key === 'Escape') { buildMode = null; selected = null; setSheet(false); renderBuildbar(); renderPanel(); }
});
buildbar.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (el) handleAction(el.dataset.action, el.dataset);
});
panelBody.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (el) handleAction(el.dataset.action, el.dataset);
});
document.getElementById('worldmap').addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (el) handleAction(el.dataset.action, el.dataset);
});
fishgameEl.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (el) handleAction(el.dataset.action, el.dataset);
});

// ---------- Offline (idle) earnings ----------
function applyOfflineProgress() {
  const now = Date.now();
  const savedAt = Number(S.savedAt);
  const away = Number.isFinite(savedAt) ? Math.max(0, (now - savedAt) / 1000) : 0;
  S.savedAt = now; // make resume processing idempotent before the next periodic save
  if (away < 60) return;
  const dt = Math.min(away, 2 * 3600);           // cap at 2 hours
  const before = { ...S.res };
  const offlineRate = 0.5;                       // 50% efficiency while away
  let remaining = dt;
  let furnaceWentOut = false;
  while (remaining > 1e-6) {
    if (S.furnaceOn && S.res.coal <= 0) {
      S.furnaceOn = false;
      furnaceWentOut = true;
    }
    const r = computeRates();
    let step = remaining;
    if (S.furnaceOn && r.coal < 0) {
      const untilFlameout = S.res.coal / (-r.coal * offlineRate);
      if (untilFlameout < step) step = untilFlameout;
    }
    if (!(step > 0)) break;
    for (const k of Object.keys(r)) S.res[k] = Math.max(0, (S.res[k] || 0) + r[k] * step * offlineRate);
    remaining = Math.max(0, remaining - step);
    if (S.furnaceOn && S.res.coal <= 1e-6) {
      S.res.coal = 0;
      S.furnaceOn = false;
      furnaceWentOut = true;
    }
  }
  const gained = {};
  for (const k of Object.keys(before)) gained[k] = S.res[k] - before[k];
  const parts = Object.keys(gained).filter(k => Math.abs(gained[k]) >= 1)
    .map(k => `${RES_META[k].icon} ${gained[k] > 0 ? '+' : ''}${fmt(gained[k])}`);
  const capped = away > dt ? ' (2 h cap)' : '';
  toast(`🕰️ While you were away (${Math.round(dt / 60)} min${capped}): ${parts.join('  ')}`);
  if (furnaceWentOut) toast('🥶 The Furnace went out while you were away; heat-driven production stopped.', 'warn');
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { save(); return; }
  applyOfflineProgress();
  save();
  renderTopbar();
  renderBuildbar();
  renderPanel();
  if (mapOpen) renderWorldMap();
});

// ---------- Main loop ----------
let last = performance.now();
let uiT = 0;

// Under the app shell (<body data-shell>) the settlement starts asleep behind the Fishery.
let cityPaused = !!(document.body && document.body.dataset && 'shell' in document.body.dataset);
let canvasReady = false;
/** Build the settlement's 3D scene the first time it is really shown: phones that only
 *  play the Fishery never pay for a second graphics context. Falls back to canvas 2D. */
function startRenderer() {
  canvasReady = true;
  if (globalThis.FrostRenderer3D) {
    try {
      R3 = globalThis.FrostRenderer3D.create({
        canvas,
        state: () => S,
        GRID, BUILDINGS, FURNACE,
        cheby, heatRadius, darkness, workerScale,
        canPlace: (x, y) => canPlace(x, y),
        getBuildMode: () => buildMode,
        getSelected: () => selected,
        getHover: () => hoverTile,
      });
      R3.init();
    } catch (err) {
      console.warn('3D renderer unavailable, falling back to 2D:', err);
      R3 = null;
    }
  }
  if (!R3) ctx = canvas.getContext('2d');
}
function frame(now) {
  if (cityPaused) { last = now; requestAnimationFrame(frame); return; }   // another game mode is on screen
  if (!canvasReady) startRenderer();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  tick(dt);
  draw(now, dt);
  renderFishgame();
  uiT += dt;
  if (uiT > 0.5) {          // refresh DOM UI at 2 Hz
    uiT = 0;
    renderTopbar();
    renderBuildbar();
    renderPanel();
    if (mapOpen) renderWorldMap();
  }
  requestAnimationFrame(frame);
}

// Test/debug hook (harmless in production).
globalThis.__frost = {
  state: () => S, act: handleAction, click: handleTileClick, startEvent,
  // The shell pauses the settlement while the fishery or battle is on screen; time spent away
  // is credited at the usual offline rate when the player returns.
  pause() { if (cityPaused) return; cityPaused = true; save(); },
  resume() {
    if (!cityPaused) return;
    cityPaused = false; applyOfflineProgress(); save();
    renderTopbar(); renderBuildbar(); renderPanel(); if (mapOpen) renderWorldMap();
    last = performance.now();
  },
};

// ---------- Init ----------
(function init() {
  const hadSave = load();
  if (!hadSave) S = freshState();
  renderTopbar();
  renderBuildbar();
  renderPanel();
  if (hadSave) {
    applyOfflineProgress();
    toast('❄️ Welcome back to Emberhold, Chief.');
  } else {
    toast('🔥 Welcome to Emberhold! Build a <b>Coal Mine</b> before the Furnace eats your starting coal!');
  }
  requestAnimationFrame(frame);
})();

})();
