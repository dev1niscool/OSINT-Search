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
# Verify every local asset referenced by the actual interface before packaging it.
python3 - "$root/web" <<'PYTHON'
from html.parser import HTMLParser
from pathlib import Path
import sys

class LocalAssets(HTMLParser):
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        name = attrs.get("src") if tag in {"script", "img"} else attrs.get("href") if tag == "link" else None
        if name and (Path(name).name != name or not (web / name).is_file()):
            raise SystemExit("Invalid or missing web asset: " + name)

web = Path(sys.argv[1])
if not (web / "icon.png").is_file():
    raise SystemExit("Missing web/icon.png")
LocalAssets().feed((web / "index.html").read_text(encoding="utf-8"))
PYTHON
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
