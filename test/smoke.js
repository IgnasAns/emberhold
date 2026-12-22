// Headless smoke test: stub browser APIs, run the game loop for ~300 sim-seconds.
'use strict';
const fs = require('fs');
const path = require('path');

// ---- fake DOM ----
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
const docListeners = {};
global.document = {
  hidden: false,
  getElementById: id => (els[id] = els[id] || new FakeEl(id)),
  createElement: () => new FakeEl('toast'),
  addEventListener: (type, fn) => { (docListeners[type] ||= []).push(fn); },
};
const store = new Map();
// Emulate a pre-steel save to cover resource-field migration.
const legacyTiles = Array.from({ length: 225 }, (_, i) => ({ x: i % 15, y: (i / 15) | 0, b: null }));
legacyTiles[7 * 15 + 7].b = { type: 'furnace', level: 1, workers: 0 };
legacyTiles[7 * 15 + 6].b = { type: 'tent', level: 1, workers: 0 };
legacyTiles[6 * 15 + 8].b = { type: 'sawmill', level: 1, workers: 2 };
legacyTiles[8 * 15 + 6].b = { type: 'hunter', level: 1, workers: 2 };
store.set('emberhold-save-v1', JSON.stringify({
  tiles: legacyTiles, res: { wood: 60, coal: 40, food: 50 }, savedAt: Date.now(),
}));
global.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
let rafCb = null;
global.requestAnimationFrame = cb => { rafCb = cb; };
global.confirm = () => false;

// ---- load game ----
const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'game.js'), 'utf8');
eval(code);
if (typeof globalThis.__frost.state().res.steel !== 'number') throw new Error('legacy save did not gain a steel resource field');

// ---- drive the loop: 3000 frames x 100ms = 300 sim-seconds ----
let now = 1000;
for (let i = 0; i < 3000; i++) {
  now += 100;
  const cb = rafCb; rafCb = null;
  cb(now);
  if (!rafCb) throw new Error('frame did not re-schedule');
}

// ---- assertions ----
const save = JSON.parse(store.get('emberhold-save-v1'));
if (!save) throw new Error('no save written');
if (typeof save.res.wood !== 'number' || isNaN(save.res.wood)) throw new Error('wood invalid');
if (typeof save.res.coal !== 'number' || isNaN(save.res.coal)) throw new Error('coal invalid');
if (typeof save.res.food !== 'number' || isNaN(save.res.food)) throw new Error('food invalid');
if (save.res.wood <= 60) throw new Error('sawmill never produced wood');
if (save.playT < 290) throw new Error('clock did not advance: ' + save.playT);
if (!els.resbar.innerHTML.includes('ic-wood')) throw new Error('resbar not rendered');
if (!els.buildbar.innerHTML.includes('Coal Mine')) throw new Error('buildbar not rendered');
if (!els['panel-body'].innerHTML.includes('Emberhold')) throw new Error('panel not rendered');
if (!save.storm) throw new Error('storm state missing');

// Live Steelworks production must update stock, not just the displayed rate.
const game = globalThis.__frost;
const state = game.state();
for (const t of state.tiles) if (t.b && t.b.type !== 'furnace') t.b.workers = 0;
const furnace = state.tiles.find(t => t.b && t.b.type === 'furnace').b;
furnace.level = 2;
state.furnaceOn = true;
state.storm.active = false; state.storm.next = 9999;
state.event.type = null; state.event.next = 9999;
state.raid.next = 9999;
state.pop = 8; state.sick = 0;
state.res.coal = 1000; state.res.food = 1000; state.res.steel = 0;
const steelTile = state.tiles.find(t => !t.b && Math.max(Math.abs(t.x - 7), Math.abs(t.y - 7)) <= 3);
if (!steelTile) throw new Error('no warm tile available for Steelworks check');
steelTile.b = { type: 'steelworks', level: 1, workers: 2 };
const steelBefore = state.res.steel;
now += 100;
{
  const cb = rafCb; rafCb = null; cb(now);
}
if (state.res.steel <= steelBefore) throw new Error('live Steelworks production did not add steel');

// Returning to a visible tab grants capped away earnings once and records the new save time.
for (const t of state.tiles) if (t.b && t.b.type !== 'furnace') t.b.workers = 0;
const sawmillTile = state.tiles.find(t => !t.b && Math.max(Math.abs(t.x - 7), Math.abs(t.y - 7)) <= 2);
if (!sawmillTile) throw new Error('no warm tile available for offline earnings check');
sawmillTile.b = { type: 'sawmill', level: 1, workers: 3 };
state.res.wood = 0; state.res.coal = 1000; state.res.food = 1000;
state.savedAt = Date.now() - 120_000;
global.document.hidden = false;
const onVisibility = (docListeners.visibilitychange || [])[0];
if (!onVisibility) throw new Error('visibility resume handler was not registered');
onVisibility();
if (state.res.wood < 80) throw new Error('resume did not grant offline wood earnings');
const woodAfterResume = state.res.wood;
onVisibility();
if (state.res.wood !== woodAfterResume) throw new Error('repeated resume event granted earnings twice');
const resumedSave = JSON.parse(store.get('emberhold-save-v1'));
if (resumedSave.res.wood !== woodAfterResume) throw new Error('resume earnings were not saved');

// A flameout during absence stops heat-dependent production at depletion time.
state.res.wood = 0; state.res.coal = 5; state.furnaceOn = true;
state.savedAt = Date.now() - 120_000;
onVisibility();
if (state.furnaceOn) throw new Error('offline coal depletion should put the Furnace out');
if (state.res.wood >= 80) throw new Error('offline production continued after the Furnace went out');

console.log('SMOKE OK');
console.log('  after 300 sim-seconds:',
  'wood=' + Math.floor(save.res.wood),
  'coal=' + Math.floor(save.res.coal),
  'food=' + Math.floor(save.res.food),
  'pop=' + save.pop,
  'furnaceOn=' + save.furnaceOn,
  'stormSeen=' + (save.storm.next < 140 || save.storm.active));
