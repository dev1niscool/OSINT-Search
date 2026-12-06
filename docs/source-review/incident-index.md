# On-device public incident index

The 2026-12-06 snapshot contains 1,711 Washington Attorney General filings and 834 verified service listings from Have I Been Pwned (HIBP). Choosing **Local notices · WA Attorney General and Have I Been Pwned** searches that bundled snapshot on the device. It works without an internet connection, credentials or a CSV import.

A name search matches the organization or service title as published, ignoring case and repeated whitespace. A domain search matches the complete HIBP service domain. Punctuation, subdomains, subsidiaries and similar names can change the result. Zero matches means this snapshot contains no matching entry. The record describes an organization or service. It cannot establish that a particular person or account was affected.

For example, a domain search for `dropbox.com` returns the HIBP service listing with an incident date of July 1, 2012, a catalog addition date of August 31, 2016, and the published data categories. Searching the Washington State Department of Licensing returns separate state filings with independently checkable record IDs. [Dropbox listing](https://haveibeenpwned.com/Breach/Dropbox) · [Washington filing 16269](https://data.wa.gov/resource/sb4j-ca4h.json?id=16269)

## Sources and reuse

**Washington State Attorney General’s Office, Consumer Protection Division.** The state publishes factual statistics derived from notifications affecting Washington residents. The snapshot copies the published reporting entity, ID, submission date and, where available, incident start date, cause category and aggregate Washington resident count. A submission date marks filing with the state. The builder omits the optional start date when it falls after the filing date. The dataset metadata lists no separate dataset license. This snapshot covers factual fields and cites the state record for every result. Notice letters and attachments remain at the source. [Washington open data catalog](https://data.wa.gov/d/sb4j-ca4h) · [Attorney General’s notification program](https://www.atg.wa.gov/data-breach-notifications)

**Have I Been Pwned.** HIBP supplies a public service-level breach catalog under Creative Commons Attribution 4.0 International. Source Trace adapted the catalog by filtering eligible records and selecting factual fields. The snapshot includes the service title, operator record ID, known domain, incident date, date added to HIBP, aggregate account count and published categories of affected data. It omits unverified, fabricated, spam, retired, malware and stealer-log entries, entries without a valid service domain, and entries that specify additional attribution. Category names come from HIBP’s data-class vocabulary. Every HIBP result credits the provider and links to the original service listing. [Have I Been Pwned](https://haveibeenpwned.com/) · [API terms and attribution](https://haveibeenpwned.com/API/v3#License) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The two catalogs measure different things. A Washington resident count and an operator's affected-account count can cover different populations and should not be added. When the user also selects a live provider, results with the same citation URL keep both observations.

## Rebuilding the snapshot

Run this command from the repository root with Python 3.10 or newer.

```sh
python3 scripts/refresh-notice-index.py
```

The build script fetches the Washington agency’s selected Socrata fields, HIBP’s public breach list, and HIBP’s data-class vocabulary. It validates the typed values, permitted fields and records, then atomically replaces `web/notice-data.js`. The release contains only the filtered snapshot. Raw service descriptions, arbitrary links, logos, notice letters and individual victim records are excluded. The application never runs the refresh script.

For a reproducible rebuild from retained source responses, place them outside the release tree as `wa.json`, `hibp.json` and `classes.json`, then run the script with `--from-dir DIRECTORY --as-of YYYY-MM-DD` using their UTC acquisition date. A failed validation leaves the previous snapshot intact. Review changed records, dates and counts before releasing. [Washington source](https://data.wa.gov/resource/sb4j-ca4h.json) · [HIBP public catalog](https://haveibeenpwned.com/api/v3/breaches) · [HIBP data classes](https://haveibeenpwned.com/api/v3/dataclasses)

## Checking a single account against an authorized domain export

In Email mode, enter one address and choose a JSON file obtained through an authorized HIBP domain search. Enter the export's verified domain separately. The documented JSON shape contains email aliases and lists of breach IDs, so the file alone cannot prove its domain, origin, date, or completeness. The parser compares the entire mailbox alias exactly, preserving its case, and ignores domain case. The domain must equal the domain of the entered address.

A synthetic example for `avery@example.org` and the selected domain `example.org` is `{"avery":["Dropbox"],"other":["Adobe"]}`. In this example the result cites HIBP's public Dropbox incident page; the file supplies the account association. During parsing, the app discards other aliases. It retains only the entered email, public record IDs recognized for that alias, and a count of additional references outside the bundled public catalog. A missing alias or an unrecognized ID cannot establish whether the person was affected. This check makes no HIBP account request. Its report is memory-only and ineligible for saved snapshots and automatic follow-ups.

The supported format is the HIBP `/breachedDomain/{domain}` API success response or matching HIBP CLI JSON output. The import is free to use locally. Obtaining the API or CLI data requires verified control of the domain and an eligible HIBP subscription. Small domains can have free dashboard access; compatibility with a separate dashboard export format has not been established. No API key, password list, credential dump or contact CSV belongs in this importer. [HIBP verified-domain API](https://haveibeenpwned.com/API/v3#BreachesForDomain) · [HIBP CLI](https://haveibeenpwned.com/CLI)
