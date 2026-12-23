'use strict';
const assert = require('node:assert/strict');
const clash = require('../js/clashgame.js');

// The battle rules must make deployment choices matter, without random outcomes.
const poor = clash._evaluateBattle(['mara', 'orin', 'tavi'], ['wall', 'wall', 'wall']);
assert.equal(poor.victory, false);
assert.equal(poor.held, 1);
assert.equal(poor.integrity, 24);
const start = clash._evaluateBattle(['mara', 'orin', 'tavi'], ['wedge', 'wall', 'wall']);
assert.equal(start.victory, true, 'a new player who just presses Start wins the first battle');
assert.equal(start.held, 2, 'but has one lane left to figure out');
const good = clash._evaluateBattle(['orin', 'mara', 'tavi'], ['wedge', 'wall', 'sweep']);
assert.equal(good.victory, true);
assert.equal(good.held, 3);
assert.equal(good.integrity, 100);
assert.equal(clash._evaluateBattle(['orin', null, 'tavi'], ['wedge', 'wall', 'sweep']).results[1].won, false);

// The ladder: the first battle is the old one, every later one is the same each time, winnable with a grown City, and bosses are the hard ones.
assert.deepEqual(clash._makeBattle(1), { level: 1, foes: ['raiders', 'siege', 'scouts'], mul: 1, boss: false });
let hardest = 0;
for (let level = 1; level <= 200; level++) {
  const battle = clash._makeBattle(level), again = clash._makeBattle(level);
  assert.deepEqual(battle, again); assert.equal(battle.foes.length, 3); assert.ok(new Set(battle.foes).size > 1);
  assert.equal(battle.boss, level % 5 === 0);
  let power = 1; while (clash._bestPlan(battle.foes, power, battle.mul).held < 2) power += .02;
  if (level < 10) assert.equal(power, 1, `battle ${level} can be won without the City`);
  assert.ok(power < 1 + level * .045, `battle ${level} needs an army of ${power}`); hardest = Math.max(hardest, power);
  if (level > 1) assert.ok(clash._lootOf(level).wood > clash._lootOf(level - 1).wood);
}
assert.ok(hardest > 3, 'a long way up');

// Minimal DOM / animation scheduler exercises the public API without WebGL.
const frames = new Map();
let frameId = 0;
global.requestAnimationFrame = fn => { const id = ++frameId; frames.set(id, fn); return id; };
global.cancelAnimationFrame = id => frames.delete(id);
global.document = {
  createElement: () => new FakeElement(),
  querySelector: () => null,
};
class FakeElement {
  constructor() {
    this.children = []; this.style = {}; this.dataset = {}; this.hidden = false;
    this.classList = { add() {}, remove() {}, toggle() {} };
    this.listeners = {};
    this._queried = {};
  }
  set innerHTML(value) { this._innerHTML = value; }
  get innerHTML() { return this._innerHTML || ''; }
  appendChild(el) { this.children.push(el); el.parentNode = this; return el; }
  remove() { if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); }
  setAttribute() {}
  addEventListener(name, callback) { this.listeners[name] = callback; }
  removeEventListener(name) { delete this.listeners[name]; }
  querySelector(selector) { return this._queried[selector] ||= new FakeElement(); }
  contains() { return true; }
  clickDataset(dataset) {
    const button = { dataset, closest: () => button };
    this.listeners.click({ target: button });
  }
  key(key) { this.listeners.keydown({ key }); }
}
function tick(now) {
  const batch = [...frames.values()]; frames.clear();
  for (const callback of batch) callback(now);
}
let clock = 0;
function runBattle() { for (let i = 0; i < 106; i++) { clock += 100; tick(clock); } }

