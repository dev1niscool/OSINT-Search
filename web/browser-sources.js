/* Destinations for an explicit, user-initiated browser search. This module
   builds URLs locally. Only the clicked link is opened by the native host. */
(() => {
  "use strict";

  const sites = [
    ["DuckDuckGo", "https://duckduckgo.com/", "q"],
    ["Google Search", "https://www.google.com/search", "q"],
    ["Bing", "https://www.bing.com/search", "q"],
    ["Brave Search", "https://search.brave.com/search", "q"],
    ["Mojeek", "https://www.mojeek.com/search", "q"],
    ["Yahoo Search", "https://search.yahoo.com/search", "p"]
  ];
  const limits = Object.freeze({name:300, username:64, domain:253, email:254, phone:64, address:500, plate:24});

  function supports(kind) {
    return typeof kind === "string" && Object.prototype.hasOwnProperty.call(limits, kind);
  }

  function term(value, max) {
    if (typeof value !== "string" || value.length > max || /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value)) return "";
    return value.trim();
  }

  function forQuery(kind, query, jurisdiction = "") {
    if (!supports(kind)) return [];
    let text = term(query, limits[kind]);
    if (!text) return [];
    if (kind === "plate") {
      const issuer = term(jurisdiction, 100);
      if (!issuer) return [];
      text += " " + issuer;
    }
    const links = [];
    for (const [label, base, parameter] of sites) {
      // A bang shortcut can forward a query to a different site. Omit engines
      // that implement shortcuts when the entered words contain one.
      if ((label === "DuckDuckGo" || label === "Brave Search") && /(?:^|\s)![^\s]/u.test(text)) continue;
      const url = new URL(base);
      url.searchParams.set(parameter, text);
      links.push({label, host:url.hostname, url:url.href});
    }
    return links;
  }

  const api = Object.freeze({forQuery, supports});
  globalThis.BrowserSources = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
