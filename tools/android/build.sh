#!/usr/bin/env bash
# Builds build/compass.apk with Google's build tools alone (no Gradle). See docs/android.md.
set -euo pipefail
cd "$(dirname "$0")"
sdk=${ANDROID_HOME:-$HOME/Android/Sdk}
tools=$sdk/build-tools/35.0.1
platform=$sdk/platforms/android-34/android.jar
keys=${COMPASS_ANDROID_KEYS:-$HOME/.config/compass-android}
[ -x "$tools/aapt2" ] && [ -f "$platform" ] || { echo "Missing Android tools. See docs/android.md."; exit 1; }

rm -rf build
mkdir -p build/res/drawable-nodpi build/gen build/classes build/test build/dex
cp ../../web/icons/icon-512.png build/res/drawable-nodpi/icon_512.png

javac -Xlint:-options -d build/test java/io/github/saidndev/compass/Address.java test/AddressTest.java
java -cp build/test io.github.saidndev.compass.AddressTest

"$tools/aapt2" compile --dir res -o build/res.zip
"$tools/aapt2" compile --dir build/res -o build/icon.zip
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml --java build/gen -o build/plain.apk build/res.zip build/icon.zip
find java build/gen -name '*.java' > build/sources
javac -Xlint:all,-options -source 11 -target 11 -classpath "$platform" -d build/classes @build/sources
find build/classes -name '*.class' > build/compiled
"$tools/d8" --release --min-api 29 --lib "$platform" --output build/dex @build/compiled
(cd build/dex && zip -q ../plain.apk classes.dex)
"$tools/zipalign" -f 4 build/plain.apk build/aligned.apk

# The key that proves an update comes from you. It is made once and stays out of the repo.
if [ ! -f "$keys/compass.jks" ]; then
  mkdir -p "$keys" && chmod 700 "$keys"
  (umask 077 && openssl rand -hex 24 > "$keys/password")
  (umask 077 && keytool -genkeypair -keystore "$keys/compass.jks" -storetype PKCS12 -alias compass -keyalg RSA -keysize 4096 \
    -validity 10000 -dname "CN=Compass" -storepass:file "$keys/password" 2>/dev/null)
  echo "Made a new signing key in $keys. Back that folder up: without it the app can't be updated."
fi
"$tools/apksigner" sign --ks "$keys/compass.jks" --ks-key-alias compass --ks-pass "file:$keys/password" --out build/compass.apk build/aligned.apk
"$tools/apksigner" verify build/compass.apk
echo "Built $(pwd)/build/compass.apk"
