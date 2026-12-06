# Sherlock and Maigret username catalogs

The two pinned catalogs contain 17,137 site entries. They share 383 site labels after Unicode normalization, case folding and trimming. Separately, 395 exact main-page origins appear in both. A label or origin can cover several services, and a service can have several labels. None of these counts measures how many sites currently work, authorize automation, or belong to the person who supplied a username. [Per-entry audit CSV](username-site-inventory.csv)

## What was inspected

| Source | Git commit | SHA-256 of bundled catalog |
| --- | --- | --- |
| [Sherlock](https://github.com/sherlock-project/sherlock/tree/8d04b636979db6f0895c16e2526e7e21f0184526) | `8d04b636979db6f0895c16e2526e7e21f0184526` | `3fdfc6694c5cd99798881215554b09e617c6d5284a6219fae309882566a9fb30` |
| [Maigret](https://github.com/soxoj/maigret/tree/4ed975e5db7d7f5ef2cad3930280a44df956f48f) | `4ed975e5db7d7f5ef2cad3930280a44df956f48f` | `a3b1f0a0a5e0003f8b5f8e5741a0abdc013912007cccedf8000d8fc08ee7ebfd` |

The inputs were the tracked JSON and implementation files at those commits. Both repositories were read as Git objects. Neither engine, its installer, its dependencies nor its test usernames ran. No catalog destination was opened. The review covered the CLI entry points, update and catalog loaders, request construction, classification, retries, optional reporting, and network indicators in package Python source. Maigret's web and report templates were also inspected. Dependency behavior, arbitrary user configurations and the current ownership of sites remain outside this evidence.

An isolated Node 24.22.3 process ran the actual `parseRecordedTransportUrl` and `parseUrlQueryParameterNames` exports from morluto/rea commit `b0abbfc61f2933e3cc87c24d6bfd1128c4e2485b`. The unchanged TypeScript file had SHA-256 `d9e83fce1040a7b8c614decd6e59baf5e29f60fcc90a2db9447e471adf79dbd1`. Node had an empty environment and read permission only for the parser and driver. Linux seccomp denied sockets, connections, listeners and ptrace. Input came through stdin. [REA parser](https://github.com/morluto/rea/blob/b0abbfc61f2933e3cc87c24d6bfd1128c4e2485b/src/domain/recordedTransportUrl.ts)

To reproduce the tally, read Sherlock's top-level object entries from `sherlock_project/resources/data.json` and Maigret's `sites` entries from `maigret/resources/data.json`. Apply each referenced `engines[engine].site` using the pinned loader's precedence. Site-specific scalars win, lists combine, and engine dictionary entries update site dictionary entries. Interpolate the declared main site and subpath and replace the username token with a fixed synthetic label. Pass the resulting main, display, effective probe and mirror strings to REA with `includeQuery: true`. If a probe is absent, use the display template. Compare only normalized origins including scheme and port. Label overlap uses Unicode NFKC, casefold and trim. [Maigret's loader](https://github.com/soxoj/maigret/blob/4ed975e5db7d7f5ef2cad3930280a44df956f48f/maigret/sites.py#L315-L349)

Across the catalog fields and literal HTTP(S) candidates in tracked package Python files, REA parsed 37,179 distinct input strings. Python source contributed 14 textual occurrences in four Sherlock files and 19 in eleven Maigret files. These include documentation examples. Manual call-site inspection identified requests, URLs assembled at runtime and optional transfers. No matching credential-bearing URL authority appeared in the catalog main, display, effective probe or mirror strings. Headers, activation and user-supplied cookies are separate credential channels.

## Catalog findings

| Pinned catalog property | Sherlock | Maigret |
| --- | ---: | ---: |
| All site entries | 481 | 16,656 |
| Unique parsed HTTP(S) main origins | 475 | 16,228 |
| Site rows referencing a shared engine template | 0 | 13,084 across 36 templates |
| Explicit alternate probe fields, before inheritance | 52 | 329 |
| Effective alternate probe fields, after inheritance | 52 | 4,016 |
| Different display and effective probe origins | 21 | 64 |
| Effective probe uses plain HTTP | 7 | 1,039 |
| Effective probe includes query fields | 37 | 6,730 |
| Effective custom request headers | 7 | 450 |
| Effective POST and request payload | 3 | 392 |
| Upstream protection markers | 0 | 402 |
| Configured activation steps | 0 | 6 |
| Explicit upstream adult-content label | 19 | 77 |
| Explicitly disabled | 0 | 970 |

Maigret declares seven DNS, four Tor and one I2P entries. The seven DNS entries have no resolvable HTTP(S) display or probe origin. Five entries contain a hidden-service hostname. Two entries together supply five retry mirrors, including one plain HTTP mirror. Another 25 entries specify an identifier type other than username and 35 permit similar-name searches. Maigret has 362 absent and eight unresolvable main-site fields after inheritance. Sherlock's 481 effective HTTP methods are 175 GET, 303 HEAD and three POST. For Maigret the counts are 16,256 GET, one HEAD and 392 POST, with seven DNS entries excluded from HTTP method counts. These values describe static declarations before runtime switches, redirects or retries.

## What can leave the device

**Sherlock.** The package entry point calls the CLI, which performs a GitHub latest-release request. By default, its site loader obtains the manifest from the project's data host and an exclusions list from a mutable GitHub branch. A local catalog suppresses these two downloads, while the release check still runs. A user can also provide a local file, a remote database or a pull-request number. An updated catalog can therefore change destinations, methods or payloads. The release and exclusion requests are static resource requests. The username enters the subsequent site queries. [CLI and release check](https://github.com/sherlock-project/sherlock/blob/8d04b636979db6f0895c16e2526e7e21f0184526/sherlock_project/sherlock.py#L703-L770) · [Manifest and exclusions loader](https://github.com/sherlock-project/sherlock/blob/8d04b636979db6f0895c16e2526e7e21f0184526/sherlock_project/sites.py#L112-L175)

Sherlock sends the supplied username to site-defined endpoints, optionally through a proxy. The displayed profile link can differ from the requested URL. Templates support custom headers and JSON bodies. The request builder implements PUT in addition to methods used by this snapshot. Most classifiers permit redirects, which can introduce destinations absent from static counts. Detection uses status, response text or redirect behavior. Generic error pages, challenges and recycled names can all produce misleading matches. Browser-opening mode can automatically open positive results and result export can retain discovered URLs. [Request and redirect handling](https://github.com/sherlock-project/sherlock/blob/8d04b636979db6f0895c16e2526e7e21f0184526/sherlock_project/sherlock.py#L240-L333) · [Classification](https://github.com/sherlock-project/sherlock/blob/8d04b636979db6f0895c16e2526e7e21f0184526/sherlock_project/sherlock.py#L380-L457) · [Browser opening](https://github.com/sherlock-project/sherlock/blob/8d04b636979db6f0895c16e2526e7e21f0184526/sherlock_project/notify.py#L193-L207)

**Maigret.** Its asynchronous CLI loads a database and schedules parallel site checks. The bundled defaults select up to 500 top sites and enable information extraction and recursion. Captured identifiers can become inputs for further searches. Optional cookies, proxies, protocol-specific transports, session activation and alternate protection handlers can introduce additional recipients or session material. Challenge-handling integrations are off in the bundled settings. Debug logging makes a request to the external IP-echo service `icanhazip[.]com` and logs the returned IP. Some activation debug messages can print credential-bearing response content. [Bundled defaults](https://github.com/soxoj/maigret/blob/4ed975e5db7d7f5ef2cad3930280a44df956f48f/maigret/resources/settings.json#L25-L83) · [Request construction](https://github.com/soxoj/maigret/blob/4ed975e5db7d7f5ef2cad3930280a44df956f48f/maigret/checking.py#L993-L1156) · [Debug callback](https://github.com/soxoj/maigret/blob/4ed975e5db7d7f5ef2cad3930280a44df956f48f/maigret/checking.py#L1260-L1267) · [Activation logs](https://github.com/soxoj/maigret/blob/4ed975e5db7d7f5ef2cad3930280a44df956f48f/maigret/activation.py#L35-L46)

Maigret checks mutable GitHub metadata on a configurable 24-hour interval. It verifies a downloaded database against the SHA-256 in that same metadata. That verifies agreement between the two downloads while trusting the metadata publisher. It also accepts a user-selected database. Separately, optional AI analysis posts the generated Markdown report, with search results, to an OpenAI-compatible endpoint using a configured API key. Its optional browser UI loads Bootstrap and visualization code from a CDN. Opening a generated HTML report can fetch remote scripts, styles and extracted profile images. The readers of those resources can receive network metadata and serve changing content. The source does not establish that these services are malicious. [Updater](https://github.com/soxoj/maigret/blob/4ed975e5db7d7f5ef2cad3930280a44df956f48f/maigret/db_updater.py#L115-L170) · [Optional report transfer](https://github.com/soxoj/maigret/blob/4ed975e5db7d7f5ef2cad3930280a44df956f48f/maigret/ai.py#L175-L209) · [Web template](https://github.com/soxoj/maigret/blob/4ed975e5db7d7f5ef2cad3930280a44df956f48f/maigret/web/templates/base.html) · [HTML report template](https://github.com/soxoj/maigret/blob/4ed975e5db7d7f5ef2cad3930280a44df956f48f/maigret/resources/simple_report.tpl)

## Using the inventory

Each CSV row contains one upstream site label and inert audit fields. The two source fixtures remain outside the app. A flag of `1` means the pinned declaration or parser output supplied the relevant property. A zero records its absence under this method. The two adult labels use Sherlock's `isNSFW` and Maigret's `porn` tag. They provide incomplete coverage of content suitability. `mode` records the declared checker transport, while `*_scheme` records the URL parser's result. `profile_probe_origins` compares the initial display and requested destinations. `explicit_probe_field` counts site-level declarations and `effective_probe_field` includes inherited ones. A matching origin does not establish matching paths, a verified account or a person's identity.

Labels use reversible `{U+XXXX}` escapes for punctuation outside a small allowlist and for leading spreadsheet operators. No URLs, query values, identifiers supplied by users, test handles, headers, request bodies, challenge rules or response fingerprints appear in the CSV. Its SHA-256 is `b2944ed415afde8cf02ff66d46ae2779a2f2061606c3013ba049395d3f3cfdd1`. [Audit CSV](username-site-inventory.csv)

## Attribution

Sherlock is copyright (c) 2019 Sherlock Project. Maigret is copyright (c) 2020–2026 Soxoj. Their catalogs are distributed under the MIT License. The per-entry audit derives its site labels and factual classification flags from those catalogs. [Sherlock license](https://github.com/sherlock-project/sherlock/blob/8d04b636979db6f0895c16e2526e7e21f0184526/LICENSE) · [Maigret license](https://github.com/soxoj/maigret/blob/4ed975e5db7d7f5ef2cad3930280a44df956f48f/LICENSE)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
