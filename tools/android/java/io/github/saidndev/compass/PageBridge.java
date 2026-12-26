package io.github.saidndev.compass;

import android.webkit.JavascriptInterface;

/** What the page can ask of the app, as window.CompassApp (web/js/phoneapp.js). */
final class PageBridge {
    private final MainActivity activity;

    PageBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void askForNotifications() {
        activity.runOnUiThread(activity::askForNotifications);
    }

    @JavascriptInterface
    public void notify(String title, String text, String tag) {
        Reminders.show(activity.getApplicationContext(), title, text, tag);
    }

    @JavascriptInterface
    public boolean setReminders(String json) {
        try {
            Reminders.replace(activity.getApplicationContext(), json);
            return true;
        } catch (org.json.JSONException e) {
            return false;
        }
    }

    /** Puts a text file in Downloads. */
    @JavascriptInterface
    public boolean saveFile(String name, String text) {
        return Files.save(activity.getApplicationContext(), name, text);
    }
}
