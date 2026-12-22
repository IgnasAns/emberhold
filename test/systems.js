// Systems test: hero training, expeditions, raids, timed events, crates, watchtower.
'use strict';
const fs = require('fs');
const path = require('path');

// ---- fake DOM (same stubs as smoke.js) ----
class FakeEl {
  constructor(id) {
    this.id = id; this.children = []; this.style = {}; this.dataset = {};
    this.classList = { add() {}, remove() {}, toggle() {} };
    this._html = '';
  }
  set innerHTML(v) { this._html = v; }
  get innerHTML() { return this._html; }
  appendChild(c) { c._parent = this; this.children.push(c); return c; }
  get firstChild() { return this.children[0] || null; }
  remove() {
    if (this._parent) {
      const i = this._parent.children.indexOf(this);
      if (i >= 0) this._parent.children.splice(i, 1);
    }
  }
  addEventListener() {}
  closest() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 720, height: 720 }; }
  getContext() { return ctxStub; }
}
const gradStub = { addColorStop() {} };
const ctxStub = new Proxy({}, {
  get: (t, p) => (typeof p === 'string' ? (...a) => gradStub : undefined),
  set: () => true,
});
const els = {};
global.document = {
  getElementById: id => (els[id] = els[id] || new FakeEl(id)),
  createElement: () => new FakeEl('toast'),
  addEventListener() {},
};
const store = new Map();
global.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
let rafCb = null;
global.requestAnimationFrame = cb => { rafCb = cb; };
global.confirm = () => false;

eval(fs.readFileSync(path.join(__dirname, '..', 'js', 'game.js'), 'utf8'));

const F = globalThis.__frost;
if (!F) throw new Error('debug hook missing');
const S = F.state();

let now = 1000;
function run(frames) {
  for (let i = 0; i < frames; i++) {
    now += 100;
    const cb = rafCb; rafCb = null;
    cb(now);
    if (!rafCb) throw new Error('frame did not re-schedule');
  }
}

run(50);                       // ~5s warm-up
S.res.wood = 500; S.res.coal = 500; S.res.food = 500;   // stabilize so systems can run
S.pop = 12;                    // meet Bram's unlock condition
run(5);                        // let unlock checks fire
S.heroes.nyra = true;          // unlock remaining hero directly

// --- hero selection keeps expeditions reachable in the focused scene ---
F.act('heroes', {});
if (!els['panel-body'].innerHTML.includes('panel-screen--heroes') || !els['panel-body'].innerHTML.includes('mission-card'))
  throw new Error('focused hero expedition screen did not render');
F.act('select-hero', { hero: 'bram' });
if (!els['panel-body'].innerHTML.includes('hero-spotlight--bram') || !els['panel-body'].innerHTML.includes('data-hero="bram" data-mission="scout"'))
  throw new Error('hero selection did not update the mission controls');
F.act('home', {});
if (!els['panel-body'].innerHTML.includes('panel-screen--home')) throw new Error('settlement panel did not reopen');

// --- shared hero training ---
const lvl0 = S.heroLvl;
F.act('train', {});
if (S.heroLvl !== lvl0 + 1) throw new Error('training failed');

// --- expedition out and back ---
F.act('send', { hero: 'bram', mission: 'scout' });
if (!S.exped.bram) throw new Error('expedition did not start');
run(700);                      // 70s > 60s mission
if (S.exped.bram) throw new Error('expedition never returned');

// --- Frostfang raid resolves ---
S.raid.next = 0.2;
const raids0 = S.raid.count;
run(5);
if (S.raid.count !== raids0 + 1) throw new Error('raid did not resolve');

// --- timed event starts ---
S.event.next = 0.2;
run(5);
if (!S.event.type) throw new Error('event did not start');
const evSeen = S.event.type;

// --- supply crate click-to-collect ---
S.crate = { x: 5, y: 5, t: 30 };
const w0 = S.res.wood;
F.click(5, 5);
if (S.crate) throw new Error('crate not collected on click');
if (S.res.wood <= w0) throw new Error('crate gave no loot');

// --- watchtower placement through the real build pipeline ---
S.res.wood = 200;
F.act('build', { type: 'watchtower' });
F.click(7, 5);                 // melted, empty tile (cheby = 2)
const placed = S.tiles[5 * 15 + 7].b;
if (!placed || placed.type !== 'watchtower') throw new Error('watchtower placement failed');

// --- research: build workshop, run a project to completion ---
S.res.wood = 300; S.res.coal = 100; S.res.steel = 50;
F.act('build', { type: 'workshop' });
F.click(8, 8);
if (!S.tiles[8 * 15 + 8].b || S.tiles[8 * 15 + 8].b.type !== 'workshop') throw new Error('workshop placement failed');
F.act('research', { id: 'burners' });
if (!S.research.id) throw new Error('research did not start');
run(500);                                       // 50s > 45s project time
if (!S.techs.burners) throw new Error('research never completed');

