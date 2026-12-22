/* Emberhold Fishery — the playable screen: canvas, HUD (cash counter), floating
 * joystick / keyboard input, objective hints, menu, and the game loop.
 * EmberholdFishery.create({ mount, onMode, onSupply }) → { show, hide, destroy, sim, view }. */
(function (root) {
  'use strict';
  const T = root.THREE, Sim = root.EmberholdFisherySim, View = root.EmberholdFisheryView, G = root.EmberholdGfx;
  const AudioApi = root.EmberholdFisheryAudio;

  const SETTINGS_KEY = 'emberhold.fishery.settings.v1';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const INV = Math.SQRT1_2;

  function safeStorage(win) {
    try { const s = win.localStorage; s.getItem('x'); return s; } catch (_) { return null; }
  }
  function fmtCash(n) {
    n = Math.max(0, Math.floor(n));
    if (n < 1e6) return n.toLocaleString('en-US');
    return G.compact(n);
  }
  // pictures: rendered from the game's own models by tools/render-icons.mjs
  const ic = name => `<i class="ic ic-${name}" aria-hidden="true"></i>`;
  const PEARL = ic('pearl');
  const fishPic = (water, id, gold) => `<i class="fish-pic fish-lake-${water}" style="--x:${Sim.TIERS.findIndex(t => t.id === id)};--y:${gold ? 1 : 0}" aria-hidden="true"></i>`;
  const starRow = n => `<em class="fy-stars" aria-label="${n} of 3 stars">${[0, 1, 2].map(i => ic(i < n ? 'star' : 'star-off')).join('')}</em>`;
  const GOAL_PIC = { cut: 'task-cut', sold: 'task-sold', pads: 'task-pads', goals: 'task-goals', helpers: 'perk-crew', lines: 'task-pads', earn: 'cash', weigh: 'perk-fame', lakes: 'task-goals' };
  const pearls = n => `${n} ${n === 1 ? 'pearl' : 'pearls'}`;
  function fmtTime(seconds) {
    const m = Math.max(1, Math.round(seconds / 60)), h = Math.floor(m / 60);
    return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
  }
  /** The player's own calendar day as a number, for the daily gift. */
  const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);

  function create(options) {
    if (!options || !options.mount || typeof options.mount.appendChild !== 'function') throw new TypeError('EmberholdFishery.create requires a mount element');
    if (!T || !Sim || !View || !AudioApi) throw new Error('Fishery scripts are missing');
    const mount = options.mount, doc = mount.ownerDocument || document, win = doc.defaultView || window;
    const storage = options.storage || safeStorage(win);
    let settings = { sound: true, music: true, gfx: 'auto' };
    try { Object.assign(settings, JSON.parse(storage.getItem(SETTINGS_KEY) || '{}')); } catch (_) { /* defaults */ }
    const saveSettings = () => { try { storage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (_) { /* ignore */ } };
    // before 1.2 everyone had 'high' stored without choosing it, so only a picked value counts
    const gfx = () => settings.pick || (settings.gfx === 'low' ? 'low' : 'auto');
    const audio = AudioApi.create({ enabled: settings.sound, music: settings.music });
    const sim = Sim.create({ storage, seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0 });
    if (options.seedState) Object.assign(sim.S, options.seedState);

    const ui = doc.createElement('section');
    ui.className = 'fy';
    ui.hidden = true;
    ui.setAttribute('aria-label', 'Giant fish fishery');
    ui.innerHTML = `
      <canvas class="fy-canvas" aria-label="Frozen lake fishery. Drag to move your explorer."></canvas>
      <div class="fy-fallback" hidden></div>
      <button type="button" class="fy-menu" aria-label="Menu" data-fy="menu"><i></i><i></i><i></i></button>
      <div class="fy-cash" role="status" aria-live="off" aria-label="Cash"><span class="fy-cash-ico">${ic('cash')}</span><b data-fy="cash">0</b></div>
      <button type="button" class="fy-book" aria-label="Fish book" data-fy="book">${ic('book')}<b data-fy="bookN">0</b></button>
      <div class="fy-goal" data-fy="goal" role="status" aria-live="off"><em data-fy="goalPic"></em><span data-fy="goalText"></span><b data-fy="goalPay"></b><i><u data-fy="goalBar"></u></i></div>
      <div class="fy-hint" data-fy="hint" aria-live="polite"></div>
      <div class="fy-toast" data-fy="toast" aria-live="polite"></div>
      <div class="fy-edge" data-fy="edge" hidden><span></span></div>
      <div class="fy-joy" data-fy="joy" hidden><i></i></div>
      <div class="fy-tip" data-fy="tip" hidden><b>Drag</b> anywhere to move<span class="fy-finger"></span></div>
      <div class="fy-modal" data-fy="modal" role="dialog" aria-modal="true" aria-label="Menu" hidden>
        <div class="fy-panel">
          <h2 class="fy-title">Emberhold<small>Giant Catch</small></h2>
          <p class="fy-stats" data-fy="stats"></p>
          <button type="button" class="fy-btn fy-btn--go" data-fy="resume">${ic('play')}<span>Resume</span></button>
          <div class="fy-row fy-row--set"><button type="button" class="fy-btn" data-fy="sound">${ic('sound')}<span>Sound: on</span></button><button type="button" class="fy-btn" data-fy="music">${ic('music')}<span>Music: on</span></button>
          <button type="button" class="fy-btn" data-fy="gfx">${ic('graphics')}<span>Graphics: high</span></button>
          <button type="button" class="fy-btn" data-fy="fa" hidden>${ic('statistics')}<span>Statistics: off</span></button></div>
          <div class="fy-row"><button type="button" class="fy-btn fy-place" data-fy="city">${ic('city')}<span>Emberhold City</span></button><button type="button" class="fy-btn fy-place" data-fy="clash">${ic('clash')}<span>Icefield Clash</span></button></div>
          <button type="button" class="fy-btn fy-btn--danger" data-fy="reset">${ic('reset')}<span>Reset progress</span></button>
          <p class="fy-help"><b>How to play:</b> walk to a frozen fish to saw it free. The harpoon hauls it through the grill and slicer; customers buy the steaks. Grab the cash, then step on pads to upgrade and expand.</p>
        </div>
      </div>
      <div class="fy-offline" data-fy="offline" hidden><div class="fy-panel"><h2 data-fy="offlineTitle">Welcome back!</h2><div class="fy-show" data-fy="offlinePic"></div><p data-fy="lakeText"></p><p data-fy="offlineText"></p><p class="fy-gift" data-fy="giftText"></p><button type="button" class="fy-btn fy-btn--go" data-fy="offlineOk">Collect</button></div></div>
      <div class="fy-modal" data-fy="album" role="dialog" aria-modal="true" aria-label="Fish book" hidden><div class="fy-panel fy-album">
        <div class="fy-tabs" role="tablist" data-fy="tabs"><button type="button" role="tab" data-tab="fish">${ic('book')}<span>Fish</span></button><button type="button" role="tab" data-tab="tasks">${ic('today')}<span>Today</span></button><button type="button" role="tab" data-tab="perks">${ic('perks')}<span>Perks</span></button></div>
        <div class="fy-page" data-fy="page"></div>
        <button type="button" class="fy-btn fy-btn--go" data-fy="albumOk">Back to the ice</button></div></div>
      <div class="fy-ask" data-fy="ask" role="group" aria-label="Question" hidden><b data-fy="askTitle">Help improve Emberhold?</b><p data-fy="askText">Share anonymous play statistics: which upgrades and goals get done and how far the lakes go. No name, no advertising ID. You can turn it off any time in the menu.</p><div class="fy-row"><button type="button" class="fy-btn" data-fy="askNo">No thanks</button><button type="button" class="fy-btn fy-btn--go" data-fy="askYes">Share</button></div></div>`;
    mount.appendChild(ui);
    const q = s => ui.querySelector(`[data-fy="${s}"]`);
    const label = (el, text) => { el.querySelector('span').textContent = text; };      // a button's words, next to its picture
    const phone = globalThis.EmberholdNative && globalThis.EmberholdNative.setReminder ? globalThis.EmberholdNative : null;     // daily reminder, Android only
    const FA = globalThis.EmberholdAnalytics, faBtn = q('fa'), ask = q('ask');   // play statistics (see below)
    const canvas = ui.querySelector('canvas');
    const els = { cash: q('cash'), hint: q('hint'), toast: q('toast'), edge: q('edge'), joy: q('joy'), tip: q('tip'), modal: q('modal'),
      stats: q('stats'), sound: q('sound'), offline: q('offline'), offlineText: q('offlineText'), cashBox: ui.querySelector('.fy-cash'), fallback: ui.querySelector('.fy-fallback') };

    // ---- quality profile ------------------------------------------------------
    const coarse = !!(win.matchMedia && win.matchMedia('(pointer: coarse)').matches);
    const dpr = win.devicePixelRatio || 1;
    const quality = {
      pixelRatio: Math.min(dpr, coarse ? 1.6 : 2), shadowSize: coarse ? 1024 : 2048, softShadows: !coarse,
      aa: !coarse || dpr < 2, lowTex: coarse, snow: coarse ? 150 : 260,
    };
    const weak = gfx() === 'auto' && (settings.weak || (win.navigator.deviceMemory || 8) <= 2);     // cheap phone: start light instead of stuttering first
    if (weak) Object.assign(quality, { pixelRatio: Math.min(dpr, 1.2), softShadows: false, aa: false, lowTex: true, snow: 90 });
    if (gfx() === 'low') Object.assign(quality, { pixelRatio: Math.min(dpr, 1), shadowSize: 1024, softShadows: false, aa: false, lowTex: true, snow: 90 });
    if (options.quality) Object.assign(quality, options.quality);
    quality.maxRatio = quality.pixelRatio;

    let view = null, failed = false, contextLost = false;
    let toastTimer = 0, pendingSupply = 0;
    const showObjective = () => sim.S.stats.pads < 8 || sim.idle > 8;
    try {
      view = View.create({
        sim, canvas, audio, quality, showObjective,
        onToast: toast, onOffline: onOffline,
        onEvent: e => {
          track(e);
          if (e.type === 'goalDone') goalDone(e.goal);
          else if (e.type === 'species') { newFish = true; toast(`New fish: ${e.fish.name}! +$${fmtCash(e.pay)}${e.pearls ? ` and ${pearls(e.pearls)}` : ''}`, 'good', catchPic(e.fish)); audio.play('fanfare'); }
          else if (e.type === 'star') { newFish = true; toast(`${e.fish.name}: ${e.stars} stars! All steaks +${Math.round((e.bonus - 1) * 100)}%`, 'good', catchPic(e.fish)); audio.play('upgrade'); }
          else if (e.type === 'gold') { newFish = true; toast(`Golden ${e.fish.name}! +$${fmtCash(e.pay)} and ${pearls(e.pearls)}`, 'good', catchPic(e.fish)); audio.play('fanfare'); }
          else if (e.type === 'goldSeen') toast('A golden fish froze into the ice!', 'good', catchPic(e.fish));
          else if (e.type === 'taskDone') { toast(e.all ? `All of today's tasks done! +${pearls(e.pearls)}` : `Task done: ${e.text}. +${pearls(e.pearls)}`, 'good', ic('today')); audio.play('fanfare'); }
          if (e.type === 'prestige') { paused = true; els.fallback.hidden = true; win.setTimeout(() => win.location.reload(), 2400); return; }
          if (e.type === 'take' && ++pendingSupply >= 12) { pendingSupply -= 12; if (options.onSupply) options.onSupply({ food: 6 }); } },
      });
    } catch (error) {
      failed = true;
      console.warn('Fishery 3D unavailable:', error);
      els.fallback.hidden = false;
      els.fallback.innerHTML = '<div><h2>3D graphics unavailable</h2><p>This device could not start WebGL, which the fishery needs.</p><button type="button" class="fy-btn fy-btn--go" data-fy="fbcity">Open Emberhold City</button></div>';
      els.fallback.querySelector('button').addEventListener('click', () => options.onMode && options.onMode('city'));
    }

    // ---- toasts / hints -------------------------------------------------------
    function catchPic(f) { return fishPic(Sim.waterOf(sim.S), f.tier, f.gold); }
    function toast(message, kind, pic) {
      els.toast.innerHTML = pic || ''; els.toast.append(message);
      els.toast.className = 'fy-toast is-on' + (pic ? ' has-pic' : '') + (kind === 'warn' ? ' is-warn' : kind === 'good' ? ' is-good' : '');
      win.clearTimeout(toastTimer);
      toastTimer = win.setTimeout(() => { els.toast.className = 'fy-toast'; }, 2600);
    }
    function onOffline(amount, seconds) {
      els.offlineText.innerHTML = `Your crew kept working for <b>${fmtTime(seconds)}</b> and earned <b class="fy-money">$${fmtCash(amount)}</b>`;
      q('offlinePic').innerHTML = ic('cash');
      welcome();
    }
    let shownLake = false;
    function giveGift() {
      const gift = sim.dailyGift(today());
      newLake();
      if (!gift) return;
      q('giftText').innerHTML = `Day ${gift.n} gift <b class="fy-money">$${fmtCash(gift.amount)}</b><small>Come back tomorrow for $${fmtCash(sim.giftWorth(gift.n + 1))}</small>`;
      if (!shownLake) q('offlinePic').innerHTML = ic('gift');
      if (FA) FA.log('daily_gift', { day: gift.n });
      welcome();
    }
    /** The first look at a new lake: its name, what is special there and how many new fish wait. */
    function newLake() {
      const S = sim.S, i = Sim.waterOf(S), w = Sim.WATERS[i];
      if ((settings.lake || 0) === S.prestige) return;
      settings.lake = S.prestige; saveSettings();
      if (!S.prestige) return;
      const fresh = Sim.TIERS.filter(t => !S.book[Sim.fishKey(i, t.id)]).length;
      q('offlineTitle').textContent = w.name;
      q('offlinePic').innerHTML = `<div class="fy-school lake-${i}">${['char', 'jaw', 'tuna'].map(id => `<span class="${S.book[Sim.fishKey(i, id)] ? '' : 'is-unknown'}">${fishPic(i, id)}</span>`).join('')}</div>`; shownLake = true;
      q('lakeText').innerHTML = `${w.note ? `<b>${w.note}.</b> ` : ''}${fresh ? `${fresh} new fish to find.` : 'Bigger prices, more stars to earn.'} Steaks sell for double again.${S.pearls ? `<br>You have ${PEARL}<b>${S.pearls}</b> to spend on perks.` : ''}`;
      q('offlineOk').textContent = 'Start fishing';
      welcome();
    }
    function welcome() { els.offline.hidden = false; refreshPaused(); }
    q('offlineOk').addEventListener('click', () => { els.offline.hidden = true; els.offlineText.innerHTML = q('giftText').innerHTML = q('lakeText').innerHTML = ''; q('offlinePic').innerHTML = ''; shownLake = false; q('offlineTitle').textContent = 'Welcome back!'; q('offlineOk').textContent = 'Collect'; refreshPaused(); audio.resume(); audio.play('coin'); });
    function refreshPaused() {
      paused = !els.modal.hidden || !els.offline.hidden || !album.hidden;
      if (paused) { joy.active = false; joy.id = null; joy.dx = joy.dy = 0; els.joy.hidden = true; keys.clear(); }
    }

    // ---- goal card and fish book ------------------------------------------------
    const album = q('album'), goalBox = q('goal');
    let newFish = false, doneT = 0, goalPic = '';
    function goalDone(goal) {
      doneT = 1.5;
      goalBox.classList.add('is-done');
      q('goalText').textContent = 'Goal done!'; q('goalPay').textContent = `+$${fmtCash(goal.pay)}`; q('goalBar').style.transform = 'scaleX(1)';
      audio.play('fanfare');
      if (FA) FA.log('goal_done', { goal: goal.i + 1 });
    }
    function setText(el, text) { if (el.textContent !== text) el.textContent = text; }
    function updateGoalCard(dt) {
      if (doneT > 0) { doneT -= dt; if (doneT > 0) return; goalBox.classList.remove('is-done'); }
      const g = sim.S.goal;
      goalBox.hidden = !g;
      if (!g) return;
      const v = sim.goalProgress(g), pic = g.k === 'gold' ? fishPic(Sim.waterOf(sim.S), 'trout', true) : ic(GOAL_PIC[g.k] || 'task-goals');
      if (goalPic !== pic) { goalPic = pic; q('goalPic').innerHTML = pic; }
      setText(q('goalText'), Sim.goalText(g) + (g.n > 1 && (g.k === 'cut' || g.k === 'sold' || g.k === 'pads') ? ` (${fmtCash(v)}/${fmtCash(g.n)})` : ''));
      setText(q('goalPay'), `$${fmtCash(sim.goalPay(g))}`);
      const w = `scaleX(${(v / g.n).toFixed(3)})`;
      if (q('goalBar').style.transform !== w) q('goalBar').style.transform = w;
    }
    const ALL_FISH = Sim.allFish();
    let tab = 'fish', shownWater = 0;
    const deep = () => !!(sim.S.tasks || sim.S.pearls || Object.keys(sim.S.perks).length);      // tasks and perks appear once they matter
    function updateBookButton() {
      setText(q('bookN'), `${Object.keys(sim.S.book).length}/${ALL_FISH.length}`);
      q('book').classList.toggle('is-new', newFish || sim.canBuyPerk());
    }
    function fishPage() {
      const S = sim.S, W = Sim.WATERS[shownWater], here = Sim.waterOf(S) === shownWater, been = S.prestige >= shownWater;
      const mine = ALL_FISH.filter(f => f.water === shownWater), golden = ALL_FISH.filter(f => S.book[f.key] && S.book[f.key].g).length;
      return `<div class="fy-pager lake-${shownWater}"><button type="button" data-step="-1" aria-label="Previous lake"></button><h2>${been ? W.name : 'Unknown lake'}<small>${here ? 'You are here' : been ? `${mine.filter(f => S.book[f.key]).length} of 7 found` : `Lake ${shownWater + 1}`}</small></h2><button type="button" data-step="1" aria-label="Next lake"></button></div>
        <ul class="fy-cards lake-${shownWater}">${mine.map(f => {
          const e = S.book[f.key], n = Sim.stars(e), next = Sim.STAR_AT[n], last = n ? Sim.STAR_AT[n - 1] : 0;
          const info = e ? `Best ${fmtCash(e.best)} lb` : been ? (S.levels.winch >= f.tier.minWinch && here ? 'In the ice here' : `Winch level ${f.tier.minWinch}`) : 'Not found yet';
          return `<li class="fy-card${e ? '' : ' is-unknown'}${e && e.g ? ' is-gold' : ''}${f.tier.id === 'abyss' ? ' is-boss' : ''}"><div class="fy-plate">${fishPic(f.water, f.tier.id)}${e && e.g ? `<u class="fy-goldtag" aria-label="${e.g} golden">${fishPic(f.water, f.tier.id, true)}<b>${fmtCash(e.g)}</b></u>` : ''}</div>
            ${starRow(n)}<b>${e ? f.name : '???'}</b><small>${info}</small>${e ? `<span class="fy-bar"><u style="transform:scaleX(${next ? ((e.n - last) / (next - last)).toFixed(3) : 1})"></u><q>${next ? `${fmtCash(e.n)}/${next}` : `${fmtCash(e.n)} caught`}</q></span>` : ''}</li>`;
        }).join('')}</ul>
        <p class="fy-stats">Every star: all steaks +${Math.round(Sim.STAR_BONUS * 100)}% (now +${Math.round((Sim.bookBonus(S) - 1) * 100)}%)${golden ? ` · Golden ${golden}/${ALL_FISH.length}` : ''}</p>`;
    }
    const taskPic = k => (k === 'gold' ? fishPic(Sim.waterOf(sim.S), 'trout', true) : ic(GOAL_PIC[k] || 'task-goals'));
    function tasksPage() {
      const t = sim.S.tasks;
      if (!t) return `<h2>Today's tasks</h2><p class="fy-stats">Buy ${Sim.TASKS_FROM} upgrades and the first tasks arrive.</p>`;
      return `<h2>Today's tasks</h2><ul>${t.list.map(x => {
        const v = x.done ? x.n : Math.min(x.n, sim.goalProgress(x));
        return `<li class="fy-task${x.done ? ' is-done' : ''}"><div class="fy-tile">${taskPic(x.k)}</div><span><b>${Sim.goalText(x)}</b><span class="fy-bar"><u style="transform:scaleX(${(v / x.n).toFixed(3)})"></u><q>${x.done ? 'Done' : `${fmtCash(v)}/${fmtCash(x.n)}`}</q></span></span><em class="${x.done ? 'fy-check' : 'fy-pay'}">${x.done ? '' : `+1${PEARL}`}</em></li>`;
      }).join('')}</ul><p class="fy-stats">Finish all three for ${PEARL}2 extra. New tasks every day.</p>${phone ? `<button type="button" class="fy-btn fy-btn--alt" data-remind="1">${ic('bell')}<span>Remind me tomorrow: ${phone.reminder() ? 'on' : 'off'}</span></button>` : ''}`;
    }
    function perksPage() {
      const S = sim.S;
      return `<h2>Perks <span class="fy-have">${PEARL}${fmtCash(S.pearls)}</span></h2><p class="fy-stats">Perks stay with you on every lake. Pearls come from golden fish, daily tasks and new lakes.</p><ul>${Object.keys(Sim.PERKS).map(k => {
        const lv = Sim.perkLv(S, k), max = lv >= Sim.PERK_MAX, cost = Sim.perkCost(lv);
        return `<li class="fy-task"><div class="fy-tile">${ic('perk-' + k)}</div><span><b>${Sim.PERKS[k].name}</b><small>${Sim.perkText(k, max ? lv : lv + 1)}</small><span class="fy-pips" aria-label="Level ${lv} of ${Sim.PERK_MAX}">${[0, 1, 2, 3, 4].map(i => `<u class="${i < lv ? 'on' : ''}"></u>`).join('')}</span></span><button type="button" class="fy-btn${!max && S.pearls >= cost ? ' fy-btn--go' : ''}" data-perk="${k}"${max || S.pearls < cost ? ' disabled' : ''}>${max ? 'Max' : `${cost}${PEARL}`}</button></li>`;
      }).join('')}</ul>`;
    }
    function drawPage() {
      q('tabs').hidden = !deep();
      for (const b of q('tabs').children) { b.setAttribute('aria-selected', String(b.dataset.tab === tab)); b.classList.toggle('is-new', b.dataset.tab === 'perks' && sim.canBuyPerk()); }
      q('page').innerHTML = { fish: fishPage, tasks: tasksPage, perks: perksPage }[tab]();
    }
    function openAlbum(open, which) {
      album.hidden = !open;
      if (open) {
        tab = which || (!newFish && deep() ? (sim.canBuyPerk() ? 'perks' : 'tasks') : 'fish');
        newFish = false; shownWater = Sim.waterOf(sim.S);
        drawPage();
      }
      refreshPaused(); audio.resume(); audio.play('click');
    }
    album.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tab) { tab = b.dataset.tab; q('page').scrollTop = 0; }
      else if (b.dataset.step) shownWater = (shownWater + Number(b.dataset.step) + Sim.WATERS.length) % Sim.WATERS.length;
      else if (b.dataset.remind) { const on = !phone.reminder(); phone.setReminder(on); settings.remind = 1; saveSettings(); audio.play('click'); win.setTimeout(drawPage, 500); return; }
      else if (b.dataset.perk) { if (!sim.buyPerk(b.dataset.perk)) return; if (FA) FA.log('perk', { perk: b.dataset.perk, level: Sim.perkLv(sim.S, b.dataset.perk) }); audio.play('upgrade'); drawPage(); return; }
      else return;
      audio.play('click'); drawPage();
    });
    win.addEventListener('focus', () => { if (!album.hidden) drawPage(); });       // back from the phone's permission question
    q('book').addEventListener('click', () => openAlbum(true));
    q('albumOk').addEventListener('click', () => openAlbum(false));
    album.addEventListener('pointerdown', e => { if (e.target === album) openAlbum(false); });

    // ---- input ----------------------------------------------------------------
    const joy = { id: null, ox: 0, oy: 0, x: 0, z: 0, active: false, dx: 0, dy: 0 };
    const keys = new Set();
    let moved = false, paused = false, active = false;
    const R = 62, DEAD = 7;
    function joyWorld(dx, dy, mag) {
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      return { x: (ux - uy) * INV * mag, z: (ux + uy) * INV * mag };
    }
    function onPointerDown(e) {
      if (!active || paused || joy.active || e.target.closest('button') || e.button > 0) return;
      audio.resume();
      joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.active = true; joy.dx = joy.dy = 0;
      const rect = ui.getBoundingClientRect();
      els.joy.hidden = false;
      els.joy.style.transform = `translate(${joy.ox - rect.left}px, ${joy.oy - rect.top}px)`;
      els.joy.firstElementChild.style.transform = 'translate(0px, 0px)';
      try { ui.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
      els.tip.hidden = true;
    }
    function onPointerMove(e) {
      if (!joy.active || e.pointerId !== joy.id) return;
      let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
      const len = Math.hypot(dx, dy);
      if (len > R) {                       // the base trails the finger so thumbs never run out of room
        const k = (len - R) / len;
        joy.ox += dx * k; joy.oy += dy * k; dx = e.clientX - joy.ox; dy = e.clientY - joy.oy;
        const rect = ui.getBoundingClientRect();
        els.joy.style.transform = `translate(${joy.ox - rect.left}px, ${joy.oy - rect.top}px)`;
      }
      joy.dx = dx; joy.dy = dy;
      els.joy.firstElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
      moved = true;
    }
    function onPointerUp(e) {
      if (e.pointerId !== joy.id) return;
      joy.active = false; joy.id = null; joy.dx = joy.dy = 0;
      els.joy.hidden = true;
    }
    const KEYMAP = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0], W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0] };
    function onKeyDown(e) {
      if (!active) return;
      if (e.key === 'Escape') { if (!album.hidden) openAlbum(false); else toggleMenu(); return; }
      if (KEYMAP[e.key]) { keys.add(e.key); audio.resume(); moved = true; els.tip.hidden = true; e.preventDefault(); }
    }
    function onKeyUp(e) { keys.delete(e.key); }
    function currentMove() {
      if (paused) return { x: 0, z: 0 };
      if (joy.active) {
        const len = Math.hypot(joy.dx, joy.dy);
        if (len < DEAD) return { x: 0, z: 0 };
        return joyWorld(joy.dx, joy.dy, clamp((len - DEAD) / (R - DEAD), 0, 1));
      }
      let sx = 0, sy = 0;
      for (const k of keys) { const v = KEYMAP[k]; if (v) { sx += v[0]; sy += v[1]; } }
      if (sx || sy) return joyWorld(sx, sy, 1);
      return { x: 0, z: 0 };
    }
    ui.addEventListener('pointerdown', onPointerDown);
    ui.addEventListener('pointermove', onPointerMove);
    ui.addEventListener('pointerup', onPointerUp);
    ui.addEventListener('pointercancel', onPointerUp);
    ui.addEventListener('contextmenu', e => e.preventDefault());
    win.addEventListener('keydown', onKeyDown);
    win.addEventListener('keyup', onKeyUp);
    win.addEventListener('blur', () => { keys.clear(); });

    // ---- menu -----------------------------------------------------------------
    function toggleMenu(force) {
      const open = force === undefined ? els.modal.hidden : force;
      if (open) album.hidden = true;
      els.modal.hidden = !open; refreshPaused();
      if (open) {
        const s = sim.S;
        els.stats.textContent = `${s.prestige ? `${Sim.WATERS[Sim.waterOf(s)].name} (lake ${s.prestige + 1}) · ` : ''}Lines ${s.lines} · Helpers ${s.helpers} · Fish cut ${s.stats.cut} · Steaks sold ${fmtCash(s.stats.sold)} · Gift tomorrow $${fmtCash(sim.giftWorth(Math.max(2, s.gift.n + 1)))}`;
        label(els.sound, `Sound: ${audio.isEnabled() ? 'on' : 'off'}`);
        label(q('music'), `Music: ${audio.isMusicEnabled() ? 'on' : 'off'}`);
        label(q('gfx'), `Graphics: ${{ auto: 'auto', high: 'high', low: 'low' }[gfx()]}`);
        sim.save();
      }
      audio.resume(); audio.play('click');
    }
    ui.querySelector('[data-fy="menu"]').addEventListener('click', () => toggleMenu(true));
    q('resume').addEventListener('click', () => toggleMenu(false));
    els.modal.addEventListener('pointerdown', e => { if (e.target === els.modal) toggleMenu(false); });
    q('sound').addEventListener('click', () => {
      settings.sound = !audio.isEnabled(); audio.setEnabled(settings.sound); saveSettings();
      label(els.sound, `Sound: ${settings.sound ? 'on' : 'off'}`); audio.play('click');
    });
    q('music').addEventListener('click', e => {
      settings.music = !audio.isMusicEnabled(); audio.setMusic(settings.music); saveSettings();
      label(e.currentTarget, `Music: ${settings.music ? 'on' : 'off'}`); audio.play('click');
    });
    q('gfx').addEventListener('click', () => {
      settings.pick = { auto: 'high', high: 'low', low: 'auto' }[gfx()]; settings.gfx = settings.pick; settings.weak = false; saveSettings(); sim.save();
      win.location.reload();                              // renderer settings apply on a fresh start
    });
    // ---- play statistics (Android with the player's yes only; see js/analytics.js) ----
    const faLabel = () => { label(faBtn, `Statistics: ${FA.state() === 'yes' ? 'on' : 'off'}`); };
    if (FA && FA.state() !== 'none') { faBtn.hidden = false; faLabel(); }
    faBtn.addEventListener('click', () => { FA.set(FA.state() !== 'yes'); faLabel(); audio.play('click'); });
    function answer(yes) {
      ask.hidden = true;
      if (asking === 'remind') { phone.setReminder(yes); audio.play('click'); if (FA) FA.log('reminder', { on: yes ? 1 : 0 }); return; }
      FA.set(yes); faLabel(); audio.play('click');
    }
    let asked = false, asking = 'stats', askTimer = 0;
    function showAsk() { ask.hidden = false; win.clearTimeout(askTimer); askTimer = win.setTimeout(() => { ask.hidden = true; }, 30000); }
    /** Once ever, late in the first visit, when there is something to come back for. */
    function offerReminder() {
      if (!phone || settings.remind || !ask.hidden || sim.S.stats.pads < 20 || phone.reminder() || (FA && FA.state() === 'ask' && !asked)) return;
      settings.remind = 1; saveSettings(); asking = 'remind';
      q('askTitle').textContent = 'Remind you tomorrow?';
      q('askText').textContent = 'Your crew keeps earning while you are away, and tomorrow brings a gift and three new tasks. One short note, never at night.';
      q('askYes').textContent = 'Remind me';
      showAsk();
    }
    q('askYes').addEventListener('click', () => answer(true));
    q('askNo').addEventListener('click', () => answer(false));
    function track(e) {
      if (e.type === 'padDone' && e.pad && e.pad.type !== 'lake') offerReminder();
      if (!FA) return;
      const t = e.type;
      if (t === 'padDone' && e.pad) {
        FA.log('upgrade', { kind: e.pad.type, level: e.pad.level, lake: sim.S.prestige + 1 });
        // one small card per session, once the player knows the game; it never stops play and leaves by itself
        if (!asked && asking === 'stats' && FA.state() === 'ask' && sim.S.stats.pads >= 6 && e.pad.type !== 'lake') { asked = true; showAsk(); }
      } else if (t === 'lineBuilt') FA.log('line_built', { lines: sim.S.lines });
      else if (t === 'prestige') FA.log('new_lake', { lake: e.level + 1 });
      else if (t === 'species') FA.log('new_fish', { fish: e.fish.tier, lake: sim.S.prestige + 1 });
      else if (t === 'gold') FA.log('golden_fish', { fish: e.fish.tier, lake: sim.S.prestige + 1 });
      else if (t === 'taskDone') FA.log('task_done', { task: e.task.k, all: e.all ? 1 : 0 });
      else if (t === 'pay') FA.logOnce('first_sale');
    }
    q('city').addEventListener('click', () => { toggleMenu(false); if (options.onMode) options.onMode('city'); });
    q('clash').addEventListener('click', () => { toggleMenu(false); if (options.onMode) options.onMode('clash'); });
    let resetArmed = 0;
    q('reset').addEventListener('click', () => {
      if (!resetArmed) { resetArmed = 1; label(q('reset'), 'Tap again to erase everything'); win.setTimeout(() => { resetArmed = 0; label(q('reset'), 'Reset progress'); }, 3000); return; }
      sim.reset(); paused = true;                       // sim.reset() erases the save and blocks any later save
      try { storage.removeItem(SETTINGS_KEY); } catch (_) { /* ignore */ }
      win.location.reload();
    });

    // ---- HUD ------------------------------------------------------------------
    let shownCash = sim.S.cash, popT = 0, lastCash = sim.S.cash;
    function updateHud(dt) {
      const S = sim.S;
      if (S.cash !== lastCash) { if (S.cash > lastCash) popT = 0.28; lastCash = S.cash; }
      shownCash += (S.cash - shownCash) * Math.min(1, dt * 12);
      if (Math.abs(S.cash - shownCash) < 0.6) shownCash = S.cash;
      const text = fmtCash(shownCash);
      if (els.cash.textContent !== text) els.cash.textContent = text;
      updateGoalCard(dt); updateBookButton();
      popT = Math.max(0, popT - dt);
      els.cashBox.classList.toggle('is-pop', popT > 0);
      // objective hint + off-screen pointer
      const o = view && view.objective;
      const hint = o && !paused ? o.text : '';
      if (els.hint.textContent !== hint) { els.hint.textContent = hint; els.hint.classList.toggle('is-on', !!hint); }
      if (o && o.type !== 'none' && view) {
        const p = view.project(o.x, o.type === 'fish' ? 1 : 1.2, o.z);
        if (!p.visible) {
          const w = ui.clientWidth, h = ui.clientHeight, cx = w / 2, cy = h / 2;
          let dx = p.x - cx, dy = p.y - cy;
          if (!isFinite(dx)) dx = 0;
          const k = Math.min((cx - 46) / Math.abs(dx || 1e-6), (cy - 46) / Math.abs(dy || 1e-6));
          els.edge.hidden = false;
          els.edge.style.transform = `translate(${cx + dx * k}px, ${cy + dy * k}px) rotate(${Math.atan2(dy, dx)}rad)`;
        } else els.edge.hidden = true;
      } else els.edge.hidden = true;
    }

    // ---- loop -----------------------------------------------------------------
    let raf = 0, last = 0, slowT = 0, fastT = 0, settleT = 2, degraded = false, shadowsOn = !(weak || gfx() === 'low');
    if (view && !shadowsOn) view.setShadows(false);              // before the first picture, so nothing is compiled twice
    function frame(now) {
      if (!active) return;
      raf = win.requestAnimationFrame(frame);
      const dt = Math.min(0.1, Math.max(0, (now - (last || now)) / 1000));
      const prev = last || now;
      last = now;
      if (!paused) sim.update(dt, currentMove());
      if (view && !contextLost) {
        view.update(paused ? 0 : dt);
        view.render();
      }
      updateHud(dt);
      // adaptive quality: when the device can't hold ~30 fps give up sharpness, then shadows, then more sharpness.
      // Real frame time counts here (dt is capped), and the first moments of loading don't.
      if (!paused && dt > 0) {
        const real = Math.min(0.5, (now - prev) / 1000);
        settleT = Math.max(0, settleT - real);
        if (settleT <= 0) { if (real > 0.036) slowT += real; else slowT = Math.max(0, slowT - real * 0.5); }
        if (real < 0.02) fastT += real; else fastT = 0;
        if (slowT > 1) {
          slowT = 0; fastT = 0; settleT = 0.6;
          if (quality.pixelRatio > 1.25 || (!shadowsOn && quality.pixelRatio > 0.8)) { quality.pixelRatio = Math.max(0.8, quality.pixelRatio * 0.78); degraded = true; resize(); }
          else if (shadowsOn && view) { shadowsOn = false; view.setShadows(false); settings.weak = true; saveSettings(); }     // remembered: next time it starts light
        } else if (fastT > 9 && degraded && quality.pixelRatio < quality.maxRatio) {
          fastT = 0; quality.pixelRatio = Math.min(quality.maxRatio, quality.pixelRatio * 1.1); resize();
        }
      }
      // tutorial finger: only before the first move
      if (!moved && !paused && sim.S.stats.playTime > 1.5 && sim.S.stats.cut === 0) els.tip.hidden = false;
    }
    function resize() {
      if (!view) return;
      const w = ui.clientWidth || win.innerWidth, h = ui.clientHeight || win.innerHeight;
      view.resize(w, h, quality.pixelRatio);
    }
    let observer = null;
    if (win.ResizeObserver) { observer = new win.ResizeObserver(resize); observer.observe(ui); } else win.addEventListener('resize', resize);

    function save() { try { sim.save(); } catch (_) { /* ignore */ } }
    let hiddenAt = 0, leftAt = 0;
    function onVisibility() {
      if (doc.hidden) { hiddenAt = Date.now(); save(); audio.suspend(); }
      else if (active) {
        audio.resume();
        if (hiddenAt) { const away = (Date.now() - hiddenAt) / 1000; hiddenAt = 0; if (away > 30) { sim.applyOffline(away); } }
        giveGift();
        last = 0;
      }
    }
    doc.addEventListener('visibilitychange', onVisibility);
    win.addEventListener('pagehide', save);
    // GPU resets (e.g. the app was backgrounded): three.js restores the context itself; we just pause rendering
    let lostTimer = 0;
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault(); contextLost = true;
      els.fallback.hidden = false;
      els.fallback.innerHTML = '<div><h2>Graphics paused</h2><p>Restoring the frozen lake…</p></div>';
      lostTimer = win.setTimeout(() => {
        if (!contextLost) return;
        els.fallback.innerHTML = '<div><h2>Graphics paused</h2><p>Your progress is saved.</p><button type="button" class="fy-btn fy-btn--go">Reload</button></div>';
        els.fallback.querySelector('button').addEventListener('click', () => win.location.reload());
      }, 5000);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      contextLost = false; win.clearTimeout(lostTimer); els.fallback.hidden = true; resize();
    });

    // offline progress from the previous session
    if (sim.S.savedAt) {
      const away = (Date.now() - sim.S.savedAt) / 1000;
      if (away > 60) sim.applyOffline(away);
    }
    giveGift();

    const api = {
      sim, view, audio, ui,
      show() {
        ui.hidden = false; active = true; last = 0; refreshPaused();
        if (leftAt) {                                   // back from the City / Clash: the line kept serving (at the offline rate)
          const away = (Date.now() - leftAt) / 1000; leftAt = 0;
          if (away > 30) sim.applyOffline(away);
        }
        audio.resume();
        resize();
        if (!raf) raf = win.requestAnimationFrame(frame);
      },
      hide() {
        if (active) leftAt = Date.now();
        active = false; ui.hidden = true; if (raf) win.cancelAnimationFrame(raf); raf = 0;
        joy.active = false; keys.clear(); audio.suspend(); save();
      },
      menu: toggleMenu,
      menuOpen: () => !els.modal.hidden,
      /** Android Back closes the fish book or the welcome card first. */
      closeTop() {
        if (!album.hidden) { openAlbum(false); return true; }
        if (!els.offline.hidden) { q('offlineOk').click(); return true; }
        return false;
      },
      // QA / screenshot hooks: freeze the live loop and drive time by hand
      debug: {
        pause(v) { paused = !!v; moved = true; els.tip.hidden = true; },
        step(seconds, bot, render) {
          const dt = 1 / 30;
          for (let t = 0; t < seconds; t += dt) { sim.update(dt, bot ? bot(sim, dt) : { x: 0, z: 0 }); if (view) view.update(dt); updateHud(dt); }
          if (view && render !== false) view.render();
        },
      },
      destroy() {
        api.hide();
        doc.removeEventListener('visibilitychange', onVisibility);
        win.removeEventListener('keydown', onKeyDown); win.removeEventListener('keyup', onKeyUp);
        if (observer) observer.disconnect();
        if (view) view.dispose();
        ui.remove();
      },
      state: () => sim.S,
    };
    return api;
  }

  root.EmberholdFishery = { create };
})(typeof window !== 'undefined' ? window : globalThis);
