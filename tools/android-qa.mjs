// On-device QA through the debuggable WebView (Chrome DevTools Protocol over adb).
//   node tools/android-qa.mjs [--serial=emulator-5554] [--install] [--attach] [--key=KEYCODE_BACK] [--shots=dir] [--js="expr"] [--play=seconds] [--swipe="x1 y1 x2 y2 ms"]
//   --attach: keep the running app (no restart/reload); --key: send an Android key event first
// (CDP screenshots can't capture the WebGL surface in WebView — use `adb exec-out screencap -p` for pictures.)
// Needs: a debug build installed (`gradlew assembleDebug`), adb in PATH, and the device booted.
// Prints WebView console output, runs a short autoplay through the real UI, and optionally saves screenshots.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([a-z]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true]; }));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serial = args.serial || 'emulator-5554';
const adbPath = process.env.ADB || 'adb';
const adb = (...a) => spawnSync(adbPath, ['-s', serial, ...a], { encoding: 'utf8' });
const delay = ms => new Promise(r => setTimeout(r, ms));
const pkg = 'io.emberhold.game';

if (args.install) {
  const apk = path.join(root, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  console.log('install:', adb('install', '-r', apk).stdout.trim().split('\n').pop());
}
adb('shell', 'am', 'force-stop', pkg);
console.log('launch:', adb('shell', 'am', 'start', '-n', `${pkg}/.MainActivity`).stdout.trim().split('\n').pop());
let pid = '';
for (let i = 0; i < 40 && !pid; i++) { await delay(500); pid = adb('shell', 'pidof', pkg).stdout.trim(); }
if (!pid) throw new Error('app did not start');
const port = 9300 + Math.floor(Math.random() * 400);
let sockets = '';
for (let i = 0; i < 20 && !sockets.includes(`webview_devtools_remote_${pid}`); i++) { await delay(500); sockets = adb('shell', 'cat', '/proc/net/unix').stdout; }
console.log('forward:', adb('forward', `tcp:${port}`, `localabstract:webview_devtools_remote_${pid}`).stdout.trim() || 'ok');
let targets;
for (let i = 0; i < 40; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (targets.some(t => t.type === 'page')) break; } catch { /* retry */ } await delay(500); }
const page = targets.find(t => t.type === 'page');
const socket = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map(), logs = [];
socket.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id) { const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } return; }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(`[${m.params.type}] ${m.params.args.map(a => a.value ?? a.description ?? '').join(' ')}`);
  if (m.method === 'Runtime.exceptionThrown') logs.push(`[exception] ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
  if (m.method === 'Log.entryAdded') logs.push(`[log:${m.params.entry.level}] ${m.params.entry.text} ${m.params.entry.url || ''}`);
});
await new Promise(r => socket.addEventListener('open', r, { once: true }));
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
const evaluate = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
if (!args.attach) await send('Page.reload', { ignoreCache: true });     // re-run the page with our listeners attached
// a cold emulator can take a while to parse three.js and build the world: wait until the shell exists
for (let i = 0; i < 120; i++) {
  await delay(500);
  try { if (await evaluate('!!(window.EmberholdApp && EmberholdApp.fishery && EmberholdApp.fishery.view)')) break; } catch { /* page still loading */ }
}
await delay(1500);

const info = await evaluate(`JSON.stringify({ ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, mode: window.EmberholdApp && EmberholdApp.currentMode(),
  gl: (() => { try { const c = document.createElement('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); return g ? g.getParameter(g.VERSION) + ' | ' + (g.getExtension('WEBGL_debug_renderer_info') ? g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) : '?') : 'none'; } catch (e) { return 'err ' + e.message; } })() })`);
console.log('page:', info);
if (args.key) { adb('shell', 'input', 'keyevent', String(args.key)); await delay(900); console.log('key:', args.key, '| focus:', (adb('shell', 'dumpsys', 'window').stdout.match(/mCurrentFocus=\S+ \S+ ([^\s}]+)/) || [])[1]); }
if (args.js) console.log('js →', await evaluate(String(args.js)));
const shotDir = args.shots ? path.resolve(String(args.shots)) : null;
async function shot(name) {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(shotDir, name), Buffer.from(data, 'base64'));
  console.log('saved', path.join(shotDir, name));
}
await shot('droid-start.png');
if (args.swipe) {
  // a real touch drag through Android's input stack → pointer events → the floating joystick
  const pos = () => evaluate('JSON.stringify([EmberholdApp.fishery.sim.player.x, EmberholdApp.fishery.sim.player.z].map(v => +v.toFixed(2)))');
  const before = await pos();
  const [x1, y1, x2, y2, ms] = String(args.swipe).split(/[ ,]+/);
  adb('shell', 'input', 'swipe', x1, y1, x2, y2, ms || '1500');
  await delay(600);
  console.log('swipe: player', before, '→', await pos());
}
if (args.play) {
  // drive the real game with a scripted player through the same objects the UI uses
  const bot = fs.readFileSync(path.join(root, 'tools', 'fishery-bot.js'), 'utf8');
  await evaluate(bot + '; 1');
  const seconds = Number(args.play) || 20;
  const res = await evaluate(`(async () => {
    const F = EmberholdApp.fishery, bot = EmberholdFisheryBot.makeBot(EmberholdFisherySim);
    F.debug.pause(true);
    const t0 = performance.now(); let frames = 0, slow = 0;
    for (let t = 0; t < ${seconds}; t += 1 / 30) { const a = performance.now(); F.debug.step(1 / 30, bot, true); const d = performance.now() - a; if (d > 33) slow++; frames++; if (frames % 15 === 0) await new Promise(r => setTimeout(r, 0)); }
    F.debug.pause(false);
    const wall = performance.now() - t0, info = F.view.renderer.info;
    return JSON.stringify({ simSeconds: ${seconds}, wallMs: Math.round(wall), msPerFrame: +(wall / frames).toFixed(1), slowFrames: slow, cash: F.sim.S.cash, earned: F.sim.S.earned, pads: F.sim.S.stats.pads, calls: info.render.calls, tris: info.render.triangles });
  })()`);
  console.log('play:', res);
  await shot('droid-play.png');
}
await delay(500);
console.log('console:', logs.length ? '\n  ' + logs.slice(0, 40).join('\n  ') : '(nothing)');
socket.close();
adb('forward', '--remove', `tcp:${port}`);
process.exit(0);
