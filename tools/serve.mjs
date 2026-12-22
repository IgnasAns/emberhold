// Dependency-free static server for local play/QA.
//   node tools/serve.mjs [port]        (CLI)      import { startServer } from './serve.mjs'  (QA tools)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
};

export function startServer(port = 0) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (rel.endsWith('/')) rel += 'index.html';
      const file = path.join(root, rel);
      if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404).end('not found'); return; }
        res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(data);
      });
    });
    server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port, url: `http://127.0.0.1:${server.address().port}` }));
  });
}

/** A Chromium browser on this PC: $CHROME, installed Chrome, else the newest Playwright one. */
export function findChrome() {
  const installed = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  if (process.env.CHROME) return process.env.CHROME;
  if (fs.existsSync(installed)) return installed;
  const base = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const builds = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => b.split('-')[1] - a.split('-')[1]) : [];
  for (const b of builds) { const exe = path.join(base, b, 'chrome-win64', 'chrome.exe'); if (fs.existsSync(exe)) return exe; }
  throw new Error('No Chrome found: set CHROME to a Chromium browser');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await startServer(Number(process.argv[2]) || 5173);
  console.log(url);
}
