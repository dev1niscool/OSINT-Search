/* One explicit request, one approved endpoint. Each native host checks again. */
(() => {
  "use strict";
  const pending = new Map();
  let sequence = 0;
  const routes = new Map([
    ["photon.komoot.io", "/api/"],
    ["services2.arcgis.com", "/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/1/query"],
    ["www.wikidata.org", "/w/api.php"],
    ["api.crossref.org", "/works"],
    ["www.ebi.ac.uk", "/europepmc/webservices/rest/search"],
    ["geocoding.geo.census.gov", "/geocoder/locations/onelineaddress"],
  ]);

  function checkRequest(raw, accept) {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || u.port || u.hash ||
        !["application/json", "application/pgp-keys"].includes(accept)) {
      throw new Error("Unapproved source request.");
    }
    if (u.hostname === "keys.openpgp.org") {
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
