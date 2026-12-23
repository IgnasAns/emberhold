'use strict';
// Run with: node test/app-shell.js — the shell wires Fishery ⇄ City ⇄ Clash together.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeButtons(modes) {
  return modes.map(mode => ({
    dataset: { mode }, attrs: {},
    setAttribute(key, value) { this.attrs[key] = value; },
    closest() { return this; },
  }));
}

function boot({ fishery = true, clash = true } = {}) {
  const buttons = makeButtons(['fishery', 'city', 'clash']);
  const nav = {
    hidden: true,
    addEventListener(type, fn) { if (type === 'click') this.click = fn; },
    querySelectorAll() { return buttons; },
  };
  const fisheryMount = { hidden: false }, clashMount = { hidden: true };
  const notice = { textContent: '', setAttribute() {} };
  const document = {
    body: { dataset: {}, appendChild() {} },
    getElementById(id) { return ({ 'fishery-mode': fisheryMount, 'clash-mode': clashMount, 'mode-nav': nav })[id]; },
    createElement() { return notice; },
  };
  const city = { res: { wood: 0, food: 0, coal: 0, steel: 0 } };
  const calls = [];
  const callbacks = {};
  const context = {
    document, console, clearTimeout() {}, setTimeout() { return 1; },
    __frost: {
      state: () => city,
      pause() { calls.push('city pause'); },
      resume() { calls.push('city resume'); },
    },
  };
  let menuIsOpen = false;
  if (fishery) context.EmberholdFishery = { create(options) {
    callbacks.fishery = options;
    return { show() { calls.push('fishery show'); }, hide() { calls.push('fishery hide'); },
      menu(open) { menuIsOpen = open === undefined ? !menuIsOpen : !!open; calls.push('menu ' + menuIsOpen); }, menuOpen: () => menuIsOpen };
  } };
  if (clash) context.EmberholdClash = { create(options) {
    callbacks.clash = options;
    return { show() { calls.push('clash show'); }, hide() { calls.push('clash hide'); } };
  } };
  context.globalThis = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'app-shell.js'), 'utf8'), context);
  return { context, buttons, nav, fisheryMount, clashMount, city, calls, callbacks, notice };
}

// ---- the Fishery is the main game and opens first, with its own HUD (no switcher)
{
  const { context, buttons, nav, fisheryMount, clashMount, calls } = boot();
  assert.equal(context.EmberholdApp.currentMode(), 'fishery');
  assert.equal(fisheryMount.hidden, false);
  assert.equal(clashMount.hidden, true);
  assert.equal(nav.hidden, true, 'the fishery HUD stays clean: no mode switcher');
  assert.equal(buttons[0].attrs['aria-pressed'], 'true');
  assert.ok(calls.includes('fishery show') && calls.includes('city pause'), 'the settlement sleeps while you fish');
}

// ---- switching areas shows/hides the right pieces and pauses/resumes the City
{
  const { context, buttons, nav, fisheryMount, clashMount, calls } = boot();
  nav.click({ target: buttons[2] });
  assert.equal(context.EmberholdApp.currentMode(), 'clash');
  assert.equal(fisheryMount.hidden, true);
  assert.equal(clashMount.hidden, false);
  assert.equal(nav.hidden, false, 'the switcher appears outside the fishery');
  assert.equal(buttons[2].attrs['aria-pressed'], 'true');
  context.EmberholdApp.setMode('city');
  assert.equal(context.EmberholdApp.currentMode(), 'city');
  assert.equal(clashMount.hidden, true);
  assert.equal(calls[calls.length - 1], 'city resume', 'the City wakes (and credits time away) when you return');
  nav.click({ target: buttons[0] });
  assert.equal(context.EmberholdApp.currentMode(), 'fishery');
  assert.equal(nav.hidden, true);
  context.EmberholdApp.setMode('bogus');
  assert.equal(context.EmberholdApp.currentMode(), 'fishery', 'unknown modes are ignored');
}

// ---- fishery menu can open the other areas
{
  const { context, callbacks } = boot();
  callbacks.fishery.onMode('city');
  assert.equal(context.EmberholdApp.currentMode(), 'city');
  callbacks.fishery.onMode('clash');
  assert.equal(context.EmberholdApp.currentMode(), 'clash');
}

// ---- rewards reach the City's larder
{
  const { callbacks, city } = boot();
  callbacks.fishery.onSupply({ food: 6 });
  assert.equal(city.res.food, 6);
  callbacks.fishery.onSupply({ food: -4 });
  callbacks.fishery.onSupply({ food: NaN });
  callbacks.fishery.onSupply(null);
  assert.equal(city.res.food, 6, 'negative / junk payloads are ignored');
  callbacks.fishery.onSupply({ food: 1e9 });
  assert.equal(city.res.food, 6 + 10000, 'a single payout is capped');
  callbacks.clash.onVictory({ loot: { wood: 25, steel: 2 } });
  assert.equal(city.res.wood, 25);
  assert.equal(city.res.steel, 2);
}

// ---- Android Back: pause menu first, then a confirm-to-exit, and the other areas return to the Fishery
{
  const { context, calls, notice } = boot();
  const app = context.EmberholdApp;
  assert.equal(app.back(), true, 'first Back opens the pause menu');
  assert.ok(calls.includes('menu true'));
  assert.equal(app.back(), true, 'Back with the menu open asks for confirmation');
  assert.match(notice.textContent, /again to exit/i);
  assert.equal(app.back(), false, 'a second Back inside the window exits');
  app.setMode('city');
  let open = 1;
  context.__frost.closeTop = () => open-- > 0;
  assert.equal(app.back(), true);
  assert.equal(app.currentMode(), 'city', 'Back closes the open City page first');
  assert.equal(app.back(), true);
  assert.equal(app.currentMode(), 'fishery', 'Back from the City returns to the Fishery');
  app.setMode('clash');
  assert.equal(app.back(), true);
  assert.equal(app.currentMode(), 'fishery');
}
{
  const { context } = boot({ fishery: false, clash: false });
  assert.equal(context.EmberholdApp.back(), false, 'with no fishery, Back from the City exits');
}

// ---- degraded devices still reach the City
{
  const { context, notice } = boot({ fishery: false, clash: false });
  assert.equal(context.EmberholdApp.currentMode(), 'city');
  context.EmberholdApp.setMode('fishery');
  assert.equal(context.EmberholdApp.currentMode(), 'city');
  assert.match(notice.textContent, /unavailable/i);
}
console.log('APP SHELL OK');
