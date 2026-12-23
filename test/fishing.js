// Fishing & treasure test: Fishery building, cast/bite/hook minigame,
// early-pull and got-away paths, buried treasure glints, angler quests.
'use strict';
const fs = require('fs');
const path = require('path');

// ---- fake DOM (same stubs as smoke.js / systems.js) ----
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

run(50);                                                    // ~5s warm-up
S.res.wood = 500; S.res.coal = 500; S.res.food = 500; S.res.steel = 100;

// --- build a Fishery through the real pipeline (8,8 is melted & empty) ---
F.act('build', { type: 'fishery' });
F.click(8, 8);
const fhut = S.tiles[8 * 15 + 8].b;
if (!fhut || fhut.type !== 'fishery') throw new Error('fishery placement failed');

// --- panel exposes the fishing controls ---
F.click(8, 8);                                              // select it
if (!els['panel-body'].innerHTML.includes('Ice Fishing')) throw new Error('panel missing fishing section');
if (!els['panel-body'].innerHTML.includes('fish-cast')) throw new Error('panel missing cast button');

// --- cast, then pull too early: fish scatters, nothing caught ---
F.act('fish-cast', {});
if (!S.fishing || S.fishing.phase !== 'wait') throw new Error('cast did not start waiting phase');
if (!els.fishgame.innerHTML.includes('ICE FISHING')) throw new Error('fishing overlay did not open');
if (!els.fishgame.innerHTML.includes('fg-scene screen-art') || !els.fishgame.innerHTML.includes('fg-controls screen-controls'))
  throw new Error('fishing scene and controls did not render');
if (!els.fishgame.innerHTML.includes('CANCEL') || !els.fishgame.innerHTML.includes('REEL'))
  throw new Error('overlay missing CANCEL/REEL buttons');
F.act('fish-cancel', {});
if (S.fishing) throw new Error('cancel should end the fishing attempt');
F.act('fish-cast', {});
F.act('fish-hook', {});
if (S.fishing) throw new Error('early pull should clear the line');
if (S.fishCaught !== 0) throw new Error('early pull should not catch');

// --- cast again, wait for the bite, hook via tile click ---
F.act('fish-cast', {});
for (let i = 0; i < 100 && S.fishing && S.fishing.phase === 'wait'; i++) run(1);
if (!S.fishing || S.fishing.phase !== 'bite') throw new Error('bite never came within 10s');
run(6);                                                     // let the UI refresh (2 Hz)
if (!els.envbar.innerHTML.includes('BITE!')) throw new Error('envbar missing BITE pill');
const food0 = S.res.food;
F.click(8, 8);                                              // hook by clicking the fishery tile
if (S.fishing) throw new Error('hook did not resolve the catch');
if (S.fishCaught !== 1) throw new Error('fishCaught not incremented');
if (S.res.food <= food0) throw new Error('catch gave no food');

// --- bite window expires: it got away ---
F.act('fish-cast', {});
for (let i = 0; i < 100 && S.fishing && S.fishing.phase === 'wait'; i++) run(1);
if (!S.fishing || S.fishing.phase !== 'bite') throw new Error('second bite never came');
run(30);                                                    // 3s > 2s bite window
if (S.fishing) throw new Error('line should clear after the bite window');
if (S.fishCaught !== 1) throw new Error('escaped fish should not count');

// --- buried treasure glint spawns on frozen ground and can be dug up ---
S.treasureNext = 0.2;
run(8);
if (!S.treasure) throw new Error('treasure glint did not spawn');
const tr = S.treasure;
const cheby = Math.max(Math.abs(tr.x - 7), Math.abs(tr.y - 7));
if (cheby <= 2) throw new Error('treasure spawned inside the melted zone!');
if (!els.envbar.innerHTML.includes('ic-glint')) throw new Error('envbar missing treasure pill');
const wood0 = S.res.wood;
F.click(tr.x, tr.y);
if (S.treasure) throw new Error('treasure not dug up on click');
if (S.treasuresFound !== 1) throw new Error('treasuresFound not tracked');
if (S.res.wood <= wood0) throw new Error('treasure gave no loot');

// --- treasure expires if ignored ---
S.treasureNext = 0.2;
run(8);
if (!S.treasure) throw new Error('second treasure did not spawn');
run(300);                                                   // 30s > 25s lifetime
if (S.treasure) throw new Error('treasure should fade when ignored');
if (S.treasuresFound !== 1) throw new Error('expired treasure should not count');

// --- angler & digger quests auto-complete ---
S.fishCaught = 4;
S.treasuresFound = 3;
run(20);
if (!S.quests.q11) throw new Error('quest q11 (Ice Angler) did not complete');
if (!S.quests.q12) throw new Error('quest q12 (Snow Digger) did not complete');

// --- demolishing the Fishery clears a live line ---
S.res.wood = 500; S.res.food = 500;
F.act('build', { type: 'fishery' });
F.click(9, 8);                                              // places + selects
F.act('fish-cast', {});
if (!S.fishing) throw new Error('cast failed on rebuilt fishery');
F.act('demolish', {});
if (S.fishing) throw new Error('demolishing the fishery should clear the line');
if (S.tiles[8 * 15 + 9].b) throw new Error('demolish did not remove the building');

// --- everything persists ---
run(60);                                                    // cross a 5s save boundary
const save = JSON.parse(store.get('emberhold-save-v1'));
if (!save || save.fishCaught < 4) throw new Error('fishing stats not saved');
if (save.treasuresFound < 3) throw new Error('treasure stats not saved');

// --- a refresh keeps the page as it is: buttons under a finger and scrolled rows stay put ---
const toasts = document.getElementById('toasts');
F.act('build', { type: 'tent' });
if (!/buildpick/.test(document.getElementById('buildbar').innerHTML)) throw new Error('placing a building should show the slim strip, not the build row');
if (!F.closeTop()) throw new Error('Back should cancel placing first');
if (F.closeTop()) throw new Error('nothing left to close: Back should leave the City');

// --- the same message never stacks up ---
S.fishing = null; const before = toasts.children.length;
for (let i = 0; i < 4; i++) F.act('fish-cast', {});
if (toasts.children.length > before + 1) throw new Error('the same message was shown more than once');

console.log('FISHING OK');
console.log('  fisheryBuilt=true catchLoop=true earlyPull=true gotAway=true treasureDig=true quests(q11,q12)=true');

