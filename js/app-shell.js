'use strict';
/* Connect the three play areas: the Fishery (the main game), the Settlement and the
   Icefield battle. Only one runs at a time; the Fishery feeds the Settlement larder. */
(() => {
  const fisheryMount = document.getElementById('fishery-mode');
  const clashMount = document.getElementById('clash-mode');
  const nav = document.getElementById('mode-nav');
  if (!fisheryMount || !clashMount || !nav) return;

  const notice = document.createElement('div');
  notice.id = 'mode-notice';
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');
  document.body.appendChild(notice);
  let noticeTimer;
  function announce(message) {
    notice.textContent = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice.textContent = ''; }, 3300);
  }
  function award(resources) {
    const state = globalThis.__frost?.state();
    if (!state || !resources) return;
    for (const key of ['wood', 'food', 'coal', 'steel']) {
      const amount = Number(resources[key]);
      if (Number.isFinite(amount) && amount > 0)
        state.res[key] = (state.res[key] || 0) + Math.min(10000, amount);
    }
  }

  let fishery, clash;
  const store = () => globalThis.EmberholdStore, City = () => globalThis.__frost;
  const pay = p => `$${fishery.money(p.cash)} and ${p.pearls} ${p.pearls === 1 ? 'pearl' : 'pearls'}`;
  /** What the City gives back: every quest raises the steak price for good. */
  function questDone() {
    const got = fishery?.sim?.townGrew?.(City()?.questCount?.() || 0);
    if (got) announce(`City quest done! All steaks +${Math.round(got.more * 5)}% for good, +${got.pearls} pearls`);
  }
  /** Every level built in the City makes the army two percent stronger. */
  const armyPower = () => 1 + 0.02 * (City()?.townSize?.() || 0);

  // the supply sled for the City: a video, or pearls
  const sled = document.createElement('div');
  sled.id = 'sled'; sled.hidden = true;
  document.body.appendChild(sled);
  let sledOpen = false;
  function drawSled() {
    const sim = fishery?.sim, loot = City()?.supplyLoot?.();
    sled.hidden = mode !== 'city' || !sim || !loot;
    if (sled.hidden) return;
    const video = store()?.videos('sled'), cost = globalThis.EmberholdFisherySim?.HELPS.sled.cost, pic = k => `<i class="ic ic-${k}" aria-hidden="true"></i>`;
    sled.classList.toggle('is-open', sledOpen);
    sled.innerHTML = !sledOpen ? `<button type="button" data-sled="open" aria-label="Supplies for the City">${pic('shop-sled')}<b>Supplies</b></button>`
      : `<div class="sled-card">${pic('shop-sled')}<b>Supply sled</b><p>${Object.keys(loot).map(k => `<span>${pic(k)}+${loot[k]}</span>`).join('')}</p>
        ${video ? `<button type="button" data-sled="video">${store().skipsVideos() ? 'Free' : pic('shop-video') + 'Watch'}</button>` : ''}
        <button type="button" data-sled="pearls">${pic('pearl')}${cost}</button><button type="button" class="sled-close" data-sled="close" aria-label="Close">${pic('close')}</button></div>`;
  }
  sled.addEventListener('click', event => {
    const what = event.target.closest('button')?.dataset.sled;
    if (!what) return;
    if (what === 'open' || what === 'close') sledOpen = what === 'open';
    else if (what === 'video') { store().watch('sled'); return; }
    else if (fishery.sim.buyHelp('sled')) { sledOpen = false; City().unloadSled(); globalThis.EmberholdAnalytics?.log('help', { kind: 'sled' }); }
    else { sledOpen = false; announce('Not enough pearls'); if (store()?.ready()) { setMode('fishery'); fishery.openShop(); } }
    drawSled();
  });
  /** A video for the City or the battle has ended. */
  function rewarded(kind, ok, why) {
    if (!ok) { announce(why === 'closed' ? 'Watch the video to the end to get the reward' : 'No video right now. Try again a bit later.'); return; }
    if (kind === 'sled') { sledOpen = false; City()?.unloadSled(); drawSled(); }
    else if (lastPay) { clash?.doubled?.(pay(lastPay)); announce(`Doubled! Another ${pay(lastPay)}`); }
  }
  let lastPay = null;
  function createAreas() {
    try {
      fishery = globalThis.EmberholdFishery?.create({
        mount: fisheryMount,
        onMode: next => setMode(next),
        onSupply: result => award({ food: result?.food }),
        onReward: rewarded,
      });
    } catch (error) { console.warn('Fishery unavailable:', error); }
    try {
      clash = globalThis.EmberholdClash?.create({
        mount: clashMount,
        onClose: () => setMode('fishery'),
        onCity: () => setMode('city'),
        ladder: {
          level: () => (fishery?.sim?.S?.wins || 0) + 1, power: armyPower,
          canDouble: () => !!store()?.videos('spoils'), double: () => store().watch('spoils'),
        },
        onVictory: result => {
          award(result?.loot || result);
          lastPay = fishery?.sim?.battleWon?.() || null;
          globalThis.EmberholdAnalytics?.log('clash_won', { level: fishery?.sim?.S?.wins || 1 });
          if (lastPay) return `+${pay(lastPay)}`;
          announce('Icefield won! The spoils went to the City');
        },
      });
    } catch (error) { console.warn('Battle scene unavailable:', error); }
  }

  let mode = 'city', booting = true;
  function setMode(next) {
    if (!['fishery', 'city', 'clash'].includes(next)) return;
    if (next === 'fishery' && !fishery) { announce('Fishery unavailable on this device'); return; }
    if (next === 'clash' && !clash) { announce('Battle unavailable on this device'); return; }
    mode = next;
    fisheryMount.hidden = next !== 'fishery';
    clashMount.hidden = next !== 'clash';
    if (next === 'fishery') fishery.show(); else fishery?.hide();
    if (next === 'clash') clash.show(); else clash?.hide();
    if (next === 'city') globalThis.__frost?.resume?.(); else globalThis.__frost?.pause?.();
    document.body.dataset.mode = next;
    sledOpen = false; drawSled();
    if (!booting && next !== 'fishery') globalThis.EmberholdAnalytics?.log('mode_open', { mode: next });
    // the Fishery has its own clean HUD and menu; the other areas get the compact switcher
    nav.hidden = next === 'fishery';
    for (const button of nav.querySelectorAll('button[data-mode]'))
      button.setAttribute('aria-pressed', String(button.dataset.mode === next));
  }
  nav.addEventListener('click', event => {
    const button = event.target.closest('button[data-mode]');
    if (button) setMode(button.dataset.mode);
  });
  // Android Back: gameplay → pause menu → (press again) exit; City: closes its open page, map or build row first. City / Clash → back to the Fishery.
  // Returns true when the app handled the press; false lets the host close the app.
  let exitArmedAt = 0;
  function back() {
    const now = Date.now();
    if (booting) return true;                              // still loading: ignore Back
    if (mode === 'city' && sledOpen) { sledOpen = false; drawSled(); return true; }
    if (mode === 'city' && globalThis.__frost?.closeTop?.()) return true;
    if (!fishery) return false;
    if (mode !== 'fishery') { setMode('fishery'); return true; }
    if (fishery.closeTop && fishery.closeTop()) return true;
    if (fishery.menuOpen && fishery.menuOpen()) {
      if (now - exitArmedAt < 2500) return false;          // second Back inside the window: exit
      exitArmedAt = now;
      announce('Press Back again to exit');
      return true;
    }
    exitArmedAt = 0;
    fishery.menu(true);
    return true;
  }
  globalThis.EmberholdApp = {
    setMode, back, questDone, currentMode: () => mode,
    get fishery() { return fishery; }, get clash() { return clash; },
  };

  function hideBoot() {
    const boot = document.getElementById('boot');
    if (!boot) return;
    boot.classList.add('is-done');
    setTimeout(() => boot.remove(), 600);
  }
  function start() {
    createAreas();
    setMode(fishery ? 'fishery' : 'city');
    booting = false;
    questDone();                                             // quests finished before they paid at the lake
    // two frames later the first scene render is on screen: fade the boot card away
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(hideBoot)); else hideBoot();
  }
  // Let the browser paint the boot card first (building the 3D world takes a moment on phones).
  if (typeof requestAnimationFrame === 'function' && document.getElementById('boot')) requestAnimationFrame(() => setTimeout(() => {
    const font = document.fonts?.load ? document.fonts.load('700 40px Fredoka') : null;
    if (font) Promise.race([font, new Promise(done => setTimeout(done, 1500))]).then(start, start); else start();
  }, 30));
  else start();
})();
