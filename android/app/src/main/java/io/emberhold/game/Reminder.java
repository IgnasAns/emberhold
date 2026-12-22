package io.emberhold.game;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import java.util.Calendar;

/* "Your crew filled the till": off until the player switches it on in the game.
   Leaving the game sets one note for the next day and one for three days later,
   opening it again takes both back. Nothing repeats after that, nothing is sent
   anywhere, and it never comes at night. */
public final class Reminder extends BroadcastReceiver {
    private static final String PREFS = "reminder", KEY = "on", CHANNEL = "crew", STEP = "step";
    private static final int[] HOURS = { 22, 70 };
    private static final int NOTE = 1, ASK = 7;

    static boolean isOn(Context c) { return prefs(c).getBoolean(KEY, false) && allowed(c); }

    static void set(Activity a, boolean on) {
        prefs(a).edit().putBoolean(KEY, on).apply();
        if (!on) cancel(a);
        else if (Build.VERSION.SDK_INT >= 33 && !allowed(a))
            a.runOnUiThread(() -> a.requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, ASK));
    }

    /** The player leaves: plan the notes. */
    static void plan(Context c) {
        if (!isOn(c)) return;
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        for (int i = 0; i < HOURS.length; i++) {
            Calendar at = Calendar.getInstance();
            at.add(Calendar.HOUR_OF_DAY, HOURS[i]);
            int h = at.get(Calendar.HOUR_OF_DAY);
            if (h < 10 || h >= 21) {
                if (h >= 21) at.add(Calendar.DAY_OF_MONTH, 1);
                at.set(Calendar.HOUR_OF_DAY, 10);
            }
            alarms.set(AlarmManager.RTC, at.getTimeInMillis(), alarm(c, i));
        }
    }

    /** The player is back: nothing to remind of. */
    static void cancel(Context c) {
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        for (int i = 0; i < HOURS.length; i++) alarms.cancel(alarm(c, i));
        c.getSystemService(NotificationManager.class).cancel(NOTE);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        if (!isOn(c)) return;
        NotificationManager notes = c.getSystemService(NotificationManager.class);
        notes.createNotificationChannel(new NotificationChannel(CHANNEL, "Crew reminder", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(c, 0,
                new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        boolean first = intent.getIntExtra(STEP, 0) == 0;
        notes.notify(NOTE, new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_fish)
                .setColor(0xFF3A82D8)
                .setContentTitle(first ? "Your crew filled the till" : "The ice is full of fish")
                .setContentText(first ? "Collect it, plus today's gift and three new tasks." : "Your gift is still waiting at the lake.")
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
    }

    private static PendingIntent alarm(Context c, int step) {
        return PendingIntent.getBroadcast(c, step, new Intent(c, Reminder.class).putExtra(STEP, step),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    private static boolean allowed(Context c) {
        return Build.VERSION.SDK_INT < 33
                || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
}
