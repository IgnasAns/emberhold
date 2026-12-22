package io.emberhold.game;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.window.OnBackInvokedDispatcher;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.IOException;
import java.io.InputStream;

/**
 * Emberhold: fully offline WebView shell.
 *
 * The game (HTML/CSS/JS in assets/web) is served from a virtual https origin
 * (https://emberhold.app) via shouldInterceptRequest, so localStorage works
 * reliably and keeps a persistent per-origin save. The game itself needs no
 * network; the only traffic is Firebase play statistics, and only after the
 * player says yes (Analytics.java, js/analytics.js).
 */
public class MainActivity extends Activity {

    private static final String HOST = "emberhold.app";
    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Analytics.start(this);

        final FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(0xFFE3EAF6);      // same lavender as the page: no white flash while loading
        web.setKeepScreenOn(true);
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        // Edge-to-edge (enforced on targetSdk 35+): pad the game so system bars
        // and the camera cutout never cover the UI.
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                v.setPadding(insets.getSystemWindowInsetLeft(),
                        insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),
                        insets.getSystemWindowInsetBottom());
            }
            return insets;
        });

        // Debug builds can be inspected from chrome://inspect (release builds stay locked down).
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage saves
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);

        web.setWebChromeClient(new WebChromeClient()); // enables JS confirm()/alert()
        web.addJavascriptInterface(new NativeBridge(), "EmberholdNative"); // only the virtual origin ever loads
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Never leave the virtual origin; the game has no external links.
                return !HOST.equals(request.getUrl().getHost());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!HOST.equals(uri.getHost())) return null;
                String path = uri.getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                try {
                    InputStream in = getAssets().open("web" + path);
                    return new WebResourceResponse(mime(path), null, in);
                } catch (IOException e) {
                    return null; // 404
                }
            }
        });

        web.loadUrl("https://" + HOST + "/index.html");

        // Back belongs to the game first: it opens the pause menu (see EmberholdApp.back in app-shell.js).
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        enterImmersive();
    }

    /** The page's door to play statistics (js/analytics.js) and the daily reminder. */
    final class NativeBridge {
        @JavascriptInterface public String analyticsState() { return Analytics.state(); }
        @JavascriptInterface public void setAnalytics(boolean yes) { Analytics.setConsent(yes); }
        @JavascriptInterface public void logEvent(String name, String params) { Analytics.event(name, params); }
        @JavascriptInterface public boolean reminder() { return Reminder.isOn(MainActivity.this); }
        @JavascriptInterface public void setReminder(boolean on) { Reminder.set(MainActivity.this, on); }

        /** Opens the store page of this phone's web engine (Chrome on Android 8 and 9, else Android System WebView). */
        @JavascriptInterface public void updateWebView() {
            android.content.pm.PackageInfo engine = WebView.getCurrentWebViewPackage();
            String id = engine == null ? "com.google.android.webview" : engine.packageName;
            android.content.Intent page = new android.content.Intent(android.content.Intent.ACTION_VIEW, Uri.parse("market://details?id=" + id));
            try { startActivity(page); }
            catch (android.content.ActivityNotFoundException e) { android.util.Log.w("Emberhold", "no store app"); }
        }
    }

    private long lastBackAt = 0;

    /** Ask the page whether it consumed Back; if not, close the app. */
    private void handleBack() {
        // Some Android versions deliver one Back press through both the back dispatcher and
        // onBackPressed(); treat anything inside 350 ms as the same press.
        long now = android.os.SystemClock.uptimeMillis();
        if (now - lastBackAt < 350) return;
        lastBackAt = now;
        android.util.Log.d("Emberhold", "back pressed");
        if (web == null) { finish(); return; }
        web.evaluateJavascript(
                "(function(){try{return !!(window.EmberholdApp&&EmberholdApp.back&&EmberholdApp.back());}catch(e){return false;}})()",
                value -> { if (!"true".equals(value)) finish(); });
    }

    /** Full-screen game: hide the system bars; a swipe from the edge shows them briefly. */
    private void enterImmersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enterImmersive();
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    @Override
    public void onBackPressed() {        // Android 12 and below
        handleBack();
    }

    @Override
    protected void onResume() {
        super.onResume();
        Reminder.cancel(this);
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        Reminder.plan(this);
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
