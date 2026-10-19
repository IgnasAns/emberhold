'use strict';
// Run with: node test/dockgame.js. Pure gameplay state is tested without WebGL.
const assert = require('node:assert/strict');
const dock = require('../js/dockgame.js');
const { createModel, SAVE_KEY } = dock.__test;

function memory() {
  const values = new Map();
  return { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value), values };
}

const storage = memory();
const deliveries = [];
let model = createModel(storage, payload => deliveries.push(payload), () => 0);
assert.equal(model.capacity(), 6);
assert.equal(model.state().cash, 20);
assert.equal(model.catchFish(3), 3);
assert.equal(model.catchFish(99), 3, 'catch capped by physical crate capacity');
assert.equal(model.catchFish(1), 0, 'a full crate cannot accept more fish');
assert.equal(model.state().carried, 6);
assert.equal(model.state().fishCaught, 6);
assert.equal(model.upgrade('net'), false, 'cannot buy upgrade before earning money');
assert.equal(model.upgrade('invalid'), false);

model.addVisitor();
assert.equal(model.state().queue.length, 1);
assert.equal(model.state().queue[0].need, 2);
const delivery = model.deliver();
assert.deepEqual({ food: delivery.food, cash: delivery.cash, count: delivery.count }, { food: 18, cash: 77, count: 6 });
assert.equal(delivery.served, true);
assert.deepEqual(deliveries, [{ food: 18, cash: 77 }], 'callback receives exact credited resources');
assert.equal(model.state().cash, 97);
assert.equal(model.state().carried, 0);
assert.equal(model.deliver(), null, 'empty delivery is a no-op');
assert.equal(deliveries.length, 1);

assert.equal(model.upgrade('capacity'), true);
assert.equal(model.capacity(), 10);
assert.equal(model.state().cash, 57);
assert.equal(model.upgrade('net'), false);
assert.equal(model.catchFish(10), 10);
const second = model.deliver();
assert.equal(second.food, 30);
assert.equal(second.cash, 100);
assert.equal(model.state().cash, 157);
assert.equal(model.upgrade('net'), true);
assert.equal(model.state().net, 2);
assert.equal(model.state().cash, 87);
for (let i = 0; i < 7; i++) model.tick(1);
assert.equal(model.state().carried, 1, 'level 2 net catches passively');
assert.equal(model.state().queue.length, 1, 'visitor arrives automatically');

const before = model.state();
model = createModel(storage, null, () => 0);
assert.deepEqual(model.state(), before, 'progress survives re-creation');
const detached = model.state();
detached.cash = 999999;
assert.notEqual(model.state().cash, detached.cash, 'public state is a copy');

storage.setItem(SAVE_KEY, JSON.stringify({ cash: -4, carried: 900, capacity: 99, net: -2, dock: 99,
  queue: [{ need: -4, color: 90 }, { need: 300 }, {}, {}, {}] }));
model = createModel(storage, null, () => 0);
assert.equal(model.state().cash, 0);
assert.equal(model.state().capacity, 8);
assert.equal(model.state().dock, 5);
assert.equal(model.state().net, 1);
assert.equal(model.state().carried, model.capacity());
assert.equal(model.state().queue.length, 4);
assert.equal(model.state().queue[0].need, 1);

storage.setItem(SAVE_KEY, '{bad json');
model = createModel(storage, null, () => 0);
assert.equal(model.state().cash, 20, 'bad save starts safely');

assert.equal(typeof dock.create, 'function');
assert.throws(() => dock.create({}), /mount element/);
console.log('dockgame state tests passed');

