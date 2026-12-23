/* Emberhold Fishery — procedural sound. Every effect is synthesised with the
 * Web Audio API (no audio files): coins, chimes, ice cracks, saw hum, fire. */
(function (root) {
  'use strict';
  const AC = root.AudioContext || root.webkitAudioContext;

  function create(options) {
    options = options || {};
    let ctx = null, master = null, noiseBuf = null, comp = null;
    let enabled = options.enabled !== false;
    let unlocked = false;                  // browsers only allow audio after a user gesture
    let volume = options.volume === undefined ? 0.8 : options.volume;
    const loops = {};
    const last = {};                       // per-effect rate limiter

    function ensure() {
      if (ctx || !AC || !unlocked) return ctx;
      try {
        ctx = new AC();
        comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
        master = ctx.createGain(); master.gain.value = enabled ? volume : 0;
        master.connect(comp); comp.connect(ctx.destination);
        const len = ctx.sampleRate * 2;
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch (_) { ctx = null; }
      return ctx;
    }
    function resume() { unlocked = true; if (ensure()) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); startMusic(); } }

    function env(g, t, a, hold, r, vol) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a);
      g.gain.setValueAtTime(Math.max(0.0002, vol), t + a + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
    }
    function tone(o) {
      if (!ensure() || !enabled) return;
      const t = ctx.currentTime + (o.delay || 0);
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + (o.dur || 0.1));
      env(g, t, o.attack || 0.004, Math.max(0, (o.dur || 0.1) - (o.attack || 0.004)), o.release || 0.06, o.vol === undefined ? 0.2 : o.vol);
      osc.connect(g); g.connect(master);
      osc.start(t); osc.stop(t + (o.dur || 0.1) + (o.release || 0.06) + 0.05);
    }
    function noise(o) {
      if (!ensure() || !enabled) return;
      const t = ctx.currentTime + (o.delay || 0);
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = o.filter || 'bandpass'; f.Q.value = o.q || 1;
      f.frequency.setValueAtTime(o.freq || 1000, t);
      if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t + (o.dur || 0.1));
      const g = ctx.createGain();
      env(g, t, o.attack || 0.003, Math.max(0, (o.dur || 0.1) - (o.attack || 0.003)), o.release || 0.05, o.vol === undefined ? 0.2 : o.vol);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t, Math.random()); src.stop(t + (o.dur || 0.1) + (o.release || 0.05) + 0.05);
    }

    const SFX = {
      coin(o) {
        const p = (o && o.pitch) || 1;
        tone({ freq: 1318 * p, dur: 0.05, type: 'triangle', vol: 0.3, release: 0.07 });
        tone({ freq: 1760 * p, dur: 0.09, type: 'triangle', vol: 0.3, release: 0.12, delay: 0.055 });
      },
      tick(o) { tone({ freq: 760 * ((o && o.pitch) || 1), dur: 0.025, type: 'square', vol: ((o && o.vol) || 0.1) * 1.8, release: 0.03 }); },
      plop(o) { tone({ freq: 420 * ((o && o.pitch) || 1), to: 180, dur: 0.06, type: 'sine', vol: (o && o.vol) || 0.14, release: 0.05 }); },
      pop(o) { tone({ freq: 520 * ((o && o.pitch) || 1), to: 980, dur: 0.05, type: 'sine', vol: (o && o.vol) || 0.2, release: 0.05 }); },
      take(o) { tone({ freq: 340 * ((o && o.pitch) || 1), to: 620, dur: 0.05, type: 'triangle', vol: (o && o.vol) || 0.14, release: 0.05 }); },
      chop(o) {
        const p = (o && o.pitch) || 1;
        noise({ freq: 2200 * p, q: 1.8, dur: 0.035, vol: 0.2, release: 0.04 });
        tone({ freq: 240 * p, to: 110, dur: 0.06, type: 'triangle', vol: 0.18, release: 0.05 });
      },
      slice() { tone({ freq: 300, to: 700, dur: 0.22, type: 'sawtooth', vol: 0.07, release: 0.08 }); noise({ freq: 3000, q: 1, dur: 0.18, vol: 0.06 }); },
      crack() {
        noise({ filter: 'highpass', freq: 1800, to: 500, q: 0.7, dur: 0.28, vol: 0.24, release: 0.12 });
        tone({ freq: 140, to: 48, dur: 0.22, type: 'sine', vol: 0.24, release: 0.12 });
        noise({ freq: 5200, q: 3, dur: 0.05, vol: 0.2, delay: 0.04 });
      },
      whoosh() { noise({ freq: 380, to: 2600, q: 1.2, dur: 0.26, vol: 0.28, attack: 0.05, release: 0.12 }); },
      thunk() { tone({ freq: 170, to: 62, dur: 0.12, type: 'triangle', vol: 0.4, release: 0.08 }); noise({ freq: 900, q: 1, dur: 0.04, vol: 0.14 }); },
      thud() { tone({ freq: 118, to: 44, dur: 0.18, type: 'sine', vol: 0.38, release: 0.14 }); noise({ filter: 'lowpass', freq: 520, dur: 0.14, vol: 0.18 }); },
      nope() { tone({ freq: 300, dur: 0.08, type: 'square', vol: 0.09, release: 0.04 }); tone({ freq: 210, dur: 0.12, type: 'square', vol: 0.09, release: 0.06, delay: 0.09 }); },
      upgrade() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ freq: f, dur: 0.09, type: 'triangle', vol: 0.2, release: 0.18, delay: i * 0.075 }));
        tone({ freq: 1568, dur: 0.2, type: 'sine', vol: 0.08, release: 0.3, delay: 0.3 });
      },
      fanfare() {
        [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone({ freq: f, dur: 0.12, type: 'triangle', vol: 0.22, release: 0.25, delay: i * 0.08 }));
        [523.25, 659.25, 783.99].forEach(f => tone({ freq: f, dur: 0.5, type: 'sawtooth', vol: 0.05, release: 0.4, delay: 0.5 }));
        noise({ filter: 'highpass', freq: 6000, dur: 0.4, vol: 0.08, delay: 0.45, release: 0.3 });
      },
      click() { tone({ freq: 680, dur: 0.03, type: 'triangle', vol: 0.24, release: 0.04 }); },
    };
    const MIN_GAP = { coin: 0.045, tick: 0.035, chop: 0.04, plop: 0.05, pop: 0.05, take: 0.04, crack: 0.1, thud: 0.08 };

    // continuous loops: saw hum, grill crackle (level 0..1 fades in/out)
    function startLoop(name) {
      if (loops[name] || !ensure()) return loops[name];
      const g = ctx.createGain(); g.gain.value = 0; g.connect(master);
      const L = { g, nodes: [] };
      if (name === 'saw') {
        const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 168;
        const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 83;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 23; const lg = ctx.createGain(); lg.gain.value = 22; lfo.connect(lg); lg.connect(o1.frequency);
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 2;
        const gg = ctx.createGain(); gg.gain.value = 0.16;
        const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
        const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 2600; nf.Q.value = 1.4;
        const ng = ctx.createGain(); ng.gain.value = 0.34;
        o1.connect(f); o2.connect(f); f.connect(gg); gg.connect(g); n.connect(nf); nf.connect(ng); ng.connect(g);
        [o1, o2, lfo, n].forEach(x => x.start());
        L.nodes = [o1, o2, lfo, n];
      } else if (name === 'fire') {
        const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 950; f.Q.value = 0.6;
        const crack = ctx.createGain(); crack.gain.value = 0.5;
        const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 9; const lg = ctx.createGain(); lg.gain.value = 0.28; lfo.connect(lg); lg.connect(crack.gain);
        n.connect(f); f.connect(crack); crack.connect(g);
        [n, lfo].forEach(x => x.start());
        L.nodes = [n, lfo];
      }
      loops[name] = L;
      return L;
    }
    const LEVEL = { saw: 0.2, fire: 0.5 };
    /** Silent at once, also when a fade was under way. */
    function mute(L) { L.level = 0; L.g.gain.cancelScheduledValues(0); L.g.gain.value = 0; }
    function set(name, level) {
      if (!ctx || !enabled) { if (loops[name]) mute(loops[name]); return; }
      if (!level && !loops[name]) return;
      const L = startLoop(name);
      if (!L || L.level === level) return;
      L.level = level;
      L.g.gain.setTargetAtTime((LEVEL[name] || 0.2) * level, ctx.currentTime, 0.06);
    }


    // ---- gentle looping soundtrack: pad chords, a soft bass and a plucky pentatonic melody
    let musicOn = options.music !== false, musicTimer = 0, musicGain = null;
    const midi = n => 440 * Math.pow(2, (n - 69) / 12);
    const CHORDS = [[48, 52, 55], [45, 48, 52], [41, 45, 48], [43, 47, 50]];   // C  Am  F  G
    const MELODY = [0, -1, 1, 2, -1, 1, 2, -1, 0, 1, -1, 2, 1, -1, 0, -1];      // chord-tone indices, -1 = rest
    function musicVoice(type, freq, t, dur, vol, attack, tail, dest, detune) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t); if (detune) o.detune.value = detune;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + tail);
      o.connect(g); g.connect(dest);
      o.start(t); o.stop(t + dur + tail + 0.05);
    }
    function startMusic() {
      if (musicTimer || !musicOn || !enabled || !ensure()) return;
      if (!musicGain) {
        musicGain = ctx.createGain(); musicGain.gain.value = 0.13;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
        musicGain.connect(lp); lp.connect(master);
      }
      const beat = 60 / 104;
      let t = ctx.currentTime + 0.15, step = 0;
      musicTimer = setInterval(() => {
        if (!ctx || !musicOn || !enabled) return;
        while (t < ctx.currentTime + 0.45) {
          const bar = Math.floor(step / 8) % 4, pos = step % 8, chord = CHORDS[bar];
          if (pos === 0) chord.forEach((n, i) => { musicVoice('triangle', midi(n + 12), t, beat * 3.4, 0.07, 0.5, 1.0, musicGain, i * 5 - 5); });
          if (pos === 0 || pos === 4) musicVoice('sine', midi(chord[0] - 12), t, beat * 1.5, 0.3, 0.01, 0.35, musicGain);
          const m = MELODY[(step + bar * 3) % MELODY.length];
          if (m >= 0 && (step % 16 < 15)) {
            const note = chord[m] + 24 + ((step >> 3) % 2 ? 7 : 0);
            musicVoice('triangle', midi(note), t, beat * 0.4, 0.2, 0.004, 0.5, musicGain);
            musicVoice('sine', midi(note + 12), t, beat * 0.2, 0.06, 0.004, 0.3, musicGain);
          }
          if (pos % 2 === 1) noise({ filter: 'highpass', freq: 7000, dur: 0.02, vol: 0.012, delay: t - ctx.currentTime });
          t += beat / 2; step++;
        }
      }, 110);
    }
    function stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = 0; } }

    return {
      resume,
      startMusic, stopMusic,
      setMusic(v) { musicOn = !!v; if (musicOn) startMusic(); else stopMusic(); },
      isMusicEnabled: () => musicOn,
      play(name, o) {
        if (!enabled) return;
        const fn = SFX[name];
        if (!fn || !ensure()) return;
        if (ctx.state !== 'running') return;
        const gap = MIN_GAP[name];
        if (gap) { const now = ctx.currentTime; if (last[name] && now - last[name] < gap) return; last[name] = now; }
        fn(o);
      },
      set,
      setEnabled(v) {
        enabled = !!v;
        if (master) master.gain.setTargetAtTime(enabled ? volume : 0, ctx.currentTime, 0.03);
        if (!enabled) { for (const k of Object.keys(loops)) mute(loops[k]); stopMusic(); } else startMusic();
      },
      isEnabled: () => enabled,
      suspend() { stopMusic(); for (const k of Object.keys(loops)) mute(loops[k]); if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); },
      get context() { return ctx; },
    };
  }

  root.EmberholdFisheryAudio = { create };
})(typeof window !== 'undefined' ? window : globalThis);
