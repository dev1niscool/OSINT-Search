#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
platform=${1:-iphoneos}
version=${2:-1.0.0}
build_number=${3:-1}
if [[ ! "$version" =~ ^[0-9]+(\.[0-9]+){1,2}$ || ! "$build_number" =~ ^[0-9]+$ ]]; then
    echo "Supply a numeric release version and build number." >&2
    exit 2
fi
case "$platform" in
    iphoneos) target="arm64-apple-ios16.0"; flags=(-O);;
    iphonesimulator) target="$(uname -m)-apple-ios16.0-simulator"; flags=(-D SIMULATOR_CHECK);;
    *) echo "Expected iphoneos or iphonesimulator." >&2; exit 2;;
esac
test -s web/index.html
test -s web/icon.png
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
app="$work/Payload/SourceTrace.app"
mkdir -p "$app" build/ios
sdk=$(xcrun --sdk "$platform" --show-sdk-path)
xcrun --sdk "$platform" swiftc -swift-version 5 -parse-as-library -target "$target" -sdk "$sdk" \
    "${flags[@]}" ios/App.swift ios/ProviderRequest.swift -framework Foundation -framework UIKit \
    -framework WebKit -Xlinker -rpath -Xlinker /usr/lib/swift -o "$app/SourceTrace"
cp -R web "$app/web"
cp ios/Info.plist "$app/Info.plist"
plutil -replace CFBundleShortVersionString -string "$version" "$app/Info.plist"
plutil -replace CFBundleVersion -string "$build_number" "$app/Info.plist"
if [[ "$platform" == iphonesimulator ]]; then
    plutil -replace CFBundleSupportedPlatforms.0 -string iPhoneSimulator "$app/Info.plist"
fi
while read -r pixels name; do
    sips -z "$pixels" "$pixels" web/icon.png --out "$app/$name.png" >/dev/null
done <<'ICONS'
120 AppIcon60x60@2x
180 AppIcon60x60@3x
152 AppIcon76x76@2x
167 AppIcon83.5x83.5@2x
ICONS
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict "$app"
plutil -lint "$app/Info.plist"
if [[ "$platform" == iphoneos ]]; then
    lipo -verify_arch arm64 "$app/SourceTrace"
    xcrun vtool -show-build "$app/SourceTrace" | grep -E 'platform IOS$'
    output="$PWD/build/ios/SourceTrace-iOS.ipa"
    (cd "$work" && /usr/bin/zip -qry "$work/output.ipa" Payload)
    /usr/bin/unzip -tq "$work/output.ipa"
    mv "$work/output.ipa" "$output"
else
    ditto "$app" build/ios/Simulator.app
fi
