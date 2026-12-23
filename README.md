# 🐟 Emberhold — Giant Catch

An **original** arcade-idle fishing tycoon on a frozen lake (3D, Three.js) — with a winter
settlement builder and an icefield battle as bonus areas. 100 % original code, art and sound,
generated procedurally (no external assets).

## ▶️ Play

Double-click `index.html` (no server or install needed). Progress auto-saves to your browser
and the fishery keeps earning while you're away (40 % rate, capped at 2 h).

**Controls** — touch: drag anywhere (floating joystick) · desktop: `WASD` / arrow keys, or
hold the mouse button and drag · `Esc` / ☰ opens the menu · the menu also has a Graphics high/low switch for weaker phones · Android Back opens the menu
(press it again to exit; from the City or Clash it returns to the Fishery).

## 🎣 The loop (the Fishery — the main game)

1. **Take on giants.** Walk onto the frozen lake. Stand beside a fish and your ice saw cuts it
   free (the pink label is its weight; a heavy giant shows red and needs a stronger winch).
2. **Haul.** The shore **harpoon winch** fires a rope and drags the catch ashore.
3. **Grill for profit.** A conveyor carries it through the **grill arch** — it cooks as it passes
   (frozen blue → golden, with flames and steam).
4. **Slice & serve.** The **saw slicer** turns it into steaks that heap up on the serving plate.
   A crowd of customers queues at the fence, each ordering 1+ steaks (see their speech bubbles).
5. **Cash.** Every sale drops a bundle on the **cash pad**. Walk onto it and the money stacks up
   on your back — one layer per dollar — and the counter climbs.
6. **Expand your line.** Stand on a **floor pad** to pour cash into it. Upgrade the winch,
   slicer, saw, steak price, boots and cash magnet; hire cutters; or build whole new lines
   (up to 4). New lines unlock a bigger lake of bigger fish: Arctic Char → Trout → Tuna →
   Frostjaw → Leviathan → Glacier Whale → Abyss King.

| Pad | Effect |
|---|---|
| ⏫ Winch power | faster hauling, heavier fish allowed, bigger species appear |
| ⚙️ Slicer speed | faster belt and more steaks per second |
| 🪚 Ice saw | cut fish free faster |
| 💲 Steak price | higher price per steak |
| 👢 Boots | walk faster |
| 🧲 Cash magnet | collect cash from a distance |
| 👷 Hire cutter | a helper saws fish for you (up to 3) |
| ✖ New line | another winch + arch + conveyor + slicer + customer lane |
| ❄ New lake (gold, late game) | prestige: start over on a fresh lake, steaks sell for 1.5× more per lake (hold ~4 s to buy) |

The fishery also feeds the settlement: every 12 steaks sold stock the City's larder.

## 🔥 Bonus areas (reachable from the ☰ menu)

- **Emberhold City** — the winter settlement builder: a Furnace with a heat radius, coal,
  sawmills, hunters, heroes and expeditions, a 12-site Frozen Frontier world map, raids from the
  Frostfang Clan, steel and research, quests, ice fishing, buried treasure. The settlement is
  paused while you fish and catches up (at the offline rate) when you return.
- **Icefield Clash** — a three-lane tactical battle; victory sends spoils to the City.

## 🛠️ Tech

Plain HTML/CSS/JS, no build step. Three.js r149 is vendored in `js/vendor/`.

| File | Role |
|---|---|
| `js/fishery-sim.js` | pure simulation (fish, winch, belt, slicer, customers, cash, pads, economy, saves) |
| `js/fishery-gfx.js` | geometry toolkit, canvas textures and every procedural model |
| `js/fishery-world.js` | snow, cracked-ice lake, log-fenced yard, trees, production lines |
| `js/fishery-view.js` | renderer, camera, lights, effects, sim → 3D sync |
| `js/fishery-fx.js` | instanced particle pool + GPU snowfall |
| `js/fishery-audio.js` | Web Audio synthesis: effects and a soundtrack |
| `js/fishery-ui.js` | HUD, joystick, menu, hints, game loop, save/resume |
| `js/store.js` | paid items and reward videos: the link to the phone (nothing in a browser) |
| `js/app-shell.js` | Fishery ⇄ City ⇄ Clash switching |

Rendering notes: linear-light workflow with sRGB output, soft shadows, a procedural sky
reflection map, instanced crowd/steaks/cash/logs, a cooking shader (the fish colours change as
they pass the arch plane) and per-line clip planes at the slicer mouth. Resolution adapts to
the device's frame rate. Falls back to a message + the City if WebGL is unavailable.

## ✅ Tests & tools

```
node test/fishery-sim.js     # economy, collisions, pipeline, persistence (scripted player)
node test/shop.js             # shop, outfits, weekly derby, video rewards, receipts
node test/app-shell.js       # mode switching and rewards
node test/android-assets.js  # Android WebView payload matches the web game
node test/smoke.js           # City: 300 s simulation and economy
node test/systems.js         # City: heroes, expeditions, raids, events
node test/fishing.js         # City: ice fishing, treasure
node test/render3d.js        # City: 3D renderer logic
node test/clashgame.js       # Clash rules

node tools/fishery-qa.mjs [minutes]   # real page in headless Chrome: fast-forward play, leak/error check
node tools/fishery-economy.js [min]   # prints when a scripted player buys each pad (balance tool)
node tools/shot.mjs index.html out.png --w=1280 --h=720   # screenshot helper (also --drag, --touch)
node tools/store-shots.mjs            # the store pictures, staged in the real game
node tools/android-qa.mjs --serial=emulator-5554 --install --swipe="300 560 420 440 1800"   # on-device WebView check (debug build)
node tools/serve.mjs                  # tiny static server;  tools/fishery-dev.html is a HUD-less dev harness
node tools/sync-android.mjs           # mirror the web game into the Android assets
node tools/world-audit.mjs            # City scene audit
```

## 📱 Phones

Both apps are thin shells around the same page. They give it one object, `EmberholdNative`, for paid
items, reward videos, the daily reminder and the rating card; `js/store.js` is the other end.

- `android/`: `Store.java` (Play Billing), `Videos.java` (AdMob), `Reminder.java`, `Analytics.java`.
  Gradle copies the web files in first: `cd android && .\gradlew.bat bundleRelease` (SDK 36, JDK 17).
  Ad ids go into `android/app/ads.properties` (`app=`, `video=`); without it Google's test ads are used.
- `ios/`: `Store.swift` (StoreKit 2), `Videos.swift`, `Reminder.swift`. It packs the same web folder the
  Android app ships. `.github/workflows/iphone.yml` starts it in the simulator on every push and
  makes the App Store build, still unsigned, from a tag such as `ios-v1.3.0`.
- `play-store/items.json` has the shop's items. `play-store/products.cjs` puts them into Google Play with a price per country, `play-store/appstore.mjs` does the App Store page and items, `play-store/page.cjs` the Google Play page. They only show what they would do until you add `--go`.

`legacy/` keeps the original tap-to-catch dock prototype for reference; it is not loaded.
