# 📋 Emberhold — App Facts & Play Console Form Answers

Machine-checked facts about the build + the exact answers for every Play Console
questionnaire. Use these verbatim; do not improvise.

## Build facts (verified)
- Package: `io.emberhold.game` (permanent once first uploaded)
- versionCode 1 / versionName 1.0.0 · AAB size ≈ 280 KB
- minSdk 26 (Android 8.0+) · targetSdk 36 (meets Play's 2026 requirement)
- Declared permissions: **NONE** (not even INTERNET — game is fully offline)
- Signed AAB + APK with upload key (SHA-256 cert:
  `582c1817c3710ce8b2b0de11e74df488445f5f39cfea724efa3c1affcace494b`)
- Ads: none · In-app purchases: none · Accounts/login: none · Network use: none
- Save data: on-device only (WebView localStorage); Android Auto Backup allowed
- QA: passed on Pixel 6 emulator (Android 16): rendering, persistence, panel,
  world map, build validation. Node test suites: smoke / systems / render3d — OK.

## Store listing (see listing.md for full copy)
- Title: `Emberhold — Survive the White`
- Short description: `Winter survival city builder. Keep the Furnace burning. Outlast the endless white.`
- Category: **Games → Strategy** · Tags: city builder, survival, idle, offline, strategy
- Contact email: **OWNER MUST SUPPLY a public support email** (required)
- Website: optional · Privacy policy URL: **REQUIRED** — host `privacy-policy.md`
  (e.g. GitHub Pages) and paste the URL.

## App content / policy declarations
- **Ads**: No, this app contains no ads.
- **In-app purchases**: None.
- **Target audience**: 13+ (do NOT select "Designed for children" — avoids
  Families-policy constraints; nothing in the game targets children specifically).
- **News app**: No. **COVID-19 contact tracing/status app**: No.
- **Data safety form**:
  - Data collected: **None**
  - Data shared: **None**
  - (Optional note in form: "Game progress stored only on device.")
- **Content rating (IARC) questionnaire**:
  - Category: Strategy / Simulation
  - Violence: mild *fantasy* violence (abstract raids on a settlement; no blood,
    no gore, no realistic humans harmed) → expect **Everyone** or **Everyone 10+
    (Fantasy Violence)**
  - Sexuality / profanity / drugs / gambling: **None** (no loot boxes, no
    real-money mechanics)
  - User-generated content / user interaction / location sharing: **No**
- **App access**: all content available without login (free, no paywall).

## Release tracks & notes
- Release name: `1.0.0`
- Release notes (en-US):
  `Initial release! Build your settlement around the last Furnace, survive blizzards and Frostfang raids, explore the Frozen Frontier, and awaken the Ember Age. Fully offline — no ads, no in-app purchases.`
- Suggested order: internal → closed (required for personal dev accounts:
  12 testers, 14 days) → production.

## Countries & pricing
- Price: **Free** · Countries: all available.
