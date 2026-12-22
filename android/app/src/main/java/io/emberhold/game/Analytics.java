package io.emberhold.game;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;

import com.google.firebase.FirebaseApp;
import com.google.firebase.analytics.FirebaseAnalytics;
import com.google.firebase.analytics.FirebaseAnalytics.ConsentStatus;
import com.google.firebase.analytics.FirebaseAnalytics.ConsentType;

import org.json.JSONObject;

import java.util.EnumMap;
import java.util.Iterator;
import java.util.Map;

/* Play statistics through Google Analytics for Firebase, only with the
   player's yes.  The manifest starts collection off with every consent type
   denied; a yes grants analytics storage alone (never the ad types), a later
   no turns collection off again and clears what this device had gathered.
   The events are the game's own (an upgrade bought, a new lake, a mode
   opened).  No name, no advertising ID.

   A build without google-services.json has no FirebaseApp: state() is
   "none", the page never asks and nothing is sent. */
final class Analytics {
    private static final String PREFS = "analytics", KEY = "consent";
    private static final String NONE = "none", ASK = "ask", YES = "yes", NO = "no";

    private static FirebaseAnalytics firebase;
    private static SharedPreferences prefs;
    private static volatile String state = NONE;

    private Analytics() { }

    static void start(Context context) {
        Context app = context.getApplicationContext();
        try {
            if (FirebaseApp.getApps(app).isEmpty()) return;
            prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            firebase = FirebaseAnalytics.getInstance(app);
            String saved = prefs.getString(KEY, ASK);
            state = YES.equals(saved) || NO.equals(saved) ? saved : ASK;
            apply(YES.equals(state));
        } catch (Throwable t) {
            firebase = null;
            state = NONE;
        }
    }

    static String state() { return state; }

    static synchronized void setConsent(boolean yes) {
        if (firebase == null) return;
        boolean had = YES.equals(state);
        state = yes ? YES : NO;
        prefs.edit().putString(KEY, state).apply();
        apply(yes);
        if (had && !yes) firebase.resetAnalyticsData();   // a new app-instance ID, nothing queued
    }

    /* Consent first and collection after on the way in; the reverse on the way out. */
    private static void apply(boolean yes) {
        Map<ConsentType, ConsentStatus> c = new EnumMap<>(ConsentType.class);
        c.put(ConsentType.ANALYTICS_STORAGE, yes ? ConsentStatus.GRANTED : ConsentStatus.DENIED);
        c.put(ConsentType.AD_STORAGE, ConsentStatus.DENIED);
        c.put(ConsentType.AD_USER_DATA, ConsentStatus.DENIED);
        c.put(ConsentType.AD_PERSONALIZATION, ConsentStatus.DENIED);
        if (yes) {
            firebase.setConsent(c);
            firebase.setAnalyticsCollectionEnabled(true);
        } else {
            firebase.setAnalyticsCollectionEnabled(false);
            firebase.setConsent(c);
        }
    }

    /* One event; params is a flat JSON object (numbers, strings, booleans). */
    static void event(String name, String params) {
        if (firebase == null || !YES.equals(state) || name == null || !name.matches("[a-zA-Z][a-zA-Z0-9_]{0,39}")) return;
        Bundle b = new Bundle();
        try {
            if (params != null && !params.isEmpty()) {
                JSONObject p = new JSONObject(params);
                Iterator<String> keys = p.keys();
                int n = 0;
                while (keys.hasNext() && n < 25) {
                    String k = keys.next();
                    Object v = p.opt(k);
                    if (!k.matches("[a-zA-Z][a-zA-Z0-9_]{0,39}") || v == null || v == JSONObject.NULL) continue;
                    if (v instanceof Integer || v instanceof Long) b.putLong(k, ((Number) v).longValue());
                    else if (v instanceof Number) b.putDouble(k, ((Number) v).doubleValue());
                    else if (v instanceof Boolean) b.putLong(k, ((Boolean) v) ? 1 : 0);
                    else {
                        String s = String.valueOf(v);
                        b.putString(k, s.length() > 100 ? s.substring(0, 100) : s);
                    }
                    n++;
                }
            }
        } catch (Throwable t) { /* bad params: send the bare event */ }
        firebase.logEvent(name, b);
    }
}
