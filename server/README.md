# Browser service

Run `node server/app.cjs` from the repository root with Node.js 20 or later. No build or package installation is required. The process listens on all interfaces, on port 3000 by default. Set the `PORT` environment variable to override it. The health endpoint is `GET /healthz`. Use HTTPS at the public ingress and preserve the original Host header. Plain HTTP is supported on localhost for development.

The service serves the app and handles its opt-in public-source requests. Local imports, saved reports and the exact IP checked against published lists stay in the browser. The browser sends other selected lookups in a POST body to the same origin. The service checks the exact destination and query shape, then performs a bounded HTTPS GET without forwarding visitor credentials or cookies. Application code writes no request logs or persistent cache. Configure deployment access logs separately. An upstream provider can log the query it receives.

The browser requests the fixed IP-list files directly from their original publishers. Publishers control cross-origin access. A publisher that rejects a browser request will appear as a source error. The standalone app handles those publications using its native transport. Rate limits, timeouts, provider restrictions and one-mebibyte response limits also apply.

Two provider opt-ins are available only in the native apps. SSLMate restricts anonymous Cert Spotter access to personal use and evaluation. Open Library asks third-party services to avoid using its public API as a backend. The web edition links directly to its author search so visitors can search there themselves. [SSLMate API access](https://sslmate.com/ct_search_api/) · [Open Library API guidelines](https://openlibrary.org/developers/api) · [Open Library author search](https://openlibrary.org/search/authors)

Run `node --test tests/server.test.cjs` for the service tests.
