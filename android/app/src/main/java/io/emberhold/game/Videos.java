package io.emberhold.game;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

/* Reward videos (Google AdMob), shown only when the player taps for one.
   Until the first tap no ad code runs at all: the tap brings up Google's
   consent question where the law asks for one, then the video. From then on
   the next video is fetched ahead, so it starts at once.
   Runs on the main thread. */
final class Videos {
    private static final String TAG = "Emberhold", USED = "used";
    private static final long FIRST = 25_000, WAIT = 12_000, FRESH = 50 * 60_000;       // how long a tap waits (the first video also starts the ad service); ads go stale after an hour

    private final MainActivity app;
    private final SharedPreferences prefs;
    private final ConsentInformation consent;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private final Runnable tooLate = () -> answer("failed");
    private RewardedAd ad;
    private long loadedAt;
    private boolean asked, started, loading, wanted, showing;
    private volatile boolean choices;

    Videos(MainActivity app) {
        this.app = app;
        prefs = app.getSharedPreferences("videos", Context.MODE_PRIVATE);
        consent = UserMessagingPlatform.getConsentInformation(app);
    }

    /** Players who have used videos before get the next one ready quietly. */
    void start() {
        if (prefs.getBoolean(USED, false) && !asked) ask(false);
    }

    void show() {
        if (showing) return;
        wanted = true;
        prefs.edit().putBoolean(USED, true).apply();
        if (ad != null && SystemClock.elapsedRealtime() - loadedAt < FRESH) { play(); return; }
        ad = null;
        if (consent.canRequestAds() && asked) load(); else ask(true);
    }

    private void ask(boolean mayShowForm) {
        asked = true;
        consent.requestConsentInfoUpdate(app, new ConsentRequestParameters.Builder().build(), () -> {
            if (mayShowForm) UserMessagingPlatform.loadAndShowConsentFormIfRequired(app, error -> go());
            else go();
        }, error -> { Log.w(TAG, "consent: " + error.getMessage()); go(); });
    }

    private void go() {
        choices = consent.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
        if (consent.canRequestAds()) load();
        else { asked = false; answer("failed"); }                       // ask again at the next tap
    }

    private void load() {
        if (wanted) { clock.removeCallbacks(tooLate); clock.postDelayed(tooLate, started ? WAIT : FIRST); }
        if (loading) return;
        if (!started) {
            started = true;
            MobileAds.setRequestConfiguration(new RequestConfiguration.Builder().setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_PG).build());
            new Thread(() -> MobileAds.initialize(app)).start();
        }
        loading = true;
        RewardedAd.load(app, app.getString(R.string.ad_video), new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override public void onAdLoaded(RewardedAd loaded) {
                loading = false; ad = loaded; loadedAt = SystemClock.elapsedRealtime();
                if (wanted) play();
            }
            @Override public void onAdFailedToLoad(LoadAdError error) {
                loading = false;
                Log.w(TAG, "video: " + error.getCode() + " " + error.getMessage());
                answer("failed");
            }
        });
    }

    private void play() {
        clock.removeCallbacks(tooLate);
        RewardedAd now = ad;
        ad = null; showing = true;
        boolean[] earned = { false };
        now.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override public void onAdDismissedFullScreenContent() { showing = false; answer(earned[0] ? "done" : "closed"); load(); }
            @Override public void onAdFailedToShowFullScreenContent(AdError error) { showing = false; Log.w(TAG, "video: " + error.getMessage()); answer("failed"); }
        });
        now.show(app, reward -> earned[0] = true);
    }

    private void answer(String result) {
        clock.removeCallbacks(tooLate);
        if (!wanted) return;
        wanted = false;
        app.say("video", result);
    }

    /** Must the player be able to change the answer to the consent question? */
    boolean choices() { return choices; }

    void openChoices() {
        UserMessagingPlatform.showPrivacyOptionsForm(app, error -> { if (error != null) Log.w(TAG, "ad choices: " + error.getMessage()); });
    }
}
