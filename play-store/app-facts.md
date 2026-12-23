# Emberhold: build facts and console answers

Package and bundle ID `com.ianskaitis.lumen`, title "Emberhold: Idle Fishing Tycoon". Texts are in listing.md, prices in products.cjs and country-prices.json.

## 1.2.0 (versionCode 5), no shop

- The live console answers still fit: no ads, no purchases, play statistics only after Share.
- POST_NOTIFICATIONS is asked only when the player switches the daily reminder on. Reminders are made on the phone, nothing is sent.
- Pictures: screenshots/play-1.2.0. Store text: listing.md without the SHOP part.

## 1.4.0 (versionCode 8), pets, battle ladder, City quests that pay

New look: machines change from timber to steel to steam to gold at levels 1, 3, 6 and 10, each lake has its own floor and trees, a village and a counter where the queue stands, and the City has a palisade, a plaza, lamps, a forest and mountains. Phones buzz lightly (switch in the menu, VIBRATE permission on Android, no data involved).

- One new permission (VIBRATE, see above) and no new data. Videos can now also be started in the City (supply sled) and after a won battle (double pay), still only by the player.
- Pets cost pearls and always give exactly what the card says, nothing is random.
- The two biggest pearl packs (pearls_giant, pearls_whale) are in the code but not in the stores, so the game does not show them.

## 1.3.0 (versionCode 7; 6 is the copy on the internal test track), shop and videos

- minSdk 26, targetSdk 36. Permissions on top of 1.2.0: BILLING and AD_ID (with the ad services ones that AdMob brings).
- The real ad ids are in: android/app/ads.properties (not in git) and the Release settings of the iPhone project.
- Done on 23 December: AdMob apps and video units, consent message, seven products, privacy page, Ads, Advertising ID and Data safety (data-safety.csv is the file that was imported). They go to Google together with the release.
- Content rating: new questionnaire saved on 23 December, goes to Google with the release.

### Google Play answers for 1.3.0

- Ads: yes, the app contains ads (videos the player starts).
- In-app purchases: yes, 0.99 to 19.99 EUR.
- Advertising ID: yes, for advertising or marketing. Analytics does not read it.
- Target audience: 13 and older, not made for children.
- Data safety, all encrypted in transit:
  - Approximate location: collected and shared, for advertising (AdMob) and analytics (only after Share).
  - App interactions: collected and shared, for advertising and analytics.
  - Crash logs, diagnostics, other performance data: collected and shared, from AdMob.
  - Device or other IDs: collected and shared, for advertising, fraud prevention and analytics.
  - Purchase history: not collected by us, Google Play handles the payment and the record stays on the phone.
  - All of it is optional: the ad service starts only after the player opens a first video.
- Content rating: the only answers that change are digital purchases (yes) and ads (yes). No random items for money, no gambling. Mild fantasy fighting in the battle mode.
- App access: everything is open without a login.

### App Store answers for 1.3.0

- Tracking: yes, through AdMob, after the iOS question.
- Linked to the user and used for tracking: Device ID, Advertising Data, Product Interaction, Coarse Location.
- Not used for tracking: Performance Data, Crash Data.
- No play statistics in the iPhone version.

## Art and sound

Fish, icons, models and sounds are our own, made in code. The font is Fredoka (600 and 700) by The Fredoka Project Authors, SIL Open Font License 1.1, licence text in assets/fonts/OFL.txt.
