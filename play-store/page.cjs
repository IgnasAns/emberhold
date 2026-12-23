'use strict';
/* The Google Play page: title, texts and phone pictures, from listing.md and screenshots/.
     node play-store/page.cjs 1.2.0          shows what would change (1.2.0 has no shop, so its text and pictures leave it out)
     node play-store/page.cjs 1.3.0 --go     changes the page and sends it for review
   PLAY_KEY: path of the Play service account file (google.cjs). */
const fs = require('fs'), path = require('path');
const { call } = require('./google.cjs'), [version] = process.argv.slice(2), GO = process.argv.includes('--go');
if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.log('node play-store/page.cjs <version> [--go]'); process.exit(1); }

const md = fs.readFileSync(path.join(__dirname, 'listing.md'), 'utf8').replace(/\r/g, ''), one = label => md.match(new RegExp(`^${label} \\(\\d+\\): (.+)$`, 'm'))[1];
const shop = version !== '1.2.0', full = md.split('Full description:\n\n')[1].split('\n\nWhat is new in')[0];
const text = { title: one('Title'), shortDescription: one('Short description'), fullDescription: shop ? full.replace('SHOP: ', '') : full.replace(/SHOP: .*\n\n/, '') };
if (text.title.length > 30 || text.shortDescription.length > 80 || text.fullDescription.length > 4000 || /SHOP:/.test(text.fullDescription)) throw new Error('listing.md: a text is too long or still has its SHOP mark');
const dir = path.join(__dirname, 'screenshots', shop ? 'play' : 'play-1.2.0'), pictures = fs.readdirSync(dir).filter(f => f.endsWith('.jpg')).sort();

(async () => {
  const { id } = await call('POST', '/edits', {}), at = `/edits/${id}`;
  let sent = false;
  try {
    for (const old of (await call('GET', `${at}/listings`)).listings) {
      const page = `${at}/listings/${old.language}`, shots = (await call('GET', `${page}/phoneScreenshots`)).images || [];
      console.log(`${old.language}: "${old.title}" / "${old.shortDescription}", ${old.fullDescription.length} characters, ${shots.length} pictures`);
      if (!old.language.startsWith('en')) { console.log('  not English, left alone'); continue; }
      for (const k of Object.keys(text)) if (old[k] !== text[k]) console.log(`  ${k}: new, ${text[k].length} characters`);
      console.log(`  pictures: ${pictures.join(', ')}`);
      if (!GO) continue;
      fs.writeFileSync(path.join(__dirname, 'release', `page-${old.language}-before-${version}.json`), JSON.stringify(old, null, 2));      // the old text, in case it has to go back
      await call('PATCH', page, { language: old.language, ...text });
      await call('DELETE', `${page}/phoneScreenshots`);
      for (const f of pictures) await call('POST', `${page}/phoneScreenshots?uploadType=media`, { file: path.join(dir, f), type: 'image/jpeg' });
    }
    if (GO) { await call('POST', `${at}:commit`); sent = true; console.log('sent for review'); }
  } finally { if (!sent) await call('DELETE', at).catch(() => {}); }
})().catch(e => { console.error(e.message); process.exit(1); });
