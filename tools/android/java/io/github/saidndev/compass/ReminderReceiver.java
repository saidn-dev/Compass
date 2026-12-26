package io.github.saidndev.compass;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** The alarm itself, and the moments Android forgets or moves alarms: a restart, an update, a changed clock. */
public final class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Reminders.ring(context);
    }
}
