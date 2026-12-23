package io.emberhold.game;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/* Paid items through Google Play (js/store.js is the other half).

   Nothing is lost and nothing is paid out twice: every purchase is told to the
   page until the page answers done(token), and only then is it consumed or
   acknowledged. The page keeps the receipt in the same save as the goods, so
   hearing about a purchase again does no harm. Pearl packs are also kept in a
   short list here and repeated on every start: if the phone died before the
   page's save reached the disk, the pearls arrive the next time.
   Runs on the main thread. */
final class Store {
    private static final String TAG = "Emberhold", KEPT = "receipts";
    private static final int KEEP = 40;                                  // the page remembers 200
    private static final List<String> PACKS = Arrays.asList("pearls_small", "pearls_medium", "pearls_large", "pearls_huge", "pearls_giant", "pearls_whale");
    private static final List<String> LASTING = Arrays.asList("starter_pack", "golden_grill", "skip_videos");

    private final MainActivity app;
    private final SharedPreferences prefs;
    private final Map<String, ProductDetails> items = new HashMap<>();
    private final Map<String, Purchase> open = new HashMap<>();          // told to the page, not settled yet
    private BillingClient play;
    private boolean connecting;
    private String buying = "";

    Store(MainActivity app) {
        this.app = app;
        prefs = app.getSharedPreferences("store", Context.MODE_PRIVATE);
    }

    /** The page is up: tell it the prices, then everything already paid for. */
    void start() {
        sayItems();
        for (JSONObject r : kept()) app.say("paid", r);
        connect(() -> { if (items.isEmpty()) load(); check(null); });
    }

    void resume() {
        if (play != null) connect(() -> { if (items.isEmpty()) load(); check(null); });
    }

    void stop() {
        if (play != null) play.endConnection();
        play = null;
    }

    private void connect(Runnable then) {
        if (play == null) {
            play = BillingClient.newBuilder(app)
                    .setListener((result, purchases) -> app.runOnUiThread(() -> bought(result, purchases)))
                    .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                    .enableAutoServiceReconnection()
                    .build();
        }
        if (play.isReady()) { then.run(); return; }
        if (connecting) return;
        connecting = true;
        play.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(BillingResult r) {
                app.runOnUiThread(() -> {
                    connecting = false;
                    if (ok(r) && play != null) then.run(); else Log.w(TAG, "store: " + r.getDebugMessage());
                });
            }
            @Override public void onBillingServiceDisconnected() { app.runOnUiThread(() -> connecting = false); }
        });
    }

    private static boolean ok(BillingResult r) { return r.getResponseCode() == BillingResponseCode.OK; }

    private void load() {
        List<QueryProductDetailsParams.Product> ask = new ArrayList<>();
        for (List<String> ids : Arrays.asList(PACKS, LASTING))
            for (String id : ids)
                ask.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
        play.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(ask).build(), (result, found) ->
            app.runOnUiThread(() -> {
                if (!ok(result)) { Log.w(TAG, "prices: " + result.getDebugMessage()); return; }
                for (ProductDetails d : found.getProductDetailsList()) if (d.getOneTimePurchaseOfferDetails() != null) items.put(d.getProductId(), d);
                sayItems();
            }));
    }

    private void sayItems() {
        JSONArray list = new JSONArray();
        try {
            for (ProductDetails d : items.values()) {
                ProductDetails.OneTimePurchaseOfferDetails o = d.getOneTimePurchaseOfferDetails();
                if (o != null) list.put(new JSONObject().put("id", d.getProductId()).put("price", o.getFormattedPrice()).put("micros", o.getPriceAmountMicros()));
            }
        } catch (JSONException e) { return; }
        if (list.length() > 0) app.say("items", list);
    }

    void buy(String id) {
        ProductDetails d = items.get(id);
        if (d == null || play == null || !play.isReady()) { end(id, "error"); connect(() -> { if (items.isEmpty()) load(); }); return; }
        buying = id;
        BillingFlowParams flow = BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(
                BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).build())).build();
        BillingResult r = play.launchBillingFlow(app, flow);
        if (!ok(r)) bought(r, null);
    }

    private void bought(BillingResult r, List<Purchase> purchases) {
        String id = buying;
        buying = "";
        int code = r.getResponseCode();
        if (code == BillingResponseCode.OK && purchases != null) {
            for (Purchase p : purchases) {
                if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) end(p.getProducts().get(0), "wait");
                else tell(p);
            }
        } else if (code == BillingResponseCode.ITEM_ALREADY_OWNED) {
            check(() -> end(id, "cancel"));                              // paid earlier: hand it over now
        } else {
            if (code != BillingResponseCode.USER_CANCELED) Log.w(TAG, "purchase: " + code + " " + r.getDebugMessage());
            end(id, code == BillingResponseCode.USER_CANCELED ? "cancel" : "error");
        }
    }

    /** Everything Google Play says is paid for goes to the page (again). */
    private void check(Runnable then) {
        play.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r, list) ->
            app.runOnUiThread(() -> {
                if (ok(r)) for (Purchase p : list) tell(p);
                if (then != null) then.run();
            }));
    }

    void restore() {
        for (JSONObject r : kept()) app.say("paid", r);
        if (play == null || !play.isReady()) { end("", "error"); connect(() -> check(null)); return; }
        check(() -> end("", "restored"));
    }

    private void tell(Purchase p) {
        if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) return;
        String token = p.getPurchaseToken();
        open.put(token, p);
        for (String id : p.getProducts()) {
            JSONObject receipt = receipt(id, token);
            if (PACKS.contains(id)) keep(receipt);
            app.say("paid", receipt);
        }
    }

    /** The page has the goods in its save: settle with Google Play. If that fails, the purchase comes up again next time. */
    void done(String token) {
        Purchase p = open.remove(token);
        if (p == null || play == null) return;
        if (PACKS.contains(p.getProducts().get(0))) {
            play.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(token).build(), (r, t) -> { if (!ok(r)) Log.w(TAG, "consume: " + r.getDebugMessage()); });
        } else if (!p.isAcknowledged()) {
            play.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(), r -> { if (!ok(r)) Log.w(TAG, "acknowledge: " + r.getDebugMessage()); });
        }
    }

    private void end(String id, String why) {
        try { app.say("end", new JSONObject().put("id", id).put("why", why)); } catch (JSONException e) { /* cannot happen with strings */ }
    }

    private static JSONObject receipt(String id, String token) {
        try { return new JSONObject().put("id", id).put("token", token); } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    private List<JSONObject> kept() {
        List<JSONObject> list = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(prefs.getString(KEPT, "[]"));
            for (int i = 0; i < a.length(); i++) list.add(a.getJSONObject(i));
        } catch (JSONException e) { Log.w(TAG, "receipts unreadable"); }
        return list;
    }

    private void keep(JSONObject receipt) {
        List<JSONObject> list = kept();
        for (JSONObject r : list) if (r.optString("token").equals(receipt.optString("token"))) return;
        list.add(receipt);
        prefs.edit().putString(KEPT, new JSONArray(list.subList(Math.max(0, list.size() - KEEP), list.size())).toString()).commit();   // on disk before it is consumed
    }
}
