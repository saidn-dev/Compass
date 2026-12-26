package io.github.saidndev.compass;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.time.LocalDateTime;
import java.time.ZoneId;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Rings the reminders the page worked out (web/js/phoneapp.js), also while the app is closed. */
final class Reminders {
    private static final String LIST = "reminders";
    private static final String CHANNEL = "reminders";
    private static final int MOST = 200;
    private static final long LATE = 10 * 60_000L; // a phone switched on this late still shows it

    private Reminders() {}

    static SharedPreferences store(Context context) {
        return context.getSharedPreferences("reminders", Context.MODE_PRIVATE);
    }

    /** Replaces the whole list: [{ at: "2026-01-31T22:30:00" (local time), title, text, tag }]. */
    static synchronized void replace(Context context, String json) throws JSONException {
        JSONArray list = new JSONArray(json);
        if (list.length() > MOST) throw new JSONException("Too many reminders");
        for (int i = 0; i < list.length(); i++) {
            JSONObject one = list.getJSONObject(i);
            when(one);
            one.getString("title");
            one.getString("text");
            one.getString("tag");
        }
        store(context).edit().putString(LIST, list.toString()).commit();
        ring(context);
    }

    /** Shows what is due and sets the alarm for the next one. */
    static synchronized void ring(Context context) {
        long now = System.currentTimeMillis();
        JSONArray later = new JSONArray();
        long next = Long.MAX_VALUE;
        try {
            JSONArray list = new JSONArray(store(context).getString(LIST, "[]"));
            for (int i = 0; i < list.length(); i++) {
                JSONObject one = list.getJSONObject(i);
                long at = when(one);
                if (at > now + 500) {
                    later.put(one);
                    next = Math.min(next, at);
                } else if (at > now - LATE) {
                    show(context, one.getString("title"), one.getString("text"), one.getString("tag"));
                }
            }
        } catch (JSONException e) {
            later = new JSONArray();
            next = Long.MAX_VALUE;
        }
        store(context).edit().putString(LIST, later.toString()).commit();

        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent alarm = PendingIntent.getBroadcast(context, 0, new Intent(context, ReminderReceiver.class),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        if (next == Long.MAX_VALUE) {
            alarms.cancel(alarm);
            return;
        }
        try {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
        } catch (SecurityException e) { // exact alarms switched off in Android's settings: a few minutes late, not never
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
        }
    }

    /** The page and the alarm may both bring the same news, so it is shown once. */
    static synchronized void show(Context context, String title, String text, String tag) {
        long now = System.currentTimeMillis();
        String key = "shown " + tag + " " + title;
        long since = now - store(context).getLong(key, 0);
        long quiet = tag.equals("compass-timer") ? 3 * 60_000L : 15 * 60_000L;
        if (since >= 0 && since < quiet) return;

        NotificationManager notes = context.getSystemService(NotificationManager.class);
        notes.createNotificationChannel(new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH));
        if (!notes.areNotificationsEnabled()) return;
        store(context).edit().putLong(key, now).commit();
        PendingIntent open = PendingIntent.getActivity(context, 0,
            new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        notes.notify(tag, 1, new Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_note)
            .setColor(context.getColor(R.color.gold))
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build());
    }

    private static long when(JSONObject one) throws JSONException {
        try {
            return LocalDateTime.parse(one.getString("at")).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        } catch (java.time.DateTimeException e) {
            throw new JSONException("Not a time");
        }
    }
}
