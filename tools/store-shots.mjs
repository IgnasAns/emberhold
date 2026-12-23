// The store pictures: real moments from the game (tools/store-scenes.js) in a titled frame (tools/store-frame.html).
//   node tools/store-shots.mjs [--sizes=play,iphone] [--only=giants,book] [--out=play-store/screenshots] [--soft] [--noshop]
// --soft draws without the graphics card. --noshop leaves the shop out, for a version that has none.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, findChrome } from './serve.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([a-z]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true]; }));
const SIZES = { play: [1080, 1920, 0.182], iphone: [1320, 2868, 0.172] };        // width, height, share of the height for the title
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(root, args.out || 'play-store/screenshots');
const local = await startServer(0);
const port = 9600 + Math.floor(Math.random() * 150);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'emberhold-shots-'));
const browser = spawn(findChrome(), ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--mute-audio', '--use-gl=angle', ...(args.soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11']),
  '--ignore-gpu-blocklist', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1080,1920', 'about:blank'],
{ stdio: 'ignore', windowsHide: true });
const delay = ms => new Promise(r => setTimeout(r, ms));
let socket, nextId = 1;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description || ''}`);
  return r.result?.value;
}
const size = (width, height, deviceScaleFactor) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
const picture = async (format, quality) => (await send('Page.captureScreenshot', { format, quality, fromSurface: true })).data;
const source = f => fs.readFileSync(path.join(root, 'tools', f), 'utf8') + '; 1';
async function open(url, ready) {
  await send('Page.navigate', { url: local.url + url });
  for (let i = 0; i < 150; i++) { await delay(100); if (await evaluate(ready).catch(() => false)) return; }
  throw new Error('page did not start: ' + url);
}
const GAME = 'location.pathname === "/index.html" && !!(window.EmberholdApp && EmberholdApp.fishery && EmberholdApp.fishery.view)';

try {
  let tabs;
  for (let i = 0; i < 80; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await delay(100); } }
  socket = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  socket.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id) { const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } } });
  await new Promise(r => socket.addEventListener('open', r, { once: true }));
  await send('Page.enable'); await send('Runtime.enable');
  // the same dice every time, so a picture can be made again
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '{ let a = 7; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }' });
  await size(412, 640, 1);
  await open('/index.html', GAME);
  await evaluate(source('store-scenes.js'));
  const scenes = (await evaluate('StoreScenes.scenes.map((s, i) => ({ n: i + 1, name: s.name, title: s.title, sky: s.sky, save: JSON.stringify(s.save()) }))')).filter(s => (!args.only || args.only.split(',').includes(s.name)) && !(args.noshop && s.name === 'outfits'));
  for (const kind of (args.sizes || 'play,iphone').split(',')) {
    const [W, H, top] = SIZES[kind], w = 412, scale = W * 0.92 / w, h = Math.round((H * (1 - top) - W * 0.04) / scale);
    fs.mkdirSync(path.join(outDir, kind), { recursive: true });
    for (const s of scenes) {
      await size(w, h, scale);
      await evaluate(`{ const f = window.EmberholdApp && EmberholdApp.fishery; if (f) f.sim.save = () => {}; localStorage.clear(); localStorage.setItem('emberhold.fishery.v1', ${JSON.stringify(s.save)}); } 1`);
      await open('/index.html', GAME);
      await evaluate(source('fishery-bot.js')); await evaluate(source('store-scenes.js'));
      await evaluate(`StoreScenes.stage(${JSON.stringify(s.name)})`);
      if (args.noshop) await evaluate(`document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '[data-fy="shop"], [data-tab="shop"] { display: none !important; } .fy-tabs { grid-template-columns: repeat(3, 1fr) !important; }' })); 1`);
      await delay(900);                                                         // pictures in the lists finish loading
      const shot = await picture('png');
      await size(W, H, 1);
      await open('/tools/store-frame.html', '!!document.getElementById("pic")');
      await evaluate(`(async () => { document.body.style.cssText = '--top:${top * 100}vh;--a:${s.sky[0]};--b:${s.sky[1]}'; one.textContent = ${JSON.stringify(s.title[0])}; two.textContent = ${JSON.stringify(s.title[1])}; pic.src = 'data:image/png;base64,${shot}'; await pic.decode(); await document.fonts.load('700 40px Fredoka'); await document.fonts.ready; return 1; })()`);
      await delay(150);
      const file = path.join(outDir, kind, `${s.n}-${s.name}.jpg`);
      fs.writeFileSync(file, Buffer.from(await picture('jpeg', 94), 'base64')); console.log(path.relative(root, file));
    }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally {
  try { await Promise.race([send('Browser.close'), delay(1500)]); } catch { /* already gone */ }
  browser.kill(); await delay(400);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Windows may still hold it */ }
  process.exit();
}