// Optional real WebGL layout probe, with no files created inside the project:
// node test/dockgame.js --visual
if (process.argv.includes('--visual')) {
  const fs = require('node:fs');
  const path = require('node:path');
  const os = require('node:os');
  const { spawn } = require('node:child_process');
  const { pathToFileURL } = require('node:url');
  const root = path.resolve(__dirname, '..');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'emberhold-dock-qa-'));
  const browser = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new', '--no-sandbox', '--enable-unsafe-swiftshader', '--hide-scrollbars',
    '--remote-debugging-port=9241', `--user-data-dir=${profile}`, '--window-size=1280,720', 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  (async () => {
    let socket;
    try {
      let tabs;
      for (let i = 0; i < 50; i++) {
        try { tabs = await (await fetch('http://127.0.0.1:9241/json/list')).json(); break; }
        catch (_) { await delay(100); }
      }
      const tab = tabs && tabs.find(t => t.type === 'page');
      assert.ok(tab, 'headless Chrome opened');
      socket = new WebSocket(tab.webSocketDebuggerUrl);
      await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
      let seq = 0;
      const pending = new Map();
      socket.addEventListener('message', event => {
        const msg = JSON.parse(event.data);
        if (!msg.id) return;
        const item = pending.get(msg.id);
        if (!item) return;
        pending.delete(msg.id);
        msg.error ? item.reject(msg.error) : item.resolve(msg.result);
      });
      const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++seq; pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
      const evaluate = async expression => {
        const result = await send('Runtime.evaluate', { expression, returnByValue: true });
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
        return result.result.value;
      };
      await send('Page.enable'); await send('Runtime.enable');
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
      await send('Page.navigate', { url: pathToFileURL(path.join(root, 'index.html')).href });
      await delay(2200);
      const source = fs.readFileSync(path.join(root, 'js', 'dockgame.js'), 'utf8');
      const css = fs.readFileSync(path.join(root, 'css', 'dockgame.css'), 'utf8');
      await evaluate(`(() => {
        for (const id of ['app', 'fishgame', 'worldmap']) document.getElementById(id).style.display = 'none';
        const style = document.createElement('style'); style.textContent = ${JSON.stringify(css)}; document.head.appendChild(style);
        const mount = document.createElement('div'); mount.style.cssText = 'position:fixed;inset:0'; document.body.appendChild(mount);
        const script = document.createElement('script'); script.textContent = ${JSON.stringify(source)}; document.body.appendChild(script);
        window.dockProbe = EmberholdDock.create({ mount, onDeliver: value => { window.lastDockDelivery = value; } });
        dockProbe.show(); return !!mount.querySelector('canvas');
      })()`);
      await delay(800);
      let shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      const landscape = path.join(os.tmpdir(), 'emberhold-dock-landscape.png');
      fs.writeFileSync(landscape, Buffer.from(shot.data, 'base64'));
      const catchProbe = await evaluate(`(() => {
        const canvas = document.querySelector('.eh-dock__canvas');
        let error = '';
        window.addEventListener('error', event => { error = event.message; });
        const original = THREE.Raycaster.prototype.intersectObjects;
        THREE.Raycaster.prototype.intersectObjects = function(objects, recursive) {
          const hits = original.call(this, objects, recursive);
          window.lastDockRay = { objects: objects.length, hits: hits.length, firstVisible: objects[0]?.visible,
            firstParentVisible: objects[0]?.parent?.visible, firstPosition: objects[0]?.parent?.position?.toArray() };
          return hits;
        };
        for (let y = 260; y < 610; y += 16) for (let x = 590; x < 980; x += 16) {
          canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, bubbles: true }));
          if (dockProbe.state().carried >= 6) return { count: dockProbe.state().carried, error };
        }
        return { count: dockProbe.state().carried, state: dockProbe.state(), error, ray: window.lastDockRay, rect: canvas.getBoundingClientRect().toJSON(),
          stage: canvas.parentElement.getBoundingClientRect().toJSON(), panel: canvas.closest('.eh-dock').getBoundingClientRect().toJSON(),
          hidden: canvas.closest('.eh-dock').hidden, display: getComputedStyle(canvas.closest('.eh-dock')).display,
          mount: canvas.closest('.eh-dock').parentElement.getBoundingClientRect().toJSON(),
          mountDisplay: getComputedStyle(canvas.closest('.eh-dock').parentElement).display,
          mountStyle: canvas.closest('.eh-dock').parentElement.getAttribute('style'),
          viewport: [innerWidth, innerHeight] };
      })()`);
      assert.equal(catchProbe.count, 6, `real canvas hit testing fills the carrier: ${JSON.stringify(catchProbe)}`);
      shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      const loaded = path.join(os.tmpdir(), 'emberhold-dock-loaded.png');
      fs.writeFileSync(loaded, Buffer.from(shot.data, 'base64'));
      assert.equal(await evaluate("(document.querySelector('[data-dock-deliver]').click(), dockProbe.state().carried)"), 0);
      assert.equal(await evaluate('window.lastDockDelivery.food'), 18);
      await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 800, deviceScaleFactor: 1, mobile: true });
      await delay(400);
      shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      const portrait = path.join(os.tmpdir(), 'emberhold-dock-portrait.png');
      fs.writeFileSync(portrait, Buffer.from(shot.data, 'base64'));
      assert.equal(await evaluate("document.querySelector('.eh-dock__canvas') !== null"), true);
      console.log(`dockgame visual captures: ${landscape}, ${loaded}, ${portrait}`);
    } finally { socket?.close(); browser.kill(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
