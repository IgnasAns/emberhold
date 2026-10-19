// Capture the City (settlement) screens at 16:9 — the Fishery's shots come from tools/store-shots.mjs.
// Output: play-store/qa/city-*.png
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'emberhold-qa-'));
const browser = spawn(chromePath, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--remote-debugging-port=9233', `--user-data-dir=${profile}`, '--window-size=1280,720',
  'about:blank',
], { stdio: 'ignore', windowsHide: true });

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
let nextId = 1;
const pending = new Map();
function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(`${expression}: ${result.exceptionDetails.text} ${result.exceptionDetails.exception?.description || ''}`);
  return result.result?.value;
}
async function capture(name) {
  await delay(450);
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const names = {
    home: '1-landscape-home.png', furnace: '2-furnace.png',
    heroes: '3-heroes.png', map: '4-frontier.png', fishing: '5-fishing.png',
  };
  fs.mkdirSync(path.join(root, 'play-store', 'qa'), { recursive: true });
  const output = path.join(root, 'play-store', 'qa', 'city-' + names[name]);
  fs.writeFileSync(output, Buffer.from(data, 'base64'));
  console.log(output);
}

try {
  let tabs;
  for (let i = 0; i < 60; i++) {
    try { tabs = await (await fetch('http://127.0.0.1:9233/json/list')).json(); break; }
    catch { await delay(100); }
  }
  const tab = tabs?.find(item => item.type === 'page');
  if (!tab) throw new Error('Chrome debugging page unavailable');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (!message.id) return;
    const p = pending.get(message.id);
    if (!p) return;
    pending.delete(message.id);
    if (message.error) p.reject(new Error(message.error.message));
    else p.resolve(message.result);
  });
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pathToFileURL(path.join(root, 'index.html')).href });
  await evaluate("EmberholdApp.setMode('city')");
  await delay(4700); // let the welcome toast clear before captures
  await capture('home');
  await evaluate("document.querySelector('.b-heroes').click()");
  await capture('heroes');
  await evaluate("document.querySelector('#sheet-toggle').click(); document.querySelector('#game').dispatchEvent(new MouseEvent('click', {clientX: 640, clientY: 435, bubbles: true}))");
  if (await evaluate("document.querySelector('#sidepanel').className") !== 'open')
    throw new Error('Furnace panel did not open from the live canvas');
  await capture('furnace');
  await evaluate("document.querySelector('#sheet-toggle').click(); document.querySelector('.b-map').click()");
  if (await evaluate("document.querySelector('#worldmap').classList.contains('hidden')"))
    throw new Error('Frontier map did not open');
  await capture('map');
  await evaluate("document.querySelector('.wm-close').click(); document.querySelector('.b-build').click(); document.querySelector('[data-type=fishery]').click()");
  let fisheryPoint;
  for (const [x, y] of [[640, 510], [700, 490], [580, 490], [680, 460], [560, 450], [750, 470], [600, 540]]) {
    await evaluate(`document.querySelector('#game').dispatchEvent(new MouseEvent('click', {clientX:${x},clientY:${y},bubbles:true}))`);
    if (await evaluate("document.querySelector('#panel-body .detail-header')?.innerText.includes('FISHERY') || false")) {
      fisheryPoint = [x, y];
      break;
    }
  }
  if (fisheryPoint) {
    const [x, y] = fisheryPoint;
    await evaluate(`document.querySelector('#game').dispatchEvent(new MouseEvent('click', {clientX:${x},clientY:${y},bubbles:true})); document.querySelector('[data-action=fish-cast]').click()`);
    if (await evaluate("document.querySelector('#fishgame').classList.contains('hidden')"))
      throw new Error('Fishing scene did not open');
    await capture('fishing');
  } else console.log('Fishing screenshot skipped: no free heated tile found in visual probe');
} finally {
  socket?.close();
  browser.kill();
}
