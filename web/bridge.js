/* One explicit request, one approved endpoint. Each native host checks again. */
(() => {
  "use strict";
  const pending = new Map();
  let sequence = 0;
  const routes = new Map([
    ["api.stackexchange.com", "/2.3/users"],
    ["itunes.apple.com", "/search"],
    ["api.gleif.org", "/api/v1/lei-records"],
    ["api.github.com", "/search/users"],
    ["photon.komoot.io", "/api/"],
    ["services2.arcgis.com", "/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/1/query"],
    ["www.wikidata.org", "/w/api.php"],
    ["api.crossref.org", "/works"],
    ["www.ebi.ac.uk", "/europepmc/webservices/rest/search"],
    ["geocoding.geo.census.gov", "/geocoder/locations/onelineaddress"],
  ]);

  function exactDomainQuery(query, prefix, suffix) {
    if (!query.startsWith(prefix) || !query.endsWith(suffix)) return false;
    const domain = query.slice(prefix.length, suffix ? -suffix.length : undefined);
    return domain.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain);
  }

  const publishedLists = new Set([
    "https://cinsscore.com/list/ci-badguys.txt",
    "https://www.spamhaus.org/drop/drop_v4.json",
    "https://www.spamhaus.org/drop/drop_v6.json",
    "https://lists.blocklist.de/lists/all.txt",
    "https://blocklist.greensnow.co/greensnow.txt",
    "https://rules.emergingthreats.net/blockrules/compromised-ips.txt",
    "https://check.torproject.org/torbulkexitlist",
  ]);
  const rdapPrefixes = new Map([
    ["rdap.arin.net", "/registry/"],
    ["rdap.db.ripe.net", "/"],
    ["rdap.apnic.net", "/"],
    ["rdap.lacnic.net", "/rdap/"],
    ["rdap.afrinic.net", "/rdap/"],
  ]);
  const identifierPaths = new Map([
    ["archive.org", /^\/metadata\/(?![A-Za-z0-9_.-]*\.\.)[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/metadata$/],
    ["api.datacite.org", /^\/dois\/10\.[0-9]{4,9}\/(?![a-z0-9._-]*\.\.)[a-z0-9][a-z0-9._-]{0,120}$/],
    ["registry.npmjs.org", /^\/(?:[a-z0-9][a-z0-9._-]{0,213}|(?=.{1,216}\/latest$)@[a-z0-9][a-z0-9._-]*%2F[a-z0-9][a-z0-9._-]*)\/latest$/],
    ["pypi.org", /^\/pypi\/(?=[a-z0-9-]{1,214}\/json$)[a-z0-9]+(?:-[a-z0-9]+)*\/json$/],
    ["rubygems.org", /^\/api\/v1\/(?:gems\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}|profiles\/(?![0-9]{1,40}[.])[A-Za-z0-9][A-Za-z0-9_-]{0,39})\.json$/],
    ["api.github.com", /^\/users\/(?![A-Za-z0-9-]*--)[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/],
    ["codeberg.org", /^\/api\/v1\/users\/(?![sS][eE][aA][rR][cC][hH]$)(?![A-Za-z0-9_.-]*\.\.)[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,37}[A-Za-z0-9_])?$/],
    ["mastodon.social", /^\/api\/v1\/accounts\/lookup\?acct=[A-Za-z0-9][A-Za-z0-9_]{0,29}$/],
    ["hacker-news.firebaseio.com", /^\/v0\/user\/[A-Za-z0-9][A-Za-z0-9_-]{0,14}\.json$/],
    ["dev.to", /^\/api\/users\/by_username\?url=[A-Za-z0-9][A-Za-z0-9_]{0,29}$/],
  ]);
  const recordPaths = new Map([
    ["keybase.io", /^\/_\/api\/1\.0\/user\/lookup\.json\?username=(?![a-z0-9_]*__)[a-z0-9][a-z0-9_]{0,14}[a-z0-9]&fields=basics%2Cpublic_keys$/],
    ["gitlab.com", /^\/api\/v4\/groups\/[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?\/projects\?visibility=public&with_shared=false&include_subgroups=false&simple=true&per_page=5&page=1$/],
    ["hashlookup.circl.lu", /^\/lookup\/sha256\/[a-f0-9]{64}$/],
  ]);

  function validTitle(query, prefix, suffix, kind) {
    if (!query.startsWith(prefix) || !query.endsWith(suffix)) return false;
    const encoded = query.slice(prefix.length, suffix ? -suffix.length : undefined);
    if (!encoded || encoded.includes("&")) return false;
    let value;
    try { value = decodeURIComponent(encoded.replace(/\+/g, " ")); } catch { return false; }
    if (!value.trim() || value.length > (kind === "notice" ? 200 : kind === "title" ? 180 : 160)) return false;
    if (kind === "notice") return /^(?:''|[\p{L}\p{N}\p{M} .,’&()/#“”!\x22+\-])+$/u.test(value) && value.toUpperCase() === value;
    if (kind === "company") return !/[\p{Cc}\p{Cf}]/u.test(value);
    return kind === "author" ? /^[\p{L}\p{M}\p{N} .,'’&()-]+$/u.test(value) :
      !/[\p{Cc}\p{Cf}|#<>\[\]{}]/u.test(value);
  }

  function checkRequest(raw, accept) {
    const u = new URL(raw);
    if (publishedLists.has(raw) && accept === "text/plain") return raw;
    if (u.protocol !== "https:" || u.username || u.password || u.port || u.hash ||
        !["application/json", "application/pgp-keys", "application/rdap+json"].includes(accept)) {
      throw new Error("Unapproved source request.");
    }
    if (rdapPrefixes.has(u.hostname)) {
      const prefix = rdapPrefixes.get(u.hostname);
      const record = u.pathname.startsWith(prefix) ? u.pathname.slice(prefix.length) : "";
      const match = /^(ip|autnum)\/([a-f0-9.:]+)$/.exec(record);
      const kind = match?.[1] === "autnum" ? "asn" : "ip";
      const ids = globalThis.RegistryIdentifiers;
      if (accept !== "application/rdap+json" || u.search || !match || !ids ||
          ids.normalize(kind, match[2]).replace(/^AS/, "") !== match[2] ||
          globalThis.RegistryRecords?.[ids.authority(kind, match[2])]?.host !== u.hostname)
        throw new Error("Invalid registry record request.");
      return u.href;
    }
    if (accept !== (u.hostname === "keys.openpgp.org" ? "application/pgp-keys" : "application/json"))
      throw new Error("Unapproved source response type.");
    const route = u.pathname + u.search;
    if (raw === "https://" + u.hostname + route && identifierPaths.get(u.hostname)?.test(route)) return u.href;
    if (recordPaths.has(u.hostname)) {
      if (!recordPaths.get(u.hostname).test(u.pathname + u.search)) throw new Error("Invalid public record route.");
    } else if (u.hostname === "api.gleif.org" && !u.search && /^\/api\/v1\/lei-records\/[A-Z0-9]{18}[0-9]{2}$/.test(u.pathname)) {
      return u.href;
    } else if (u.hostname === "en.wikipedia.org") {
      if (u.pathname !== "/w/api.php" || !validTitle(u.search, "?action=query&format=json&formatversion=2&prop=pageprops&ppprop=disambiguation&redirects=1&titles=", "", "title"))
        throw new Error("Invalid encyclopedia title.");
    } else if (u.hostname === "openlibrary.org") {
      if (u.pathname !== "/search/authors.json" || !validTitle(u.search, "?q=", "&limit=5", "author"))
        throw new Error("Invalid author search.");
    } else if (u.hostname === "data.delaware.gov") {
      if (u.pathname !== "/resource/dir6-wx8v.json" ||
          !validTitle(u.search, "?company_name=", "&%24select=company_name%2Cdate_of_notice%2Cdate_of_breach%2Csample_of_notice&%24order=date_of_notice+DESC&%24limit=10", "company"))
        throw new Error("Invalid public notice request.");
    } else if (u.hostname === "data.wa.gov") {
      if (u.pathname !== "/resource/sb4j-ca4h.json" || !validTitle(u.search, "?%24select=id%2Cname%2Cdatesubmitted%2Cwashingtoniansaffected&%24where=upper%28trim%28name%29%29+%3D+%27", "%27&%24order=datesubmitted+DESC&%24limit=8", "notice"))
        throw new Error("Invalid public notice request.");
    } else if (u.hostname === "haveibeenpwned.com") {
      if (u.pathname !== "/api/v3/breaches" || !exactDomainQuery(u.search, "?domain=", ""))
        throw new Error("Invalid public domain notice request.");
    } else if (u.hostname === "crt.sh") {
      if (u.pathname !== "/" || !exactDomainQuery(u.search, "?q=", "&match=%3D&output=json&exclude=expired"))
        throw new Error("Invalid exact-domain lookup.");
    } else if (u.hostname === "index.commoncrawl.org") {
      if (u.pathname !== "/CC-MAIN-2026-47-index" || !exactDomainQuery(u.search, "?url=", "%2F&matchType=exact&output=json&fl=url%2Ctimestamp%2Cstatus&limit=1"))
        throw new Error("Invalid exact-domain lookup.");
    } else if (u.hostname === "archive.org") {
      if (u.pathname !== "/wayback/available" || accept !== "application/json" ||
          !exactDomainQuery(u.search, "?url=https%3A%2F%2F", "%2F")) throw new Error("Invalid domain-record request.");
    } else if (u.hostname === "api.certspotter.com") {
      if (u.pathname !== "/v1/issuances" || accept !== "application/json" ||
          !exactDomainQuery(u.search, "?domain=", "&expand=dns_names")) throw new Error("Invalid domain-record request.");
    } else if (u.hostname === "api.gravatar.com") {
      if (accept !== "application/json" || u.search || !/^\/v3\/profiles\/[0-9a-f]{64}$/.test(u.pathname))
        throw new Error("Invalid public profile request.");
    } else if (u.hostname === "keys.openpgp.org") {
      const prefix = "/vks/v1/by-email/";
      if (u.search || !u.pathname.startsWith(prefix) ||
          !/^[^/\\\u0000-\u0020\u007f@]+@[^/\\\u0000-\u0020\u007f@]+$/.test(
            decodeURIComponent(u.pathname.slice(prefix.length)))) {
        throw new Error("Invalid public key request.");
      }
    } else if (routes.get(u.hostname) !== u.pathname) {
      throw new Error("Unapproved source endpoint.");
    }
    return u.href;
  }

  if (typeof module !== "undefined" && module.exports) module.exports = {checkRequest, publishedLists: [...publishedLists]};
  if (typeof window === "undefined") return;

  Object.defineProperty(window, "SourceTraceReply", {
    value(id, status, text) {
      const handler = pending.get(String(id));
      if (!handler) return;
      pending.delete(String(id));
      clearTimeout(handler.timer);
      if (Number.isInteger(status) && status >= 100 && status <= 599 &&
          typeof text === "string" && text.length <= 1048576) {
        handler.resolve({status, text});
      } else {
        handler.reject(new Error("The source could not be reached."));
      }
    },
  });

  window.sourceTraceFetch = async (raw, accept) => {
    const url = checkRequest(raw, accept);
    const android = window.NativeHost;
    const ios = window.webkit?.messageHandlers?.sourceTrace;
    const windows = window.chrome?.webview;
    if (!android && !ios && !windows) {
      if (typeof window.sourceTraceWebFetch === "function") return window.sourceTraceWebFetch(url, accept);
      throw new Error("Install the app to use online sources.");
    }
    return new Promise((resolve, reject) => {
      const id = String(++sequence);
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("The source timed out."));
      }, 20000);
      pending.set(id, {resolve, reject, timer});
      try {
        if (android) android.request(id, url, accept);
        else (ios || windows).postMessage({id, url, accept});
      } catch (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(error);
      }
    });
  };
})();
