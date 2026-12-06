/* Offline public facts from two distinct catalogs. Source attribution and refresh
   details are in docs/source-review/incident-index.md. No transport is required. */
(() => {
  "use strict";
  const normalized = value => value.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
  function search(query, {kind}) {
    const data = globalThis.NoticeSnapshot;
    if (!data || !Array.isArray(data.washington) || !Array.isArray(data.hibp) || typeof data.asOf !== "string") {
      throw new Error("The bundled incident catalog is unavailable.");
    }
    const key = normalized(query);
    const hits = [];
    if (kind === "name") {
      for (const r of data.washington) {
        if (normalized(r.organization) !== key) continue;
        const facts = ["Washington State Attorney General’s Office public filing " + r.id, "Filed " + r.filed];
        if (r.started) facts.push("Reported start " + r.started);
        if (r.cause) facts.push("Reported cause: " + r.cause);
        if (Number.isSafeInteger(r.affected)) facts.push("Washington residents reported affected: " + r.affected.toLocaleString("en-US"));
        facts.push("On-device index dated " + data.asOf);
        hits.push({title:r.organization + " · Washington breach notification",
          url:"https://data.wa.gov/resource/sb4j-ca4h.json?id=" + r.id, evidence:facts.join(" · ")});
      }
    }
    for (const r of data.hibp) {
      const matches = kind === "domain" ? r.domain === key : kind === "name" && normalized(r.title) === key;
      if (!matches) continue;
      const facts = ["Have I Been Pwned public service listing", "Service domain: " + r.domain, "Incident date " + r.incident,
        "Added to HIBP " + r.indexed, "Affected accounts reported by HIBP: " + r.accounts.toLocaleString("en-US")];
      if (r.classes.length) facts.push("Published data categories: " + r.classes.join(", "));
      facts.push("Filtered HIBP catalog · CC BY 4.0 · snapshot " + data.asOf);
      hits.push({title:r.title + " · public breach listing",url:"https://haveibeenpwned.com/Breach/" + r.id,evidence:facts.join(" · ")});
    }
    return hits;
  }
  globalThis.LocalNoticeRecords = {
    official_notice_index: {label:"Local notices · WA Attorney General and Have I Been Pwned",host:"On device",
      kinds:["name","domain"],localOnly:true,lookup:search}
  };
})();
