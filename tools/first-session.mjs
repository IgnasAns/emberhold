// Play the first minutes like a new player on a phone screen and take pictures on the way.
//   node tools/first-session.mjs [--minutes 10] [--portrait] [--out tmp/first-session] [--at 5,20,60] [--seed 7] [--save file.json] [--page index.html] [--weak] [--areas]
//   --weak: like a cheap phone (light graphics)   --areas: also show the menu, fish book, City and Clash at the end
// The page runs for real (HUD, hints, pop-ups); time is fast-forwarded and only the pictures are drawn.
// The player is a slowed-down fishery-bot: it needs a moment to react to every new hint and wanders a little.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, findChrome } from './serve.mjs';

const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i < 0 ? dflt : process.argv[i + 1]; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const minutes = Number(arg('minutes', 10)), portrait = process.argv.includes('--portrait'), seed = Number(arg('seed', 7));
const at = String(arg('at', '2,15,40,75,120,180,300,420,600')).split(',').map(Number).filter(t => t <= minutes * 60);
const out = path.resolve(root, arg('out', 'tmp/first-session')); fs.mkdirSync(out, { recursive: true });
const [W, H] = portrait ? [412, 892] : [892, 412];
const save = arg('save', '') ? fs.readFileSync(path.resolve(root, arg('save', '')), 'utf8') : '';   // start from this save (e.g. a day-2 visit)

