// Keep the Android WebView payload byte-for-byte aligned with the browser game.
// Run `node tools/sync-android.mjs` to refresh it (Gradle also does this on build).
'use strict';
const fs = require('fs');
const path = require('path');
const files = require('../tools/web-files.js');

const root = path.resolve(__dirname, '..');
const web = 'android/app/src/main/assets/web';
for (const rel of files) {
  const source = path.join(root, rel), packaged = path.join(root, web, rel);
  if (!fs.existsSync(source)) throw new Error(`Listed web file is missing: ${rel}`);
  if (!fs.existsSync(packaged)) throw new Error(`Android WebView asset is missing: ${web}/${rel}`);
  if (!fs.readFileSync(source).equals(fs.readFileSync(packaged))) throw new Error(`Android WebView asset is out of sync: ${web}/${rel}`);
}
// every script/stylesheet the page references must be part of the shipped list
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const [, ref] of html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g))
  if (!files.includes(ref)) throw new Error(`index.html references ${ref}, which is not in tools/web-files.js`);
console.log(`ANDROID ASSETS OK (${files.length} files)`);