const mount = new FakeElement();
const payouts = [];
const game = clash.create({ mount, onVictory: reward => payouts.push(reward) });
const root = mount.children[0];
assert.equal(root.hidden, true);
assert.equal(game.state().phase, 'planning');
game.show();
assert.equal(game.state().visible, true);
assert.deepEqual(game.state().formations, ['wedge', 'wall', 'wall']);
root.clickDataset({ formation: 'wall' });            // a bad plan: only one lane holds
root.clickDataset({ action: 'start' });
assert.equal(game.state().phase, 'battle');
runBattle();
assert.equal(game.state().phase, 'defeat');
assert.equal(game.state().integrity, 24);
assert.equal(payouts.length, 0);
root.clickDataset({ action: 'replay' });
assert.equal(game.state().phase, 'planning');
root.clickDataset({ hero: 'orin' }); // Swap Orin into the west lane, Mara goes center.
root.clickDataset({ formation: 'wedge' });
root.clickDataset({ lane: '2' });
root.clickDataset({ formation: 'sweep' });
assert.deepEqual(game.state().assignments, ['orin', 'mara', 'tavi']);
assert.deepEqual(game.state().formations, ['wedge', 'wall', 'sweep']);
root.clickDataset({ action: 'start' });
runBattle();
assert.equal(game.state().phase, 'victory');
assert.equal(game.state().results.held, 3);
assert.deepEqual(payouts, [{ wood: 65, coal: 45, food: 60, steel: 10 }]);
for (let i = 0; i < 40; i++) { clock += 100; tick(clock); }
root.clickDataset({ action: 'start' });
assert.equal(payouts.length, 1, 'a won battle pays once');
root.clickDataset({ action: 'replay' });
assert.equal(game.state().phase, 'planning');
const snapshot = game.state();
snapshot.assignments[0] = 'changed';
assert.equal(game.state().assignments[0], 'orin', 'state() returns a safe copy');
game.hide();
assert.equal(root.hidden, true);
assert.equal(frames.size, 0);
game.show(); root.key('Escape');
assert.equal(game.state().visible, false);
game.destroy(); game.destroy();
// with the shell's ladder: a win asks for the pay, the next plan is the next battle, a loss points to the City
{
  let level = 4, visits = 0; const box = new FakeElement(), pays = [];
  const ladder = { level: () => level, power: () => 1.5, canDouble: () => true, double() { pays.push('double'); } };
  const second = clash.create({ mount: box, ladder, onCity: () => visits++, onVictory: () => { level++; return '+$150 and 1 pearl'; } }), top = box.children[0];
  second.show(); assert.equal(second.state().battle.level, 4);
  const plan = clash._bestPlan(second.state().battle.foes, 1.5, second.state().battle.mul);
  plan.heroes.forEach((hero, i) => { top.clickDataset({ lane: String(i) }); top.clickDataset({ hero }); top.clickDataset({ formation: plan.forms[i] }); });
  top.clickDataset({ action: 'start' }); runBattle(); assert.equal(second.state().phase, 'victory');
  assert.match(top.querySelector('[data-result]').innerHTML, /BATTLE 4[^]*\+\$150 and 1 pearl[^]*data-action="double"[^]*Next battle/);
  top.clickDataset({ action: 'double' }); assert.deepEqual(pays, ['double']);
  top.clickDataset({ action: 'replay' }); assert.equal(second.state().battle.level, 5); assert.equal(second.state().battle.boss, true);
  top.clickDataset({ action: 'city' }); assert.equal(visits, 1);
  second.destroy();
}
assert.equal(game.state().destroyed, true);
assert.equal(mount.children.length, 0);
assert.throws(() => game.show(), /destroyed/);
console.log('Emberhold Clash tests passed');

// Optional real-browser visual/integration smoke: node test/clashgame.js --browser
if (process.argv.includes('--browser')) (async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const os = require('node:os');
  const http = require('node:http');
  const playwright = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
  const base = path.resolve(__dirname, '..');
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/css/clashgame.css"><style>html,body{margin:0;width:100%;height:100%;}#mount{width:100vw;height:100vh;}</style></head><body><div id="mount"></div><script src="/js/vendor/three.min.js"></script><script src="/js/clashgame.js"></script><script>window.payouts=[];window.battle=EmberholdClash.create({mount:document.getElementById('mount'),onVictory:r=>payouts.push(r)});battle.show();</script></body></html>`;
  const files = { '/js/vendor/three.min.js': 'application/javascript', '/js/clashgame.js': 'application/javascript', '/css/clashgame.css': 'text/css' };
  const server = http.createServer((req, res) => {
    if (req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(html); return; }
    if (!files[req.url]) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': files[req.url] });
    fs.createReadStream(path.join(base, req.url)).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await playwright.chromium.launch({ headless: true,
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args: ['--enable-webgl', '--use-angle=swiftshader', '--use-gl=angle'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.locator('.ehc-world canvas').waitFor();
    await page.screenshot({ path: path.join(os.tmpdir(), 'emberhold-clash-1280x720.png') });
    await page.setViewportSize({ width: 800, height: 450 });
    await page.screenshot({ path: path.join(os.tmpdir(), 'emberhold-clash-800x450.png') });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('[data-action="start"]').isVisible(), true);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.locator('[data-lane="1"]').click();
    await page.locator('[data-formation="wall"]').click();
    await page.locator('[data-lane="0"]').click();
    await page.locator('[data-hero="orin"]').click();
    await page.locator('[data-formation="wedge"]').click();
    await page.locator('[data-lane="2"]').click();
    await page.locator('[data-formation="sweep"]').click();
    assert.deepEqual(await page.evaluate(() => battle.state().assignments), ['orin', 'mara', 'tavi']);
    await page.locator('[data-action="start"]').click();
    await page.waitForTimeout(4200);
    await page.screenshot({ path: path.join(os.tmpdir(), 'emberhold-clash-engagement.png') });
    await page.locator('.ehc-result-card').waitFor({ timeout: 16000 });
    assert.equal(await page.evaluate(() => battle.state().phase), 'victory');
    assert.equal(await page.evaluate(() => payouts.length), 1);
    assert.deepEqual(errors, []);
    console.log('Browser smoke passed; screenshot: ' + path.join(os.tmpdir(), 'emberhold-clash-1280x720.png'));
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
