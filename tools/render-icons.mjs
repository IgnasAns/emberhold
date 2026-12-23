// Renders every picture in the menus from the game's own 3D models (see tools/icon-studio.js).
//   node tools/render-icons.mjs [menu] [city] [shop] [0 1 2 3 4 5] [app]      (nothing: everything but app)
// Writes assets/icons/fish-<lake>.webp (top row the seven fish, bottom row the golden ones),
// assets/icons/menu.webp, assets/icons/city.webp and css/icons.css with one class per menu icon.
// "app" writes the launcher icons of the Android and iPhone apps and play-store/icon-512.png (see tools/app-icon.js).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, findChrome } from './serve.mjs';

const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'assets', 'icons');
const want = process.argv.slice(2), jobs = want.length ? want : ['menu', 'city', 'shop', '0', '1', '2', '3', '4', '5'];
const FISH_W = 300, FISH_H = 210;
const sheets = { menu: { models: 'IconModels', cell: 160, cols: 8 }, city: { models: 'CityModels', cell: 128, cols: 8 }, shop: { models: 'ShopModels', cell: 208, cols: 7 } };
const delay = ms => new Promise(r => setTimeout(r, ms));

const server = await startServer(0), port = 9300 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'emberhold-icons-'));
const browser = spawn(findChrome(), ['--headless=new', '--no-sandbox', '--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
try {
  let tab;
  for (let i = 0; i < 100 && !tab; i++) { try { tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page'); } catch { /* still starting */ } if (!tab) await delay(100); }
  if (!tab) throw new Error('Chrome did not start');
  const socket = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(); let id = 0;
  await new Promise(r => socket.addEventListener('open', r, { once: true }));
  socket.addEventListener('message', ev => { const m = JSON.parse(ev.data), p = waiting.get(m.id); if (!p) return; waiting.delete(m.id); if (m.error) p.no(new Error(m.error.message)); else p.yes(m.result); });
  const send = (method, params = {}) => new Promise((yes, no) => { waiting.set(++id, { yes, no }); socket.send(JSON.stringify({ id, method, params })); });
  const run = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await send('Page.navigate', { url: `${server.url}/tools/icon-studio.html` });
  for (let i = 0; i < 100 && !(await run('!!window.done').catch(() => false)); i++) await delay(100);
  const png = async (file, size, zoom) => { const b = Buffer.from((await run(`Studio.appIcon(${size}, ${zoom}).toDataURL('image/png')`)).split(',')[1], 'base64'); fs.writeFileSync(path.join(root, file), b); console.log(file, `${(b.length / 1024).toFixed(0)} KB`); };
  const save = (name, dataUrl) => { fs.mkdirSync(out, { recursive: true }); const b = Buffer.from(dataUrl.split(',')[1], 'base64'); fs.writeFileSync(path.join(out, name), b); console.log(name, `${(b.length / 1024).toFixed(0)} KB`); };
  for (const job of jobs) {
    if (job === 'app') {
      await png('play-store/icon-512.png', 512, 1);
      save('../../ios/Emberhold/Assets.xcassets/AppIcon.appiconset/icon.png', await run(`(() => { const c = Studio.canvas(1024, 1024), g = c.getContext('2d', { alpha: false }); g.drawImage(Studio.appIcon(1024, 1), 0, 0); return c.toDataURL('image/png'); })()`));   // the App Store takes no transparency
      for (const [dpi, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
        await png(`android/app/src/main/res/mipmap-${dpi}/ic_launcher.png`, 48 * k, 1);
        await png(`android/app/src/main/res/mipmap-${dpi}/ic_launcher_foreground.png`, 108 * k, 0.66);
      }
    } else if (sheets[job]) {
      const names = await run(`Object.keys(${sheets[job].models})`), { cell, cols } = sheets[job], rows = Math.ceil(names.length / cols);
      save(`${job}.webp`, await run(`(() => { const c = Studio.canvas(${cols * cell}, ${rows * cell}), g = c.getContext('2d'); ${JSON.stringify(names)}.forEach((n, i) => g.drawImage(Studio.icon(n, ${cell}), i % ${cols} * ${cell}, Math.floor(i / ${cols}) * ${cell})); return c.toDataURL('image/webp', 0.9); })()`));
    } else {
      save(`fish-${job}.webp`, await run(`(() => { const c = Studio.canvas(${7 * FISH_W}, ${2 * FISH_H}), g = c.getContext('2d'); [false, true].forEach((gold, y) => EmberholdGfx.fishKinds.forEach((k, x) => g.drawImage(Studio.fish(k, ${Number(job)}, gold, ${FISH_W}, ${FISH_H}), x * ${FISH_W}, y * ${FISH_H}))); return c.toDataURL('image/webp', 0.88); })()`));
    }
  }
  // the stylesheet always covers every sheet
  const pct = (i, n) => `${+(i / Math.max(1, n - 1) * 100).toFixed(3)}%`, at = async s => { const names = await run(`Object.keys(${s.models})`); return { names, rows: Math.ceil(names.length / s.cols), rule: (n, i) => `.ic-${n} { background-position: ${pct(i % s.cols, s.cols)} ${pct(Math.floor(i / s.cols), Math.ceil(names.length / s.cols))}; }` }; };
  const menu = await at(sheets.menu), city = await at(sheets.city), shop = await at(sheets.shop);
  fs.writeFileSync(path.join(root, 'css', 'icons.css'), `/* The rendered icons. Made by tools/render-icons.mjs, do not edit by hand. */
.ic { display: inline-block; flex: none; width: 1.6em; height: 1.6em; vertical-align: -.45em; background: url(../assets/icons/menu.webp) 0 0 / ${sheets.menu.cols * 100}% ${menu.rows * 100}% no-repeat; }
${city.names.map(n => '.ic-' + n).join(', ')} { background-image: url(../assets/icons/city.webp); background-size: ${sheets.city.cols * 100}% ${city.rows * 100}%; }
${shop.names.map(n => '.ic-' + n).join(', ')} { background-image: url(../assets/icons/shop.webp); background-size: ${sheets.shop.cols * 100}% ${shop.rows * 100}%; }
${[0, 1, 2, 3, 4, 5].map(i => `.fish-lake-${i} { background-image: url(../assets/icons/fish-${i}.webp); }`).join('\n')}
${[...menu.names.map(menu.rule), ...city.names.map(city.rule), ...shop.names.map(shop.rule)].join('\n')}
`);
  socket.close();
} finally {
  browser.kill(); server.server.close();
  setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* the browser is still closing */ } process.exit(process.exitCode || 0); }, 400);
}
