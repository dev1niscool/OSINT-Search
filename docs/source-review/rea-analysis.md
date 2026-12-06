# Static review with Reverse Engineer Anything

The review executed two functions from REA 7.0.0, `parseRecordedTransportUrl` and `parseUrlQueryParameterNames`, on candidate URL strings from Subfinder, Amass, SpiderFoot and theHarvester. The full dependency-free `src/domain/recordedTransportUrl.ts` module came from commit `b0abbfc61f2933e3cc87c24d6bfd1128c4e2485b`. Its bytes were unchanged. Its SHA-256 was `d9e83fce1040a7b8c614decd6e59baf5e29f60fcc90a2db9447e471adf79dbd1`. [REA URL parser and query-name iterator](https://github.com/morluto/rea/blob/b0abbfc61f2933e3cc87c24d6bfd1128c4e2485b/src/domain/recordedTransportUrl.ts)

A separate trusted reader took tracked regular `.go` and `.py` Git blobs at the commits below, including tests, and extracted literal HTTP(S) candidate strings with source paths and line numbers. Node 24.22.3 ran the REA module with its built-in TypeScript support, an empty environment, and read permission for the driver and parser only. A Linux seccomp filter denied socket creation, connection, listening, and process tracing. Candidate strings arrived on standard input. The output retained origins and query parameter names, omitting parameter values. The four target projects were read as data.

The full REA CLI and MCP server have additional software dependencies and offer operations with the user's permissions, including runtime and network analysis. They were not started. The pinned module requires none of those services. The review adopted the REA evidence-ledger practice of attaching source locations and separating observed facts from unknowns. It did not invoke EvidenceLedger itself. [REA permissions](https://github.com/morluto/rea/blob/b0abbfc61f2933e3cc87c24d6bfd1128c4e2485b/SECURITY.md#L9-L38) · [Manifest and optional dependencies](https://github.com/morluto/rea/blob/b0abbfc61f2933e3cc87c24d6bfd1128c4e2485b/package.json) · [EvidenceLedger](https://github.com/morluto/rea/blob/b0abbfc61f2933e3cc87c24d6bfd1128c4e2485b/src/application/investigation/EvidenceLedger.ts)

## Coverage

| Project | Source files read | Bytes | Parsed HTTP(S) literal occurrences | Distinct candidate origins | Git tree |
| --- | ---: | ---: | ---: | ---: | --- |
| Subfinder | 142 | 596,161 | 129 | 79 | `879532363284b284099bf8d6810d6d28c3bc794e` |
| Amass | 197 | 988,128 | 56 | 34 | `2670c6609008cf7f69951d1897507e633bafc2ea` |
| SpiderFoot | 702 | 2,858,818 | 1,481 | 456 | `27bd74585161bba9a8c054c9fa0b14849eef8f8a` |
| theHarvester | 255 | 3,219,478 | 997 | 243 | `276fb24eae6d532ced52fda7acc018238ec2e73f` |

These counts include comments, tests, metadata, URL templates and documentation references in source. They describe the material reviewed. They cannot establish which hosts a particular invocation contacts. A second pass looked for HTTP clients, sockets, subprocess creation, scanner invocation and update callbacks. The call sites below were read by hand to distinguish actual behavior from inert strings.

## Confirmed call sites

### Subfinder

Revision `8e6a903f2dcf26999d42aa8b3d63788b1849b588`.

- The REA parser returned the origin `https://api.certspotter.com` and query names `domain`, `include_subdomains` and `expand`. The adapter interpolates the supplied domain and calls the session HTTP client. A provider described as passive still receives the query. File SHA-256 `9dd0789560583c27d1b78bc82d8f6866e428ca0c16374e87f6f089c3e0e8f9d9`. [Source](https://github.com/projectdiscovery/subfinder/blob/8e6a903f2dcf26999d42aa8b3d63788b1849b588/pkg/subscraping/sources/certspotter/certspotter.go#L57-L65)
- The normal CLI path invokes the update-version callback when the disable flag is clear. The precise destination is determined by a dependency. The callback shows an extra outbound feature worth excluding from Source Trace. File SHA-256 `7d920b468f3438f77854dbf63d091b6314dba0f2f3579d933afef65f929b8c06`. [Source](https://github.com/projectdiscovery/subfinder/blob/8e6a903f2dcf26999d42aa8b3d63788b1849b588/pkg/runner/options.go#L203-L210)

### Amass

Revision `a284d25a890cbb561a53410080a3fd96bbaa7312`.

- The REA parser returned `https://data.api.aviato.co` and parameter `id`. The call site URL-escapes the organization ID and passes it to the HTTP client with a configured Bearer credential. This is a third-party company enrichment request. File SHA-256 `fdc1ba876a79f12bfcdebf123ab5b50195d280bd003555d32c9a8f99dd18f79a`. [Source](https://github.com/owasp-amass/amass/blob/a284d25a890cbb561a53410080a3fd96bbaa7312/engine/plugins/api/aviato/company_enrich.go#L103-L117)
- The service-discovery module dispatches a probe per configured port for a discovered host. These destinations are assembled at run time, beyond a literal URL inventory. File SHA-256 `3bfde6a2ffbe7e954b3299f1347dfd721e788bf00a1cbfe14a98d843ed92d2ba`. [Source](https://github.com/owasp-amass/amass/blob/a284d25a890cbb561a53410080a3fd96bbaa7312/engine/plugins/service_discovery/http_probes/fqdn_endpoint.go#L97-L108)

### SpiderFoot

Revision `0f815a203afebf05c98b605dba5cf0475a0ee5fd`.

- The REA parser recovered `https://haveibeenpwned.com`. The module appends the selected account identifier to the breach lookup URL and sends a provider request. Returning breach-linked account information changes the privacy implications of a public-record search. File SHA-256 `6479df84abe03732c76188a26c9c20d24bab867425efab2ee041f8524b5d4b50`. [Source](https://github.com/smicallef/spiderfoot/blob/0f815a203afebf05c98b605dba5cf0475a0ee5fd/modules/sfp_haveibeenpwned.py#L80-L97)
- After validating the configured executable and the IP/network input, this optional module starts an external scanner process with the supplied target. This source path shows process execution and direct target interaction. File SHA-256 `fe637f174846097d1d394dd34e07eca1fbefd32aa50e2ef870362a529eeee9ae`. [Source](https://github.com/smicallef/spiderfoot/blob/0f815a203afebf05c98b605dba5cf0475a0ee5fd/modules/sfp_tool_nmap.py#L132-L145)

### theHarvester

Revision `68795778ae45529921457023e94c5cc3238abfdf`.

- The REA parser returned `https://api.hunter.io` and query names `domain`, `api_key`, `limit`, and `offset`. The adapter assembles the URL with the user query and configured credential. Request logs can therefore retain both. File SHA-256 `5d530e6aa901a6fd18d9d3bc8d61d387f00f5a87eeaa9f0f0b6e853975f289a0`. [Source](https://github.com/laramies/theHarvester/blob/68795778ae45529921457023e94c5cc3238abfdf/theHarvester/discovery/huntersearch.py#L18-L36)
- The optional takeover logic dispatches HTTP and HTTPS requests using a discovered hostname. Its destination depends on earlier findings. Such calls would contact systems other than a public data provider. File SHA-256 `d4cf4fd0675ccda99d8dfe7adfe2c68183a2a19a143ab6e7b55ef87f82ff1f82`. [Source](https://github.com/laramies/theHarvester/blob/68795778ae45529921457023e94c5cc3238abfdf/theHarvester/discovery/takeover.py#L468-L482)

## Interpretation and limits

The findings identify disclosure of query terms, handling of provider credentials, callbacks, active network probes and local process execution. These behaviors may be intentional and documented. They do not establish malware or an illegal use. None of these REA modules, upstream provider adapters, scanning tools or update callbacks are dependencies of Source Trace.

The audit did not cover every call path, every language, external packages, distribution binaries, dynamic destinations, setup hooks or provider-side practices. It did not execute an upstream target or observe a live outbound request. Domain enumeration, breach queries, active probing, credential-bearing URLs and process launches remain separate from the app's individually disclosed public-source searches.
