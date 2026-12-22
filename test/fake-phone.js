/* A stand-in for the phone's store and videos, for tests and screenshots only (never shipped).
   Load it before js/store.js, or paste it into a running page and call fakePhone.items(). */
(root => {
  const say = (kind, data) => setTimeout(() => root.EmberholdStore.on(kind, data), 0);
  const list = [['pearls_small', 0.99], ['pearls_medium', 4.99], ['pearls_large', 9.99], ['pearls_huge', 19.99], ['starter_pack', 2.99], ['golden_grill', 7.99], ['skip_videos', 4.99]];
  const fake = { result: 'done', sale: 'paid', done: [], calls: [], n: 0,
    items: () => say('items', list.map(([id, eur]) => ({ id, price: `€${eur}`, micros: Math.round(eur * 1e6) }))) };
  root.fakePhone = fake;
  root.EmberholdNative = Object.assign(root.EmberholdNative || {}, {
    storeStart() { fake.items(); },
    buy(id) { fake.calls.push(id); if (fake.sale === 'paid') say('paid', { id, token: `t${++fake.n}` }); else say('end', { id, why: fake.sale }); },
    storeDone(token) { fake.done.push(token); },
    restore() { say('end', { why: 'restored' }); },
    video() { say('video', fake.result); },
    adChoices: () => true, openAdChoices() { fake.calls.push('choices'); }, review() { fake.calls.push('review'); },
  });
})(globalThis);
