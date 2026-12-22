// End-to-end smoke test of the real game page in headless Chrome (software WebGL).
//   node tools/fishery-qa.mjs [simMinutes=10] [--shots]
// Fast-forwards a scripted player through the real UI objects, fails on any console
// error / exception, and reports renderer cost and resource growth (leak check).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, findChrome } from './serve.mjs';

const minutes = Number(process.argv.find(a => /^\d+(\.\d+)?$/.test(a))) || 10;
const shots = process.argv.includes('--shots');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const outDir = path.join(root, 'play-store', 'qa');
const chromePath = findChrome();
const local = await startServer(0);
const port = 9800 + Math.floor(Math.random() * 150);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'emberhold-qa-'));
const browser = spawn(chromePath, ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--mute-audio', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1280,720', 'about:blank'],
{ stdio: 'ignore', windowsHide: true });
const delay = ms => new Promise(r => setTimeout(r, ms));
let socket, nextId = 1;
const pending = new Map(), problems = [];
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description || ''}`);
  return r.result?.value;
}
async function waitReady(ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { if (await evaluate(`!!(window.EmberholdApp && EmberholdApp.fishery && EmberholdApp.fishery.view && document.querySelector('[data-fy="offline"]'))`)) { await delay(600); return; } } catch { /* still loading */ }
    await delay(250);
  }
  throw new Error('page did not become ready after reload');
}
async function snap(name) {
  fs.mkdirSync(outDir, { recursive: true });
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(data, 'base64'));
}
let code = 0;
try {
  let tabs;
  for (let i = 0; i < 80; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await delay(100); } }
  const tab = tabs.find(t => t.type === 'page');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  socket.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id) { const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } return; }
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error')) problems.push('console.error: ' + m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
    if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  });
  await new Promise(r => socket.addEventListener('open', r, { once: true }));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: local.url + '/index.html' });
  await delay(3500);
  const info = await evaluate(`(() => {
    const f = EmberholdApp.fishery; if (!f || !f.view) return 'no fishery view';
    return JSON.stringify({ mode: EmberholdApp.currentMode(), lines: f.sim.S.lines });
  })()`);
  console.log('boot:', info);
  if (/no fishery/.test(info)) throw new Error('fishery failed to start');
  // fast-forward with the scripted player, rendering every ~2 s of game time
  const step = async (sim_minutes, label) => {
    const result = await evaluate(`(async () => {
      const f = EmberholdApp.fishery, sim = f.sim, view = f.view, bot = EmberholdFisheryBot.makeBot(EmberholdFisherySim);
      const dt = 1 / 30, t0 = performance.now();
      let n = 0;
      for (let t = 0; t < ${sim_minutes} * 60; t += dt) {
        sim.update(dt, bot(sim, dt)); view.update(dt);
        if (++n % 120 === 0) { view.render(); await new Promise(r => setTimeout(r, 0)); }
      }
      view.render();
      const info = view.renderer.info;
      let objs = 0; view.scene.traverse(() => objs++);
      return JSON.stringify({ wall: Math.round(performance.now() - t0), cash: sim.S.cash, earned: sim.S.earned, pads: sim.S.stats.pads, lines: sim.S.lines,
        calls: info.render.calls, tris: info.render.triangles, geos: info.memory.geometries, texs: info.memory.textures, objs,
        fish: sim.fish.length, cust: sim.customers.length });
    })()`);
    console.log(label + ':', result);
    return JSON.parse(result);
  };
  // the bot helper lives in tools/ — inject it
  const bot = fs.readFileSync(path.join(root, 'tools', 'fishery-bot.js'), 'utf8');
  await evaluate(bot + '; "bot ok"');
  await evaluate('document.querySelector(".fy-hint") && 1');
  const a = await step(Math.max(1, minutes / 2), 'mid');
  if (shots) await snap('mid');
  const b = await step(Math.max(1, minutes / 2), 'end');
  if (shots) await snap('end');
  if (b.objs > a.objs * 1.6 + 200) problems.push(`scene object count grew ${a.objs} → ${b.objs} (leak?)`);
  // floating labels keep up to 160 textures (see textTexture in fishery-view.js), everything else stays under 60
  if (b.texs > 220) problems.push(`textures grew ${a.texs} → ${b.texs} (leak?)`);
  if (b.geos > a.geos + 60) problems.push(`geometries grew ${a.geos} → ${b.geos} (leak?)`);
  if (b.earned < 100) problems.push('the scripted player earned almost nothing');
  // every production line must exist exactly once in the scene (a double build z-fights and wastes draw calls)
  const dupes = await evaluate(`(() => { const F = EmberholdApp.fishery, bad = []; for (let k = 0; k < F.sim.lines.length; k++) { const z = EmberholdFisherySim.lineZ(k); let n = 0; F.view.world.group.children.forEach(o => { if (o.isGroup && o.children.length > 8 && Math.abs(o.position.z - z) < 0.01) n++; }); if (n !== 1) bad.push('line ' + k + ' x' + n); } return bad.join(', '); })()`);
  if (dupes) problems.push('duplicated production lines in the scene: ' + dupes);
  // every sound effect and the soundtrack must run without throwing
  const audioInfo = await evaluate(`(async () => {
    const a = EmberholdApp.fishery.audio;
    a.resume();
    for (const n of ['coin','tick','plop','pop','take','chop','slice','crack','whoosh','thunk','thud','nope','upgrade','fanfare','click']) a.play(n, { pitch: 1 });
    a.set('saw', 1); a.set('fire', 1);
    await new Promise(r => setTimeout(r, 900));
    a.set('saw', 0); a.set('fire', 0);
    a.setMusic(false); a.setMusic(true);
    await new Promise(r => setTimeout(r, 400));
    return JSON.stringify({ state: a.context && a.context.state, music: a.isMusicEnabled() });
  })()`);
  console.log('audio:', audioInfo);
  // menu and mode switching through the real controls
  await evaluate(`document.querySelector('[data-fy="menu"]').click(); 1`);
  await delay(200);
  if (await evaluate(`document.querySelector('[data-fy="modal"]').hidden`)) problems.push('menu did not open');
  await evaluate(`document.querySelector('[data-fy="city"]').click(); 1`);
  await delay(800);
  if ((await evaluate('EmberholdApp.currentMode()')) !== 'city') problems.push('could not switch to the City');
  await evaluate(`document.querySelector('#mode-nav [data-mode="fishery"]').click(); 1`);
  await delay(800);
  if ((await evaluate('EmberholdApp.currentMode()')) !== 'fishery') problems.push('could not switch back to the Fishery');
  if (shots) await snap('back');
  // persistence: progress survives a reload, and time away is rewarded with a welcome-back popup
  const saved = await evaluate(`(() => { const s = EmberholdApp.fishery.sim; s.save(); return JSON.stringify({ cash: s.S.cash, earned: s.S.earned, lines: s.S.lines, levels: s.S.levels, helpers: s.S.helpers }); })()`);
  await send('Page.reload'); await waitReady();
  const restored = await evaluate(`(() => { const s = EmberholdApp.fishery.sim; return JSON.stringify({ cash: s.S.cash, earned: s.S.earned, lines: s.S.lines, levels: s.S.levels, helpers: s.S.helpers }); })()`);
  const sa = JSON.parse(saved), sb = JSON.parse(restored);
  if (sa.lines !== sb.lines || JSON.stringify(sa.levels) !== JSON.stringify(sb.levels) || sa.helpers !== sb.helpers || sb.earned < sa.earned) problems.push('progress did not survive a reload: ' + saved + ' vs ' + restored);
  // (the game saves on pagehide, so neutralise that before doctoring the stored save)
  await evaluate(`(() => { EmberholdApp.fishery.sim.save = () => {}; const k = 'emberhold.fishery.v1'; const o = JSON.parse(localStorage.getItem(k)); o.savedAt = Date.now() - 1800 * 1000; o.income = 8; localStorage.setItem(k, JSON.stringify(o)); return 1; })()`);
  await send('Page.reload'); await waitReady();
  const popup = await evaluate(`(() => { const m = document.querySelector('[data-fy="offline"]'); return JSON.stringify({ shown: !m.hidden, text: m.innerText }); })()`);
  console.log('offline popup:', popup);
  if (!JSON.parse(popup).shown) problems.push('welcome-back popup did not appear after time away');
  if (shots) await snap('offline');
  // prestige: buying "New lake" celebrates, reloads, and starts lake #2 with one line
  await evaluate(`document.querySelector('[data-fy="offlineOk"]').click(); 1`);
  await evaluate(`(() => { const F = EmberholdApp.fishery, s = F.sim; s.S.lines = 4; s.S.levels.winch = 8; s.S.road = 4; s.S.cash = 2e6; s.S.earned = 5e6; s.save(); location.reload(); return 1; })()`);
  await waitReady();
  await evaluate(`(() => { const F = EmberholdApp.fishery, s = F.sim; s.refreshPads(); const p = s.pads.find(p => p.type === 'lake'); s.player.x = p.x; s.player.z = p.z; F.debug.pause(true); F.debug.step(5, null, true); return 1; })()`);
  await delay(3500); await waitReady();
  const lake = await evaluate(`(() => { const s = EmberholdApp.fishery.sim; return JSON.stringify({ prestige: s.S.prestige, lines: s.S.lines, lines3d: EmberholdApp.fishery.view.world.lines.filter(Boolean).length }); })()`);
  console.log('after new lake:', lake);
  const lk = JSON.parse(lake);
  if (lk.prestige !== 1 || lk.lines !== 1 || lk.lines3d !== 1) problems.push('New lake prestige flow failed: ' + lake);
  // "Reset progress" through the real buttons must wipe the save even though the page saves on unload
  await evaluate(`document.querySelector('[data-fy="offlineOk"]').click(); 1`);
  await evaluate(`(() => { const s = EmberholdApp.fishery.sim; s.S.levels.winch = 4; s.S.earned = 5000; s.S.lines = 2; s.save(); return 1; })()`);
  await evaluate(`document.querySelector('[data-fy="menu"]').click(); 1`);
  await evaluate(`document.querySelector('[data-fy="reset"]').click(); 1`);      // arms (first tap)
  await evaluate(`document.querySelector('[data-fy="reset"]').click(); 1`);      // confirms → reload
  await waitReady();
  const wiped = await evaluate(`(() => { const s = EmberholdApp.fishery.sim.S; return JSON.stringify({ winch: s.levels.winch, earned: s.earned, lines: s.lines }); })()`);
  console.log('after reset:', wiped);
  const w = JSON.parse(wiped);
  if (w.winch !== 1 || w.earned !== 0 || w.lines !== 1) problems.push('Reset progress did not erase the save: ' + wiped);
} catch (error) {
  problems.push('crash: ' + error.message);
} finally {
  if (problems.length) { console.log('\nPROBLEMS:\n- ' + problems.join('\n- ')); code = 1; } else console.log('\nFISHERY QA OK');
  socket?.close(); browser.kill(); local.server.close();
  setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ } process.exit(code); }, 500);
}
