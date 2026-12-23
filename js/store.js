'use strict';
/* The shop's link to the phone: paid items and reward videos. In a browser there is no store,
   so prices and videos stay hidden and everything else works with pearls.
   The phone side answers through EmberholdStore.on(kind, data):
     items  [{ id, price, micros }]   what can be bought, with the price in the player's own currency
     paid   { id, token }             paid for; repeated on every start until storeDone(token)
     end    { id, why }               a purchase ended without a sale ('cancel', 'wait', 'error') or a restore finished ('restored')
     video  'done' | 'closed' | 'failed' */
(() => {
  const Sim = globalThis.EmberholdFisherySim;
  const phone = () => globalThis.EmberholdNative;
  const can = name => { const p = phone(); return !!(p && p[name]); };
  const call = (name, ...args) => { try { return can(name) ? phone()[name](...args) : undefined; } catch (_) { return undefined; } };
  let items = {}, sim = null, tell = () => {}, busy = '', busyAt = 0, videoFor = '', back = 0, early = [];

  const novideo = () => !!(sim && sim.S.own.novideo);
  const api = {
    /** The game hands over its simulation and one function that hears what happened. */
    start(game, listener) { sim = game; tell = listener; call('storeStart'); for (const [k, d] of early.splice(0)) api.on(k, d); },
    sells: () => can('buy'),
    ready: () => Object.keys(items).length > 0,
    price: id => (items[id] ? items[id].price : ''),
    /** How much more an item gives for the same money than the smallest pack, in percent, from the store's own prices. */
    more(id) {
      const a = items.pearls_small, b = items[id];
      if (!a || !b || !(a.micros > 0) || !(b.micros > 0)) return 0;
      return Math.floor((Sim.SHOP[id].pearls / b.micros) / (Sim.SHOP.pearls_small.pearls / a.micros) * 100 - 100);
    },
    busy: () => busy,
    /** The reward whose video is on its way ('' when none is). */
    coming: () => videoFor,
    /** The player was in a video or in the payment sheet, not away from the game. */
    covered: () => !!busy || Date.now() - busyAt < 4000,
    buy(id) { if (busy || !items[id]) return; busy = id; call('buy', id); },
    restore() { if (busy) return; busy = 'restore'; back = 0; call('restore'); },
    /** Can this reward be had for a video right now? */
    videos: kind => !!sim && (novideo() || can('video')) && sim.videosLeft(kind) > 0,
    watch(kind) {
      if (busy || !api.videos(kind)) return;
      if (novideo()) { tell('reward', { kind, ok: sim.videoDone(kind) }); return; }
      busy = 'video'; videoFor = kind; call('video');
    },
    skipsVideos: novideo,
    choices: () => call('adChoices') === true,
    openChoices: () => call('openAdChoices'),
    review: () => call('review'),
    on(kind, data) {
      if (!sim) { early.push([kind, data]); return; }
      if (kind === 'items') { items = {}; for (const it of data) if (Sim.sold(it.id)) items[it.id] = it; tell('items'); }
      else if (kind === 'paid') {
        if (!Sim.sold(data.id)) return;                      // from a newer version: leave it unanswered
        const fresh = sim.grant(data.id, data.token);        // saved together with the receipt, so it is never paid out twice
        call('storeDone', data.token);
        if (busy === 'restore') { if (fresh) back++; return; }
        if (busy === data.id) { busy = ''; busyAt = Date.now(); }
        if (fresh) tell('paid', { id: data.id });
      } else if (kind === 'end') { const was = busy; busy = ''; busyAt = Date.now(); tell('end', { id: was, why: data.why, back }); }
      else if (kind === 'video' && videoFor) { const was = videoFor; busy = videoFor = ''; busyAt = Date.now(); tell('reward', { kind: was, ok: data === 'done' && sim.videoDone(was), why: data }); }
    },
  };
  globalThis.EmberholdStore = api;
})();
