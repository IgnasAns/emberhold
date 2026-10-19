// Capture the Play Store screenshots from the real game page (headless Chrome, software WebGL).
//   node tools/store-shots.mjs [--w=1920 --h=1080] [--out=play-store/screenshots]
// Each scene is staged through the game's own debug hooks, then the full page (HUD included) is captured.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([a-z]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true]; }));
const W = Number(args.w) || 1920, H = Number(args.h) || 1080;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(root, args.out || 'play-store/screenshots');
const chromePath = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const local = await startServer(0);
const port = 9600 + Math.floor(Math.random() * 150);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'emberhold-shots-'));
const browser = spawn(chromePath, ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--mute-audio', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, 'about:blank'],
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
async function snap(name) {
  await delay(250);
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(data, 'base64'));
  console.log('saved', path.join(outDir, name));
}

// Store-style caption band (blue slanted ribbon with big italic white text), injected only for the capture.
const BANNER = title => `(() => {
  document.getElementById('fgBand')?.remove();
  const css = document.getElementById('fgCss') || Object.assign(document.head.appendChild(document.createElement('style')), { id: 'fgCss', textContent: \`
    #fgBand { position: fixed; left: -3%; right: -3%; bottom: 0; height: 17.5%; pointer-events: none; z-index: 200;
      background: linear-gradient(#27a6ff, #1b8cf0); border-top: 0.55vh solid rgba(190,235,255,.9); transform: skewY(-2.4deg); transform-origin: left bottom; }
    #fgBand b { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-46%) skewY(2.4deg); text-align: center; color: #fff; white-space: nowrap;
      font: italic 900 6.6vh/1 "Arial Rounded MT Bold","Arial Black","Segoe UI Black",Impact,sans-serif; letter-spacing: .04em; text-shadow: 0 .6vh 0 rgba(8,60,130,.55), 0 1vh 1.4vh rgba(0,40,100,.35); }\` });
  const d = document.createElement('div'); d.id = 'fgBand'; d.innerHTML = '<b>' + ${JSON.stringify(title)} + '</b>'; document.body.appendChild(d); return 1; })()`;
const BANNER_OFF = `(() => { document.getElementById('fgBand')?.remove(); return 1; })()`;

