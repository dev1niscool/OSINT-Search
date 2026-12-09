#!/bin/bash
set -euo pipefail

app=${1:-"$(dirname "$0")/../build/ios/Simulator.app"}
identifier=$(plutil -extract CFBundleIdentifier raw -o - "$app/Info.plist")
# Select an installed iPhone from the latest available iOS runtime.
device=$(xcrun simctl list devices available --json | python3 -c '
import json, re, sys
devices = json.load(sys.stdin)["devices"]
runtimes = sorted(
    (r for r in devices if ".iOS-" in r),
    key=lambda r: tuple(map(int, re.findall(r"\d+", r))), reverse=True
)
print(next(d["udid"] for r in runtimes for d in devices[r] if d["name"].startswith("iPhone")))
')
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
folder=$(xcrun simctl get_app_container "$device" "$identifier" data)
rm -f "$folder/Documents/smoke-result"
xcrun simctl launch "$device" "$identifier" --interface-smoke-test
for ((i=0; i<60; i++)); do
    if [[ -f "$folder/Documents/smoke-result" ]]; then
        verdict=$(cat "$folder/Documents/smoke-result")
        if [[ "$verdict" == ok ]]; then
            echo 'Verified bundled interface, local storage and bridge in an iPhone simulator.'
            exit 0
        fi
        echo "Simulator interface check failed: $verdict" >&2
        exit 1
    fi
    sleep 1
done
echo 'The simulator did not return an interface check result.' >&2
exit 1
