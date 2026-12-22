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
  const CASH_SVG = `<svg viewBox="0 0 128 128" aria-hidden="true"><g transform="translate(70 80) rotate(8)"><rect x="-52" y="-30" width="104" height="60" rx="10" fill="#27b83a" stroke="#0e7a20" stroke-width="5"/><circle r="21" fill="#8df08a"/><text y="12" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="34" fill="#1b8a2c">$</text><circle cx="-38" r="4.5" fill="#c9ffbf"/><circle cx="38" r="4.5" fill="#c9ffbf"/></g><g transform="translate(58 62) rotate(-8)"><rect x="-52" y="-30" width="104" height="60" rx="10" fill="#3fd24a" stroke="#0e7a20" stroke-width="5"/><circle r="21" fill="#a6f7a0"/><text y="12" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="34" fill="#1b8a2c">$</text><circle cx="-38" r="4.5" fill="#d8ffd0"/><circle cx="38" r="4.5" fill="#d8ffd0"/></g></svg>`;

  function create(options) {
    if (!options || !options.mount || typeof options.mount.appendChild !== 'function') throw new TypeError('EmberholdFishery.create requires a mount element');
    if (!T || !Sim || !View || !AudioApi) throw new Error('Fishery scripts are missing');
    const mount = options.mount, doc = mount.ownerDocument || document, win = doc.defaultView || window;
    const storage = options.storage || safeStorage(win);
    let settings = { sound: true, music: true, gfx: 'high' };
    try { Object.assign(settings, JSON.parse(storage.getItem(SETTINGS_KEY) || '{}')); } catch (_) { /* defaults */ }
    const saveSettings = () => { try { storage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (_) { /* ignore */ } };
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
      <div class="fy-cash" role="status" aria-live="off" aria-label="Cash"><span class="fy-cash-ico">${CASH_SVG}</span><b data-fy="cash">0</b></div>
      <div class="fy-hint" data-fy="hint" aria-live="polite"></div>
      <div class="fy-toast" data-fy="toast" aria-live="polite"></div>
      <div class="fy-edge" data-fy="edge" hidden><span></span></div>
      <div class="fy-joy" data-fy="joy" hidden><i></i></div>
      <div class="fy-tip" data-fy="tip" hidden><b>Drag</b> anywhere to move<span class="fy-finger"></span></div>
      <div class="fy-modal" data-fy="modal" role="dialog" aria-modal="true" aria-label="Menu" hidden>
        <div class="fy-panel">
          <h2>EMBERHOLD <small>Giant Catch</small></h2>
          <p class="fy-stats" data-fy="stats"></p>
          <button type="button" class="fy-btn fy-btn--go" data-fy="resume">Resume</button>
          <div class="fy-row"><button type="button" class="fy-btn" data-fy="sound">Sound: on</button><button type="button" class="fy-btn" data-fy="music">Music: on</button></div>
          <button type="button" class="fy-btn" data-fy="gfx">Graphics: high</button>
          <button type="button" class="fy-btn" data-fy="fa" hidden>Play statistics: off</button>
          <div class="fy-row"><button type="button" class="fy-btn fy-btn--alt" data-fy="city">🔥 Emberhold City</button><button type="button" class="fy-btn fy-btn--alt" data-fy="clash">⚔️ Icefield Clash</button></div>
          <button type="button" class="fy-btn fy-btn--danger" data-fy="reset">Reset progress</button>
          <p class="fy-help"><b>How to play:</b> walk to a frozen fish to saw it free. The harpoon hauls it through the grill and slicer; customers buy the steaks. Grab the cash, then step on pads to upgrade and expand.</p>
        </div>
      </div>
      <div class="fy-offline" data-fy="offline" hidden><div class="fy-panel"><h2>Welcome back!</h2><p data-fy="offlineText"></p><button type="button" class="fy-btn fy-btn--go" data-fy="offlineOk">Collect</button></div></div>
      <div class="fy-offline" data-fy="ask" role="dialog" aria-modal="true" aria-label="Play statistics" hidden><div class="fy-panel"><h2>Help improve Emberhold?</h2><p class="fy-stats">Share anonymous play statistics: which upgrades get bought and how far the lakes go. No name, no advertising ID. You can turn it off any time in the menu.</p><div class="fy-row"><button type="button" class="fy-btn" data-fy="askNo">No thanks</button><button type="button" class="fy-btn fy-btn--go" data-fy="askYes">Share</button></div></div></div>`;
    mount.appendChild(ui);
    const q = s => ui.querySelector(`[data-fy="${s}"]`);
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
    if (settings.gfx === 'low') Object.assign(quality, { pixelRatio: Math.min(dpr, 1), shadowSize: 1024, softShadows: false, aa: false, lowTex: true, snow: 90 });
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
    function toast(message, kind) {
      els.toast.textContent = message;
      els.toast.className = 'fy-toast is-on' + (kind === 'warn' ? ' is-warn' : '');
      win.clearTimeout(toastTimer);
      toastTimer = win.setTimeout(() => { els.toast.className = 'fy-toast'; }, 2600);
    }
    function onOffline(amount, seconds) {
      const mins = Math.max(1, Math.round(seconds / 60));
      els.offlineText.innerHTML = `Your fishery kept serving for <b>${mins} min</b> while you were away.<br>You earned <b class="fy-money">$${fmtCash(amount)}</b>.`;
      els.offline.hidden = false; paused = true;
    }
    q('offlineOk').addEventListener('click', () => { els.offline.hidden = true; paused = !q('ask').hidden; audio.resume(); audio.play('coin'); });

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
      if (e.key === 'Escape') { toggleMenu(); return; }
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
      els.modal.hidden = !open; paused = open || !els.offline.hidden || !q('ask').hidden;
      if (open) {
        const s = sim.S;
        els.stats.textContent = `${s.prestige ? `Lake #${s.prestige + 1} (steaks ×${Math.pow(Sim.LAKE_BONUS, s.prestige).toFixed(2).replace(/\.?0+$/, '')}) · ` : ''}Lines ${s.lines} · Helpers ${s.helpers} · Fish cut ${s.stats.cut} · Steaks sold ${s.stats.steaks}`;
        els.sound.textContent = `Sound: ${audio.isEnabled() ? 'on' : 'off'}`;
        q('music').textContent = `Music: ${audio.isMusicEnabled() ? 'on' : 'off'}`;
        q('gfx').textContent = `Graphics: ${settings.gfx === 'low' ? 'low (faster)' : 'high'}`;
        joy.active = false; els.joy.hidden = true; keys.clear();
        sim.save();
      }
      audio.resume(); audio.play('click');
    }
    ui.querySelector('[data-fy="menu"]').addEventListener('click', () => toggleMenu(true));
    q('resume').addEventListener('click', () => toggleMenu(false));
    els.modal.addEventListener('pointerdown', e => { if (e.target === els.modal) toggleMenu(false); });
    q('sound').addEventListener('click', () => {
      settings.sound = !audio.isEnabled(); audio.setEnabled(settings.sound); saveSettings();
      els.sound.textContent = `Sound: ${settings.sound ? 'on' : 'off'}`; audio.play('click');
    });
    q('music').addEventListener('click', e => {
      settings.music = !audio.isMusicEnabled(); audio.setMusic(settings.music); saveSettings();
      e.currentTarget.textContent = `Music: ${settings.music ? 'on' : 'off'}`; audio.play('click');
    });
    q('gfx').addEventListener('click', () => {
      settings.gfx = settings.gfx === 'low' ? 'high' : 'low'; saveSettings(); sim.save();
      win.location.reload();                              // renderer settings apply on a fresh start
    });
    // ---- play statistics (Android with the player's yes only; see js/analytics.js) ----
    const faLabel = () => { faBtn.textContent = `Play statistics: ${FA.state() === 'yes' ? 'on' : 'off'}`; };
    if (FA && FA.state() !== 'none') { faBtn.hidden = false; faLabel(); }
    faBtn.addEventListener('click', () => { FA.set(FA.state() !== 'yes'); faLabel(); audio.play('click'); });
    function answer(yes) { ask.hidden = true; FA.set(yes); faLabel(); paused = !els.modal.hidden || !els.offline.hidden; audio.play('click'); }
    q('askYes').addEventListener('click', () => answer(true));
    q('askNo').addEventListener('click', () => answer(false));
    function track(e) {
      if (!FA) return;
      const t = e.type;
      if (t === 'padDone' && e.pad) {
        FA.log('upgrade', { kind: e.pad.type, level: e.pad.level, lake: sim.S.prestige + 1 });
        // ask once, at the calm moment right after the first upgrade (never over a menu)
        if (FA.state() === 'ask' && els.modal.hidden && els.offline.hidden && e.pad.type !== 'lake') { ask.hidden = false; paused = true; }
      } else if (t === 'lineBuilt') FA.log('line_built', { lines: sim.S.lines });
      else if (t === 'prestige') FA.log('new_lake', { lake: e.level + 1 });
      else if (t === 'pay') FA.logOnce('first_sale');
    }
    q('city').addEventListener('click', () => { toggleMenu(false); if (options.onMode) options.onMode('city'); });
    q('clash').addEventListener('click', () => { toggleMenu(false); if (options.onMode) options.onMode('clash'); });
    let resetArmed = 0;
    q('reset').addEventListener('click', e => {
      if (!resetArmed) { resetArmed = 1; e.currentTarget.textContent = 'Tap again to erase everything'; win.setTimeout(() => { resetArmed = 0; e.currentTarget.textContent = 'Reset progress'; }, 3000); return; }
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
    let raf = 0, last = 0, slowT = 0, fastT = 0, degraded = false, shadowsOn = true;
    function frame(now) {
      if (!active) return;
      raf = win.requestAnimationFrame(frame);
      const dt = Math.min(0.1, Math.max(0, (now - (last || now)) / 1000));
      last = now;
      if (!paused) sim.update(dt, currentMove());
      if (view && !contextLost) {
        view.update(paused ? 0 : dt);
        view.render();
      }
      updateHud(dt);
      // adaptive quality: shed resolution (then shadows) when the device can't hold ~30 fps, recover when idle-fast
      if (!paused && dt > 0) {
        if (dt > 0.036) slowT += dt; else slowT = Math.max(0, slowT - dt * 0.5);
        if (dt < 0.02) fastT += dt; else fastT = 0;
        if (slowT > 1.4) {
          slowT = 0; fastT = 0;
          if (quality.pixelRatio > 0.72) { quality.pixelRatio = Math.max(0.7, quality.pixelRatio * 0.82); degraded = true; resize(); }
          else if (shadowsOn && view) { shadowsOn = false; view.setShadows(false); }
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

    const api = {
      sim, view, audio, ui,
      show() {
        ui.hidden = false; active = true; last = 0; paused = !els.modal.hidden || !els.offline.hidden || !q('ask').hidden;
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
