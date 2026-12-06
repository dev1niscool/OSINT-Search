// Public organization-level notices. Neither adapter sends email addresses,
// checks individual accounts, downloads a breach dump or follows source links.
(() => {
  "use strict";
  const washington = "https://data.wa.gov/resource/sb4j-ca4h.json";
  const hibp = "https://haveibeenpwned.com";
  const invalid = "The notice publisher returned an unexpected record.";

  function day(value, acceptsTimestamp = false) {
    if (typeof value !== "string") return null;
    const match = /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z?)?$/.exec(value);
    if (!match || (match[2] && !acceptsTimestamp)) return null;
    const date = new Date(match[1] + "T00:00:00Z");
    return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(match[1] + "T") ? match[1] : null;
  }

  function count(value) {
    if (typeof value === "string" && /^\d{1,15}$/.test(value)) value = Number(value);
    return Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString("en-US") : "";
  }

  async function washingtonNotices(query, {json, display}) {
    const name = typeof query === "string" ? query.normalize("NFC").trim() : "";
    const literal = name.toUpperCase().replace(/'/g, "''");
    if (name.length < 2 || name.length > 120 || literal.length > 200 ||
        !/^[\p{L}\p{M}\p{N} .'’&,()/+!"#“”-]+$/u.test(name) || !/\p{L}/u.test(name)) {
      throw new Error("Enter the reporting organization's published name.");
    }
    const params = new URLSearchParams({
      "$select": "id,name,datesubmitted,washingtoniansaffected",
      "$where": "upper(trim(name)) = '" + literal + "'",
      "$order": "datesubmitted DESC", "$limit": "8"
    });
    const data = await json(washington + "?" + params);
    if (!Array.isArray(data)) throw new Error(invalid);
    const notices = [];
    for (const row of data.slice(0, 8)) {
      if (typeof row?.name !== "string" || row.name.normalize("NFC").trim().toUpperCase() !== name.toUpperCase()) continue;
      const date = day(row.datesubmitted, true);
      if (!date || !/^[1-9]\d{0,14}$/.test(String(row.id))) throw new Error(invalid);
      const affected = count(row.washingtoniansaffected);
      notices.push({title: display(row.name) + " · Washington breach notification",
        url: washington + "?id=" + row.id,
        evidence: "The Washington Attorney General lists this organization as the reporting entity for a notice submitted on " +
          date + (affected ? ". Washington residents reported affected: " + affected + "." : ".")});
    }
    return notices;
  }

  async function publicBreachListings(query, {json, display}) {
    const host = typeof query === "string" ? query.toLowerCase() : "";
    if (host.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host)) {
      throw new Error("Enter the public domain of the affected service.");
    }
    const data = await json(hibp + "/api/v3/breaches?domain=" + host);
    if (!Array.isArray(data)) throw new Error(invalid);
    const matches = [];
    for (const row of data) {
      if (typeof row?.Domain !== "string" || row.Domain.toLowerCase() !== host ||
          row.IsVerified !== true || !Object.prototype.hasOwnProperty.call(row,"Attribution") ||
          (row.Attribution !== null && row.Attribution !== "") ||
          ["IsFabricated","IsSpamList","IsRetired","IsMalware","IsStealerLog"].some(key => row[key] !== false)) continue;
      const date = day(row.BreachDate);
      if (!date || typeof row.Name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(row.Name)) {
        throw new Error(invalid);
      }
      const affected = count(row.PwnCount);
      matches.push({date, title: (display(row.Title) || host) + " · public breach listing",
        url: hibp + "/Breach/" + row.Name,
        evidence: "Have I Been Pwned marks this listing for " + host + " as verified and gives the breach date as " +
          date + (affected ? ". Accounts reported in the listing: " + affected + "." : ".")});
    }
    return matches.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8)
      .map(({title, url, evidence}) => ({title, url, evidence}));
  }

  globalThis.BreachRecords = {
    wa_breach_notices: {label: "Washington Attorney General · reporting organization", host: "data.wa.gov",
      kinds: ["name"], lookup: washingtonNotices},
    hibp_notices: {label: "Have I Been Pwned · public service breach notices", host: "haveibeenpwned.com",
      kinds: ["domain"], lookup: publicBreachListings}
  };
})();
