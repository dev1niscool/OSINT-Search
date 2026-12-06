# OSINT-Search · Source Trace

Source Trace is a public-record lookup app for Android tablets, iPhones, and Windows PCs. It shows where each query goes and the evidence behind each result. The interface uses translucent navigation, readable result cards, and layouts sized for touch and keyboard interaction.

![Source Trace desktop search interface with its lookup types and optional sources](docs/search.png)

## Install

Download the file for your device from [GitHub Releases](https://github.com/dev1niscool/OSINT-Search/releases).

| Device | File | Installation |
| --- | --- | --- |
| Android tablet or phone | `Source-Trace-Android.apk` | Android 8 or newer with a current Android System WebView or Chrome WebView provider. Open the signed APK in Files and allow that app to install it when prompted. |
| iPhone or iPad | `SourceTrace-iOS.ipa` | iOS or iPadOS 16 or newer. Import the IPA into a personal signing tool such as AltStore Classic or Sideloadly. Use your own Apple account to sign and install it on your device. Developer Mode and periodic signature renewal may be required. |
| Windows PC | `SourceTrace.exe` | Run the portable x64 executable on Windows 10 or 11. It includes .NET and uses the Microsoft Edge WebView2 Evergreen Runtime. |

The iOS release contains an ARM64 device app with an ad hoc build signature. Personal signing supplies the provisioning profile that authorizes installation on your iPhone. The Windows executable is distributed without an Authenticode publisher signature. Release checksums cover the files as downloaded, before any personal re-signing. [AltStore Classic installation](https://faq.altstore.io/altstore-classic/how-to-install-altstore-classic) · [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)

## Search

Choose a lookup type, enter the query, select any online sources you want to use, and press **Search**. All built-in sources are free to query and use no API keys. Each selected service can receive and log the query. Tap a citation to open the underlying public record in your browser.

| Lookup | Available evidence |
| --- | --- |
| Name | Wikidata entity candidates, Crossref authors, Stack Overflow display names, Apple publisher credits, GLEIF legal entities, GitHub organizations, and local records. Same-name results may refer to different people or things. |
| Email | An exact address published in a Europe PMC author affiliation, a voluntary public key directory listing, an optional Gravatar public profile check using an identifying SHA-256 hash, and local records. |
| Phone | Offline numbering-plan context, optional Wikidata lookup of published telephone statements, and matching records in an imported CSV. The Wikidata lookup checks exact formatting variants and verifies the digits against the underlying statement. Coverage depends on how the publisher formatted the number. A calling code does not establish current location or subscriber identity. |
| Address | Optional U.S. Census address matches, worldwide mapped places via Photon/OpenStreetMap, and local records. A geocoder match describes an address. |
| License plate | Matching records in an imported CSV. Set the issuing state or jurisdiction when known, or leave it blank to see each recorded jurisdiction. Coverage comes from your file. |
| Domain | A Wayback capture of the exact domain’s homepage or public Cert Spotter issuance evidence for that domain. The app contacts the selected record service. Free anonymous Cert Spotter use is limited to personal or evaluation lookups. |

**Try the local record lookups offline.** Open **Source library** and import the [fictional example CSV](examples/public-records.csv). Search for `+1 202-555-0142`, or choose **Plate**, enter `SAMPLE1`, and use `Example State` as the jurisdiction. Open the matching citation row to see its source. CSV data is available during the current session. Supply UTF-8 with a header, a title and HTTPS citation URL, and at least one searchable field per record. Include the plate jurisdiction when known.

Choose **Save snapshot** on a completed search to keep the query and evidence on this device. In **Snapshots**, reopen reports, compare two searches with the same query and source selection, or delete saved reports. A citation disappearing from a later result set can reflect provider ranking or coverage. Stored reports can contain personal information.

## Addresses and property taxes

**Address autocomplete** starts with your imported collection. Enable online suggestions to send partial addresses to Photon as you type. Photon uses OpenStreetMap data and asks clients to keep request volume reasonable. The app delays requests until you pause, limits the number of suggestions, and lets you continue entering an address if the free server is busy. [Photon usage policy](https://github.com/komoot/photon#demo-server) · [OpenStreetMap attribution](https://www.openstreetmap.org/copyright)

**Property & tax** covers all 50 states and Washington, DC with links to public assessment resources. Each entry explains whether it opens a records search, map, or local-office directory. Personal-property tax can cover vehicles or business equipment. Real-property assessments cover land and buildings. Available information and search options vary by taxing authority. Opening a portal leaves the app and lets you enter the search on the official site. The app does not submit payments or purchase reports.

**Missouri** can be selected as the record state during a search. Its county picker covers 114 counties and the independent City of St. Louis. Other Missouri county selections link to the corresponding assessor or office listing. The state and county are search context, and do not establish anyone’s residence. [Missouri State Tax Commission directories](https://stc.mo.gov/directories/) · [Census county codes](https://www2.census.gov/geo/docs/reference/codes2020/national_county2020.txt)

**St. Louis County, Missouri** adds a county parcel source on name and address searches. Try **Address → Missouri → St. Louis County** with `41 S Central Ave, Clayton, MO 63105`, select **St. Louis County parcel records**, and search. An address can return several parcels. Each citation identifies a locator number and shows the tax year, recorded owner and assessed value when published. Name searches check full owner labels in a few common orders. They return up to eight published matches. Address searches use the street line and, if supplied after a comma, the ZIP. These are assessments for a particular year. Current title, tax paid, and occupancy are separate facts.

![County parcel lookup showing the assessed owner and parcel locator on a public county building](docs/county-parcel.png)

The county shortcuts open its personal-property tax form, real-estate search, and interactive GIS map. Click a parcel in the county map to see the county’s record. The personal-property form runs on the county site in your browser. [County parcel dataset](https://www.arcgis.com/home/item.html?id=7757a4b732ca4893963ab2bb6894af54) · [County property map](https://www.arcgis.com/home/item.html?id=11ade50ce10741f9a2ed59659109843e) · [Official directions to personal-property receipts](https://www.claytonmo.gov/government/st-louis-county)

## Network and source review

Search and autocomplete requests go through the native host to a fixed set of public API endpoints. Official portal links and citations open in your browser only when selected. The app does not crawl returned websites or contact the searched person or device. CSV matching and snapshot comparison run locally. Direct identifier-to-owner searches in private subscriber records, resident lists, or motor-vehicle databases are outside the app's data sources.

Open **Source library → Public directories** for free public browser destinations and **Source review** for the searchable inventory. The inventory accounts for 434 entries from the four OSINT projects, with pricing evidence, scope, inclusion decisions and pinned source links. REA was a separate static-analysis tool used to inspect all four. [Coverage, access conditions, and security checks](docs/source-review/README.md)

The five upstream repositories were examined as design references. The source review links the selected revisions and explains why features such as direct host probes and breach-database queries were excluded. The original Python CLI remains available in this repository for name and email searches. [Upstream review](REVIEW.md) · [CLI guide](cli/README.md)

## Build and test

Shared application logic and views live in `web/`. Each native project embeds those files in its package. Per-platform GitHub Actions workflows include the build commands and artifact checks. A version tag starting with `v` triggers the builds.

- [Android build](.github/workflows/android.yml) produces a signed APK. Configure `ANDROID_KEYSTORE_BASE64` and `ANDROID_STORE_PASSWORD` to build release updates using the original Android signing identity. With neither configured, CI produces a temporary test-signed APK.
- [iOS build](.github/workflows/ios.yml) uses Apple's SDK and performs a simulator smoke test.
- [Windows build](.github/workflows/windows.yml) publishes a self-contained .NET x64 executable and launches its packaged WebView2 interface on Windows.

Run the shared logic and bridge tests with `node --test tests/*.test.cjs`. Run the original CLI suite from `cli/` with `python3 -m unittest discover`.
