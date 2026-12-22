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
// web engines before version 87 ignore the `inset` shorthand, which would collapse every full-screen layer
for (const rel of files.filter(f => f.endsWith('.css')))
  if (/[;{\s]inset\s*:/.test(fs.readFileSync(path.join(root, rel), 'utf8'))) throw new Error(`${rel}: write top/right/bottom/left instead of inset`);
// the inline check that tells owners of an old web engine to update must itself be readable by one
const inline = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
if (!inline.includes('updateWebView')) throw new Error('index.html: the check for old web engines is gone');
if (/=>|\b(?:const|let)\b|`|\?\./.test(inline.replace(/'[^']*'/g, "''").replace(/\/\/.*/g, ''))) throw new Error('index.html: the check for old web engines must use old syntax only');
console.log(`ANDROID ASSETS OK (${files.length} files)`);
