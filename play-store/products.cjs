'use strict';
/* The items the shop sells on Google Play (js/fishery-sim.js SHOP says what each one gives).
     node play-store/products.cjs            shows what would be created, with sample country prices
     node play-store/products.cjs --go       creates and activates them (existing ones are left alone)
   PLAY_KEY: path of the Play service account file.
   A country pays the German price times its share in country-prices.json (1 where it is not listed). */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const PKG = 'com.ianskaitis.lumen', API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`, GO = process.argv.includes('--go');
const ITEMS = {
  pearls_small: [0.99, 'Handful of Pearls', '30 pearls for perks, outfits and help at the lake.'],
  pearls_medium: [4.99, 'Bag of Pearls', '200 pearls for perks, outfits and help at the lake.'],
  pearls_large: [9.99, 'Chest of Pearls', '450 pearls for perks, outfits and help at the lake.'],
  pearls_huge: [19.99, 'Treasure of Pearls', '1,000 pearls for perks, outfits and help at the lake.'],
  starter_pack: [2.99, 'Starter Pack', '120 pearls, 4 hours of double steak price and the Captain outfit. Once per player.'],
  golden_grill: [7.99, 'Golden Grill', 'Every steak sells for double the price, for good.'],
  skip_videos: [4.99, 'Skip Videos', 'Get every video reward without watching, for good. Includes 30 pearls.'],
};
const STEPS = [0.19, 0.29, 0.39, 0.49, 0.59, 0.69, 0.79, 0.89, 0.99, 1.29, 1.49, 1.79, 1.99, 2.29, 2.49, 2.99, 3.49, 3.99, 4.49, 4.99, 5.49, 5.99, 6.49, 6.99, 7.99, 8.99, 9.99, 10.99, 11.99, 12.99, 13.99, 14.99, 15.99, 16.99, 17.99, 18.99, 19.99, 21.99, 22.99, 23.99, 25.99];
const step = v => STEPS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
const money = eur => ({ currencyCode: 'EUR', units: String(Math.trunc(eur)), nanos: Math.round((eur % 1) * 100) * 1e7 });
const value = p => Number(p.units || 0) + (p.nanos || 0) / 1e9, show = p => `${value(p).toFixed(2).replace(/\.00$/, '')} ${p.currencyCode}`;

let pass = '';
async function call(method, url, body) {
  if (!pass) {
    const key = JSON.parse(fs.readFileSync(process.env.PLAY_KEY, 'utf8')), now = Math.floor(Date.now() / 1000), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
    const claim = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: key.token_uri, iat: now, exp: now + 3000 })}`;
    const r = await fetch(key.token_uri, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${claim}.${crypto.sign('RSA-SHA256', Buffer.from(claim), key.private_key).toString('base64url')}` }) });
    pass = (await r.json()).access_token;
    if (!pass) throw new Error(`sign-in failed: ${r.status}`);
  }
  let r;
  for (let n = 0; n < 5; n++) {                                          // Google's price service is sometimes busy
    r = await fetch(API + url, { method, headers: { Authorization: `Bearer ${pass}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    if (r.status !== 503 && r.status !== 429) break;
    await new Promise(go => setTimeout(go, 1500 * (n + 1)));
  }
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}

(async () => {
  const share = JSON.parse(fs.readFileSync(path.join(__dirname, 'country-prices.json'), 'utf8')), seen = {};
  const convert = eur => seen[eur] = seen[eur] || call('POST', '/pricing:convertRegionPrices', { price: money(eur) });
  const have = new Set(((await call('GET', '/oneTimeProducts?pageSize=100')).oneTimeProducts || []).map(p => p.productId));
  for (let i = 0; i < STEPS.length; i += 8) await Promise.all(STEPS.slice(i, i + 8).map(convert));
  for (const [id, [eur, title, description]] of Object.entries(ITEMS)) {
    if (have.has(id)) { console.log(`${id}: exists already, left alone`); continue; }
    const full = await convert(eur), prices = {};
    for (const c of Object.values(full.convertedRegionPrices)) {
      const euro = c.price.currencyCode === 'EUR', part = share[c.regionCode] || 1;
      if (c.regionCode === 'US') { prices.US = { ...money(eur), currencyCode: 'USD' }; continue; }        // the usual dollar steps, not a converted 3.19
      if (part === 1) { prices[c.regionCode] = euro ? money(eur) : c.price; continue; }
      // Play adds the local tax to a converted price, so that is taken off first; the euro price already includes it
      const tax = c.taxAmount && value(c.price) ? value(c.taxAmount) / value(c.price) : 0, want = step(euro ? eur * part : eur * part / (1 + tax));
      const local = euro ? money(want) : (await convert(want)).convertedRegionPrices[c.regionCode].price;
      prices[c.regionCode] = local.currencyCode === c.price.currencyCode ? local : c.price;
    }
    console.log(`${GO ? 'create' : 'would create'} ${id.padEnd(14)} ${title.padEnd(20)} ${['DE', 'US', 'GB', 'LT', 'PL', 'ES', 'TR', 'BR', 'MX', 'ID', 'IN', 'JP'].map(r => `${r} ${show(prices[r])}`).join(' · ')} (${Object.keys(prices).length} countries)`);
    if (!GO) continue;
    const version = full.regionVersion.version, other = full.convertedOtherRegionsPrice;
    await call('PATCH', `/onetimeproducts/${id}?allowMissing=true&updateMask=listings,purchaseOptions&regionsVersion.version=${encodeURIComponent(version)}`, {
      packageName: PKG, productId: id, regionsVersion: { version }, listings: ['en-US', 'en-GB'].map(languageCode => ({ languageCode, title, description })),
      purchaseOptions: [{ purchaseOptionId: 'default', buyOption: { legacyCompatible: true },
        regionalPricingAndAvailabilityConfigs: Object.entries(prices).map(([regionCode, price]) => ({ regionCode, price, availability: 'AVAILABLE' })),
        newRegionsConfig: { usdPrice: other.usdPrice, eurPrice: other.eurPrice, availability: 'AVAILABLE' } }],
    });
    await call('POST', `/oneTimeProducts/${id}/purchaseOptions:batchUpdateStates`, { requests: [{ activatePurchaseOptionRequest: { packageName: PKG, productId: id, purchaseOptionId: 'default' } }] });
    console.log('  ', (await call('GET', `/oneTimeProducts/${id}`)).purchaseOptions[0].state);
  }
})().catch(e => { console.error(e.message); process.exit(1); });
