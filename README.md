# ❄️ Emberhold — Survive the White

An **original** winter-survival city builder for the browser, inspired by the
core loop of games like *Whiteout Survival* (furnace heat radius, frozen
frontier, survivor management) — with 100% original code, art, names, and text.

## ▶️ Play

Double-click `index.html` (no server or install needed). Progress auto-saves
to your browser and you earn resources while away (50% rate, capped at 2 h).

## 🔥 The Loop

1. **The Furnace** in the center burns coal and radiates heat. Only *melted*
   tiles inside its radius can host buildings — frozen buildings stop working.
2. **Feed it coal.** Build a Coal Mine fast — your starting stock runs out in
   ~3 minutes. If the Furnace dies, survivors fall sick, especially at night.
3. **Balance the economy:** Sawmills (wood) → build/upgrade; Hunter's Huts
   (food) → more mouths need more hunters; Tents → population capacity.
4. **Assign workers** by clicking any building (sick survivors can't work;
   build a Clinic to heal them).
5. **Survive blizzards** — coal burns 50% faster and production drops 30%.
6. **Upgrade the Furnace** to expand the heat radius. Reach **Lv. 5** to
   awaken the **Ember Age** (+25% to everything).

## 🗺️ The Frozen Frontier, guards & warm beds

- **World map** (button in the side panel): 12 sites in 4 rings — caches,
  ruins, villages to rescue, beast dens, and the Frostfang Camp itself
  (clearing it pauses raids for 10 minutes). Rings unlock as you secure
  nearer sites; combat sites require committed **guards**.
- **Barracks**: train guards (🍖15 🪵10, 20s, queue ×3). Guards add defense
  in raids, can fall in battle, and march out with heroes to clear dens.
- **Warm beds**: survivors without a warm bed at night fall sick. Tents
  outside the heat radius only half-shelter — watch the 🛏️ indicator.

## 🏭 Progression: steel, research, quests

- **Steelworks** (requires Furnace Lv.2) smelts 🔩 Steel — needed for Lv.3+
  upgrades and research.
- **Workshop** unlocks 5 timed **research** projects: coal efficiency,
  production, insulation, medicine, raid defense.
- **Quests** auto-complete and pay rewards — from "Fire Keeper" all the way
  to "The Ember Age".
- **Overdrive** (furnace panel): burn 2× coal for +1 heat radius when a
  blizzard is bearing down. Top bar shows a **blizzard forecast**.

## 🦸 Heroes (shared level + expeditions)

All heroes share **one Hero Level** — train it with wood+food and *every*
hero's buff grows. Send heroes on timed **expeditions** (🌲60s / 🛷90s /
🧊150s) for loot — but their buff pauses while they're away, so time it well.

| Hero | Effect | Unlock |
|---|---|---|
| 🕯️ Asha the Keeper | Furnace burns 15% less coal | Start |
| 🌲 Bram the Forester | +15% wood | 12 survivors |
| 💉 Nyra the Medic | +50% healing | 3+ sick at once |

## ⚔️ Frostfang Clan raids

A rival clan raids on a timer (countdown in the top bar), growing stronger
each attack. Your **defense** = garrisoned Watchtowers (+3 per worker) plus
every hero at home. Win and you plunder *them*; lose and they take 20% of
your stockpiles and leave sickness behind.

## 🌟 Timed events

Every few minutes: **Golden Hour** (2× production), **Aurora Blessing**
(½ coal burn), or a **Supply Drop** — click the crate before it sinks!

## 🎣 Ice fishing & buried treasure

- **Fishery** (🎣, 🪵40 🍖10): workers jig fish through the ice for steady
  food — and it unlocks the **ice-fishing minigame**. Click the Fishery,
  **Cast Line**, and when the ❗ **BITE!** flashes you have 2 seconds to hook:
  🐟 Arctic Char, 🐠 Glacier Trout, or the trophy 🦈 Frostjaw (bonus steel).
  Pull too early and the fish scatter; too slow and it gets away.
- **Buried treasure**: every couple of minutes a ✨ glint appears on a random
  frozen tile — click to dig it up before the drifting snow covers it again
  (loot scales with Furnace level, chance of 🔩 steel).
- Two new quests: **Ice Angler** (catch 4 fish) and **Snow Digger** (dig up
  3 treasures).

## 🛠️ Tech

Plain HTML/CSS/JS. **3D renderer:** Three.js r149 (vendored in `js/vendor/`) —
isometric low-poly town, animated furnace fire + smoke sprites, real-time
lighting with soft shadows, day/night cycle, snowfall particle field. All
geometry is generated in code; no external art assets. Falls back to canvas
2D automatically if WebGL is unavailable. `localStorage` saves, no build step.

Tests: `node test/smoke.js` (300 s simulation), `node test/systems.js`
(heroes, expeditions, raids, events), `node test/fishing.js` (ice fishing,
treasure digs), `node test/render3d.js` (3D renderer).

World audit: `node tools/world-audit.mjs` — headless scene census + integrity
checks (placement, melt colors, frozen tint, event props, light/snow levels).
`--faces` renders **only the character faces** (per-survivor table + ASCII
portraits), with `--storm`, `--night`, `--pop=N`, `--seed=N`, `--json`
scenario options.

## 📱 Android / Google Play

The `android/` folder contains a dependency-free WebView wrapper
(`io.emberhold.game`, offline, zero permissions) that packages this game as a
signed App Bundle ready for Google Play. On phones the side panel becomes a
bottom sheet (📋 button, auto-opens when you tap a building) and the top bars
become scrollable rows.

Build: `cd android && .\gradlew.bat bundleRelease` (SDK 36 + JDK 17).
See `play-store/PUBLISHING.md` for the full release checklist.

