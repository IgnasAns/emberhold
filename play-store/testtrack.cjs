'use strict';
/* Puts a bundle on Google Play's internal test track (only the listed testers get it) and sets the website that AdMob checks.
   PLAY_KEY=<service account file> node play-store/testtrack.cjs <bundle.aab> [--go]   Without --go it only shows what is there. */
const { call } = require('./google.cjs');
const SITE = 'https://ignasans.github.io', [aab, go] = process.argv.slice(2);
(async () => {
  const edit = (await call('POST', '/edits', {})).id, at = `/edits/${edit}`;
  const details = await call('GET', `${at}/details`), tracks = (await call('GET', `${at}/tracks`)).tracks;
  console.log('website:', details.contactWebsite || 'none', '->', SITE);
  for (const t of tracks) for (const r of t.releases || []) console.log(t.track, r.name, r.status, (r.versionCodes || []).join());
  if (go !== '--go') return call('DELETE', at);
  const { versionCode } = await call('POST', `${at}/bundles?uploadType=media`, { file: aab, type: 'application/octet-stream' });
  await call('PUT', `${at}/tracks/internal`, { track: 'internal', releases: [{ versionCodes: [String(versionCode)], status: 'completed' }] });
  if (details.contactWebsite !== SITE) await call('PATCH', `${at}/details`, { contactWebsite: SITE });
  await call('POST', `${at}:commit`);
  console.log('on the internal test track:', versionCode);
})().catch(e => { console.log(e.message); process.exitCode = 1; });
