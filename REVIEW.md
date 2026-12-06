# Source Trace upstream review

Source Trace is an independent implementation. This review covered selected source files at the five linked revisions. The reviewers read the upstream projects as text. They did not install, build, execute, or import their code. The links below pin each finding to the version inspected.

## Subfinder

Subfinder groups the names of providers that reported the same host. Keeping that provenance helps a reader check where a result came from even after duplicates have been combined. A passive lookup can still disclose its input. For example, its Cert Spotter adapter sends the searched domain to `api.certspotter.com`. The CLI also checks for new versions by default, an outbound action unrelated to the search. [Source attribution](https://github.com/projectdiscovery/subfinder/blob/8e6a903f2dcf26999d42aa8b3d63788b1849b588/pkg/runner/outputter.go#L207-L227) · [Cert Spotter request](https://github.com/projectdiscovery/subfinder/blob/8e6a903f2dcf26999d42aa8b3d63788b1849b588/pkg/subscraping/sources/certspotter/certspotter.go#L57-L61) · [Version check](https://github.com/projectdiscovery/subfinder/blob/8e6a903f2dcf26999d42aa8b3d63788b1849b588/pkg/runner/options.go#L203-L210)

## OWASP Amass

Amass can use timestamps in its asset database to identify newly observed names. That distinction matters for tracking public records. The date a search first saw a record says little about when the underlying event occurred. Its HTTP service discovery plugin also connects to discovered targets. That active probing serves a different purpose from looking up a public record. [Stored observation times](https://github.com/owasp-amass/amass/blob/a284d25a890cbb561a53410080a3fd96bbaa7312/internal/track/cli.go#L153-L197) · [Direct HTTP probe](https://github.com/owasp-amass/amass/blob/a284d25a890cbb561a53410080a3fd96bbaa7312/engine/plugins/service_discovery/http_probes/plugin.go#L97-L110)

## SpiderFoot

SpiderFoot events record the producing module, a timestamp, and the event that prompted the lookup. This makes a result traceable. Some modules handle much more sensitive data or contact targets directly. One submits an account identifier to Have I Been Pwned’s breach lookup. Another opens a socket to an IP address and port and reads from the connection. [Event provenance](https://github.com/smicallef/spiderfoot/blob/0f815a203afebf05c98b605dba5cf0475a0ee5fd/spiderfoot/event.py#L38-L55) · [Breach lookup](https://github.com/smicallef/spiderfoot/blob/0f815a203afebf05c98b605dba5cf0475a0ee5fd/modules/sfp_haveibeenpwned.py#L80-L97) · [TCP probing](https://github.com/smicallef/spiderfoot/blob/0f815a203afebf05c98b605dba5cf0475a0ee5fd/modules/sfp_portscan_tcp.py#L104-L119)

## theHarvester

The certificate-transparency adapter reports rate limits, failed requests, and invalid replies as distinct outcomes. That prevents a failed search from being presented as evidence that no record exists. Other paths send a domain and API key to Hunter in a URL or contact a discovered hostname to check for takeover indicators. An API key in a URL may appear in request logs. [Source outcomes](https://github.com/laramies/theHarvester/blob/68795778ae45529921457023e94c5cc3238abfdf/theHarvester/discovery/crtsh.py#L18-L53) · [Hunter request](https://github.com/laramies/theHarvester/blob/68795778ae45529921457023e94c5cc3238abfdf/theHarvester/discovery/huntersearch.py#L15-L27) · [Target requests](https://github.com/laramies/theHarvester/blob/68795778ae45529921457023e94c5cc3238abfdf/theHarvester/discovery/takeover.py#L468-L482)

## REA

REA’s evidence ledger distinguishes new records from duplicates and tracks unresolved questions. This suggests a useful standard for name and email searches. Keep the publication and the observed match available for inspection, and leave identity unresolved when the evidence is insufficient. REA’s documented reverse-engineering workflows can run executables with the host process’s permissions, attach to processes, and communicate with remote providers. Those capabilities are outside the scope of a publication search. [Evidence ledger](https://github.com/morluto/rea/blob/b0abbfc61f2933e3cc87c24d6bfd1128c4e2485b/src/application/investigation/EvidenceLedger.ts#L55-L101) · [Runtime permissions](https://github.com/morluto/rea/blob/b0abbfc61f2933e3cc87c24d6bfd1128c4e2485b/SECURITY.md#L9-L38) · [Data exposure](https://github.com/morluto/rea/blob/b0abbfc61f2933e3cc87c24d6bfd1128c4e2485b/SECURITY.md#L89-L99)

## Scope of the findings

These examples explain how data can leave a machine and why certain features were excluded. They do not establish malicious intent. An exhaustive malware assessment would also require checking dependencies, build pipelines, and distributed binaries. Legal permissions for collecting, retaining, and sharing personal information depend on the jurisdiction, purpose, and source terms. Public availability alone does not settle those questions.
