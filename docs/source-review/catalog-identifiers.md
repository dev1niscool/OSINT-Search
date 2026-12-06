# Exact archive and DOI citations

Sherlock and Maigret each have an Archive.org profile entry. Maigret also lists DataCite. The app uses these organizations' documented public metadata services to look up an item the user identifies.

| Input | What the provider receives | What the app returns |
| --- | --- | --- |
| Internet Archive item ID, such as `prelinger` | One catalog identifier, via the metadata-only read for that item | Its catalog title, media type and official item page. [Metadata API](https://archive.org/developers/md-read.html) · [Public example](https://archive.org/details/prelinger) |
| DataCite DOI, such as `10.14454/3w3z-sa82` | One DOI, normalized to lowercase | The title in the Findable DOI record and the publication year, publisher and resource type when present. DataCite provides its public retrieval API without authentication. [Public API](https://support.datacite.org/docs/rest-api) · [Public example](https://api.datacite.org/dois/10.14454/3w3z-sa82) |

These checks retrieve metadata only. They do not open an archived file, publisher website, or URL provided inside an API response. Both validate the returned identifier against the input. The DOI lookup currently supports a single suffix segment of letters, digits, periods, underscores or hyphens. Other DOI agencies and more complex DOI syntax can produce no result or an unsupported-input message.
