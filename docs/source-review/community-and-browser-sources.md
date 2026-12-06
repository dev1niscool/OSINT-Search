# Public profiles, catalog records and browser searches

These lookups address specific gaps in the upstream source inventory. A search sends a single term to each selected online source. Each resulting record retains its citation.

| Source | What the result establishes | First-party documentation |
| --- | --- | --- |
| Keybase | An exact public handle and, where present, its published primary key fingerprint. The app reads directory metadata. To authenticate the key holder, verify the fingerprint and signatures separately. | [User lookup](https://keybase.io/docs/api/1.0/call/user/lookup) · [Terms](https://keybase.io/docs/terms) |
| GitLab | Up to five public projects owned directly by a named top-level group. The organization chooses its namespace. This search does not identify individual contributors. | [Group projects API](https://docs.gitlab.com/api/groups/#list-projects) · [Acceptable use](https://handbook.gitlab.com/handbook/legal/acceptable-use-policy/) |
| English Wikipedia | An article with the requested title or a title that explicitly redirects there. Disambiguation pages are excluded. The result links to the article for its sources. | [Title queries](https://www.mediawiki.org/wiki/API:Query) · [Access policy](https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy) |
| Internet Archive’s Open Library | A catalog author record whose name matches the query among the first five results. Multiple records can share the same name. The app caches the last lookup briefly and limits new queries to one per second. | [Authors API](https://openlibrary.org/dev/docs/api/authors) · [Usage guidelines](https://openlibrary.org/developers/api) · [Licensing](https://openlibrary.org/developers/licensing) |
| Delaware Attorney General | A notice under the reporting entity’s exact published spelling. The notice date and breach date are distinct. The citation opens the agency’s posted notice or its filtered public dataset. | [Data Security Breach Database](https://data.delaware.gov/d/dir6-wx8v) |

## Continue a search in a browser

Enter a valid term to open a public search page in your browser, even before running a record search or importing a CSV. A plate search also requires the issuing jurisdiction. These links are available again with a fresh search report. Each link shows the service and destination. Selecting a link sends the displayed term to that service. The browser and provider may retain it in their search histories.

| Service | Search destination | Query parameter |
| --- | --- | --- |
| DuckDuckGo | [duckduckgo.com](https://duckduckgo.com/) | `q` |
| Google Search | [www.google.com/search](https://www.google.com/search) | `q` |
| Bing | [www.bing.com/search](https://www.bing.com/search) | `q` |
| Brave Search | [search.brave.com/search](https://search.brave.com/search) | `q` |
| Mojeek | [www.mojeek.com/search](https://www.mojeek.com/search) | `q` |
| Yahoo Search | [search.yahoo.com/search](https://search.yahoo.com/search) | `p` |

The links open the providers’ ordinary public websites. A provider can prompt for consent or a CAPTCHA. Source Trace does not fetch the result pages, import links from them, or spend API credits. Live source checks used a historical public figure, a public account, an open-source group, a cataloged author, a published agency notice and a library search term.