// one reusable browser profile per run slot; the local server gets a new port each time, so the game always starts fresh
const local = await startServer(0), port = 9950 + Math.floor(Math.random() * 400);
const profile = path.join(root, 'tmp', 'chrome-' + path.basename(out)); fs.mkdirSync(profile, { recursive: true });
const browser = spawn(findChrome(),
  ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
const delay = ms => new Promise(r => setTimeout(r, ms));
let socket, nextId = 1;
const pending = new Map(), problems = [];
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description || ''}`);
  return r.result?.value;
}
async function snap(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 86, fromSurface: true });
  fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(data, 'base64'));
}

// runs inside the page
const player = `(() => {
  const f = EmberholdApp.fishery, Sim = EmberholdFisherySim, human = EmberholdFisheryBot.makeHuman(Sim, ${seed}), seen = new Set();
  f.debug.pause(true);
  const P = window.__play = { t: 0, log: [], wait: 0, idle: 0, walk: 0, saw: 0, asked: false };
  const note = s => P.log.push(P.t.toFixed(0) + 's ' + s);
  const drain = f.sim.drainEvents, once = ['freed', 'pay', 'collect', 'tooHeavy', 'lineBusy', 'padBroke', 'jam'];
  f.sim.drainEvents = () => {
    const events = drain();
    for (const e of events) {
      if (e.type === 'padDone') note('bought ' + e.pad.type + ' -> ' + e.level + ' ($' + e.pad.cost + ')');
      else if (e.type === 'reveal' && !seen.has(e.pad.type)) { seen.add(e.pad.type); note('pad appears: ' + e.pad.type + ' $' + e.pad.cost); }
      else if (e.type === 'goalDone') note('goal done: ' + e.goal.text);
      else if (e.type === 'species') note('new species: ' + e.fish.name);
      else if (e.type === 'gold') note('golden ' + e.fish.name + ' +$' + e.pay);
      else if (e.type === 'taskDone') note('daily task done: ' + e.text);
      else if (once.includes(e.type) && !seen.has(e.type)) { seen.add(e.type); note('first ' + e.type); }
    }
    return events;
  };
  P.run = seconds => {
    const dt = 1 / 30;
    for (const end = P.t + seconds; P.t < end - 1e-6; P.t += dt) {
      f.debug.step(dt * 0.99, human, false);
      const p = f.sim.player;
      if (f.sim.objective().type === 'none') P.wait += dt;
      if (p.sawing) P.saw += dt; else if (p.speed > 0.5) P.walk += dt; else P.idle += dt;
      const ask = document.querySelector('[data-fy="ask"]');
      if (ask && !ask.hidden && !P.asked) { P.asked = true; note('STATISTICS QUESTION pops up'); return 'ask'; }
    }
    return '';
  };
  P.draw = () => { f.view.update(0.001); f.view.render(); };
})(); 'ok'`;

let code = 0;
try {
  let tabs = [];
  for (let i = 0; i < 100 && !tabs.length; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch { /* starting */ } if (!tabs.length) await delay(100); }
  socket = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  socket.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id) { const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } return; }
    if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map(a => a.value || a.description).join(' '));
  });
  await new Promise(r => socket.addEventListener('open', r, { once: true }));
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1.6, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  // stand in for the Android shell: statistics not answered yet, like a fresh install
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.EmberholdNative = { s: 'ask', log: [], analyticsState() { return this.s; }, setAnalytics(y) { this.s = y ? 'yes' : 'no'; }, logEvent(n, p) { this.log.push([n, p]); } };
    ${process.argv.includes('--weak') ? "Object.defineProperty(navigator, 'deviceMemory', { value: 2 });" : ''}
    ${save ? `if (!localStorage.getItem('emberhold.fishery.v1')) localStorage.setItem('emberhold.fishery.v1', ${JSON.stringify(save)});` : ''}` });
  const t0 = Date.now(); let ready = false;
  await send('Page.navigate', { url: `http://127.0.0.1:${local.port}/${arg('page', 'index.html')}` });
  while (!ready && Date.now() - t0 < 30000) { try { ready = await evaluate('!!(window.EmberholdApp && EmberholdApp.fishery && EmberholdApp.fishery.view)'); } catch { /* loading */ } if (!ready) await delay(200); }
  if (!ready) throw new Error('the fishery did not start');
  await delay(2500); await snap('000-start');
  if (save) await evaluate(`document.querySelector('[data-fy="offlineOk"]').click()`);
  await evaluate(fs.readFileSync(path.join(root, 'tools', 'fishery-bot.js'), 'utf8') + ';' + player);
  let t = 0;
  for (const mark of at) {
    while (t < mark - 0.05) {
      const why = await evaluate(`__play.run(${Math.min(20, mark - t)})`);
      t = await evaluate('__play.t');
      if (why !== 'ask') continue;
      await evaluate('__play.draw()'); await delay(150); await snap(String(Math.round(t)).padStart(3, '0') + '-question');
      await evaluate(`document.querySelector('[data-fy="askNo"]').click(); EmberholdApp.fishery.debug.pause(true)`);
    }
    await evaluate('__play.draw()'); await delay(150); await snap(String(mark).padStart(3, '0') + 's');
  }
  const r = JSON.parse(await evaluate(`JSON.stringify(Object.assign({}, __play, { S: EmberholdApp.fishery.sim.S, saved: localStorage.getItem('emberhold.fishery.v1') }))`));
  if (process.argv.includes('--areas')) {
    const show = async (name, js, ms = 500) => { if (await evaluate(`(() => { const el = ${js}; if (el) el.click(); return !!el; })()`)) { await delay(ms); await snap(name); } };
    const fy = n => `document.querySelector('[data-fy="${n}"]')`;
    await show('z1-book', fy('book'));
    for (const t of ['tasks', 'perks', 'fish']) await show('z1-' + t, `document.querySelector('[data-fy="tabs"]:not([hidden]) [data-tab="${t}"]')`);
    await show('z2-play', fy('albumOk')); await show('z3-menu', fy('menu'));
    await show('z4-city', fy('city'), 6000); await show('z5-clash', `document.querySelector('#mode-nav [data-mode="clash"]')`, 6000);
    await show('z6-back', `document.querySelector('#mode-nav [data-mode="fishery"]')`, 2500);
  }
  const pct = v => Math.round(100 * v / r.t) + '%';
  console.log(r.log.join('\n'));
  console.log(`after ${Math.round(r.t)} s: earned $${r.S.earned}, income $${r.S.income.toFixed(1)}/s, ${r.S.stats.cut} fish, ${r.S.stats.pads} pads; sawing ${pct(r.saw)}, walking ${pct(r.walk)}, standing ${pct(r.idle)}, no goal on screen ${pct(r.wait)}`);
  fs.writeFileSync(path.join(out, 'save.json'), r.saved || '');
} catch (e) { code = 1; console.error(e); }
if (problems.length) { code = 1; console.log('PAGE ERRORS:\n' + [...new Set(problems)].join('\n')); }
browser.kill();
process.exit(code);
