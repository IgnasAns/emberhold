# 📋 Emberhold — App Facts & Play Console Form Answers

Machine-checked facts about the build + the exact answers for every Play Console
questionnaire. Use these verbatim; do not improvise.

## Build facts (verified)
- Package: `io.emberhold.game` (permanent once first uploaded)
- versionCode 2 / versionName 1.1.0 · AAB size ≈ 9 MB (the Fishery art and sound are generated in code; most of the size is the City panel illustrations in assets/scenes)
- Third-party art: the font Fredoka (600 and 700) by The Fredoka Project Authors, SIL Open Font License 1.1, licence text in assets/fonts/OFL.txt. Fish, icons and models are our own, made in code.
- minSdk 26 (Android 8.0+) · targetSdk 36 (meets Play's 2026 requirement)
- Declared permissions (1.1.1+): INTERNET, ACCESS_NETWORK_STATE, WAKE_LOCK (all from Firebase Analytics, for optional play statistics); AD_ID and the ad-services permissions are removed. The game itself plays offline.
- Signed AAB + APK with upload key (SHA-256 cert:
  `582c1817c3710ce8b2b0de11e74df488445f5f39cfea724efa3c1affcace494b`)
- Ads: none · In-app purchases: none · Accounts/login: none · Network use: Firebase play statistics only, after the player taps Share (asked once after the first upgrade; menu toggle "Play statistics")
- Save data: on-device only (WebView localStorage); Android Auto Backup allowed
- QA: headless-Chrome end-to-end run (`node tools/fishery-qa.mjs`) plus Node suites
  (fishery-sim / app-shell / android-assets / smoke / systems / fishing / render3d / clashgame).
  Re-run an on-device pass (touch joystick, audio, adaptive resolution) before submission.

## Store listing (see listing.md for full copy)
- Title: `Emberhold — Giant Catch`
- Short description: `Saw giant fish from the ice, grill, slice & serve the crowd. Expand your line!`
- Category: **Games → Simulation** · Tags: idle, tycoon, arcade, fishing, simulation, offline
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
  - 1.1.1+ (Firebase Analytics, opt-in): collected, not shared, optional, purpose Analytics, encrypted in transit:
    App activity > App interactions; Device or other IDs; Location > Approximate location
  - Before 1.1.1: Data collected **None**, shared **None**
- **Content rating (IARC) questionnaire**:
  - Category: Simulation / Casual
  - Violence: none in the main game; mild *fantasy* violence in the optional bonus
    modes (abstract raids / battle; no blood, no gore) → expect **Everyone** or
    **Everyone 10+ (Fantasy Violence)**
  - Sexuality / profanity / drugs / gambling: **None** (no loot boxes, no
    real-money mechanics)
  - User-generated content / user interaction / location sharing: **No**
- **App access**: all content available without login (free, no paywall).

## Release tracks & notes
- Release name: `1.1.0 — Giant Catch`
- Release notes (en-US):
  `Take on giants! Saw colossal fish out of the ice, grill and slice them, serve the crowd and expand your line. Bonus modes: Emberhold City and Icefield Clash. Fully offline — no ads, no in-app purchases.`
- 1.2.0 (versionCode 5), package `com.ianskaitis.lumen`, release notes (en-US):
  `Six lakes and 42 fish to find, with rare golden ones worth a lot more. Every day brings a gift and three small tasks, and the pearls you earn buy upgrades you keep for good. You can now play upright or sideways, the start is quicker and saving up takes less waiting. Runs lighter on older phones too.`
  New permission: POST_NOTIFICATIONS, asked only when the player switches the daily reminder on. Local notes, no data sent, so the Data safety answers stay the same.
- Suggested order: internal → closed (required for personal dev accounts:
  12 testers, 14 days) → production.

## Countries & pricing
- Price: **Free** · Countries: all available.
