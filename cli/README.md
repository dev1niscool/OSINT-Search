# Source Trace

Search published records for a name or email address. Each result shows the matching evidence, its source, and a citation you can inspect. You can save two searches and compare what each source returned.

## Quick start

Extract the archive, open a terminal in the extracted folder, and run the following with Python 3.10 or newer. The tool uses only the Python standard library.

```sh
python3 trace.py
```

On Windows, use `py -3 trace.py`. Enter a name or email at the prompt to see which providers would receive it. Answering **y** runs the search. On a managed network that requires a proxy, run `python3 trace.py search --env-proxy` and enter the query at the prompt.

Try the fictional local record without making a network request.

```sh
python3 trace.py search "Avery Example" --csv example.csv
```

## Choosing sources

| Source | Input | Evidence returned |
| --- | --- | --- |
| `wikidata` | Name | Up to eight English-language entity search candidates, with labels or aliases and available descriptions. These may include works, places, or organizations bearing the name. |
| `crossref` | Name | Up to eight publications from the first twenty author-search candidates. A listed author must match the normalized name, surname, or supported name order. |
| `europepmc` | Email | Up to five publication candidates checked for the exact address in an individual author's published affiliation. |
| `openpgp` | Email | A public key directory listing returned for the exact address. Directory participation is voluntary. |
| `--csv FILE` | Name or email | Up to 25 distinct citation URLs from matching rows in your local public-record collection. |

Inspect a plan, then run only the sources you choose. Each `--source` authorizes sending the query to that provider. Omitting the query argument lets you enter it at a prompt so it stays out of the shell command history.

```sh
python3 trace.py sources
python3 trace.py search "Alan Turing" --plan
python3 trace.py search "Alan Turing" --source wikidata --source crossref
python3 trace.py search --source europepmc
```

A successful search can return zero matches. A provider failure is recorded separately. Name collisions, incomplete metadata, source coverage, and result limits all affect what you see. Multiple observations sharing the exact same citation URL are grouped together. A shared name does not establish that records describe the same person.

## Track changes

```sh
python3 trace.py search "Avery Example" --csv example.csv --save first.json
python3 trace.py search "Avery Example" --csv example.csv --save second.json
python3 trace.py compare first.json second.json
```

Run the second search when you want a new observation. Comparison runs offline and requires the same query, type, and source selection. For CSV searches, supply the same collection each time. The comparison lists citation URLs newly returned or absent per source, skipping any provider that failed in either search. A ranking change alone can move a record out of the results. The timestamp records the search time in UTC.

Reports contain the query and evidence in plain text. Saving uses a new filename and requires a filesystem that supports hard links. On POSIX systems the file starts with owner-only permissions. Use `--json` for machine-readable stdout. Destination summaries go to stderr. Exit codes are 0 for a completed request, 1 when a source failed, and 2 for invalid input or a file error outside a source lookup.

## Local data and network behavior

A local file must be a regular UTF-8 CSV with the four headers in the example below. Each row needs a name or email, a title, and an HTTPS citation. The reader validates the entire file and accepts up to 4 MiB and 10,000 rows. The source author decides which records to include. The program does not verify the authority of those citations.

```csv
name,email,title,url
Avery Example,avery@example.org,Fictional contributor listing,https://example.org/contributors/avery
```

Name matching in the CSV ignores case and repeated whitespace. Email lookup supports common unquoted ASCII mailbox addresses. The local part preserves case and the domain ignores case.

Online requests use four fixed HTTPS API endpoints, certificate validation, a 12-second caller deadline per request, and a 1 MiB response limit. Each selected provider receives one request and can log the query. Opening a citation yourself is a separate browser action. The tool has no analytics, automatic updates, installed plugins, background monitoring, credential lookup, or target scanning. Search results stay in memory unless you save or redirect them.

Direct connections are the default. Use `--env-proxy` only for a proxy you trust. It reads the configured HTTPS proxy and supports an HTTP proxy origin such as `http://proxy.example.org:3128`. The proxy sees the destination and may see the query on networks that inspect TLS using a trusted certificate. The CLI accepts no proxy credentials.

## Source review and tests

The review links the five upstream revisions and the code that informed the design. Upstream programs and dependencies are excluded from this distribution. Public availability does not establish permission for every use of personal information. Consult the applicable source terms and local rules for collection, storage, and sharing. [Read the review](../REVIEW.md)

Run the offline test suite from the extracted folder.

```sh
python3 -m unittest discover
```
