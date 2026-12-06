# OSINT-Search · Source Trace

Source Trace is a public-record lookup app for Android tablets, iPhones, and Windows PCs. It shows where each query goes and the evidence behind each result. The interface uses translucent navigation, readable result cards, and layouts sized for touch and keyboard interaction.

![Source Trace desktop search interface with the five lookup types and two optional name sources](docs/search.png)

## Install

Download the file for your device from [GitHub Releases](https://github.com/dev1niscool/OSINT-Search/releases).

| Device | File | Installation |
| --- | --- | --- |
| Android tablet or phone | `Source-Trace-Android.apk` | Android 8 or newer with a current Android System WebView or Chrome WebView provider. Open the signed APK in Files and allow that app to install it when prompted. |
| iPhone or iPad | `SourceTrace-iOS.ipa` | iOS or iPadOS 16 or newer. Import the IPA into a personal signing tool such as AltStore Classic or Sideloadly. Use your own Apple account to sign and install it on your device. Developer Mode and periodic signature renewal may be required. |
| Windows PC | `SourceTrace.exe` | Run the portable x64 executable on Windows 10 or 11. It includes .NET and uses the Microsoft Edge WebView2 Evergreen Runtime. |

The iOS release contains an ARM64 device app with an ad hoc build signature. Personal signing supplies the provisioning profile that authorizes installation on your iPhone. The Windows executable is distributed without an Authenticode publisher signature. Release checksums cover the files as downloaded, before any personal re-signing. [AltStore Classic installation](https://faq.altstore.io/altstore-classic/how-to-install-altstore-classic) · [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)

## Search

Choose a lookup type, enter the query, select any online sources you want to use, and press **Search**. Each selected service can receive and log the query. Tap a citation to open the underlying public record in your browser.

| Lookup | Available evidence |
| --- | --- |
| Name | Wikidata entity candidates, Crossref publication authors, and local records. Same-name results may refer to different people or things. |
| Email | An exact address published in a Europe PMC author affiliation, a voluntary public key directory listing, and local records. |
| Phone | Offline numbering-plan context, optional Wikidata lookup of published telephone statements, and matching records in an imported CSV. The Wikidata lookup checks exact formatting variants and verifies the digits against the underlying statement. Coverage depends on how the publisher formatted the number. A calling code does not establish current location or subscriber identity. |
| Address | Optional U.S. Census Bureau address matches and geocoding, plus local address records in any country. A geocoder match describes an address. |
| License plate | Local records matching both the plate and its issuing jurisdiction. Coverage comes from the file you import. Use the same jurisdiction text as the collection. |

**Try all five lookups offline.** Open **Source library** and import the [fictional example CSV](examples/public-records.csv). Search for `+1 202-555-0142`, or choose **Plate**, enter `SAMPLE1`, and use `Example State` as the jurisdiction. Open the matching citation row to see its source. CSV data is available during the current session. Supply UTF-8 with a header, a title and HTTPS citation URL, and at least one searchable field per record. Plate rows also need a jurisdiction.

Choose **Save snapshot** on a completed search to keep the query and evidence on this device. In **Snapshots**, reopen reports, compare two searches with the same query and source selection, or delete saved reports. A citation disappearing from a later result set can reflect provider ranking or coverage. Stored reports can contain personal information.

## Network and source review

Online requests go through the native host to a fixed set of public API endpoints. The app does not crawl returned websites or contact the searched person or device. CSV matching and snapshot comparison run locally. Direct identifier-to-owner searches in private subscriber records, resident lists, or motor-vehicle databases are outside the app's data sources.

The five upstream repositories were examined as design references. The source review links the selected revisions and explains why features such as direct host probes and breach-database queries were excluded. The original Python CLI remains available in this repository for name and email searches. [Upstream review](REVIEW.md) · [CLI guide](cli/README.md)

## Build and test

Shared application logic and views live in `web/`. Each native project embeds those files in its package. Per-platform GitHub Actions workflows include the build commands and artifact checks. A version tag starting with `v` triggers the builds.

- [Android build](.github/workflows/android.yml) produces a signed APK. Configure `ANDROID_KEYSTORE_BASE64` and `ANDROID_STORE_PASSWORD` to build release updates using the original Android signing identity. With neither configured, CI produces a temporary test-signed APK.
- [iOS build](.github/workflows/ios.yml) uses Apple's SDK and performs a simulator smoke test.
- [Windows build](.github/workflows/windows.yml) publishes a self-contained .NET x64 executable and launches its packaged WebView2 interface on Windows.

Run the shared logic and bridge tests with `node --test tests/*.test.cjs`. Run the original CLI suite from `cli/` with `python3 -m unittest discover`.
