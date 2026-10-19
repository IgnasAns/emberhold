// Headless-Chrome screenshot helper for visual QA.
//   node tools/shot.mjs <url|/path> <out.png>   (a /path is served from the project root automatically)
//   node tools/shot.mjs <url> <out.png> [--w=1280] [--h=720] [--dpr=1] [--wait=1500]
//        [--js="expression run after load"] [--js2="expression run after --wait2 ms"] [--wait2=800]
//        [--touch] [--logs] [--drag=x0,y0,x1,y1,holdMs] [--tdrag=x0,y0,x1,y1,holdMs] [--keep] [--key=w,ms]
// Prints console errors/warnings from the page. Uses software WebGL (SwiftShader).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from './serve.mjs';

const args = process.argv.slice(2);
let url = args[0];
const out = args[1];
if (!url || !out) { console.error('usage: node tools/shot.mjs <url> <out.png> [--w= --h= --dpr= --wait= --js= --js2= --wait2= --touch --logs]'); process.exit(2); }
const opt = {};
for (const a of args.slice(2)) {
  const m = /^--([a-z0-9]+)(?:=(.*))?$/s.exec(a);
  if (m) opt[m[1]] = m[2] === undefined ? true : m[2];
}
let local = null;
if (!/^(https?|file):/.test(url)) { local = await startServer(0); url = local.url + '/' + url.replace(/^[\/\\]+/, ''); }
const W = Number(opt.w) || 1280, H = Number(opt.h) || 720, DPR = Number(opt.dpr) || 1;
const chromePath = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const port = 9300 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'emberhold-shot-'));
const browser = spawn(chromePath, [
  '--headless=new', '--no-sandbox', '--hide-scrollbars', '--mute-audio',
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore', windowsHide: true });

const delay = ms => new Promise(r => setTimeout(r, ms));
let socket, nextId = 1;
const pending = new Map();
const logs = [];
function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`${expression}: ${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description || ''}`);
  return r.result?.value;
}
try {
  let tabs;
  for (let i = 0; i < 80; i++) {
    try { tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await delay(100); }
  }
  const tab = tabs?.find(t => t.type === 'page');
  if (!tab) throw new Error('Chrome debugging page unavailable');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  socket.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id) { const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } return; }
    if (m.method === 'Runtime.consoleAPICalled') {
      const t = m.params.type;
      if (opt.logs || t === 'error' || t === 'warning') logs.push(`[${t}] ${m.params.args.map(a => a.value ?? a.description ?? '').join(' ')}`);
    } else if (m.method === 'Runtime.exceptionThrown') {
      logs.push(`[exception] ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
    }
  });
  await new Promise(r => socket.addEventListener('open', r, { once: true }));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: !!opt.touch });
  if (opt.touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url });
  await delay(Number(opt.wait) || 1500);
  async function drag(spec) {
    const [x0, y0, x1, y1, hold] = spec.split(',').map(Number);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 8; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + (x1 - x0) * i / 8, y: y0 + (y1 - y0) * i / 8, button: 'left', buttons: 1 });
    await delay(hold || 500);
    if (!opt.keep) await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: y1, button: 'left', buttons: 0, clickCount: 1 });
  }
  async function tdrag(spec) {
    const [x0, y0, x1, y1, hold] = spec.split(',').map(Number);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
    for (let i = 1; i <= 8; i++) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 8, y: y0 + (y1 - y0) * i / 8, id: 1 }] });
    await delay(hold || 500);
    if (!opt.keep) await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  async function keyHold(spec) {
    const [k, ms] = spec.split(',');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text: k, code: 'Key' + k.toUpperCase(), windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) });
    await delay(Number(ms) || 500);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: 'Key' + k.toUpperCase(), windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) });
  }
  if (opt.drag) await drag(String(opt.drag));
  if (opt.tdrag) await tdrag(String(opt.tdrag));
  if (opt.key) await keyHold(String(opt.key));
  if (opt.js) { const v = await evaluate(String(opt.js)); if (v !== undefined) console.log('js →', typeof v === 'string' ? v : JSON.stringify(v)); }
  if (opt.js2) { await delay(Number(opt.wait2) || 800); const v = await evaluate(String(opt.js2)); if (v !== undefined) console.log('js2 →', typeof v === 'string' ? v : JSON.stringify(v)); }
  await delay(350);
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, Buffer.from(data, 'base64'));
  console.log('saved', out);
  if (logs.length) console.log(logs.slice(0, 30).join('\n'));
} finally {
  socket?.close();
  browser.kill();
  local?.server.close();
  setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ } process.exit(0); }, 400);
}
