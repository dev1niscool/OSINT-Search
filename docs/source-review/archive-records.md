# Homepage and certificate index records

Source Trace sends one hostname to each archive or certificate index the user selects. A result cites the index or certificate record. The lookup does not contact the submitted hostname, download page content, or send another request based on returned URLs or certificate names.

## Common Crawl

The homepage adapter queries the **November 2026 index**, CC-MAIN-2026-47. The collection list identifies it as the latest published crawl checked on December 6, 2026. Pinning the collection makes both the search and its citation reproducible. When a new collection is adopted, the provider label, API path and native allowlists must change together. [Collection list](https://index.commoncrawl.org/collinfo.json) · [Index documentation](https://index.commoncrawl.org/)

The request uses a single hostname and a trailing slash, exact matching, a one-row limit, and three returned fields for the URL, timestamp and HTTP status. The adapter checks the returned hostname and homepage path before displaying the capture time and recorded HTTP status. Different URL spellings sometimes share a crawl-index key. A single selected row may fail the exact check even when another matching record exists. Empty results cover only this lookup in this crawl. The source does not archive every page. The November index returned the exact example.org homepage with an HTTP 200 capture dated November 6, 2026. Queries to the index also returned transient gateway errors during testing. [Verified record](https://index.commoncrawl.org/CC-MAIN-2026-47-index?url=example.org%2F&matchType=exact&output=json&fl=url%2Ctimestamp%2Cstatus&limit=1)

Common Crawl provides open corpus access and documents rate limiting on its public CDX API. The service and crawled material have separate use conditions. This adapter reads index metadata. It performs no content redistribution or bulk query. [Provider FAQ](https://commoncrawl.org/faq) · [Terms](https://commoncrawl.org/terms-of-use) · [Upstream Common Crawl adapter](https://github.com/projectdiscovery/subfinder/blob/8e6a903f2dcf26999d42aa8b3d63788b1849b588/pkg/subscraping/sources/commoncrawl/commoncrawl.go)

## crt.sh

The adapter queries the public HTTPS interface using a validated hostname, the equality operator and the provider’s expired-record exclusion. It verifies an exact identity in each returned record, counts distinct numeric record IDs, and links one certificate entry. It discards other identities, response links and serial numbers. The count describes only the returned nonexpired records and may include precertificates. It does not indicate how many distinct certificates are in active service. A live query for example.org returned matching records. [Service](https://crt.sh/) · [Verified query](https://crt.sh/?q=example.org&match=%3D&output=json&exclude=expired) · [Operator’s implementation of matching](https://github.com/crtsh/certwatch_db/blob/f4a6bc75510d6abcb0caa6fc46883308c2a2a7ae/fnc/web_apis.fnc) · [Upstream Amass adapter](https://github.com/owasp-amass/amass/blob/a284d25a890cbb561a53410080a3fd96bbaa7312/engine/plugins/api/crtsh.go)

The public lookup worked without registration or a key. It sometimes returns HTTP 429 or a gateway error. A response larger than the application limit, an unexpected schema or a transport failure is reported as an error. Source Trace does not switch to a broader query or a direct database connection when this happens.

## Arquivo.pt

The operator’s terms, updated October 16, 2026, restrict access to educational, scientific or research work and explicitly forbid commercial use. That restriction is incompatible with routine professional searches in this app, so the app includes no Arquivo.pt lookup. [Arquivo.pt terms](https://sobre.arquivo.pt/en/legal-information/terms-and-conditions/)
