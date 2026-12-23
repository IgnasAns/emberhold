/* The iPhone version in App Store Connect. Texts come from listing.md, items and prices from items.json, pictures from screenshots/iphone.
     node play-store/appstore.mjs show        what is there now
     node play-store/appstore.mjs appid       the app ID in the developer account (the app itself is made by hand on the website)
     node play-store/appstore.mjs texts       name, subtitle, description, keywords, category, age rating, free price, review note
     node play-store/appstore.mjs products    the shop items with a price per country
     node play-store/appstore.mjs pictures    the 6.9 inch pictures, and one of the shop for the reviewer of each item
     node play-store/appstore.mjs countries   every country except mainland China
     node play-store/appstore.mjs profile     the signing profile for this PC, saved next to the other keys
     node play-store/appstore.mjs build       puts the newest uploaded build into the version
     node play-store/appstore.mjs draft       puts the version into a draft for the review, where the shop items join it on the website
   Nothing is changed without --go at the end. The shop items go into the draft by hand on the website, and so does sending it for review. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const HERE = import.meta.dirname, KEYS = 'C:/Projects/keys', BUNDLE = 'com.ianskaitis.lumen', PREFIX = 'emberhold_', API = 'https://api.appstoreconnect.apple.com';
const VERSION = fs.readFileSync(path.join(HERE, '../ios/Emberhold.xcodeproj/project.pbxproj'), 'utf8').match(/MARKETING_VERSION = ([\d.]+)/)[1];
const POLICY = 'https://ignasans.github.io/portfolio-policies/privacy/lumen.html', GO = process.argv.includes('--go');
const say = (what, ...more) => console.log(GO ? what : `would set ${what}`, ...more), md5 = b => crypto.createHash('md5').update(b).digest('hex');

let pass = '', passAt = 0;
function sign() {
  if (pass && Date.now() - passAt < 6e5) return pass;
  const file = path.join(KEYS, 'appstore-connect.json'), c = JSON.parse(fs.readFileSync(file, 'utf8')), now = Math.floor(Date.now() / 1000), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const t = `${b64({ alg: 'ES256', kid: c.key_id || c.keyId, typ: 'JWT' })}.${b64({ iss: c.issuer_id || c.issuerId, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' })}`;
  passAt = Date.now();
  return pass = `${t}.${crypto.sign('sha256', Buffer.from(t), { key: fs.readFileSync(path.resolve(KEYS, c.key_file || c.keyPath), 'utf8'), dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}
async function call(method, url, data, included) {
  if (method !== 'GET' && !GO) return { data: { id: 'new', attributes: {} } };
  let r;
  for (let n = 0; n < 6; n++) {                                            // Apple is sometimes busy
    r = await fetch(url.startsWith('http') ? url : API + url, { method, headers: { Authorization: `Bearer ${sign()}`, 'Content-Type': 'application/json' }, body: data && JSON.stringify({ data, included }) });
    if (r.status !== 429 && r.status < 500) break;
    await new Promise(go => setTimeout(go, 2000 * (n + 1)));
  }
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error(`${method} ${url}: ${r.status} ${text.slice(0, 2500)}`), { status: r.status });
  return text ? JSON.parse(text) : {};
}
const maybe = p => p.catch(e => { if (e.status === 404) return { data: null }; throw e; });
async function list(url) { const out = []; for (let next = url; next;) { const r = await call('GET', next); out.push(...r.data); next = r.links?.next; } return out; }
const to = (type, id) => ({ data: { type, id } }), many = (type, ids) => ({ data: ids.map(id => ({ type, id })) });
const change = (type, id, attributes, relationships) => call('PATCH', `/v1/${type}/${id}`, { type, id, attributes, relationships });
const make = (type, attributes, relationships, included, v = 1) => call('POST', `/v${v}/${type}`, { type, attributes, relationships }, included).then(r => r.data);

async function game() {
  const [app] = (await call('GET', `/v1/apps?filter[bundleId]=${BUNDLE}`)).data;
  if (!app) throw new Error(`App Store Connect has no app ${BUNDLE} yet`);
  const [info] = (await call('GET', `/v1/apps/${app.id}/appInfos`)).data, [version] = (await call('GET', `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS`)).data;
  return { app, info, version };
}
function open(version) {
  const s = version.attributes.appVersionState || version.attributes.appStoreState;
  if (!/PREPARE|REJECTED/.test(s)) throw new Error(`version ${version.attributes.versionString} is ${s}, it can't be changed now`);
}

function texts() {
  const md = fs.readFileSync(path.join(HERE, 'listing.md'), 'utf8').replace(/\r/g, ''), one = (label, max) => {
    const t = md.match(new RegExp(`^${label} \\(\\d+\\): (.+)$`, 'm'))[1];
    if (Buffer.byteLength(t) > max) throw new Error(`${label} is too long`);
    return t;
  };
  const description = md.split('Full description:\n\n')[1].split('\n\nWhat is new in')[0].replace('SHOP: ', '');
  return { name: one('Name', 30), subtitle: one('Subtitle', 30), keywords: one('Keywords', 100), promotionalText: one('Promotional text', 170), description };
}
// Apple keeps an empty price list for a new app, so it is the price itself that has to be there.
async function free(app) {
  const plan = (await maybe(call('GET', `/v1/apps/${app.id}/appPriceSchedule`))).data;
  if (plan && (await maybe(call('GET', `/v1/appPriceSchedules/${plan.id}/manualPrices?limit=5`))).data?.length) return;
  const point = (await call('GET', `/v1/apps/${app.id}/appPricePoints?filter[territory]=USA&limit=10`)).data.find(p => Number(p.attributes.customerPrice) === 0);
  await make('appPriceSchedules', undefined, { app: to('apps', app.id), baseTerritory: to('territories', 'USA'), manualPrices: many('appPrices', ['${free}']) },
    [{ type: 'appPrices', id: '${free}', attributes: { startDate: null }, relationships: { appPricePoint: to('appPricePoints', point.id) } }]);
  say('price: free');
}
async function localized(from, type, rel, owner, attributes) {
  const have = (await call('GET', from)).data.find(x => x.attributes.locale === 'en-US');
  return have ? change(type, have.id, attributes) : make(type, { locale: 'en-US', ...attributes }, { [rel]: owner });
}

const NOTE = `The game needs no account. The shop opens from the book button under the menu, on the last tab. All purchases are optional.
Videos are rewarded ads from Google AdMob and only start when the player taps a video button. The tracking question is shown before the first video.
Restore purchases is at the bottom of the shop.`;

// The number Apple can call about a review: the same as in my other apps, so it is not in this file.
async function phone(mine) {
  for (const other of (await list('/v1/apps?limit=200')).filter(x => x.id !== mine)) for (const v of (await call('GET', `/v1/apps/${other.id}/appStoreVersions?limit=2`)).data) {
    const n = (await maybe(call('GET', `/v1/appStoreVersions/${v.id}/appStoreReviewDetail`))).data?.attributes.contactPhone;
    if (n) return n;
  }
}

const jobs = {
  async show() {
    const { app, version } = await game();
    console.log(app.attributes.name, app.id, '| version', version.attributes.versionString, version.attributes.appStoreState);
    for (const p of await list(`/v1/apps/${app.id}/inAppPurchasesV2?limit=200`)) console.log(' ', p.attributes.productId, p.attributes.state);
    for (const b of (await call('GET', `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=3`)).data) console.log('  build', b.attributes.version, b.attributes.processingState);
  },

  async appid() {
    const old = (await call('GET', `/v1/bundleIds?filter[identifier]=${BUNDLE}`)).data.find(b => b.attributes.identifier === BUNDLE);
    if (old) return console.log(`app ID ${BUNDLE} is there: ${old.id}`);
    const b = await make('bundleIds', { identifier: BUNDLE, name: 'Emberhold', platform: 'IOS' });
    say(`app ID ${BUNDLE}`, b.id);
  },

  async texts() {
    const t = texts(), { app, info, version } = await game();
    open(version);
    await localized(`/v1/appInfos/${info.id}/appInfoLocalizations`, 'appInfoLocalizations', 'appInfo', to('appInfos', info.id), { name: t.name, subtitle: t.subtitle, privacyPolicyUrl: POLICY });
    await localized(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`, 'appStoreVersionLocalizations', 'appStoreVersion', to('appStoreVersions', version.id),
      { description: t.description, keywords: t.keywords, promotionalText: t.promotionalText, supportUrl: POLICY });
    say(`texts: ${t.name} / ${t.subtitle}, description ${t.description.length} characters`);
    await change('appStoreVersions', version.id, { versionString: VERSION, copyright: '2026 Ignas Anskaitis', releaseType: 'AFTER_APPROVAL' });
    const cat = id => to('appCategories', id);
    await change('appInfos', info.id, undefined, { primaryCategory: cat('GAMES'), primarySubcategoryOne: cat('GAMES_SIMULATION'), primarySubcategoryTwo: cat('GAMES_CASUAL') });
    say(`version ${VERSION}, released once Apple approves it, games: simulation and casual`);

    // Fantasy fighting is in the battle mode; everything else on the list is not in the game.
    const age = (await call('GET', `/v1/appInfos/${info.id}/ageRatingDeclaration`)).data, want = { violenceCartoonOrFantasy: 'INFREQUENT_OR_MILD', advertising: true };
    for (const k of 'alcoholTobaccoOrDrugUseOrReferences contests gamblingSimulated gunsOrOtherWeapons horrorOrFearThemes matureOrSuggestiveThemes medicalOrTreatmentInformation profanityOrCrudeHumor sexualContentGraphicAndNudity sexualContentOrNudity violenceRealistic violenceRealisticProlongedGraphicOrSadistic'.split(' ')) want[k] = 'NONE';
    for (const k of 'gambling unrestrictedWebAccess lootBox messagingAndChat parentalControls ageAssurance userGeneratedContent healthOrWellnessTopics sharedLocation socialMedia datingAndRelationships'.split(' ')) want[k] = false;
    const known = Object.keys(age.attributes);
    await change('ageRatingDeclarations', age.id, Object.fromEntries(Object.entries(want).filter(([k]) => known.includes(k))));
    say('age rating, left open:', known.filter(k => !(k in want)).join(', ') || 'nothing');
    await change('apps', app.id, { contentRightsDeclaration: 'USES_THIRD_PARTY_CONTENT' });      // the ads

    await free(app);
    const review = (await maybe(call('GET', `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`))).data, a = { contactFirstName: 'Ignas', contactLastName: 'Anskaitis', contactEmail: 'ianskaitis@gmail.com', demoAccountRequired: false, notes: NOTE };
    if (!review?.attributes.contactPhone) a.contactPhone = process.env.REVIEW_PHONE || await phone(app.id);
    if (review) await change('appStoreReviewDetails', review.id, a); else await make('appStoreReviewDetails', a, { appStoreVersion: to('appStoreVersions', version.id) });
    say('note for the reviewer');
  },

  async products() {
    const { app } = await game(), read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
    const items = read(path.join(HERE, 'items.json')), iso3 = read('C:/Projects/Games/one-tower/mobile/docs/data/iso3.json');
    const share = Object.fromEntries(Object.entries(read(path.join(HERE, 'country-prices.json'))).filter(([c]) => iso3[c]).map(([c, v]) => [iso3[c], v]));
    const have = Object.fromEntries((await list(`/v1/apps/${app.id}/inAppPurchasesV2?limit=200`)).map(p => [p.attributes.productId, p])), everywhere = (await list('/v1/territories?limit=200')).map(t => t.id);
    for (const [key, [eur, name, , description]] of Object.entries(items)) {
      const productId = PREFIX + key;
      if (name.length > 30 || description.length > 45) throw new Error(`${key}: name or description too long for Apple`);
      let item = have[productId];
      if (item) console.log(productId, 'exists,', item.attributes.state);
      else {
        item = await make('inAppPurchases', { name, productId, inAppPurchaseType: key.startsWith('pearls_') ? 'CONSUMABLE' : 'NON_CONSUMABLE', familySharable: false }, { app: to('apps', app.id) }, undefined, 2);
        await make('inAppPurchaseLocalizations', { locale: 'en-US', name, description }, { inAppPurchaseV2: to('inAppPurchases', item.id) });
        say(`${productId}, ${eur} EUR in Germany`);
      }
      if (!GO) continue;                                                   // the prices can only be read once the item exists
      if (!(await maybe(call('GET', `/v2/inAppPurchases/${item.id}/inAppPurchaseAvailability`))).data)
        await make('inAppPurchaseAvailabilities', { availableInNewTerritories: true }, { inAppPurchase: to('inAppPurchases', item.id), availableTerritories: many('territories', everywhere) });
      const set = await maybe(call('GET', `/v2/inAppPurchases/${item.id}/iapPriceSchedule?include=manualPrices`));
      if (set.included?.length) continue;
      const points = {}, price = p => Number(p.attributes.customerPrice);
      for (const p of await list(`/v2/inAppPurchases/${item.id}/pricePoints?filter[territory]=${[...Object.keys(share), 'DEU'].join(',')}&include=territory&limit=8000`)) if (price(p) > 0) (points[p.relationships.territory.data.id] ||= []).push(p);
      const base = points.DEU.find(p => Math.abs(price(p) - eur) < 0.005);
      if (!base) throw new Error(`Apple has no ${eur} EUR price`);
      const same = Object.fromEntries((await list(`/v1/inAppPurchasePricePoints/${base.id}/equalizations?include=territory&limit=200`)).map(p => [p.relationships.territory.data.id, price(p)])), chosen = { DEU: base };
      const off = (p, t) => Math.abs(Math.log(price(p) / t));
      for (const [c, part] of Object.entries(share)) if (c !== 'DEU' && part !== 1 && same[c] && points[c]) chosen[c] = points[c].reduce((a, b) => (off(b, same[c] * part) < off(a, same[c] * part) ? b : a));
      const rows = Object.values(chosen).map((p, i) => ({ type: 'inAppPurchasePrices', id: '${p' + i + '}', attributes: { startDate: null, endDate: null }, relationships: { inAppPurchaseV2: to('inAppPurchases', item.id), inAppPurchasePricePoint: to('inAppPurchasePricePoints', p.id) } }));
      await make('inAppPurchasePriceSchedules', undefined, { inAppPurchase: to('inAppPurchases', item.id), baseTerritory: to('territories', 'DEU'), manualPrices: many('inAppPurchasePrices', rows.map(r => r.id)) }, rows);
      console.log('  prices:', ['DEU', 'LTU', 'POL', 'ESP', 'IND', 'BRA', 'JPN'].filter(c => chosen[c]).map(c => `${c} ${price(chosen[c])}`).join(', '), `(${rows.length} countries of their own)`);
    }
  },

  async pictures() {
    const { app, version } = await game(), dir = path.join(HERE, 'screenshots/iphone'), files = fs.readdirSync(dir).filter(f => f.endsWith('.jpg')).sort();
    open(version);
    const [text] = (await call('GET', `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)).data.filter(x => x.attributes.locale === 'en-US');
    if (!text) throw new Error('run texts first');
    let set = (await call('GET', `/v1/appStoreVersionLocalizations/${text.id}/appScreenshotSets`)).data.find(s => s.attributes.screenshotDisplayType === 'APP_IPHONE_67');
    if (!set) set = await make('appScreenshotSets', { screenshotDisplayType: 'APP_IPHONE_67' }, { appStoreVersionLocalization: to('appStoreVersionLocalizations', text.id) });
    const there = set.id === 'new' ? [] : (await call('GET', `/v1/appScreenshotSets/${set.id}/appScreenshots`)).data, ids = [];
    for (const f of files) {
      const old = there.find(s => s.attributes.fileName === f && s.attributes.sourceFileChecksum === md5(fs.readFileSync(path.join(dir, f))));
      ids.push(old ? old.id : await send('appScreenshots', { appScreenshotSet: to('appScreenshotSets', set.id) }, path.join(dir, f)));
    }
    for (const s of there) if (!ids.includes(s.id)) console.log('an older picture is still there, take it out on the website:', s.attributes.fileName);
    if (GO) await call('PATCH', `/v1/appScreenshotSets/${set.id}/relationships/appScreenshots`, many('appScreenshots', ids).data);
    say(`${files.length} pictures`);
    for (const p of await list(`/v1/apps/${app.id}/inAppPurchasesV2?limit=200`)) {
      if ((await maybe(call('GET', `/v2/inAppPurchases/${p.id}/appStoreReviewScreenshot`))).data) continue;
      await send('inAppPurchaseAppStoreReviewScreenshots', { inAppPurchaseV2: to('inAppPurchases', p.id) }, path.join(dir, files.find(f => f.includes('outfits'))));
      say(`shop picture for ${p.attributes.productId}`);
    }
  },

  async countries() {
    const { app } = await game(), rows = (await list('/v1/territories?limit=200')).map(({ id }) => ({ type: 'territoryAvailabilities', id: '${' + id + '}', attributes: { available: id !== 'CHN', releaseDate: null, preOrderEnabled: false }, relationships: { territory: to('territories', id) } }));
    await make('appAvailabilities', { availableInNewTerritories: true }, { app: to('apps', app.id), territoryAvailabilities: many('territoryAvailabilities', rows.map(r => r.id)) }, rows, 2);
    say(`${rows.length - 1} countries, without mainland China`);
  },

  async profile() {
    const pem = fs.readFileSync(path.join(KEYS, 'apple-distribution.pem'), 'utf8'), plain = s => s.toUpperCase().replace(/^0+/, ''), name = 'Emberhold App Store';
    const serial = plain(new crypto.X509Certificate(pem.slice(pem.indexOf('-----BEGIN CERTIFICATE'))).serialNumber), cert = (await list('/v1/certificates?limit=200')).find(c => plain(c.attributes.serialNumber) === serial);
    const bundle = (await call('GET', `/v1/bundleIds?filter[identifier]=${BUNDLE}`)).data.find(b => b.attributes.identifier === BUNDLE);
    if (!cert || !bundle) throw new Error(cert ? `Apple has no app ID ${BUNDLE} yet` : 'Apple does not know the certificate on this PC');
    const p = (await list('/v1/profiles?limit=200')).find(x => x.attributes.name === name)
      || await make('profiles', { name, profileType: 'IOS_APP_STORE' }, { bundleId: to('bundleIds', bundle.id), certificates: many('certificates', [cert.id]) });
    if (GO) fs.writeFileSync(path.join(KEYS, 'emberhold-appstore.mobileprovision'), Buffer.from(p.attributes.profileContent, 'base64'));
    say(`profile ${name}`);
  },

  async draft() {
    const { app, version } = await game();
    open(version);
    await free(app);
    const drafts = (await call('GET', `/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW`)).data;
    const draft = drafts[0] || await make('reviewSubmissions', { platform: 'IOS' }, { app: to('apps', app.id) }), items = drafts[0] ? (await call('GET', `/v1/reviewSubmissions/${draft.id}/items`)).data : [];
    if (!items.length) await make('reviewSubmissionItems', undefined, { reviewSubmission: to('reviewSubmissions', draft.id), appStoreVersion: to('appStoreVersions', version.id) });
    await change('appStoreVersions', version.id, { releaseType: 'AFTER_APPROVAL' });
    say(`draft ${draft.id} with version ${VERSION}, goes public once Apple approves it`);
  },

  async build() {
    const { app, version } = await game();
    open(version);
    const b = (await call('GET', `/v1/builds?filter[app]=${app.id}&filter[preReleaseVersion.version]=${VERSION}&sort=-uploadedDate&limit=5`)).data.find(x => x.attributes.processingState === 'VALID');
    if (!b) throw new Error(`no finished build of ${VERSION} yet`);
    await call('PATCH', `/v1/appStoreVersions/${version.id}/relationships/build`, to('builds', b.id).data);
    say(`build ${b.attributes.version} in version ${VERSION}`);
  },
};

async function send(type, owner, file) {
  const bytes = fs.readFileSync(file), r = await make(type, { fileName: path.basename(file), fileSize: bytes.length }, owner);
  for (const op of r.attributes.uploadOperations || []) {
    const u = await fetch(op.url, { method: op.method, headers: Object.fromEntries((op.requestHeaders || []).map(h => [h.name, h.value])), body: bytes.subarray(op.offset, op.offset + op.length) });
    if (!u.ok) throw new Error(`sending ${path.basename(file)}: ${u.status}`);
  }
  if (GO) await change(type, r.id, { uploaded: true, sourceFileChecksum: md5(bytes) });
  return r.id;
}

const job = jobs[process.argv[2]];
if (!job) console.log(`node play-store/appstore.mjs ${Object.keys(jobs).join(' | ')} [--go]`);
else await job().catch(e => { console.error(e.message); process.exitCode = 1; });
