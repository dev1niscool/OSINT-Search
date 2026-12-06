/* Read selected fields from the Delaware Attorney General's published entity notices.
   Official dataset and field descriptions: https://data.delaware.gov/d/dir6-wx8v */
(() => {
  "use strict";

  const dataset = "https://data.delaware.gov/resource/dir6-wx8v.json";

  function calendarDate(value) {
    if (typeof value !== "string") return "";
    const m = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?$/.exec(value);
    if (!m) return "";
    const ms = Date.parse(m[1] + "T00:00:00Z");
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === m[1] ? m[1] : "";
  }

  function officialDocument(value) {
    if (typeof value !== "string" || value.length > 1800 ||
        !/^https:\/\/attorneygeneral\.delaware\.gov\/wp-content\/uploads\//i.test(value)) return "";
    try {
      const url = new URL(value);
      const path = decodeURIComponent(url.pathname);
      if (url.origin !== "https://attorneygeneral.delaware.gov" || url.username || url.password ||
          url.search || url.hash || !path.startsWith("/wp-content/uploads/") || !/\.pdf$/i.test(path) ||
          /[\\\p{Cc}\p{Cf}]/u.test(path) || /%2f|%5c|\.\./i.test(value)) return "";
      return url.href;
    } catch { return ""; }
  }

  async function delawareNotices(query, {json}) {
    const org = typeof query === "string" ? query.trim() : "";
    if (!org || org.length > 160 || /[\p{Cc}\p{Cf}]/u.test(org))
      throw new Error("Enter the reporting organization's exact published spelling.");
    const url = dataset + "?" + new URLSearchParams({company_name:org,
      $select:"company_name,date_of_notice,date_of_breach,sample_of_notice", $order:"date_of_notice DESC", $limit:"10"});
    const data = await json(url);
    if (!Array.isArray(data)) throw new Error("Delaware returned an unexpected notice response.");
    const rows = [], seen = new Set();
    for (const item of data.slice(0, 10)) {
      if (item?.company_name !== org) continue;
      const noticeDate = calendarDate(item.date_of_notice), incidentDate = calendarDate(item.date_of_breach);
      if (!noticeDate) continue;
      // Older filings may have no usable state-hosted PDF. In that case link
      // to an official JSON view restricted to this entity and notice date.
      const citation = officialDocument(item.sample_of_notice?.url) || dataset + "?" +
        new URLSearchParams({company_name:org, date_of_notice:item.date_of_notice,
          $select:"company_name,date_of_notice,date_of_breach", $limit:"10"});
      if (seen.has(citation)) continue;
      seen.add(citation);
      rows.push({title: org + " · " + noticeDate, url:citation,
        evidence: "The Delaware Attorney General’s public dataset lists this reporting entity and a notice dated " +
          noticeDate + "." + (incidentDate ? " Listed breach date: " + incidentDate + "." : "") +
          " The filing concerns a reported incident potentially affecting Delaware residents."});
    }
    return rows;
  }

  const sources = {delaware_notices:{label:"Delaware breach notices · exact organization spelling",
    host:"data.delaware.gov", kinds:["name"], lookup:delawareNotices}};
  globalThis.StateNotices = sources;
  if (typeof module !== "undefined" && module.exports) module.exports = sources;
})();
