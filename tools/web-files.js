'use strict';
// The files that make up the shipped web game (also what the Android WebView packages).
// Browser files are canonical; android/app/src/main/assets/web mirrors them byte-for-byte.
const scenes = ['furnace', 'hero', 'fishing', 'frontier', 'raid', 'hut'].map(name => `assets/scenes/${name}.png`);
module.exports = [
  'index.html',
  'css/style.css', 'css/showcase.css', 'css/clashgame.css', 'css/skin.css', 'css/icons.css', 'css/fishery.css', 'css/app-shell.css',
  'js/analytics.js', 'js/vendor/three.min.js',
  'js/renderer3d.js', 'js/game.js', 'js/clashgame.js',
  'js/fishery-sim.js', 'js/fishery-gfx.js', 'js/fishery-fish.js', 'js/fishery-fx.js', 'js/fishery-world.js',
  'js/fishery-view.js', 'js/fishery-audio.js', 'js/store.js', 'js/fishery-ui.js',
  'js/app-shell.js',
  'assets/fonts/fredoka-600.woff2', 'assets/fonts/fredoka-700.woff2', 'assets/fonts/OFL.txt',
  'assets/icons/menu.webp', 'assets/icons/city.webp', 'assets/icons/shop.webp', ...[0, 1, 2, 3, 4, 5].map(lake => `assets/icons/fish-${lake}.webp`),
  ...scenes,
];
