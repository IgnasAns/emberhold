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

// ---- load game ----
const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'game.js'), 'utf8');
eval(code);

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
if (!els.resbar.innerHTML.includes('🪵')) throw new Error('resbar not rendered');
if (!els.buildbar.innerHTML.includes('Coal Mine')) throw new Error('buildbar not rendered');
if (!els['panel-body'].innerHTML.includes('Emberhold')) throw new Error('panel not rendered');
if (!save.storm) throw new Error('storm state missing');

console.log('SMOKE OK');
console.log('  after 300 sim-seconds:',
  'wood=' + Math.floor(save.res.wood),
  'coal=' + Math.floor(save.res.coal),
  'food=' + Math.floor(save.res.food),
  'pop=' + save.pop,
  'furnaceOn=' + save.furnaceOn,
  'stormSeen=' + (save.storm.next < 140 || save.storm.active));