// Staging helpers run inside the page.
const PRELUDE = `
  window.F = EmberholdApp.fishery; window.sim = F.sim; window.view = F.view;
  window.bot = EmberholdFisheryBot.makeBot(EmberholdFisherySim);
  window.until = (pred, max, useBot = true) => { const dt = 1 / 30; let t = 0; while (t < max && !pred(sim)) { F.debug.step(dt, useBot ? bot : null, false); t += dt; } return t; };
  window.go = (x, z) => { sim.player.x = x; sim.player.z = z; sim.player.vx = sim.player.vz = 0; };
  window.cam = o => { view.cam.override = o; };
  F.debug.pause(true);
`;
try {
  let tabs;
  for (let i = 0; i < 80; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await delay(100); } }
  const tab = tabs.find(t => t.type === 'page');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  socket.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id) { const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } } });
  await new Promise(r => socket.addEventListener('open', r, { once: true }));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: local.url + '/index.html' });
  await delay(3500);
  await evaluate(fs.readFileSync(path.join(root, 'tools', 'fishery-bot.js'), 'utf8') + '; 1');
  await evaluate(PRELUDE);

  // Common cleanup for a staged shot: no tutorial arrow, no toasts.
  const CLEAN = `(() => { sim.S.stats.pads = Math.max(sim.S.stats.pads, 9); sim.idle = 0; const t = document.querySelector('.fy-toast'); if (t) t.className = 'fy-toast'; const tip = document.querySelector('.fy-tip'); if (tip) tip.hidden = true; return 1; })()`;

  // 1 — TAKE ON GIANTS: the explorer sawing a big fish free on the cracked ice, rope from the winch
  await evaluate(`(() => {
    sim.S.levels.winch = 3; sim.S.levels.saw = 2; sim.S.earned = 400; sim.S.cash = 17; sim.S.stats.pads = 9; sim.refreshPads();
    for (let i = 0; i < 8; i++) F.debug.step(1.2, null, false);
    const hero = sim.fish.filter(f => f.state === 'frozen').sort((a, b) => b.len - a.len)[0];
    const T3 = EmberholdFisherySim.TIERS[2];
    Object.assign(hero, { x: -17.2, z: 2.0, h: 0.38, weight: 210, len: T3.len, hw: T3.len * 0.13, tier: 'tuna', body: 'tuna', name: T3.name, locked: false });
    // clear the neighbourhood so the hero reads clearly, keep a couple of fish in the distance
    for (const f of sim.fish) if (f !== hero && f.state === 'frozen' && Math.hypot(f.x - hero.x, f.z - hero.z) < 9) { f.x -= 14; f.z += 9; }
    go(hero.x + 1.4, hero.z + 1.9);
    F.debug.step(1.9, null, false);
    return hero.weight + ' ' + sim.player.sawing; })()`);
  await evaluate(CLEAN);
  await evaluate(`(() => { F.debug.step(0.05, null, true); return 1; })()`);
  await evaluate(BANNER('TAKE ON GIANTS'));
  await snap('1-take-on-giants.png');
  await evaluate(BANNER_OFF);

  // 2 — GRILL FOR PROFIT: a fish blazing through the arch
  await evaluate(`(() => {
    sim.S.cash = 23; sim.S.stats.pads = 9;
    until(s => s.lines[0].belt.some(f => { const v = view.debug.fishViews.get(f.id); return v && v.inArch && f.headX > -0.9 && f.len > 4.5; }), 300);
    go(-1.5, 3.4);
    F.debug.step(0.15, null, false);
    cam({ x: -1.2, z: 0.6, dist: 17, pitch: 0.82 }); return 1; })()`);
  await evaluate(CLEAN);
  await evaluate(`(() => { F.debug.step(0.02, null, true); return 1; })()`);
  await evaluate(BANNER('GRILL FOR PROFIT'));
  await snap('2-grill-for-profit.png');
  await evaluate(BANNER_OFF);

  // 3 — SLICE & SERVE: slicer, steak pile, queueing crowd, cash
  await evaluate(`(() => {
    view.cam.override = null;
    F.debug.step(20, bot, false);
    const L = sim.lines[0]; L.pile.count = 78; L.nextArrival = 0;
    L.cash.amount = 60;
    go(5.3, 3.9); sim.S.cash = 24;
    F.debug.step(0.45, null, false);
    cam({ x: 8.2, z: 1.9, dist: 21.5, pitch: 0.9 }); return L.pile.count + '/' + sim.customers.length; })()`);
  await evaluate(CLEAN);
  await evaluate(`(() => { F.debug.step(0.02, null, true); return 1; })()`);
  await evaluate(BANNER('SLICE & SERVE'));
  await snap('3-slice-and-serve.png');
  await evaluate(BANNER_OFF);

  // 4 — EXPAND YOUR LINE: a brand-new line materialising in frosty light
  await evaluate(`(() => {
    view.cam.override = null;
    sim.S.cash = 900; sim.S.earned = Math.max(sim.S.earned, 700); sim.refreshPads();
    const pad = sim.pads.find(p => p.type === 'line');
    go(pad.x, pad.z + 0.25);
    let guard = 0; while (sim.S.lines < 2 && guard++ < 400) F.debug.step(0.05, null, false);
    F.debug.step(0.4, null, false);
    go(-4.5, -1.2);
    cam({ x: -1.5, z: -6.2, dist: 27, pitch: 0.92 }); return sim.S.lines; })()`);
  await evaluate(CLEAN);
  await evaluate(`(() => { F.debug.step(0.02, null, true); return 1; })()`);
  await evaluate(BANNER('EXPAND YOUR LINE'));
  await snap('4-expand-your-line.png');
  await evaluate(BANNER_OFF);

  // 5 — GROW: upgrades, helpers and a bigger crowd
  await evaluate(`(() => {
    view.cam.override = null;
    sim.S.levels.winch = 4; sim.S.levels.slicer = 4; sim.S.levels.saw = 3; sim.S.levels.price = 3; sim.S.helpers = 2; sim.S.earned = 4000; sim.S.cash = 520; sim.S.stats.pads = 22;
    sim.refreshPads();
    F.debug.step(40, bot, false);
    return sim.S.cash; })()`);
  await evaluate(`(() => { const pad = sim.pads.find(p => p.type === 'saw' || p.type === 'price') || sim.pads[0]; sim.S.cash = Math.max(sim.S.cash, pad.cost); go(pad.x, pad.z + 0.3); F.debug.step(0.35, null, false); cam({ x: pad.x + 1, z: pad.z - 3.5, dist: 20 }); return pad.type; })()`);
  await evaluate(CLEAN);
  await evaluate(`(() => { F.debug.step(0.02, null, true); return 1; })()`);
  await evaluate(BANNER('UPGRADE & GROW'));
  await snap('5-upgrade-and-grow.png');
  await evaluate(BANNER_OFF);
} catch (error) {
  console.error('FAILED:', error.message);
  process.exitCode = 1;
} finally {
  socket?.close(); browser.kill(); local.server.close();
  setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ } process.exit(process.exitCode || 0); }, 500);
}
