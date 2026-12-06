// Read public index metadata from one fixed provider endpoint per selection.
(() => {
  "use strict";
  const crawl = "https://index.commoncrawl.org/CC-MAIN-2026-47-index";
  const certs = "https://crt.sh/";
  const invalid = "The index returned an unexpected record.";

  function hostname(raw) {
    if (typeof raw !== "string" || raw.length > 253 ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(raw)) {
      throw new Error("Enter one dotted hostname without a port, wildcard or path.");
    }
    return raw;
  }

  function captureTime(value) {
    if (typeof value !== "string" || !/^\d{14}$/.test(value)) return null;
    const stamp = value.slice(0, 4) + "-" + value.slice(4, 6) + "-" + value.slice(6, 8) + "T" +
      value.slice(8, 10) + ":" + value.slice(10, 12) + ":" + value.slice(12) + ".000Z";
    const date = new Date(stamp);
    return Number.isFinite(date.valueOf()) && date.toISOString() === stamp ? stamp.replace(".000Z", "Z") : null;
  }

  async function commonCrawl(raw, {json}) {
    const host = hostname(raw);
    const url = crawl + "?" + new URLSearchParams({url: host + "/", matchType: "exact", output: "json",
      fl: "url,timestamp,status", limit: "1"});
    // The service's newline-delimited format is one JSON object with limit=1.
    const row = await json(url, true);
    if (row === null) return [];
    if (typeof row?.url !== "string") throw new Error(invalid);
    const exact = /^https?:\/\/([a-z0-9.-]+)\/?$/i.exec(row.url);
    if (!exact || exact[1].toLowerCase() !== host) return [];
    const stamp = captureTime(row.timestamp);
    if (!stamp || !/^[1-5]\d\d$/.test(String(row.status))) throw new Error(invalid);
    return [{title: "Common Crawl homepage capture · " + host, url,
      evidence: "The November 2026 Common Crawl index recorded the exact homepage on " + stamp +
        " with HTTP status " + row.status + "."}];
  }

  async function certificate(raw, {json}) {
    const host = hostname(raw);
    const url = certs + "?" + new URLSearchParams({q: host, match: "=", output: "json", exclude: "expired"});
    const data = await json(url);
    if (!Array.isArray(data)) throw new Error(invalid);
    const ids = new Set();
    let certificateId = 0;
    for (const row of data) {
      // Refer only to a certificate containing the requested exact identity. Never
      // display or subsequently search another name or link from the response.
      if (typeof row?.name_value !== "string" ||
          !row.name_value.split(/\r?\n/).some(value => value.toLowerCase() === host)) continue;
      if (!Number.isSafeInteger(row.id) || row.id < 1) throw new Error(invalid);
      ids.add(row.id);
      certificateId = Math.max(certificateId, row.id);
    }
    if (!ids.size) return [];
    return [{title: "crt.sh certificate record · " + host, url: certs + "?id=" + certificateId,
      evidence: "crt.sh returned " + ids.size + " distinct nonexpired certificate or precertificate record(s) for the exact identity " +
        host + ". Linked crt.sh record ID: " + certificateId + "."}];
  }

  globalThis.ArchiveRecords = {
    commoncrawl_homepage: {label: "Common Crawl · November 2026 homepage", host: "index.commoncrawl.org",
      kinds: ["domain"], lookup: commonCrawl},
    crtsh_certificate: {label: "crt.sh · exact certificate identity", host: "crt.sh", kinds: ["domain"], lookup: certificate}
  };
})();
