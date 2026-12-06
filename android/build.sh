#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
: "${ANDROID_JAR:=${ANDROID_HOME:-}/platforms/android-35/android.jar}"
: "${BUILD_TOOLS:=${ANDROID_HOME:-}/build-tools/35.0.0}"
: "${KEYSTORE:?Set KEYSTORE to the Android signing keystore}"
: "${STORE_PASS:?Set STORE_PASS to the keystore password}"
: "${KEY_ALIAS:=source-trace}"
: "${VERSION_CODE:=1}"
: "${VERSION_NAME:=1.0.0}"
: "${APK_OUT:=$root/android/build/Source-Trace-Android.apk}"
export STORE_PASS
for asset in index.html icon.png core.js public-records.js publishers.js source-library.js source-inventory.js county.js tax-directory.js app.js bridge.js style.css; do
    test -s "$root/web/$asset" || { echo "Missing web/$asset" >&2; exit 1; }
done
build="$(mktemp -d)"
trap 'rm -rf "$build"' EXIT
mkdir -p "$build/classes" "$build/res/drawable-nodpi" "$build/dex" "$(dirname "$APK_OUT")"
cp -R "$root/android/res/." "$build/res/"
cp "$root/web/icon.png" "$build/res/drawable-nodpi/icon.png"
"$BUILD_TOOLS/aapt2" compile --dir "$build/res" -o "$build/resources.zip"
"$BUILD_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$root/android/AndroidManifest.xml" \
    --min-sdk-version 26 --target-sdk-version 35 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
    -A "$root/web" -o "$build/base.apk" "$build/resources.zip"
sources=("$root"/android/src/io/github/dev1niscool/sourcetrace/*.java)
mkdir -p "$build/test"
if [[ -n "${ECJ_JAR:-}" ]]; then
    java -jar "$ECJ_JAR" -source 8 -target 8 -proc:none -d "$build/test" \
        "$root"/android/src/io/github/dev1niscool/sourcetrace/{Sources,ResponseBody}.java "$root/android/test/SourcesTest.java"
else
    javac -d "$build/test" "$root"/android/src/io/github/dev1niscool/sourcetrace/{Sources,ResponseBody}.java \
        "$root/android/test/SourcesTest.java"
fi
java -cp "$build/test" io.github.dev1niscool.sourcetrace.SourcesTest "$root/tests/provider-routes.tsv"
if [[ -n "${ECJ_JAR:-}" ]]; then
    java -jar "$ECJ_JAR" -source 8 -target 8 -proc:none -bootclasspath "$ANDROID_JAR:$BUILD_TOOLS/core-lambda-stubs.jar" \
        -d "$build/classes" "${sources[@]}"
else
    javac -source 8 -target 8 -bootclasspath "$ANDROID_JAR:$BUILD_TOOLS/core-lambda-stubs.jar" -d "$build/classes" "${sources[@]}"
fi
(cd "$build/classes" && zip -qr "$build/classes.jar" .)
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$build/dex" "$build/classes.jar"
(cd "$build/dex" && zip -q "$build/base.apk" classes.dex)
"$BUILD_TOOLS/zipalign" -p -f 4 "$build/base.apk" "$build/aligned.apk"
"$BUILD_TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
    --ks-pass env:STORE_PASS --key-pass env:STORE_PASS --out "$build/signed.apk" "$build/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$build/signed.apk"
"$BUILD_TOOLS/zipalign" -c -p 4 "$build/signed.apk"
mv "$build/signed.apk" "$APK_OUT"