// --- steelworks gated behind Furnace Lv.2 ---
F.act('build', { type: 'steelworks' });
F.click(9, 7);
if (S.tiles[7 * 15 + 9].b) throw new Error('steelworks placed without Furnace Lv.2!');
S.tiles[7 * 15 + 7].b.level = 2;                // upgrade furnace directly
F.click(9, 7);                                  // build mode still armed
const sw = S.tiles[7 * 15 + 9].b;
if (!sw || sw.type !== 'steelworks') throw new Error('steelworks placement failed at Furnace Lv.2');

// --- furnace overdrive ---
F.act('overdrive', {});
if (!S.overdrive) throw new Error('overdrive did not engage');
F.act('overdrive', {});
if (S.overdrive) throw new Error('overdrive did not disengage');
F.click(7, 7);
if (!els['panel-body'].innerHTML.includes('detail-view--furnace') || !els['panel-body'].innerHTML.includes('screen-art') ||
    !els['panel-body'].innerHTML.includes('data-action="upgrade"')) throw new Error('furnace detail controls did not render');
F.click(8, 6);
if (!els['panel-body'].innerHTML.includes('worker-assignment') || !els['panel-body'].innerHTML.includes('worker-stepper'))
  throw new Error('worker assignment controls did not render');

// --- quests auto-complete ---
run(20);
if (!S.quests.q1) throw new Error('quest q1 (Furnace Lv.2) did not auto-complete');
if (!S.quests.q4) throw new Error('quest q4 (Steelworks) did not auto-complete');

// --- barracks, guards, and the frontier world map ---
S.res.wood = 400; S.res.steel = 60; S.res.food = 300;
F.act('build', { type: 'barracks' });
F.click(6, 9);
if (!S.tiles[9 * 15 + 6].b || S.tiles[9 * 15 + 6].b.type !== 'barracks') throw new Error('barracks placement failed');
for (let i = 0; i < 4; i++) F.act('train-guard', {});
if (S.training.queue !== 3) throw new Error('guard queue should cap at 3, got ' + S.training.queue);
run(900);                                        // 90s -> 3 guards (20s each)
if (S.guards !== 3) throw new Error('guards not trained: ' + S.guards);
F.act('train-guard', {});
run(250);
if (S.guards !== 4) throw new Error('4th guard not trained');

// ring 2 is locked until a ring-1 site is secured
const wolf = S.world.find(n => n.name === 'Wolf Den');
if (!wolf) throw new Error('world missing Wolf Den');
F.act('send-node', { id: wolf.id });
if (wolf.active) throw new Error('ring-2 node sent while locked!');
const cache = S.world.find(n => n.ring === 1 && n.kind === 'cache');
F.act('send-node', { id: cache.id });
if (!cache.active) throw new Error('ring-1 expedition not started');
run(700);                                        // 70s > 60s travel
if (!cache.done) throw new Error('ring-1 node never resolved');

// now the wolf den (needs 4 guards)
F.act('send-node', { id: wolf.id });
if (!wolf.active) throw new Error('wolf den expedition not started');
if (S.guards !== 0) throw new Error('guards not committed to the fight');
run(1300);                                       // 130s > 120s travel
if (!wolf.done) throw new Error('wolf den never resolved');
if (S.nodesDone < 2) throw new Error('nodesDone not tracked: ' + S.nodesDone);

// world map overlay renders
F.act('open-map', {});
if (!els.worldmap.innerHTML.includes('Frozen Frontier')) throw new Error('world map did not render');
if (!els.worldmap.innerHTML.includes('wm-layout') || !els.worldmap.innerHTML.includes('wm-info-card'))
  throw new Error('world map scene and controls did not render');
const mapMarkup = els.worldmap.innerHTML;
run(10);                                         // live timer refresh must not rebuild map controls
if (els.worldmap.innerHTML !== mapMarkup) throw new Error('world map rebuilt its controls during a live refresh');
F.act('close-map', {});

// --- defense pill visible in env bar ---
F.click(0, 0);   // deselect -> default panel
run(10);
if (!els.envbar.innerHTML.includes('ic-shield')) throw new Error('envbar missing defense pill');
if (!els['panel-body'].innerHTML.includes('Frostfang')) throw new Error('panel missing raid section');

// --- everything persists ---
const save = JSON.parse(store.get('emberhold-save-v1'));
if (!save || save.raid.count < 1) throw new Error('raid state not saved');
if (save.heroLvl !== S.heroLvl) throw new Error('hero level not saved');

console.log('SYSTEMS OK');
console.log(`  heroLvl=${S.heroLvl} expeditionReturned=true raids=${S.raid.count} eventSeen=${evSeen} crateLooted=true watchtowerBuilt=true`);
