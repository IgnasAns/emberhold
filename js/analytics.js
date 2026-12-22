'use strict';
/* Play statistics, Android only. The native shell (android/.../Analytics.java) keeps the
   player's answer and sends nothing until it is yes; in a browser every call does nothing.
   state(): 'none' (no statistics in this build), 'ask' (not answered yet), 'yes' or 'no'. */
(() => {
  const N = globalThis.EmberholdNative;
  const ONCE_KEY = 'emberhold.stats.once';
  let once = {};
  try { once = JSON.parse(localStorage.getItem(ONCE_KEY) || '{}') || {}; } catch (_) { /* fresh */ }

  function state() {
    try { return N ? String(N.analyticsState()) : 'none'; } catch (_) { return 'none'; }
  }
  function log(name, params) {
    if (state() !== 'yes') return;
    try { N.logEvent(name, params ? JSON.stringify(params) : ''); } catch (_) { /* never breaks play */ }
  }
  // a milestone counts once per install
  function logOnce(name, params) {
    if (once[name] || state() !== 'yes') return;
    once[name] = 1;
    try { localStorage.setItem(ONCE_KEY, JSON.stringify(once)); } catch (_) { /* ignore */ }
    log(name, params);
  }
  function set(yes) {
    try { if (N) N.setAnalytics(!!yes); } catch (_) { /* ignore */ }
    if (yes) log('stats_on');
  }
  globalThis.EmberholdAnalytics = { state, log, logOnce, set };
})();
