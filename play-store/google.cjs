'use strict';
/* Google Play's publishing service, for products.cjs and page.cjs. PLAY_KEY: path of the Play service account file. */
const fs = require('fs'), crypto = require('crypto');
const PKG = 'com.ianskaitis.lumen', HOST = 'https://androidpublisher.googleapis.com', PATH = `/androidpublisher/v3/applications/${PKG}`;

let pass = '';
async function signIn() {
  const key = JSON.parse(fs.readFileSync(process.env.PLAY_KEY, 'utf8')), now = Math.floor(Date.now() / 1000), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const claim = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: key.token_uri, iat: now, exp: now + 3000 })}`;
  const r = await fetch(key.token_uri, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${claim}.${crypto.sign('RSA-SHA256', Buffer.from(claim), key.private_key).toString('base64url')}` }) });
  pass = (await r.json()).access_token;
  if (!pass) throw new Error(`sign-in failed: ${r.status}`);
}
/** body: an object is sent as JSON, a picture as { file, type }. */
async function call(method, url, body) {
  if (!pass) await signIn();
  const file = body && body.file, type = file ? body.type : 'application/json';
  let r;
  for (let n = 0; n < 5; n++) {                                          // the price service is sometimes busy
    r = await fetch(HOST + (file ? '/upload' : '') + PATH + url, { method, headers: { Authorization: `Bearer ${pass}`, 'Content-Type': type }, body: file ? fs.readFileSync(file) : body && JSON.stringify(body) });
    if (r.status !== 503 && r.status !== 429) break;
    await new Promise(go => setTimeout(go, 1500 * (n + 1)));
  }
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}
module.exports = { PKG, call };
