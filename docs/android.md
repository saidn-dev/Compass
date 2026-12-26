# The Android app

A small app (`tools/android`) that shows your own Compass full screen, from your server or your home Wi-Fi. It keeps no copy of your data, so every device shows the same thing. It needs a connection, except for the reminders.

## What it adds

- **Reminders while Compass is closed:** wind-down, bedtime, the end of work and the end of a running timer. The page plans two weeks ahead with its usual rules (`web/js/phoneapp.js`) and Android rings them, also after a restart. Opening the app renews the plan, so a schedule changed on another device counts once the app has been opened.
- **Export** saves to Downloads.

## Build it

You need Java 17 or newer and Google's [command-line tools](https://developer.android.com/studio#command-line-tools-only), unpacked in `~/Android/Sdk/cmdline-tools/latest`. Then:

```bash
~/Android/Sdk/cmdline-tools/latest/bin/sdkmanager "build-tools;35.0.1" "platforms;android-34"
bash tools/android/build.sh
```

The app is `tools/android/build/compass.apk`. The first build makes a signing key in `~/.config/compass-android`. **Back that folder up and never share it:** Android only accepts an update signed with the same key.

## Install it

Android 10 or newer. Copy the file to the phone, open it, and allow installing from that app when Android asks. Then type your Compass address, sign in, and allow notifications the first time Compass asks. If reminders come late, set the app's battery use to **Unrestricted** in Android's settings.

## Update it

Changes to Compass show by themselves. Only a change in `tools/android` needs a new build: raise `versionCode` in `AndroidManifest.xml`, build, and install over the old one.

## Safety

- The address must be https, except on a home network. The app checks that a Compass answers there before it keeps the address.
- Other sites open in the browser, never inside the app.
- Nothing is included in Android's backups.
