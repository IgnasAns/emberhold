// Mirror the web game into the Android WebView assets (Gradle does the same at build time).
//   node tools/sync-android.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = createRequire(import.meta.url)('./web-files.js');
const dest = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'web');
let copied = 0;
for (const rel of files) {
  const from = path.join(root, rel), to = path.join(dest, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (!fs.existsSync(to) || !fs.readFileSync(from).equals(fs.readFileSync(to))) { fs.copyFileSync(from, to); copied++; }
}
// prune packaged files the game no longer ships (the old dock prototype, stale copies)
const keep = new Set(files.map(f => path.join(dest, f)));
let pruned = 0;
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (!keep.has(full)) { fs.unlinkSync(full); pruned++; console.log('pruned', path.relative(dest, full)); }
  }
})(dest);
console.log(`android assets synced: ${copied} updated, ${pruned} pruned, ${files.length} total`);
